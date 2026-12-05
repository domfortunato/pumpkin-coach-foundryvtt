/**
 * What Heart Points are, from the GM's own "Heart Points" table (the rulebook's passage under its
 * heading, read by the import as one block; catalogue.mjs, kind 'blocks'), shown as the Heart Points
 * bar's tooltip (the user's ask, 2026-12-02), as the Virtues and the Ailments show theirs. Nothing of
 * the book is in the system: unbuilt, the bar keeps the system's own tip. Pure.
 */

/** The world table's name, as the import builds it. */
export const HP_TABLE = 'Heart Points'

/** The printed page number a block of a whole page ends with. */
const PAGE_NUMBER = /\s+\d{1,3}\s*$/

/** The table's rows (rulebook/world-rows.mjs worldServices().rows: { name, description }) as one line of text; '' when unbuilt. */
export const hpTip = rows => {
  const row = (rows ?? [])[0]
  if (!row) return ''
  return [row.name, row.description].filter(Boolean).join(' ').replace(/\s+/g, ' ').replace(PAGE_NUMBER, '').trim()
}
