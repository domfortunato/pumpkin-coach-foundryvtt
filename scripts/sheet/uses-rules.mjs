/**
 * A consumable's uses, as pure functions tested in Node (docs/design.md, Consumables have uses;
 * docs/design.md, The count dialog): the uses a thing's name gives it, the uses it has, whether it
 * may have any, and the update the sheet's count dialog makes. Item data or Item documents alike.
 * What a thing is comes from chargen/order.mjs (itemKind), which reads the stored uses too: a thing
 * of uses is no weapon for its die alone.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { FOOD_RE, USES_PATH, itemKind } from '../chargen/order.mjs'

/**
 * A consumable's uses when nothing is stored on it (the user's ask, 2026-12-01, after Air Bladder's
 * uses on its torch, rations, candle and oil can): a count leading its name ("12 tapers"), else the
 * book's bundle for one inventory space (torches four, candles eight, flasks of lamp oil four, meals
 * six). A light with no fuel of its own (a lamp) has none, as Air Bladder's lantern has none.
 */
const BUNDLES = [{ re: /\btorch(es)?\b/i, n: 4 }, { re: /\bcandles?\b/i, n: 8 }, { re: /\boil\b/i, n: 4 }, { re: FOOD_RE, n: 6 }]
export const usesFor = name => {
  const text = String(name ?? '')
  const bundle = BUNDLES.find(b => b.re.test(text))
  if (!bundle) return 0
  const lead = text.match(/^\s*(\d{1,2})\s/)
  return lead ? Math.max(1, Number(lead[1])) : bundle.n
}

/**
 * A thing's uses, { value, max }, or null when it is no consumable: the uses stored on it
 * (`flags.pumpkin-coach.uses`), else all of `usesFor` its name. A consumable has uses in place of a
 * quantity (the user: "uses no quantities for consumable things"). Never a weapon, armor or coins.
 */
export const usesOf = item => {
  const flags = item?.flags?.[FLAG_SCOPE] ?? {}
  const kind = itemKind(item)
  if (kind !== 'light' && kind !== 'food' && kind !== 'other') return null
  const stored = flags.uses
  // Turned off in the sheet's count dialog: a thing whose name reads as a light or food, counted by quantity.
  if (stored?.off) return null
  const storedMax = Math.round(Number(stored?.max) || 0)
  if (storedMax > 0) return { value: Math.max(0, Math.min(storedMax, Math.round(Number(stored.value) || 0))), max: storedMax }
  const max = usesFor(item?.name)
  return max ? { value: max, max } : null
}

/** Whether a thing may have uses (the sheet's count dialog): a light, a food or anything else, never a weapon, armor or coins. */
export const canHaveUses = item => ['light', 'food', 'other'].includes(itemKind(item)) && !((Number(item?.system?.goodie?.dice) || 0) > 0)

/** The most uses a thing may have, and the most of a thing she may carry, as the count dialog takes them. */
export const USES_MAX = 99
export const QUANTITY_MAX = 9999

const whole = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)))

/**
 * The update the sheet's count dialog makes (the user's ask, 2026-12-01: set a consumable's most
 * uses, and give uses to any thing, as the book bundles arrows with torches and food): with uses, its
 * uses left and most uses (left never above most); without, its quantity, and uses turned off when
 * it had any, stored or read from its name. Keys are dotted paths, for Document#update.
 */
export const countPatch = (item, { hasUses, value, max, quantity }) => {
  if (hasUses && canHaveUses(item)) {
    const most = whole(max, 1, USES_MAX)
    return { [USES_PATH]: { value: whole(value, 0, most), max: most, off: false } }
  }
  const patch = { 'system.quantity': whole(quantity, 0, QUANTITY_MAX) }
  if (item?.flags?.[FLAG_SCOPE]?.uses || usesFor(item?.name)) patch[USES_PATH] = { off: true }
  return patch
}
