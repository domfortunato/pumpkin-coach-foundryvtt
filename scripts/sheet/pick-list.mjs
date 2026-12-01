/**
 * The rows of a table as a picker offers them (sheet/pick-dialog.mjs): pure, tested in Node. A row
 * is { name, description, range } as the generator's services give it (chargen/princess.mjs).
 */
import { offersOf } from '../chargen/rules.mjs'

/** The id of the picker's first entry, which leaves the choice to the dice. */
export const RANDOM = 'random'

/**
 * The entries of a picker: the dice first, then each row of the table, an "X or Y" row as two
 * entries, one per offer. An entry's id names the row's number and, for an offer, its index.
 * @returns {{id: string, random?: boolean, n?: number, offer?: number, label?: string, hint?: string}[]}
 */
export const pickEntries = rows => [{ id: RANDOM, random: true }, ...(rows ?? []).flatMap(row => {
  const n = row.range?.[0]
  const offers = offersOf(row.name)
  if (offers.length < 2) return [{ id: String(n), n, label: row.name, hint: row.description ?? '' }]
  return offers.map((label, offer) => ({ id: `${n}:${offer}`, n, offer, label, hint: '' }))
})]

/** A picked entry's id as a field's roll options ({ value, offer? }), or null for the dice or nothing. */
export const parseChoice = id => {
  const m = /^(\d+)(?::(\d+))?$/.exec(String(id ?? ''))
  if (!m) return null
  return m[2] == null ? { value: Number(m[1]) } : { value: Number(m[1]), offer: Number(m[2]) }
}

/** Whether an entry stays in view under a filter: the dice always, a row when its text has the words. */
export const matches = (entry, filter) => {
  const text = String(filter ?? '').trim().toLowerCase()
  if (!text || entry.random) return true
  return `${entry.label ?? ''} ${entry.hint ?? ''}`.toLowerCase().includes(text)
}
