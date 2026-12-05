// Spent dice kept track of (sheet/dice-track.mjs), over invented boxes and kitchen things.
import { expect, test } from 'vitest'
import { giftSpent, healed, heartGroups, heartPool, mealOf, restPatch, sapOutcome, sapsFrom, spendPatch, unspentOf, usableKeys } from '../../scripts/sheet/dice-track.mjs'
import { HEART_DICE, LEVEL_HEART } from '../../scripts/system-fields.mjs'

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
