/**
 * The order of a Princess's things, as Air Bladder orders a character's (the user's ask,
 * 2026-11-30, "Air Bladder's way exactly", its lights and rations included the same day; Air
 * Bladder's module/gear.js GRANT_BANDS, grantBand, orderGrantedItems): creation writes it, weapons
 * first, then armor and shields, then everything else in the order it was made, then the lights
 * (each fuel straight under the light it feeds), then the food; a thing added later goes to the
 * bottom (documents.mjs, PumpkinItem, by appendSorts); a drag on the sheet moves anything anywhere,
 * and only a step rolled again in creation mode bands her things once more. The same test names the
 * icon each row of the sheet shows (itemKind). Pure: item data or Item documents alike. A
 * consumable's uses are in sheet/uses-rules.mjs.
 *
 * The light and food tests are plain English words read from a thing's name (the books are in
 * English), never a list of the book's own things; the source and the die come first, so a weapon
 * called a torch is still a weapon.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { SHIELD_RE, rollFormula } from '../system-fields.mjs'

/** A consumable's uses, { value, max, off }: the dotted path of the system's flag, for Document#update. */
export const USES_PATH = `flags.${FLAG_SCOPE}.uses`

/** Foundry's spacing between sort values (CONST.SORT_INTEGER_DENSITY), so a first drag has room. */
export const SORT_DENSITY = 100000

export const BANDS = { weapon: 0, armor: 1, other: 2, light: 3, food: 4 }

/** A light: Air Bladder's words. */
export const LIGHT_RE = /\b(torch(es)?|lanterns?|lamps?|candles?)\b/i
/** Food: Air Bladder's rations, and the other plain words for food. */
export const FOOD_RE = /\b(rations?|food|meals?|provisions?|snacks?)\b/i
/** A fuel, and the word for the light it feeds (Air Bladder's LIGHT_FUEL: the oil under the lantern). */
const FUEL = [{ re: /\boil\b/i, feeds: /\b(lanterns?|lamps?)\b/i }]

const fuelOf = name => FUEL.find(f => f.re.test(name)) ?? null

/**
 * What a thing is, for its band and its icon: `weapon` (the generator's weapon step, or anything
 * with a damage die: a weapon bought or given keeps its die; not a thing that has uses, whose die
 * is what it does when used, a potion's healing), `armor` (the armor step's armor and
 * shields, or anything giving Armor: a bought one), `coins`, `light` (a light or its fuel), `food`, or `other`.
 * Magic (sheet/magic-rules.mjs): a `spell` item is a `scroll` or a `spell`; a thing is a `grimoire`, or
 * `magic` with Gift Dice of its own, pages or an extra Gift Die to give; an enchanted weapon stays a
 * weapon and magic armor armor. The magic kinds band with the other things.
 */
export const itemKind = item => {
  if (item?.type === 'spell') return item.system?.scroll ? 'scroll' : 'spell'
  const flags = item?.flags?.[FLAG_SCOPE] ?? {}
  // A thing of uses (a potion that heals by its die) is no weapon for its die alone.
  const used = Number(flags.uses?.max) > 0 && !flags.uses?.off
  if (flags.source === 'weapon' || (rollFormula(item?.system?.roll) && !used)) return 'weapon'
  if (flags.source === 'armor' || (Number(item?.system?.armor) || 0) > 0) return 'armor'
  if (item?.system?.grimoire) return 'grimoire'
  // A thing named as a shield, with no damage die, is armor whatever its Armor (a Gift's shield came
  // with none, so it had no hand to equip it: the maintainer's report, 2026-12-04).
  if (item?.type !== 'feature' && SHIELD_RE.test(String(item?.name ?? '')) && !(Number(item?.system?.magic?.dice) > 0) && !(item?.system?.spells?.length)) return 'armor'
  if ((Number(item?.system?.magic?.dice) || 0) > 0 || item?.system?.giftDie || (item?.system?.spells?.length ?? 0) > 0) return 'magic'
  if (flags.coins) return 'coins'
  const name = String(item?.name ?? '')
  if (FOOD_RE.test(name)) return 'food'
  if (LIGHT_RE.test(name) || fuelOf(name)) return 'light'
  return 'other'
}

/** A thing's band; the coins sit with everything else. */
export const orderBand = item => BANDS[itemKind(item)] ?? BANDS.other

/**
 * The things in their bands, each band in the order given, each with its `sort` written; in the
 * lights, each fuel goes straight under the first light it feeds, and a fuel with no light keeps its
 * place, last in the band.
 */
export const orderItems = (items, density = SORT_DENSITY) => {
  const bands = Object.values(BANDS).map(() => [])
  for (const item of items) bands[orderBand(item)].push(item)
  const lights = bands[BANDS.light]
  const sources = lights.filter(i => !fuelOf(String(i.name ?? '')))
  const fuels = lights.filter(i => fuelOf(String(i.name ?? '')))
  const placed = new Set()
  const paired = []
  for (const source of sources) {
    paired.push(source)
    for (const fuel of fuels) {
      if (placed.has(fuel) || !fuelOf(String(fuel.name)).feeds.test(String(source.name ?? ''))) continue
      paired.push(fuel)
      placed.add(fuel)
    }
  }
  bands[BANDS.light] = [...paired, ...fuels.filter(f => !placed.has(f))]
  return bands.flat().map((item, i) => ({ item, sort: (i + 1) * density }))
}

/**
 * Things added to a Princess at the bottom of her list, as Air Bladder's land (its module/item/item.js
 * #appendSort; documents.mjs, PumpkinItem's _preCreateOperation, calls this for a whole batch):
 * counting on by `density` from the highest sort among `existing` (0 when there is none, and never
 * below 0), each `pending` thing with no sort of its own takes the next value, in the batch's order.
 * A sort of 0 is none (the field's default, and what a given or bought thing lands with); one of its
 * own is kept and counts nothing. `existing` is any iterable, an actor's items collection included.
 * @returns {{ item: object, sort: number }[]} the pending things that need a sort, each with its
 *   new one, in orderItems' shape
 */
export const appendSorts = (existing, pending, density = SORT_DENSITY) => {
  let next = 0
  for (const item of existing ?? []) next = Math.max(next, item?.sort ?? 0)
  const out = []
  for (const item of pending ?? []) {
    if (item?.sort) continue
    next += density
    out.push({ item, sort: next })
  }
  return out
}

/** The lists' order: the stored sort, then the name in the reader's language. */
export const bySortThenName = (lang = 'en') => (a, b) =>
  (a.sort ?? 0) - (b.sort ?? 0) || String(a.name ?? '').localeCompare(String(b.name ?? ''), lang)
