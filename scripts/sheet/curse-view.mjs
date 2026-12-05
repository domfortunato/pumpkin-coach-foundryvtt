/**
 * A character's curses (the user's ask, 2026-12-03), from the GM's own "Curses" table: the core
 * book's d12 of them, read by the import like every table (catalogue.mjs, kind 'colon': each row's
 * name, then its text). A character keeps only row numbers (`system.curses`, each a row's first
 * number); every word shown is the GM's table's, so nothing of the book is in the system. Unbuilt,
 * a ticked curse still shows as its number, so it can be unticked. Pure.
 */

/** The world table's name, as the import builds it. */
export const CURSE_TABLE = 'Curses'

/** The row numbers a stored set holds: whole numbers of one at least, each once, in order. */
export const tickedRows = stored => [...new Set([...(stored ?? [])].map(Number).filter(n => Number.isInteger(n) && n >= 1))].sort((a, b) => a - b)

/** A row's text in sentences: a stop, then a space and a capital, ends one (a dash or a semicolon does not). */
export const sentences = text => String(text ?? '').trim().split(/(?<=[.!?])\s+(?=["“‘(]?[A-Z])/).map(s => s.trim()).filter(Boolean)

/**
 * What a curse does to her, for its tooltip (the user's ask, 2026-12-03: not its cause, not its
 * cure). `mark` is the catalogue's reading of the book's row ({ of, keep }, the Curses spec's
 * `effects`): while the row still has `of` sentences, the kept ones. Any other row (edited by the
 * GM, another printing) keeps every sentence but those opening with the word Cure.
 */
export const curseEffect = (text, mark) => {
  const all = sentences(text)
  if (mark && all.length === mark.of) return mark.keep.map(n => all[n - 1]).filter(Boolean).join(' ')
  return all.filter(s => !/^cure\b/i.test(s)).join(' ')
}

/**
 * The fold's ticks: one per row of the GM's table (rulebook/world-rows.mjs worldServices().rows:
 * { name, description, range }), then one per ticked number the table no longer has, named by
 * `unnamed(n)`, all in row order. Each is { row, name, text, tip, checked }: the row's whole text,
 * shown under its tick, and what the curse does (`curseEffect`, by `effects[row]`), its tooltip.
 */
export const curseList = (rows, stored, unnamed = n => String(n), effects = {}) => {
  const ticked = new Set(tickedRows(stored))
  const list = []
  const seen = new Set()
  for (const r of rows ?? []) {
    const row = Number(r?.range?.[0])
    if (!Number.isInteger(row) || row < 1 || seen.has(row)) continue
    seen.add(row)
    const text = String(r.description ?? '').trim()
    list.push({ row, name: String(r.name ?? '').trim() || unnamed(row), text, tip: curseEffect(text, effects?.[row]), checked: ticked.has(row) })
  }
  for (const row of ticked) if (!seen.has(row)) list.push({ row, name: unnamed(row), text: '', tip: '', checked: true })
  // In the table's order by number: a world table keeps its results in the order they were made.
  return list.sort((a, b) => a.row - b.row)
}

/** The names of the ticked curses, in the fold's order. */
export const curseNames = list => (list ?? []).filter(c => c.checked).map(c => c.name)

/** The stored set with one row ticked or unticked, as an array to write. */
export const withCurse = (stored, row, on) => {
  const rows = new Set(tickedRows(stored))
  if (on) rows.add(row)
  else rows.delete(row)
  return tickedRows(rows)
}
