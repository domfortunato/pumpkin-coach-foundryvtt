/**
 * Spent dice, kept track of (the maintainer's ask, 2026-12-02; the `track-dice` setting): which of a
 * Princess's dice boxes a roll ticks, what a Rest gives back, and the meal eaten when she rests or picnics.
 * Pure: the boxes are the stored ticks, the items plain objects or documents. The rules are the core
 * book's (Gift Dice showing 4 to 6 are used up until a Rest; a spent Heart Die is gone until a Rest;
 * a Rest gives back every spent die; a Rest and a Picnic each eat a meal), but of the Heart Dice a Rest
 * gives back only her Level dice (the maintainer's ruling, 2026-12-04: the Bonus Die and the
 * Self-Care dice stay spent; system-fields.mjs LEVEL_HEART).
 */
import { USES_PATH, itemKind } from '../chargen/order.mjs'
import { usesOf } from './uses-rules.mjs'
import { BONUS_HEART, CARE_HEART, GIFT_DICE, LEVEL_HEART, MAX_SELF_CARE, givenGiftOf, hasBonus, hasExtra, levelOf, selfCareOf } from '../system-fields.mjs'
import { SETTINGS, SYSTEM_ID } from '../constants.mjs'

/** The numbered boxes, before the extra one. */
const NUMBERED = 4

/**
 * The boxes of a row of five she has: the numbered ones up to her level, then the extra one when she
 * has it (system-fields.mjs hasExtra). The Gift Dice's row, and the Level dice of the Heart Dice.
 * @param {string[]} keys  the box keys in order, the numbered ones first
 * @param {number} level
 * @param {boolean} [extra]  whether she has the extra die
 */
export const usableKeys = (keys, level, extra = false) => {
  const numbered = keys.slice(0, NUMBERED).slice(0, Math.max(1, Math.min(NUMBERED, Math.round(Number(level) || 1))))
  return extra ? [...numbered, ...keys.slice(NUMBERED, NUMBERED + 1)] : numbered
}

/**
 * The Gift Dice boxes of anyone (giftKeys, from the actor), in box order. A Princess's by her level
 * (usableKeys). Anyone else's by the number the Game Master gave them (the maintainer's ruling,
 * 2026-12-04: "GM should be able to just assign gift dice to a character"; docs/design.md, Magic for
 * anyone who is no Princess): never by level, and none at 0. Each has the extra box while they have
 * it (system-fields.mjs hasExtra: a grant on her sheet or the GM's on theirs, or Robes & Hats worn
 * with no body armor, worked out by the model's prepareDerivedData), so `system` must be the prepared
 * data, never `_source`.
 * @param {string} type    the actor's type
 * @param {object} system  its prepared system data
 */
export const giftKeysOf = (type, system) => {
  const extra = hasExtra(system, 'gift')
  if (type === 'character') return usableKeys(GIFT_DICE, levelOf(system), extra)
  const given = GIFT_DICE.slice(0, givenGiftOf(system))
  return extra ? [...given, GIFT_DICE[NUMBERED]] : given
}

/** Her Gift Dice by her level, anyone else's as the GM gave them (giftKeysOf). */
export const giftKeys = actor => giftKeysOf(actor?.type, actor?.system)

/**
 * Her Heart Dice by source (system-fields.mjs): the Level dice (one a level, and her Gift's extra
 * one), the Bonus Die once the GM gives it, and as many Self-Care dice as her player awarded.
 * @param {{ level: number, gift?: boolean, bonus?: boolean, care?: number }} her
 */
export const heartGroups = ({ level, gift = false, bonus = false, care = 0 }) => ({
  level: usableKeys(LEVEL_HEART, level, gift),
  bonus: bonus ? [BONUS_HEART] : [],
  care: CARE_HEART.slice(0, Math.max(0, Math.min(MAX_SELF_CARE, Math.round(Number(care) || 0))))
})

/**
 * Her Heart Dice as one pool, in box order: Level, Bonus, Self-Care. Spent dice come off the end of
 * the row (spendPatch), so the Self-Care dice go first, then the Bonus Die, then the Level dice (the
 * maintainer's ruling, 2026-12-04).
 */
export const heartPool = her => Object.values(heartGroups(her)).flat()

/**
 * Whether the world plays with Self-Care Dice (the `self-care` setting; the user's ask, 2026-12-07).
 * Off, her Self-Care dice are in no group and no pool, so no sheet, roll, Picnic, Rest, help or
 * print page counts them; her stored count is kept for when it is on again. Read where Foundry runs,
 * where it is off at first; on in Node's tests, which have no game.
 */
export const selfCareOn = () => globalThis.game?.settings?.get?.(SYSTEM_ID, SETTINGS.selfCare) !== false

/** What her Heart Dice are drawn from, read off her system data (system-fields.mjs). */
const heartFacts = system => ({ level: levelOf(system), gift: hasExtra(system, 'heart'), bonus: hasBonus(system), care: selfCareOn() ? selfCareOf(system) : 0 })

/** Her Heart Dice by source (heartGroups): Level, Bonus, Self-Care. */
export const heartSources = system => heartGroups(heartFacts(system))

