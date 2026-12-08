// Spent dice kept track of (sheet/dice-track.mjs), over invented boxes and kitchen things.
import { expect, test } from 'vitest'
import { countPlan, diceUpdate, extraTogglePatch, giftSpent, healed, heartGroups, heartKeys, heartSources, hpStepValue, heartPool, mealOf, restPatch, sapOutcome, sapsFrom, selfCareOn, spendPatch, unspentOf, usableKeys } from '../../scripts/sheet/dice-track.mjs'
import { CARE_HEART, EXTRA_HEART_GIFTS, GIFT_DICE, HEART_DICE, LEVEL_HEART, MAX_GIVEN_GIFT, MAX_SELF_CARE } from '../../scripts/system-fields.mjs'

const KEYS = ['heart1', 'heart2', 'heart3', 'heart4', 'extraHeart']
const ticked = (...keys) => Object.fromEntries(keys.map(k => [k, true]))

test('the boxes she has: her level of numbered ones, the extra only when she has it', () => {
  expect(usableKeys(KEYS, 2)).toEqual(['heart1', 'heart2'])
  expect(usableKeys(KEYS, 2, true)).toEqual(['heart1', 'heart2', 'extraHeart'])
  expect(usableKeys(KEYS, 9, true)).toEqual(KEYS)
  expect(usableKeys(KEYS, 9)).toEqual(KEYS.slice(0, 4))
  expect(usableKeys(KEYS, 0)).toEqual(['heart1'])
})

test('the Heart Dice are one pool from three sources: Level, Bonus, Self-Care', () => {
  expect(heartGroups({ level: 2 })).toEqual({ level: ['heart1', 'heart2'], bonus: [], care: [] })
  expect(heartGroups({ level: 1, gift: true, bonus: true, care: 3 })).toEqual({ level: ['heart1', 'extraHeart'], bonus: ['bonusHeart'], care: ['care1', 'care2', 'care3'] })
  expect(heartGroups({ level: 4, care: 9 }).care).toHaveLength(5)
  expect(heartGroups({ level: 4, care: -2 }).care).toEqual([])
  // Ten at most: four Level, the Bonus, five Self-Care (her Gift's extra makes eleven); every box is a field.
  const all = heartPool({ level: 4, gift: true, bonus: true, care: 5 })
  expect(all).toHaveLength(11)
  expect(all.every(k => HEART_DICE.includes(k))).toBe(true)
})

test('her Heart Dice read off her system data: Level, Bonus, Self-Care, in box order', () => {
  // A Gift whose own ability grants the extra Level die (named by its system key), the GM's Bonus Die, two Self-Care dice.
  const her = { level: { value: 3 }, giftChoice: { value: EXTRA_HEART_GIFTS[0] }, extraDice: { heart: true }, selfCare: 2 }
  expect(heartSources(her)).toEqual({ level: ['heart1', 'heart2', 'heart3', 'extraHeart'], bonus: ['bonusHeart'], care: ['care1', 'care2'] })
  expect(Object.keys(heartSources(her))).toEqual(['level', 'bonus', 'care'])
  // One pool of the same boxes, Level first and Self-Care last, so a roll spends Self-Care first.
  expect(heartKeys({ type: 'character', system: her })).toEqual(heartPool({ level: 3, gift: true, bonus: true, care: 2 }))
  expect(heartKeys({ system: her })).toEqual(['heart1', 'heart2', 'heart3', 'extraHeart', 'bonusHeart', 'care1', 'care2'])
  // Another Gift gives no extra die; no Bonus Die; Self-Care is held to five, and a level to at least 1.
  const plain = { level: { value: 0 }, giftChoice: { value: 'soup-ladle' }, extraDice: { heart: false }, selfCare: 9 }
  expect(heartSources(plain)).toEqual({ level: ['heart1'], bonus: [], care: CARE_HEART })
  expect(heartKeys({ system: plain })).toEqual(['heart1', ...CARE_HEART])
  expect(heartSources({ level: { value: 7 }, selfCare: 2.6 })).toEqual({ level: LEVEL_HEART.slice(0, 4), bonus: [], care: ['care1', 'care2', 'care3'] })
  expect(heartSources(null)).toEqual({ level: ['heart1'], bonus: [], care: [] })
  // The Gift's extra die is a Level die and the GM's grant is the Bonus Die: each without the other.
  expect(heartSources({ level: { value: 2 }, giftChoice: { value: EXTRA_HEART_GIFTS[0] } })).toEqual({ level: ['heart1', 'heart2', 'extraHeart'], bonus: [], care: [] })
  expect(heartSources({ level: { value: 2 }, giftChoice: { value: 'soup-ladle' }, extraDice: { heart: true } })).toEqual({ level: ['heart1', 'heart2'], bonus: ['bonusHeart'], care: [] })
})

