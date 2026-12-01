/* global game */
/**
 * What the sheet shows for a Princess's Gift, read from the Game Master's tables (rulebook/
 * world-tables.mjs) and never from the system itself (CLAUDE.md, Design decisions):
 * the Gift's name and introduction from the Gifts table, its items and talents from the two shared
 * tables, and its Innate Abilities, Special Abilities and Mishaps from its own three tables, found
 * by flags. A table that is not built shows as not built, never as invented text.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { GIFT_FAMILIES, TABLES, giftKeyFor, giftTalents } from '../chargen/rules.mjs'
import { plainText } from '../chargen/create.mjs'
import { worldTable } from '../rulebook/world-tables.mjs'
import { levelOf } from '../system-fields.mjs'
import { fillTokens, giftTablesFor, introOf } from './gift-lookup.mjs'

const flagsOf = t => t.flags?.[FLAG_SCOPE] ?? {}
const isReal = r => Boolean(r.name?.trim() || plainText(r.description))
const realRows = table => (table ? [...table.results].filter(isReal).sort((a, b) => a.range[0] - b.range[0]) : [])
const textOf = r => r.name?.trim() || plainText(r.description)
/** A row of a per-Gift table as the sheet shows it: its number, its name and its text. */
const rowView = r => ({ n: r.range[0], name: r.name?.trim() ?? '', text: plainText(r.description) })

/** The Gifts table's rows: [{ n, name, intro, key }], `key` the system's key for the name or null. */
export const giftRows = () => realRows(worldTable(TABLES.gift)).map(r => {
  const name = textOf(r)
  return { n: r.range[0], name, intro: r.name?.trim() ? introOf(plainText(r.description), name) : '', key: giftKeyFor(name) }
})

/** The Gifts row for a Princess: by her system key, else by the number her creation card recorded. */
export const giftRowFor = (rows, { key = null, n = null } = {}) =>
  (key ? rows.find(r => r.key === key) : null) ?? (n != null ? rows.find(r => r.n === n) : null) ?? null

/** The row of a shared table (Gift Items, Gift Talents) for Gift number `n`, as text. */
const sharedRow = (name, n) => {
  if (n == null) return ''
  const row = realRows(worldTable(name)).find(r => r.range[0] <= n && n <= r.range[1])
  return row ? textOf(row) : ''
}

/** The Gift a Princess has: her system key, and the Gifts row number her creation recorded. */
export const giftOf = actor => ({
  key: actor.system.giftChoice?.value || null,
  n: actor.getFlag(FLAG_SCOPE, 'chargen')?.gift?.n ?? null
})

/** The Gift's three own tables, by family, as { table, ...flags }. */
export const giftTables = ({ key, n }) => giftTablesFor((game.tables ?? []).map(t => ({ ...flagsOf(t), table: t })), { key, n })

/**
 * Everything the Gifts page shows, or null when the Princess has no Gift yet.
 * @returns {{key, n, name, intro, items, talents, innate, special, mishaps, built, missing}|null}
 */
export const giftView = actor => {
  const { key, n: recorded } = giftOf(actor)
  if (!key && recorded == null) return null
  const rows = giftRows()
  const row = giftRowFor(rows, { key, n: recorded })
  const n = row?.n ?? recorded
  const tables = giftTables({ key, n })
  const family = f => realRows(tables[GIFT_FAMILIES[f]]?.table).map(rowView)
  const level = levelOf(actor.system)
  const missing = Object.values(GIFT_FAMILIES).filter(f => !tables[f])
  const special = family('special').map(s => ({ ...s, level: s.n, unlocked: s.n <= level }))
  return {
    key,
    n,
    name: row?.name ?? null,
    intro: row?.intro ?? '',
    items: sharedRow(TABLES.giftItems, n),
    talents: giftTalents(sharedRow(TABLES.giftTalents, n)),
    innate: family('innate'),
    special,
    /** The Special Abilities above the Princess's level, which the sheet folds away (the print page shows all four). */
    specialLocked: special.filter(s => !s.unlocked),
    mishaps: family('mishaps'),
    built: Boolean(row) || missing.length < Object.keys(GIFT_FAMILIES).length,
    missing
  }
}

/**
 * The Mishap for a doubled face of the Gift Dice, its placeholders filled in, or null when the
 * Gift's Mishaps table is not built or has no such row.
 */
export const mishapFor = (actor, face, { sum, dice }) => {
  const gift = giftOf(actor)
  if (!gift.key && gift.n == null) return null
  const n = giftRowFor(giftRows(), gift)?.n ?? gift.n
  const table = giftTables({ key: gift.key, n })[GIFT_FAMILIES.mishaps]?.table
  const row = realRows(table).find(r => r.range[0] <= face && face <= r.range[1])
  if (!row) return null
  const view = rowView(row)
  return { ...view, text: fillTokens(view.text, { sum, dice }) }
}
