/**
 * The rules of a card's Undo, kept free of Foundry so they can be tested (undo.mjs records and applies;
 * docs/design.md, Undo on a card). A record is plain data, kept on the card's flags:
 *   { ops: [op...], messages: [id...], by: userId }
 * where an op is one of
 *   { type: 'update', uuid, changes: [{ path, before, after, absent }...] }
 *   { type: 'create', uuid }                  a thing the action made (undone by deleting it)
 *   { type: 'delete', parent, data }          a thing it deleted (made again, with its id)
 *   { type: 'help', helpId }                  a Heart Die's help (taken off the test card)
 * A change's `absent` is true when its path had no value before, so undoing deletes it rather than
 * writing null. The changes are a list, never an object keyed by path: Foundry expands dotted keys in
 * the data it stores, so `{ 'system.hp.value': 3 }` would come back as `{ system: { hp: … } }`.
 */
import { FLAG_SCOPE } from '../constants.mjs'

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
 * document is gone; its keys are that op's changes' paths only). A changed field is left as it
 * stands: someone wrote over it since. The answers are kept per op, never per document: two ops on
 * one document (damage, then the Wounded roll it brings) name different paths (review #6).
 * @returns {{uuid: string, path: string}[]}
 */
export const conflictsOf = (record, nowOf) => {
  const last = new Map()
  for (const op of record?.ops ?? []) {
    if (op.type !== 'update') continue
    for (const change of op.changes ?? []) last.set(keyOf(op.uuid, change.path), { op, change })
  }
  const nows = new Map()
  const conflicts = []
  for (const [key, { op, change }] of last) {
    if (!nows.has(op)) nows.set(op, nowOf(op))
    const now = nows.get(op)
    if (now && !same(now[change.path], change.after)) conflicts.push({ uuid: op.uuid, path: change.path, key })
  }
  return conflicts
}

/* -------------------------------------------- */
/*  Judging a record before it is run           */
/* -------------------------------------------- */

/**
 * The record is written by the client that acted, a player's as much as a GM's, on a card its author
 * may rewrite at will; the GM's client runs it with the GM's rights. So it is judged first, on the
 * GM's client, against who the server says wrote the card (`message.author`, which no player may
 * change), never against `record.by` (docs/design.md, Undo on a card).
 */

const SCOPE = `flags.${FLAG_SCOPE}`

/** Each part of a path a plain key: no operator prefix (`-=`, `==`), nothing that reaches a prototype. */
const KEY = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/
const PROTO = new Set(['__proto__', 'constructor', 'prototype'])
const plainPath = path => typeof path === 'string' && path.split('.').every(k => KEY.test(k) && !PROTO.has(k))

/**
 * Never written by an Undo, whatever its record says: a document's bookkeeping, and her level, which
 * only a GM may change (data/models.mjs) and no recorded action writes.
 */
const NEVER = /^(_id|_stats|sort|ownership|type|folder|system\.level)(\.|$)/

/**
 * Whether an Undo may write a path on a document of a kind (`judgeRecord`'s kinds). A Princess or a
 * thing of hers: her `system` data and the system's flags (the whole scope too: a flag new to a
 * document is recorded at its highest new part, `absentTop`). A card: the system's flags under a key
 * (the damage card's and the healing card's applied stamps, a Mishap follow-up's mark). Another
 * character (a hit from the Damage page or a card's Apply): their Heart Points alone. A document
 * gone takes the wider rule: nothing is written to it.
 */
export const pathAllowed = (kind, path) => {
  if (!plainPath(path) || NEVER.test(path)) return false
  if (kind === 'card') return path.startsWith(`${SCOPE}.`)
  if (kind === 'npc') return path === 'system.hp.value'
  return path.startsWith('system.') || path === SCOPE || path.startsWith(`${SCOPE}.`)
}

/** The kinds of document an op may name, beside 'gone' (no such document now: nothing is written to it). */
const WRITABLE = new Set(['princess', 'thing', 'card', 'npc'])

/** The kinds only a Game Master's record may write: another character is hit by the GM alone. */
const GM_ONLY = new Set(['npc'])

/** Why an op may not run, or null when it may (`judgeRecord`). */
const judgeOp = (op, kindOf, facts, messages) => {
  switch (op?.type) {
    case 'update': {
      const kind = kindOf(op.uuid)
      if (kind !== 'gone' && !WRITABLE.has(kind)) return `an update of ${op.uuid}, which is ${kind}`
      if (GM_ONLY.has(kind) && facts.gm !== true) return `an update of ${op.uuid}, which is ${kind}, by an author who is no Game Master`
      if (!Array.isArray(op.changes)) return `an update of ${op.uuid} with no list of changes`
      const patch = {}
      for (const change of op.changes) {
        if (!pathAllowed(kind, change?.path)) return `an update of ${op.uuid} at ${change?.path}`
        patch[change.path] = change.before ?? null
      }
      // A path and one beneath it in one op is no shape the recorder writes (it records leaves, or a
      // new part whole), and core's expandObject cannot even read it.
      const paths = Object.keys(patch)
      const nested = paths.find(a => paths.some(b => b.startsWith(`${a}.`)))
      if (nested) return `an update of ${op.uuid} at ${nested} and beneath it`
      if (kind !== 'gone' && !facts.mayUpdate(op.uuid, patch)) return `an update of ${op.uuid} its author may not make`
      return null
    }
    case 'create': {
      // Undone by deleting it: only a thing of a Princess's.
      const kind = kindOf(op.uuid)
      if (kind === 'gone') return null
      if (kind !== 'thing') return `a deletion of ${op.uuid}, which is ${kind}`
      return facts.mayDelete(op.uuid) ? null : `a deletion of ${op.uuid} its author may not make`
    }
    case 'delete': {
      // Undone by making it again: only one of the system's things, on a Princess.
      const kind = kindOf(op.parent)
      if (kind !== 'princess' && kind !== 'gone') return `a thing made on ${op.parent}, which is ${kind}`
      const data = op.data
      if (!data || typeof data !== 'object' || Array.isArray(data) || !facts.itemTypes.includes(data.type)) return `a thing made on ${op.parent} that is no thing of the system's`
      if (kind === 'princess' && !facts.ownsActor(op.parent)) return `a thing made on ${op.parent}, which its author does not own`
      return null
    }
    case 'help':
      // The help's own card is the record's, and only a help its author asked is taken off.
      if (typeof op.helpId !== 'string' || !messages.includes(op.helpId)) return `a help ${op.helpId} that is not the record's own card`
      return facts.helpByAuthor(op.helpId) === false ? `a help ${op.helpId} its author did not ask` : null
    default:
      return `an op of no known type (${op?.type})`
  }
}

/**
 * Whether the GM's client may run a record, judged whole: one op out of bounds refuses it all.
 * `facts` answers for the card's author, as the server knows them:
 *   gm                  whether the author is a Game Master (only a GM's record may write an 'npc')
 *   kindOf(uuid)        'princess' (a character Actor), 'thing' (an Item of one), 'card' (a
 *                       ChatMessage), 'npc' (another character's Actor, a world one or a token's
 *                       own), 'gone' (none now), or 'other' (anything else, a compendium's, or a
 *                       uuid that cannot be read)
 *   mayUpdate(uuid, patch)  whether the author could make that write themselves
 *   mayDelete(uuid)     whether the author could delete it
 *   ownsActor(uuid)     whether the author owns that actor
 *   cardByAuthor(id)    whether that message is the author's (null when it is gone)
 *   helpByAuthor(id)    whether the author asked that help (null when no test card holds it)
 *   itemTypes           the system's Item types
 * A GM's facts answer yes to each "may"; the shape rules hold for everyone.
 * @returns {{ok: true, kinds: Map<string, string>}|{ok: false, reason: string}}  `kinds`: each
 *   document's kind as judged, so the apply may refuse one that has become another since
 */
export const judgeRecord = (record, facts) => {
  const no = reason => ({ ok: false, reason })
  if (!record || typeof record !== 'object' || !Array.isArray(record.ops)) return no('a record with no list of ops')
  const messages = record.messages ?? []
  if (!Array.isArray(messages) || !messages.every(id => typeof id === 'string')) return no('a record whose cards are no list of ids')
  try {
    for (const id of messages) if (facts.cardByAuthor(id) === false) return no(`a card ${id} that is not its author's`)
  } catch (err) {
    return no(`a card that cannot be read (${err?.message ?? err})`)
  }
  const kinds = new Map()
  const kindOf = uuid => {
    if (typeof uuid !== 'string' || !uuid) return 'other'
    if (!kinds.has(uuid)) kinds.set(uuid, facts.kindOf(uuid))
    return kinds.get(uuid)
  }
  for (const op of record.ops) {
    // A record a fact cannot even read (one too deep for core's expandObject) is refused, never an
    // error that leaves the GM's button answering nothing.
    let why
    try {
      why = judgeOp(op, kindOf, facts, messages)
    } catch (err) {
      why = `an op that cannot be read (${err?.message ?? err})`
    }
    if (why) return no(why)
  }
  return { ok: true, kinds }
}

/** A deleted thing's data to make it again: without the ownership, stats and folder it was read with. */
export const remakeData = data => Object.fromEntries(Object.entries(data ?? {}).filter(([k]) => !['ownership', '_stats', 'folder'].includes(k)))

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
      const patch = {}
      const drop = []
      for (const { path, before, absent } of op.changes ?? []) {
        if (skip.has(keyOf(op.uuid, path))) continue
        if (absent) drop.push(path)
        else patch[path] = before ?? null
      }
      if (Object.keys(patch).length || drop.length) steps.push({ type: 'update', uuid: op.uuid, patch, drop })
    } else if (op.type === 'create') steps.push({ type: 'delete', uuid: op.uuid })
    else if (op.type === 'delete') steps.push({ type: 'create', parent: op.parent, data: op.data })
    else if (op.type === 'help') steps.push({ type: 'help', helpId: op.helpId })
  }
  return steps
}