test("a row's patch becomes an actor update on that row's fields, in the patch's order", () => {
  const update = diceUpdate('heartDice', { care2: true, heart1: false })
  expect(update).toEqual({ 'system.heartDice.care2': true, 'system.heartDice.heart1': false })
  expect(Object.keys(update)).toEqual(['system.heartDice.care2', 'system.heartDice.heart1'])
  expect(diceUpdate('giftDice', spendPatch({}, GIFT_DICE.slice(0, 2), 1).patch)).toEqual({ 'system.giftDice.gift2': true })
  expect(diceUpdate('relicDice', {})).toEqual({})
})

// The count boxes as the two sheets give them: her Self-Care count, the GM's number on anyone else's.
const care = (sent, stored, extra = {}) => countPlan({ sent, stored, max: MAX_SELF_CARE, allowed: true, keys: CARE_HEART, ...extra })
const given = (sent, typed, stored, extra = {}) => countPlan({ sent, typed, stored, max: MAX_GIVEN_GIFT, allowed: true, keys: GIFT_DICE.slice(0, MAX_GIVEN_GIFT), ...extra })

test('a submit with no count has nothing to plan', () => {
  expect(care(undefined, 3)).toBeNull()
  expect(given(undefined, '2', 2)).toBeNull()
})

test('a count that is the stored one is dropped, and nothing was refused', () => {
  expect(care(3, 3)).toEqual({ drop: true, refused: false })
  expect(given(0, '0', 0)).toEqual({ drop: true, refused: false })
})

test('her count is compared as the submit sends it: a count core held to 5 is dropped unrefused', () => {
  // Core's clean has already held a typed 7 to 5 and a typed 2.4 to 2, so she sends what she has.
  expect(care(5, 5)).toEqual({ drop: true, refused: false })
  expect(care(2, 2)).toEqual({ drop: true, refused: false })
  // Sent as it was typed, a count past 5 at 5, or a part of a die, is refused.
  expect(care(7, 5)).toEqual({ drop: true, refused: true })
  expect(care(2.4, 2)).toEqual({ drop: true, refused: true })
})

test('the GM’s number is compared as typed: a 9 typed at 4 arrives as 4 and is refused', () => {
  expect(given(4, '9', 4)).toEqual({ drop: true, refused: true })
  expect(given(3, '3.4', 3)).toEqual({ drop: true, refused: true })
  expect(given(4, '4', 4)).toEqual({ drop: true, refused: false })
})

test('a count the user may not write is dropped, refused only when the box shows another', () => {
  expect(care(4, 2, { allowed: false })).toEqual({ drop: true, refused: true })
  expect(care(2, 2, { allowed: false })).toEqual({ drop: true, refused: false })
  expect(given(3, '3', 1, { allowed: false })).toEqual({ drop: true, refused: true })
  expect(given(3, '1', 1, { allowed: false })).toEqual({ drop: true, refused: false })
})

test('a count changed is written, held to the range, and unticks the boxes past it', () => {
  expect(care(2, 4)).toEqual({ write: 2, untick: ['care3', 'care4', 'care5'], refused: false })
  expect(care(5, 1)).toEqual({ write: 5, untick: [], refused: false })
  expect(care(0, 3)).toEqual({ write: 0, untick: CARE_HEART, refused: false })
  expect(care(-2, 3)).toEqual({ write: 0, untick: CARE_HEART, refused: true })
  expect(care(9, 3).write).toBe(5)
  expect(care('', 3).write).toBe(0)
  expect(given(1, '1', 3)).toEqual({ write: 1, untick: ['gift2', 'gift3', 'gift4'], refused: false })
  // Typed past 4 from 2: written as 4, and the box is drawn back to it.
  expect(given(4, '9', 2)).toEqual({ write: 4, untick: [], refused: true })
})

test('the GM’s number never unticks the extra box', () => {
  for (let n = 0; n <= MAX_GIVEN_GIFT; n++) expect(given(n, String(n), n === 0 ? 1 : 0).untick).not.toContain('extraGift')
})

test('the Bonus Heart Die’s toggle gives or takes it, and its tick goes either way', () => {
  expect(extraTogglePatch({ heart: false, gift: true }, 'heart')).toEqual({ 'system.extraDice.heart': true, 'system.heartDice.bonusHeart': false })
  expect(extraTogglePatch({ heart: true }, 'heart')).toEqual({ 'system.extraDice.heart': false, 'system.heartDice.bonusHeart': false })
  expect(extraTogglePatch(undefined, 'heart')).toEqual({ 'system.extraDice.heart': true, 'system.heartDice.bonusHeart': false })
})

