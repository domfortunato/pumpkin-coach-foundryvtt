/**
 * The rules of a card's Undo, kept free of Foundry so they can be tested (undo.mjs records and applies;
 * docs/design.md, Undo on a card). A record is plain data, kept on the card's flags:
 *   { ops: [op...], messages: [id...], by: userId }
 * where an op is one of
 *   { type: 'update', uuid, before: { path: value }, after: { path: value }, absent: [path...] }
 *   { type: 'create', uuid }                  a thing the action made (undone by deleting it)
 *   { type: 'delete', parent, data }          a thing it deleted (made again, with its id)
 *   { type: 'help', helpId }                  a Heart Die's help (taken off the test card)
 * `absent` lists the paths that had no value before, so undoing deletes them rather than writing null.
 */

/** The key the record is kept under, in the system's flag scope. */
export const UNDO_FLAG = 'undo'

/** Deep equality for the plain JSON values a record holds; null and undefined are the same. */
export const same = (a, b) => {
  a = a ?? null
  b = b ?? null
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  return ka.every(k => same(a[k], b[k]))
}

const keyOf = (uuid, path) => `${uuid}|${path}`

/**
 * The fields changed since the action: for each document and path, the last value the action wrote
 * is compared with the value there now (`nowOf(op)` gives `{ path: value }`, or null when the
 * document is gone). A changed field is left as it stands: someone wrote over it since.
 * @returns {{uuid: string, path: string}[]}
 */
export const conflictsOf = (record, nowOf) => {
  const last = new Map()
  for (const op of record?.ops ?? []) {
    if (op.type !== 'update') continue
    for (const path of Object.keys(op.after ?? {})) last.set(keyOf(op.uuid, path), { op, path })
  }
  const nows = new Map()
  const conflicts = []
  for (const [key, { op, path }] of last) {
    if (!nows.has(op.uuid)) nows.set(op.uuid, nowOf(op))
    const now = nows.get(op.uuid)
    if (now && !same(now[path], op.after[path])) conflicts.push({ uuid: op.uuid, path, key })
  }
  return conflicts
}

/**
 * The steps that undo a record, last op first. An update step's `patch` sets each path back; `drop`
 * lists those to delete (the caller writes them as core's deletion operator). Paths in `skip` (keys
 * `uuid|path`, the conflicts) are left alone; a step left with nothing to write is dropped.
 * @param {object} record
 * @param {Set<string>} [skip]
 */
export const inverseOf = (record, skip = new Set()) => {
  const steps = []
  for (const op of [...(record?.ops ?? [])].reverse()) {
    if (op.type === 'update') {
      const absent = new Set(op.absent ?? [])
      const patch = {}
      const drop = []
      for (const [path, value] of Object.entries(op.before ?? {})) {
        if (skip.has(keyOf(op.uuid, path))) continue
        if (absent.has(path)) drop.push(path)
        else patch[path] = value
      }
      if (Object.keys(patch).length || drop.length) steps.push({ type: 'update', uuid: op.uuid, patch, drop })
    } else if (op.type === 'create') steps.push({ type: 'delete', uuid: op.uuid })
    else if (op.type === 'delete') steps.push({ type: 'create', parent: op.parent, data: op.data })
    else if (op.type === 'help') steps.push({ type: 'help', helpId: op.helpId })
  }
  return steps
}

/**
 * The highest part of a dotted path that holds no value (`has(prefix)` false), or null when the whole
 * path has one. A write to `flags.x.stamp.who` where there was no `stamp` is recorded as `flags.x.stamp`,
 * so undoing deletes the object whole rather than leaving an empty one behind.
 */
export const absentTop = (path, has) => {
  const parts = String(path).split('.')
  for (let i = 1; i <= parts.length; i++) {
    const prefix = parts.slice(0, i).join('.')
    if (!has(prefix)) return prefix
  }
  return null
}

/** A record's ops without the writes to its own cards: posting and flagging them is not the action. */
export const withoutOwnCards = (ops, messageIds) =>
  ops.filter(op => !(op.type === 'update' && messageIds.some(id => op.uuid.endsWith(`ChatMessage.${id}`))))
