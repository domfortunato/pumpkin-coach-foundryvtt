/**
 * Digests of what the import built, to tell later whether the GM has changed it (world-actors.mjs,
 * world-items.mjs; the tables and the Rulebook pages hash named fields of their own with this
 * hashText, world-tables.mjs and world-journal.mjs).
 *
 * A document's stored system data holds every field of its model: core fills a missing one with its
 * initial value when the document loads. So a field the system adds in a later version appears in
 * every built document at its default, and a digest over the whole system data would no longer match
 * the one written at build time: every built thing would read as the GM's. A digest therefore leaves
 * out each value still at its model's initial (`changedFrom`), and a field added later changes
 * nothing until someone sets it.
 *
 * It also holds the never-overwrite rule the four builders share (docs/design.md, The import): what
 * a build would do to a built document (`buildStatus`) and whether its digest still matches it
 * (`sealedBy`). Each builder keeps its own digests and its own way of writing.
 */
import { FLAG_SCOPE } from '../constants.mjs'

/** A short hash of a text (djb2, base 36). */
export const hashText = text => {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/**
 * Text as the HTML a built thing's or character's description stores (world-items.mjs,
 * world-actors.mjs): & < > " escaped, an apostrophe left as it is. The seals are taken of the bytes
 * the server stored (itemDigest, actorDigest over `toObject`), and a Build tells an unchanged thing or
 * character by reading the fresh HTML and the stored alike through storedHtml (docs/design.md, The
 * import). Not Foundry's escapeHTML table, which marks.mjs's escapeHtml follows.
 */
export const escapeBuilt = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * HTML as the server stores it: Foundry's server writes an HTML field out again, so an apostrophe
 * escaped as an entity (markedToHtml, as core's escapeHTML) is stored as the character, and so is a
 * quote (escapeBuilt's `&quot;`); a no-break space is read as one character however it is written.
 * Read on both sides wherever fresh HTML is compared with stored (world-tables.mjs sameRows,
 * world-items.mjs builtAlready, world-actors.mjs sameCharacter). Pure.
 */
export const storedHtml = html => String(html ?? '')
  .replace(/&#x27;|&#0*39;|&apos;/gi, "'")
  .replace(/&quot;/gi, '"')
  .replace(/&nbsp;/gi, ' ')

/**
 * A document's data with the HTML fields named (keys of its system data) read as the server stores
 * them (storedHtml), for comparing a fresh build with what is stored; never written. Pure.
 */
export const htmlAsStored = (source, keys) => {
  const system = { ...(source?.system ?? {}) }
  for (const key of keys) if (typeof system[key] === 'string') system[key] = storedHtml(system[key])
  return { ...source, system }
}

/** Keys in a stable order, so a digest does not depend on the order a server stored them in. */
export const stable = value => {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])]))
  return value
}

const isObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

/** Whether two values hold the same data, whatever order their keys are in. */
export const sameData = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b))

/**
 * What of `value` differs from `initial`, the model's initial data: an object keeps only its keys
 * that differ (undefined when none does), any other value is kept whole unless it equals its
 * initial. With no initial (an unknown model), the value is kept whole.
 */
export const changedFrom = (value, initial) => {
  if (initial === undefined) return value
  if (isObject(value) && isObject(initial)) {
    const out = {}
    for (const key of Object.keys(value)) {
      const kept = key in initial ? changedFrom(value[key], initial[key]) : value[key]
      if (kept !== undefined) out[key] = kept
    }
    return Object.keys(out).length ? out : undefined
  }
  return sameData(value, initial) ? undefined : value
}

const defaults = new Map()

/**
 * The initial system data of a document type, as core fills a missing field (the model's
 * `cleanData` of nothing), or undefined for a type with no model. Models do not change while a
 * world runs, so each is worked out once.
 * @param {'Actor'|'Item'} documentName
 * @param {string} type
 */
export const systemDefaults = (documentName, type) => {
  const id = `${documentName}.${type}`
  if (!defaults.has(id)) {
    const model = globalThis.CONFIG?.[documentName]?.dataModels?.[type]
    defaults.set(id, model ? model.cleanData({}) : undefined)
  }
  return defaults.get(id)
}

/**
 * The system data less the fields named, while each is still at its initial value: what a document
 * sealed over its whole system data held before those fields were added (one set since is a change).
 */
export const withoutAdded = (system, added, start = {}) => {
  const out = { ...(system ?? {}) }
  for (const key of added ?? []) if (key in out && key in start && sameData(out[key], start[key])) delete out[key]
  return out
}

/** No defaults known: every value counts (pure callers, tests). */
export const noDefaults = () => undefined

/**
 * What a build would do to the document it built before (null: none), by its
 * flags.pumpkin-coach.rulebook:
 *   new      no document
 *   replace  built from the book and unchanged since (`sealed(doc)`), or a build cut off
 *   keep     made by hand, or changed since it was built
 * `sealed` is asked only of a document that carries a digest.
 */
export const buildStatus = (doc, sealed) => {
  if (!doc) return 'new'
  const flag = doc.getFlag(FLAG_SCOPE, 'rulebook')
  // Built from the book but never sealed with its digest: a Build that was cut off, so built again.
  if (!flag?.hash) return flag?.built ? 'replace' : 'keep'
  return sealed(doc) ? 'replace' : 'keep'
}

/**
 * Whether a built document's digest (flags.pumpkin-coach.rulebook.hash) still matches its stored
 * data (`toObject`) by any of `digests`, each a function of that data: the current form first, then
 * any older form whose seals still count. No digest, no match.
 */
export const sealedBy = (doc, ...digests) => {
  const hash = doc.getFlag(FLAG_SCOPE, 'rulebook')?.hash
  if (!hash) return false
  const source = doc.toObject()
  return digests.some(d => d(source) === hash)
}
