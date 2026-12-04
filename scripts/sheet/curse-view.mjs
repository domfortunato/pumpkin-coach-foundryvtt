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

/**
 * The fold's ticks: one per row of the GM's table (create.mjs worldServices().rows:
 * { name, description, range }), then one per ticked number the table no longer has, named by
 * `unnamed(n)`, all in row order. Each is { row, name, tip, checked }.
 */
export const curseList = (rows, stored, unnamed = n => String(n)) => {
  const ticked = new Set(tickedRows(stored))
  const list = []
  const seen = new Set()
  for (const r of rows ?? []) {
    const row = Number(r?.range?.[0])
    if (!Number.isInteger(row) || row < 1 || seen.has(row)) continue
    seen.add(row)
    list.push({ row, name: String(r.name ?? '').trim() || unnamed(row), tip: String(r.description ?? '').trim(), checked: ticked.has(row) })
  }
  for (const row of ticked) if (!seen.has(row)) list.push({ row, name: unnamed(row), tip: '', checked: true })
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
