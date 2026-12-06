/**
 * What each Ailment does and how it ends, from the GM's own "Ailments" table (the rulebook's page on
 * them, read by the import as one block; catalogue.mjs, kind 'blocks'): the sentence that names the
 * Ailment, and the text after the last of those sentences, which says how they end. The sheet shows
 * them as each Ailment's tooltip (the user's ask, 2026-12-01), as the Virtues show theirs. Nothing of
 * the book is in the system: unbuilt, each Ailment keeps the system's own tip. Pure.
 */
import { AILMENTS } from '../system-fields.mjs'

/** The world table's name, as the import builds it. */
export const AILMENT_TABLE = 'Ailments'

/** The printed page number a block of a whole page ends with. */
const PAGE_NUMBER = /\s+\d{1,3}\s*$/

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The table's rows (rulebook/world-rows.mjs worldServices().rows: { name, description, range }) as
 * each Ailment's { effect, cure } by the system's key; {} when unbuilt or when no Ailment is named in it.
 */
export const ailmentTexts = (rows, keys = AILMENTS) => {
  const row = (rows ?? [])[0]
  if (!row) return {}
  const text = [row.name, row.description].filter(Boolean).join(' ').replace(/\s+/g, ' ').replace(PAGE_NUMBER, '').trim()
  const found = {}
  let end = -1
  for (const key of keys) {
    const m = new RegExp(`\\b${escape(key)}\\b[^.!?]*[.!?]`, 'i').exec(text)
    if (!m) continue
    found[key] = m[0].trim()
    end = Math.max(end, m.index + m[0].length)
  }
  if (end < 0) return {}
  const cure = text.slice(end).trim()
  return Object.fromEntries(Object.entries(found).map(([key, effect]) => [key, { effect, cure }]))
}

/** An Ailment's tooltip: what it does, then how it ends. */
export const ailmentTip = texts => texts ? [texts.effect, texts.cure].filter(Boolean).join(' ') : ''

/**
 * Her Ailments as a roll card keeps them for its badges (roll-cards.mjs withBadges), in the sheet's
 * order: each { key, tip }, `tip` the sentence of the GM's table that says what it does ('' while the
 * table is not built: the card words it then, in the reader's language).
 */
export const ailmentBadges = (ailments, texts = {}, keys = AILMENTS) =>
  keys.filter(key => ailments?.[key]).map(key => ({ key, tip: String(texts?.[key]?.effect ?? '') }))
