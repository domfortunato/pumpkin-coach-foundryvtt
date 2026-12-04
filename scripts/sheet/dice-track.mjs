/**
 * Spent dice, kept track of (the maintainer's ask, 2026-12-02; the `track-dice` setting): which of a
 * Princess's dice boxes a roll ticks, what a Rest gives back, and the meal eaten when she rests or picnics.
 * Pure: the boxes are the stored ticks, the items plain objects or documents. The rules are the core
 * book's (Gift Dice showing 4 to 6 are used up until a Rest; a spent Heart Die is gone until a Rest;
 * a Rest gives back every spent die; a Rest and a Picnic each eat a meal), and under the GM's free
 * Heart Dice option a Rest gives Heart Dice back only up to her level (the maintainer's ruling).
 */
import { itemKind, usesOf } from '../chargen/order.mjs'

/** The numbered boxes, before the extra one. */
const NUMBERED = 4

/**
 * The boxes she has, in the order they are spent: the numbered ones up to her level, then the extra
 * one when she has it (system-fields.mjs hasExtra: her Gift, or a grant); under the GM's free option
 * (`available`, the count her player set), the first that many of all five. The sheet dims the rest
 * (print-layout.mjs diceBoxes), and the roll's default count, the dashboard and the ticks read this.
 * @param {string[]} keys  the box keys in order, the numbered ones first
 * @param {number} level
 * @param {number} [available]
 * @param {boolean} [extra]  whether she has the extra die
 */
export const usableKeys = (keys, level, available, extra = false) => {
  if (available !== undefined) return keys.slice(0, Math.max(1, Math.min(keys.length, Math.round(Number(available) || 1))))
  const numbered = keys.slice(0, NUMBERED).slice(0, Math.max(1, Math.min(NUMBERED, Math.round(Number(level) || 1))))
  return extra ? [...numbered, ...keys.slice(NUMBERED)] : numbered
}

/** How many of `keys` are not ticked. */
export const unspentOf = (boxes, keys) => keys.filter(k => !boxes?.[k]).length

/**
 * Tick `n` unticked boxes of `keys`, from the end of the row (the maintainer's ask, 2026-12-02: spent
 * dice come off the end of the row, not the front), so the dice she has left stay together at its
 * start: the patch (box key to true), how many it ticked, and how many it could not (she rolled more
 * than she had left). A Rest gives dice back from the start (restPatch), keeping the same shape.
 */
export const spendPatch = (boxes, keys, n) => {
  const want = Math.max(0, Math.round(Number(n) || 0))
  const free = keys.filter(k => !boxes?.[k])
  const ticked = want > 0 ? free.slice(-want) : []
  return { patch: Object.fromEntries(ticked.map(k => [k, true])), spent: ticked.length, short: want - ticked.length }
}

/**
 * How many Gift Dice a roll uses up: the faces showing 4, 5 or 6 (the core book's rule), or 3 to 6
 * while she is sapped (core page 54: only a 1 or a 2 comes back).
 */
export const giftSpent = (faces, { sapped = false } = {}) => (faces ?? []).filter(f => Number(f) >= (sapped ? 3 : 4)).length

/**
 * Whether doubles bring a Mishap that saps her: `saps` is the table's `{ face, now }` (rulebook/
 * catalogue.mjs Magic Mishaps, rulebook/gifts.mjs), `doubled` the doubled faces; `now`, the roll
 * that brings it is sapped too.
 */
export const sapsFrom = (saps, doubled) => {
  const sapped = Boolean(saps) && (doubled ?? []).map(Number).includes(Number(saps.face))
  return { sapped, now: sapped && Boolean(saps.now) }
}

/**
 * What a Rest gives back of one row of dice: the patch (box key to false) and how many came back.
 * Every spent box, unless `available` is given (the GM's free Heart Dice option): then boxes within
 * the first `available` come back in order until she has her level's worth unspent, never more than
 * the count, and a Rest never takes a die away.
 * @param {Record<string, boolean>} boxes
 * @param {string[]} keys  all the row's box keys
 * @param {{ level?: number, available?: number }} [options]
 */
export const restPatch = (boxes, keys, { level, available } = {}) => {
  if (available === undefined) {
    const back = keys.filter(k => boxes?.[k])
    return { patch: Object.fromEntries(back.map(k => [k, false])), back: back.length, toLevel: false }
  }
  const held = usableKeys(keys, level, available)
  const target = Math.min(held.length, Math.max(1, Math.round(Number(level) || 1)))
  const missing = Math.max(0, target - unspentOf(boxes, held))
  const back = held.filter(k => boxes?.[k]).slice(0, missing)
  return { patch: Object.fromEntries(back.map(k => [k, false])), back: back.length, toLevel: true }
}

/**
 * Her Heart Dice set for a session under the GM's free option: every spent box within the count comes
 * back (the patch, box key to false). The maintainer's ruling, 2026-12-03: setting the count at the
 * start of a session, even to the same number, gives her that many dice.
 */
export const sessionFill = (boxes, keys, level, count) =>
  Object.fromEntries(usableKeys(keys, level, count).filter(k => boxes?.[k]).map(k => [k, false]))

/**
 * The meal eaten when she rests or picnics: her first food with any left, and the patch that eats one, a use
 * of a food with uses, else one of its quantity (the item is never deleted); null when she has none.
 * @param {Iterable<object>} items  her things, in her list's order
 */
export const mealOf = items => {
  for (const item of items ?? []) {
    if (itemKind(item) !== 'food') continue
    const uses = usesOf(item)
    if (uses) {
      if (uses.value > 0) return { item, patch: { 'flags.pumpkin-coach.uses': { value: uses.value - 1, max: uses.max } } }
      continue
    }
    const quantity = Math.round(Number(item?.system?.quantity) || 0)
    if (quantity > 0) return { item, patch: { 'system.quantity': quantity - 1 } }
  }
  return null
}

/** Heart Points after healing `amount`: never past her maximum when she has one. */
export const healed = (hp, max, amount) => {
  const now = Math.max(0, Number(hp) || 0)
  const top = Number(max) || 0
  const next = now + Math.max(0, Number(amount) || 0)
  return top > 0 ? Math.max(now, Math.min(top, next)) : next
}
