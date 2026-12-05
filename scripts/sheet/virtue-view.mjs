/**
 * What each Virtue is tested for, from the GM's own "Virtue Examples" table (read from the rulebook by
 * the import; catalogue.mjs, kind 'blocks'): the text before its examples is the Virtue's tooltip,
 * the examples are listed beside the Virtue on the sheet (the user's ask, 2026-11-30). Nothing of
 * the book is in the system: unbuilt, the sheet keeps its own tip and shows no examples. Pure.
 */
import { VIRTUES } from '../system-fields.mjs'

/** The world table's name, as the import builds it. */
export const VIRTUE_TABLE = 'Virtue Examples'

/** Where a block's examples begin: the abbreviation "e.g.", in any case, with or without its stops. */
const EXAMPLES = /\be\.?\s?g\.?(?=\s|$)/i

/** A block of text as { about, examples }: the description, and the examples one sentence each. */
export const splitVirtueText = text => {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim()
  const m = t.match(EXAMPLES)
  if (!m) return { about: t, examples: [] }
  const about = t.slice(0, m.index).trim()
  const examples = t.slice(m.index + m[0].length).split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean)
  return { about, examples }
}

/**
 * The table's rows (rulebook/world-rows.mjs worldServices().rows: { name, description, range }) as
 * the Virtues' texts by the system's key, row N being the Nth Virtue in the system's order; {} when
 * unbuilt.
 */
export const virtueTexts = (rows, keys = VIRTUES) => {
  const out = {}
  for (const row of rows ?? []) {
    const key = keys[(row.range?.[0] ?? 0) - 1]
    if (!key) continue
    const text = [row.name, row.description].filter(Boolean).join(' ')
    const split = splitVirtueText(text)
    if (split.about || split.examples.length) out[key] = split
  }
  return out
}