test('the extra Gift Die’s toggle gives or takes it and its tick, unless a worn thing gives the box', () => {
  expect(extraTogglePatch({ gift: false }, 'gift')).toEqual({ 'system.extraDice.gift': true, 'system.giftDice.extraGift': false })
  expect(extraTogglePatch({ gift: true, heart: true }, 'gift')).toEqual({ 'system.extraDice.gift': false, 'system.giftDice.extraGift': false })
  expect(extraTogglePatch({ gift: true, fromItem: true }, 'gift')).toEqual({ 'system.extraDice.gift': false })
  expect(extraTogglePatch({ fromItem: true }, 'gift')).toEqual({ 'system.extraDice.gift': true })
})

test('spent from the end of the pool: Self-Care first, then the Bonus Die, then the Level dice', () => {
  const pool = heartPool({ level: 2, bonus: true, care: 2 })
  expect(spendPatch({}, pool, 2).patch).toEqual({ care1: true, care2: true })
  expect(spendPatch(ticked('care1', 'care2'), pool, 2).patch).toEqual({ heart2: true, bonusHeart: true })
})

test('a roll ticks unticked boxes from the end of the row, and says what it could not tick', () => {
  expect(spendPatch({}, ['heart1', 'heart2', 'heart3'], 1)).toEqual({ patch: { heart3: true }, spent: 1, short: 0 })
  expect(spendPatch(ticked('heart3'), ['heart1', 'heart2', 'heart3'], 1)).toEqual({ patch: { heart2: true }, spent: 1, short: 0 })
  expect(spendPatch({}, KEYS, 2)).toEqual({ patch: { heart4: true, extraHeart: true }, spent: 2, short: 0 })
  expect(spendPatch({}, ['heart1', 'heart2'], 3)).toEqual({ patch: { heart1: true, heart2: true }, spent: 2, short: 1 })
  expect(spendPatch({}, ['heart1'], 0)).toEqual({ patch: {}, spent: 0, short: 0 })
})

test('Gift Dice showing 4 to 6 are used up', () => {
  expect(giftSpent([1, 2, 3])).toBe(0)
  expect(giftSpent([4, 6, 2])).toBe(2)
  expect(giftSpent([])).toBe(0)
})

test('sapped, a Gift Die showing 3 is used up too; only a 1 or a 2 comes back', () => {
  expect(giftSpent([1, 2, 3], { sapped: true })).toBe(1)
  expect(giftSpent([3, 3, 6, 2], { sapped: true })).toBe(3)
  expect(giftSpent([3, 3], { sapped: false })).toBe(0)
})

test('a Mishap saps her only on its own doubled face; `now` saps the roll that brings it', () => {
  expect(sapsFrom({ face: 3, now: true }, [3])).toEqual({ sapped: true, now: true })
  expect(sapsFrom({ face: 3 }, [5, 3])).toEqual({ sapped: true, now: false })
  expect(sapsFrom({ face: 3, now: true }, [4])).toEqual({ sapped: false, now: false })
  expect(sapsFrom({ face: 3, now: true }, [])).toEqual({ sapped: false, now: false })
  expect(sapsFrom(null, [3])).toEqual({ sapped: false, now: false })
})

test('one roll, Gift Dice or a cast: already sapped, a 3 is used up and her box is not ticked again', () => {
  expect(sapOutcome({ faces: [3, 5, 1], doubled: [], saps: { face: 3, now: true }, wasSapped: true })).toEqual({ sapped: true, sappedNow: false, used: 2 })
  expect(sapOutcome({ faces: [3, 3], doubled: [3], saps: { face: 3, now: true }, wasSapped: true })).toEqual({ sapped: true, sappedNow: false, used: 2 })
})

test('one roll: the Mishap that saps her ticks her box, and with `now` saps the roll that brings it', () => {
  expect(sapOutcome({ faces: [3, 3, 2], doubled: [3], saps: { face: 3, now: true } })).toEqual({ sapped: true, sappedNow: true, used: 2 })
  // Without `now`, only the next roll is sapped: this one spends its 3s as any day's.
  expect(sapOutcome({ faces: [3, 3, 2], doubled: [3], saps: { face: 3, now: false }, wasSapped: false })).toEqual({ sapped: false, sappedNow: true, used: 0 })
  // Other doubles, or no table, sap no one.
  expect(sapOutcome({ faces: [5, 5, 3], doubled: [5], saps: { face: 3, now: true } })).toEqual({ sapped: false, sappedNow: false, used: 2 })
  expect(sapOutcome({ faces: [3, 3], doubled: [3], saps: null })).toEqual({ sapped: false, sappedNow: false, used: 0 })
})

