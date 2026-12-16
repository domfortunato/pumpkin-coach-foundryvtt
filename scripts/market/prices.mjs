/**
 * What things cost in the marketplace: pure, tested in Node. The book prices gear in six tiers
 * (the amounts are a rule, so they are code; what sells at each is the book's text, read from the
 * GM's own copy as the "Gear Prices" table and shown as a legend). The system's own reading of the
 * tiers gives every stock item a default price by what it is; the GM's price for an item, kept by
 * the item's name, wins over it (docs/design.md, Design decisions).
 */

/** The book's price tiers, in silver pieces. */
export const TIERS = [1, 5, 10, 20, 50, 100]

/** The catalogue's name for the book's price tiers, which the shop shows as its legend. */
export const PRICES_TABLE = 'Gear Prices'

/** A price is whole silver pieces, never below nothing. */
export const wholePrice = n => Math.max(0, Math.ceil(Number(n) || 0))

/**
 * An item's name as the key its price is kept by: lower case, letters and digits, dashes between. Letters of
 * any alphabet (Foundry review #13: names in another than Latin all gave the empty key, so one price set was
 * every such thing's), the accents of Latin ones taken off, other scripts' marks kept, since they are part
 * of the letter.
 */
export const slugOf = name => String(name ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/g, '')

/**
 * The system's reading of the tiers, by what the item is: a weapon by its damage die (a d4 or less
 * at 5, a d6 at 10, anything bigger at 20), armor by its class (light 20, heavy 50, a shield 20), the
 * kit's things at 1, a Gift's own items at 10, and everything else, the purse's things and a Market
 * table's rows that name no price, at 5.
 */
export const defaultPrice = ({ aisle, damage = null, armor = null } = {}) => {
  if (aisle === 'weapons') {
    const faces = Number(String(damage ?? '').replace(/^d/i, '')) || 0
    return faces <= 4 ? 5 : faces <= 6 ? 10 : 20
  }
  if (aisle === 'armor') return armor === 'heavy' ? 50 : 20
  if (aisle === 'kit') return 1
  if (aisle === 'gift') return 10
  return 5
}

/** An item's price: the GM's by its name, else the one it came with, else the system's default. */
export const priceOf = (item, overrides = {}) => {
  const own = overrides?.[slugOf(item.name)]
  if (own != null && own !== '') return wholePrice(own)
  if (item.price != null) return wholePrice(item.price)
  return defaultPrice(item)
}

/**
 * A price named in a Market table row's text, taken out of it: "Kettle (1) 10sp" ->
 * { text: "Kettle (1)", price: 10 }; a row that names none keeps its text and has a null price.
 */
export const priceInText = text => {
  const raw = String(text ?? '')
  const m = raw.match(/\s*\b(\d+)\s*(?:sp|silver(?:\s+pieces?)?)\b\.?/i)
  if (!m) return { text: raw.trim(), price: null }
  return { text: raw.replace(m[0], ' ').replace(/\s+/g, ' ').trim(), price: wholePrice(m[1]) }
}

/**
 * A price in an item's own cost field (a linked Market item's): the whole number it opens with
 * ("2.5" reads 2), else the number before "sp" in it; null when it names none.
 */
export const priceInCost = raw => {
  const s = String(raw ?? '').trim()
  if (!s) return null
  const lead = s.match(/^(\d+)/)
  return lead ? wholePrice(lead[1]) : priceInText(s).price
}

/**
 * The legend from the GM's Gear Prices rows ({ name: "5sp", description }): [{ amount, text }],
 * lowest first; a row whose name opens with no number is left out.
 */
export const tierLegend = rows => (rows ?? [])
  .map(r => ({ amount: Number(String(r.name ?? '').match(/^\s*(\d+)/)?.[1]), text: String(r.description ?? '').trim() }))
  .filter(t => Number.isFinite(t.amount))
  .sort((a, b) => a.amount - b.amount)