/** The kinds whose writes name a Princess in the Undo's dialog: hers, or a thing of hers (by its parent). */
const NAMED = new Set(['princess', 'thing'])

/**
 * The documents an Undo will write that name a Princess in its confirm dialog, each once, first op
 * first (the maintainer's ruling, 2026-12-04; docs/design.md, Undo on a card): a Princess set back, a
 * thing of hers set back or deleted, and the Princess a deleted thing is made again on. The caller
 * names a thing's parent. A card (an applied stamp, a help's line) names nobody, nor does a document
 * gone, nor a path left because it changed since (`skip`, keys `uuid|path`, as `inverseOf`). `kinds`
 * is judgeRecord's.
 * @param {object} record
 * @param {Map<string, string>} kinds
 * @param {Set<string>} [skip]
 * @returns {string[]}
 */
export const touchedBy = (record, kinds, skip = new Set()) => {
  const uuids = new Set()
  // inverseOf runs last op first, one step an op at most: reversed, it reads in the record's order.
  for (const step of inverseOf(record, skip).reverse()) {
    const uuid = step.type === 'create' ? step.parent : step.uuid
    if (NAMED.has(kinds?.get(uuid))) uuids.add(uuid)
  }
  return [...uuids]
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

/**
 * A record cut in two (spent Pluck takes one hit back out of an Apply that dealt with several; defend.mjs
 * takeBackHit): `mine`, what it did to one actor (`uuid`) and to their things, the one path of the card the
 * hit is written at (`card`), and the `messages` given; `rest`, all else, which stays the Apply's own Undo.
 * @param {object} record
 * @param {{uuid: string, card: {uuid: string, path: string}, messages?: string[]}} what
 * @returns {{mine: object, rest: object}}
 */
export const splitRecord = (record, { uuid, card, messages = [] }) => {
  const of = id => typeof id === 'string' && (id === uuid || id.startsWith(`${uuid}.`))
  const taken = new Set(messages)
  const mine = { ops: [], messages: [], by: record?.by ?? null }
  const rest = { ops: [], messages: [], by: record?.by ?? null }
  for (const op of record?.ops ?? []) {
    if (op.type === 'update' && op.uuid === card.uuid) {
      const changes = op.changes ?? []
      const hit = changes.filter(c => c.path === card.path)
      const other = changes.filter(c => c.path !== card.path)
      if (hit.length) mine.ops.push({ ...op, changes: hit })
      if (other.length) rest.ops.push({ ...op, changes: other })
    } else (of(op.type === 'delete' ? op.parent : op.uuid) ? mine : rest).ops.push(op)
  }
  for (const id of record?.messages ?? []) (taken.has(id) ? mine : rest).messages.push(id)
  return { mine, rest }
}

/** A record's ops without the writes to its own cards: posting and flagging them is not the action. */
export const withoutOwnCards = (ops, messageIds) =>
  ops.filter(op => !(op.type === 'update' && messageIds.some(id => op.uuid.endsWith(`ChatMessage.${id}`))))