test("one roll: a scroll's cast is never sapped and saps no one, whatever her box says", () => {
  expect(sapOutcome({ faces: [3], doubled: [], saps: { face: 3, now: true }, wasSapped: true, immune: true })).toEqual({ sapped: false, sappedNow: false, used: 0 })
  expect(sapOutcome({ faces: [3, 3], doubled: [3], saps: { face: 3, now: true }, immune: true })).toEqual({ sapped: false, sappedNow: false, used: 0 })
  expect(sapOutcome({ faces: [5], doubled: [], saps: null, wasSapped: true, immune: true })).toEqual({ sapped: false, sappedNow: false, used: 1 })
})

test('a Rest gives back every spent die of the keys it is given', () => {
  expect(restPatch(ticked('heart1', 'extraHeart'), KEYS)).toEqual({ patch: { heart1: false, extraHeart: false }, back: 2 })
  expect(restPatch({}, KEYS).back).toBe(0)
})

test('of the Heart Dice a Rest gives back only the Level dice, her Gift’s extra among them', () => {
  const spent = ticked('heart1', 'extraHeart', 'bonusHeart', 'care1', 'care2')
  const back = restPatch(spent, LEVEL_HEART)
  expect(back).toEqual({ patch: { heart1: false, extraHeart: false }, back: 2 })
  const after = { ...spent, ...back.patch }
  expect(unspentOf(after, ['bonusHeart', 'care1', 'care2'])).toBe(0)
})

const food = (name, extra = {}) => ({ name, type: 'item', system: { quantity: 1 }, flags: { 'pumpkin-coach': {} }, ...extra })

test('a meal is a use of her first food with any left', () => {
  const spent = food('3 meals of jam toast', { flags: { 'pumpkin-coach': { uses: { value: 0, max: 3 } } } })
  const full = food('3 meals of jam toast')
  const meal = mealOf([{ name: 'Teapot', type: 'item', system: {} }, spent, full])
  expect(meal.item).toBe(full)
  expect(meal.patch).toEqual({ 'flags.pumpkin-coach.uses': { value: 2, max: 3 } })
})

test('a food counted by quantity loses one, and no food is none', () => {
  const crumbs = food('Ration of crumpets', { system: { quantity: 2 }, flags: { 'pumpkin-coach': { uses: { off: true } } } })
  expect(mealOf([crumbs]).patch).toEqual({ 'system.quantity': 1 })
  expect(mealOf([food('Ration of crumpets', { system: { quantity: 0 }, flags: { 'pumpkin-coach': { uses: { off: true } } } })])).toBeNull()
  expect(mealOf([{ name: 'Teapot', type: 'item', system: {} }])).toBeNull()
})

test('healing stops at her maximum', () => {
  expect(healed(3, 7, 2)).toBe(5)
  expect(healed(6, 7, 4)).toBe(7)
  expect(healed(0, 0, 3)).toBe(3)
})

test('a step of the Heart Points bar stays between 0 and her maximum, and goes down too', () => {
  expect(hpStepValue(3, 7, 1)).toBe(4)
  expect(hpStepValue(7, 7, 1)).toBe(7)
  expect(hpStepValue(3, 7, -1)).toBe(2)
  expect(hpStepValue(0, 7, -1)).toBe(0)
  // Above her maximum, a step lands on it, either way (healed would leave her there).
  expect(hpStepValue(9, 7, 1)).toBe(7)
  expect(hpStepValue(9, 7, -1)).toBe(7)
  expect(hpStepValue(9, 7, -5)).toBe(4)
  // With no maximum, only 0 holds it; a stored value or maximum is read as a number.
  expect(hpStepValue(12, 0, 1)).toBe(13)
  expect(hpStepValue('5', '6', 1)).toBe(6)
  expect(hpStepValue(undefined, undefined, -1)).toBe(0)
})

test('with the world playing without Self-Care Dice, her Self-Care dice are in no group and no pool; her count stays', () => {
  const her = { level: { value: 2 }, extraDice: { heart: true }, selfCare: 3, heartDice: { care1: true } }
  const was = globalThis.game
  try {
    globalThis.game = { settings: { get: (scope, key) => !(scope === 'pumpkin-coach' && key === 'self-care') } }
    expect(selfCareOn()).toBe(false)
    expect(heartSources(her)).toEqual({ level: ['heart1', 'heart2'], bonus: ['bonusHeart'], care: [] })
    expect(heartKeys({ system: her })).toEqual(['heart1', 'heart2', 'bonusHeart'])
    expect(her.selfCare).toBe(3)
    globalThis.game = { settings: { get: () => true } }
    expect(selfCareOn()).toBe(true)
    expect(heartSources(her).care).toEqual(['care1', 'care2', 'care3'])
  } finally {
    globalThis.game = was
  }
  // With no game at all (these tests), they are on.
  expect(selfCareOn()).toBe(true)
})