/** Her Heart Dice boxes as one pool, in box order (heartPool); spent from the end (spendPatch). */
export const heartKeys = actor => heartPool(heartFacts(actor.system))

/** A row's patch as an actor update: `system.heartDice.heart1: true` and so on. */
export const diceUpdate = (row, patch) => Object.fromEntries(Object.entries(patch).map(([k, v]) => [`system.${row}.${k}`, v]))

/**
 * What a count box writes on a submit, for both actor sheets (her Self-Care count, the GM's number of
 * Gift Dice on anyone else's; docs/design.md, Heart Dice from three sources, and Magic for anyone who
 * is no Princess): null when the submit carries no count. Otherwise the count is held to 0 to `max`.
 * It is dropped (`drop`) when it is the stored one already or the user may not write it, else written
 * (`write`) with the boxes of `keys` past it to untick, so a die given again comes unspent. `refused`
 * says whether the box shows something other than the count kept, so the sheet draws it back
 * (form-numbers.mjs submitRestoring). `typed` is the box's value as typed, which core's clean has not
 * held to the field's range (a 9 typed at 4 arrives as 4 in `sent`); left out, it is `sent`.
 * @param {{ sent: *, typed?: *, stored: number, max: number, allowed: boolean, keys: string[] }} box
 * @returns {?({ drop: true, refused: boolean }|{ write: number, untick: string[], refused: boolean })}
 */
export const countPlan = ({ sent, typed = sent, stored, max, allowed, keys }) => {
  if (sent === undefined) return null
  const n = Math.max(0, Math.min(max, Math.round(Number(sent) || 0)))
  if (!allowed || n === stored) return { drop: true, refused: Number(typed) !== stored }
  return { write: n, untick: keys.slice(n), refused: Number(typed) !== n }
}

/**
 * The update a granted die's toggle makes, on both actor sheets (docs/design.md, Magic for anyone who
 * is no Princess, The GM's grant of the extra die): the grant of `row` turned over (`heart`, her Bonus
 * Heart Die; `gift`, the extra Gift Die), and its tick cleared, given or taken away, so the die comes
 * unspent. The extra Gift Die keeps its tick while Robes & Hats give its box (`fromItem`, derived, so
 * `extraDice` must be the prepared data).
 * @param {object} extraDice  the actor's prepared `system.extraDice`
 * @param {string} row        'heart' or 'gift'
 */
export const extraTogglePatch = (extraDice, row) => {
  const tick = row === 'heart'
    ? { [`system.heartDice.${BONUS_HEART}`]: false }
    : (row === 'gift' && !extraDice?.fromItem ? { [`system.giftDice.${GIFT_DICE[NUMBERED]}`]: false } : {})
  return { [`system.extraDice.${row}`]: !extraDice?.[row], ...tick }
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
 * What Sapped does to one roll of Gift Dice, a Gift Dice roll's and a cast's alike (docs/design.md,
 * Magic, Air Bladder's cast flow in this book's rules: the Gift Dice roll honours `now` as a cast
 * does): `sapped`, whether a 3 is used up on this roll (she was sapped, or the Mishap it brings saps
 * it `now`); `sappedNow`, whether the roll ticks her box; `used`, how many dice it uses up
 * (giftSpent). `doubled` is the doubled faces (gift-lookup.mjs doubles), `saps` the table's
 * `{ face, now }` (sapsFrom), `wasSapped` her box as it stood when the dice landed. `immune`, a
 * scroll's cast: its one die is spent whatever it shows, so it is never sapped and saps no one.
 * @param {{ faces: number[], doubled: number[], saps: ?{ face: number, now?: boolean }, wasSapped?: boolean, immune?: boolean }} roll
 */
export const sapOutcome = ({ faces, doubled, saps, wasSapped = false, immune = false }) => {
  const hit = immune ? { sapped: false, now: false } : sapsFrom(saps, doubled)
  const sapped = !immune && (Boolean(wasSapped) || hit.now)
  const sappedNow = !wasSapped && hit.sapped
  return { sapped, sappedNow, used: giftSpent(faces, { sapped }) }
}

/**
 * What a Rest gives back of one row of dice: the patch (box key to false) and how many came back:
 * every spent box of `keys` (the Gift Dice's whole row; of the Heart Dice, LEVEL_HEART only).
 * @param {Record<string, boolean>} boxes
 * @param {string[]} keys
 */
export const restPatch = (boxes, keys) => {
  const back = keys.filter(k => boxes?.[k])
  return { patch: Object.fromEntries(back.map(k => [k, false])), back: back.length }
}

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
      if (uses.value > 0) return { item, patch: { [USES_PATH]: { value: uses.value - 1, max: uses.max } } }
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

/**
 * Heart Points after a step of the sheet's bar (number-steps.mjs stepHp), `step` a number: never
 * below 0, nor above her maximum when she has one. Not healed's rule: a step goes down too, and
 * the result is held to her maximum even when she stood above it.
 */
export const hpStepValue = (value, max, step) => {
  const top = Number(max) || 0
  const next = (Number(value) || 0) + step
  return Math.max(0, top > 0 ? Math.min(top, next) : next)
}
