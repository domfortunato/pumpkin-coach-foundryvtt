/**
 * The marketplace's stock, out of the GM's tables: pure, tested in Node. The aisles are the book's
 * own lists (the starting kit, the purse's three columns, the weapons, the armor, each Gift's own
 * items) plus any "Market: <aisle>" table the GM makes, read with the same readings the generator
 * uses (chargen/rules.mjs), so an item bought is the item a Princess would have rolled. Every word
 * comes from the GM's tables at run time (CLAUDE.md, Content policy).
 */
import { weaponParts } from '../rulebook/row-shapes.mjs'
import { armorParts, armorText, giftItems, itemFromText, kitLine, shieldName } from '../chargen/rules.mjs'
import { priceInText, priceOf } from './prices.mjs'
import { ARMOR_VALUES } from '../system-fields.mjs'

/** The book's aisles, in the shop's order; a Gift's items come after, one aisle per Gift; Market tables last. */
export const AISLES = ['kit', 'purse', 'weapons', 'armor']

/** The name a GM's own aisle table starts with: "Market: Potions". */
export const MARKET_PREFIX = 'Market:'

/** A Market table's aisle name, its prefix left off: "Market: Potions" -> "Potions"; the whole name when nothing follows. */
export const marketLabel = name => String(name ?? '').slice(MARKET_PREFIX.length).trim() || name

const item = (aisle, index, fields) => ({ key: `${aisle}:${index}`, aisle, quantity: 1, slots: 0, description: '', damage: null, armor: null, price: null, ...fields })
const unique = items => {
  const seen = new Set()
  return items.filter(i => {
    const k = i.name.toLowerCase()
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

/** The kit's lines as stock, less the dice line, which is the coins themselves. */
export const kitStock = rows => (rows ?? []).map(r => kitLine(r.name)).filter(l => !l.formula)
  .map((l, i) => item('kit', i, { name: l.name, slots: l.slots }))

/** The purse's columns as one aisle, each entry an item by its first clause. */
export const purseStock = columns => (columns ?? []).flat().map((r, i) => item('purse', i, itemFromText(r.name)))

/** The weapons, each with its slots and damage die. */
export const weaponStock = rows => (rows ?? []).map((r, i) => {
  const w = weaponParts(r.description || r.name)
  return item('weapons', i, { name: w?.name ?? r.name, description: w?.description ?? '', slots: w?.slots ?? 0, damage: w?.damage ?? null })
})

/**
 * The armor rows as pieces: each class of armor once, named as the book names it, and a shield once,
 * under the one shield name (`giftTexts`, the Gift Items rows' text: rules.mjs shieldName).
 */
export const armorStock = (rows, giftTexts = []) => unique((rows ?? []).flatMap(r => {
  const p = armorParts(r.name)
  const out = []
  if (p.armor) out.push({ kind: 'armor', name: p.word, description: String(r.description ?? '').trim() || armorText(rows, p.armor), slots: p.slots, armor: p.armor })
  if (p.shield) out.push({ kind: 'shield', name: shieldName(giftTexts, p.shieldWord), slots: p.shield, armor: 'shield' })
  return out
})).map((f, i) => item('armor', i, f))

/** Each Gift's own items as an aisle of its own: { id: 'gift-3', n: 3, label, items }. */
export const giftStock = (rows, names = []) => (rows ?? []).map(r => {
  const n = r.range?.[0]
  return { id: `gift-${n}`, n, label: names[n - 1] ?? null, items: giftItems(r.name).map((f, i) => item('gift', `${n}-${i}`, f)) }
}).filter(a => a.items.length)

/** A GM's Market table's text rows as an aisle's items, a price named in a row taken out of its text. */
export const marketRowStock = (rows, aisleId) => (rows ?? []).map((r, i) => {
  const { text, price } = priceInText(r.name)
  return item('market', `${aisleId}-${i}`, { ...itemFromText(text), price, description: r.description || itemFromText(text).description })
})

/**
 * The whole stock as aisles, each { id, label, items }, priced: the book's four aisles, then each
 * Gift's, then the GM's Market tables (each { id, label, rows } given as `market`).
 */
export const stockFromTables = ({ kit = [], purse = [], weapons = [], armor = [], giftItems: gifts = [], giftNames = [], market = [] } = {}, overrides = {}) => {
  const aisles = [
    { id: 'kit', items: kitStock(kit) },
    { id: 'purse', items: purseStock(purse) },
    { id: 'weapons', items: weaponStock(weapons) },
    { id: 'armor', items: armorStock(armor, gifts.map(r => r.name)) },
    ...giftStock(gifts, giftNames),
    ...market.map(m => ({ id: `market-${m.id}`, label: m.label, items: marketRowStock(m.rows, m.id) }))
  ]
  return aisles.filter(a => a.items.length).map(a => ({ ...a, items: a.items.map(i => ({ ...i, price: priceOf(i, overrides) })) }))
}

/**
 * The Armor a stock item gives, for its row's Armor line (docs/design.md, The Armor line): the book's
 * armor and shields by their class, a thing from the GM's own tables by its own Armor; 0 for the rest.
 */
export const stockArmor = stock => (ARMOR_VALUES[stock?.armor] ?? Number(stock?.data?.system?.armor)) || 0

/** The aisles with only the items whose name or description has the words of `query`; every aisle when it is blank. */
export const filterStock = (aisles, query) => {
  const q = String(query ?? '').trim().toLowerCase()
  if (!q) return aisles
  return aisles.map(a => ({ ...a, items: a.items.filter(i => `${i.name} ${i.description}`.toLowerCase().includes(q)) })).filter(a => a.items.length)
}

/** A stock item as the record's item shape (chargen/fields.mjs itemData takes it), bought: one, with its cost. */
export const boughtItem = (stock, { cost }) => ({
  kind: stock.kind ?? null,
  name: stock.name,
  description: stock.description ?? '',
  quantity: 1,
  slots: stock.slots ?? 0,
  damage: stock.damage ?? null,
  // A bought armor or shield carries its class, so it gives its Armor while she carries it
  // (everything carried counts as worn: EQUIP_TOGGLE in system-fields.mjs).
  armor: stock.armor ?? null,
  source: 'market',
  cost
})
