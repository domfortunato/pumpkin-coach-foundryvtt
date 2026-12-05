/**
 * Roll a Princess the rulebook's way, step by step, from services the caller supplies, so the same
 * procedure runs on Foundry's dice and the GM's world tables (rulebook/world-rows.mjs) and on fakes
 * in tests:
 *
 *   roll(formula)            -> { total, dice }   Foundry's dice
 *   draw(table, { value })   -> row | null        one row of the GM's table of that name, rolled on
 *                                                 the table's formula, or the row at `value`; null
 *                                                 when the table is missing or empty
 *   rows(table)              -> row[] | null      every row, for the kit, which is a list not a roll
 *   random(n)                -> 0 .. n-1          the pick between a row's two offers
 *
 * A row is { name, description, range, total }, its texts plain.
 *
 * The steps are the fields of fields.mjs, in the book's order; each rolls itself into the record.
 * The record says what the Princess has; the steps say how each thing was rolled, in order, for the
 * chat card; the notes say what was skipped because its table is not built or a row could not be
 * read. Nothing is invented for a missing table (docs/design.md, Design decisions).
 */
import { FIELDS, ORDER, blankRecord, context } from './fields.mjs'

/** What the generator's options mean to one field: a typed name skips the name roll, a Gift number takes that row. */
const fieldOptions = (key, { name, gift } = {}) => {
  if (key === 'first') return { typed: name }
  if (key === 'gift') return { value: gift }
  return {}
}

/**
 * @param {object} services   roll, draw, rows, random (above)
 * @param {object} [options]  name: typed, so the name tables are skipped; gift: the Gifts table's
 *                            number to take instead of rolling; honorific and pronouns: kept in the
 *                            record for the actor's name and sheet
 * @returns {Promise<{record: object, steps: object[]}>}
 */
export const rollPrincess = async (services, options = {}) => {
  const record = blankRecord({ honorific: options.honorific ?? '', pronouns: options.pronouns ?? '' })
  const ctx = context(services, record)
  for (const key of ORDER) await FIELDS[key].roll(ctx, fieldOptions(key, options))
  return { record, steps: ctx.steps }
}
