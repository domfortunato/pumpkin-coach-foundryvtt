/**
 * What each step of Trauma means, from the GM's own "Trauma" table (the rulebook's three steps, read
 * by the import as one paragraph each; catalogue.mjs, kind 'paragraphs'), shown as each Trauma box's
 * tooltip, as the Ailments show theirs. Nothing of the book is in the system: unbuilt, each box keeps
 * the system's own tip. Pure.
 */

/** The world table's name, as the import builds it. */
export const TRAUMA_TABLE = 'Trauma'

/**
 * The table's rows (rulebook/world-rows.mjs worldServices().rows: { name, description, range }) as
 * each step's text by its number (1 to 3); {} when unbuilt.
 */
export const traumaTexts = rows => {
  const out = {}
  for (const row of rows ?? []) {
    const n = Number(row.range?.[0])
    const text = [row.name, row.description].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
    if (n >= 1 && text) out[n] = text
  }
  return out
}
