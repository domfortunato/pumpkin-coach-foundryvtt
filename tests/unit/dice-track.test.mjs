// Spent dice kept track of (sheet/dice-track.mjs), over invented boxes and kitchen things.
import { expect, test } from 'vitest'
import { giftSpent, healed, mealOf, restPatch, sapsFrom, sessionFill, spendPatch, unspentOf, usableKeys } from '../../scripts/sheet/dice-track.mjs'

const KEYS = ['heart1', 'heart2', 'heart3', 'heart4', 'extraHeart']
const ticked = (...keys) => Object.fromEntries(keys.map(k => [k, true]))

test('the boxes she has: her level of numbered ones, the extra only when she has it, or the free count', () => {
  expect(usableKeys(KEYS, 2)).toEqual(['heart1', 'heart2'])
  expect(usableKeys(KEYS, 2, undefined, true)).toEqual(['heart1', 'heart2', 'extraHeart'])
  expect(usableKeys(KEYS, 9, undefined, true)).toEqual(KEYS)
  expect(usableKeys(KEYS, 9)).toEqual(KEYS.slice(0, 4))
  expect(usableKeys(KEYS, 0)).toEqual(['heart1'])
  expect(usableKeys(KEYS, 1, 5)).toEqual(KEYS)
  expect(usableKeys(KEYS, 4, 2)).toEqual(['heart1', 'heart2'])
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

test('a Rest gives back every spent die', () => {
  expect(restPatch(ticked('heart1', 'extraHeart'), KEYS)).toEqual({ patch: { heart1: false, extraHeart: false }, back: 2, toLevel: false })
  expect(restPatch({}, KEYS).back).toBe(0)
})

test('under the free option a Rest gives Heart Dice back only up to her level', () => {
  // Level 2, five set for the session, all five spent: two come back.
  const five = ticked(...KEYS)
  const up = restPatch(five, KEYS, { level: 2, available: 5 })
  expect(up).toEqual({ patch: { heart1: false, heart2: false }, back: 2, toLevel: true })
  expect(unspentOf({ ...five, ...up.patch }, KEYS)).toBe(2)
  // Four spent from the end, one left at the start: the next one back, so she has her level's two, together.
  expect(restPatch(ticked('heart2', 'heart3', 'heart4', 'extraHeart'), KEYS, { level: 2, available: 5 })).toEqual({ patch: { heart2: false }, back: 1, toLevel: true })
  // Already at her level unspent: nothing comes back, nothing is taken.
  expect(restPatch(ticked('heart1', 'heart2'), KEYS, { level: 2, available: 5 }).back).toBe(0)
  // Never past the count she set.
  expect(restPatch(ticked('heart1', 'heart2'), KEYS, { level: 4, available: 2 })).toEqual({ patch: { heart1: false, heart2: false }, back: 2, toLevel: true })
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

test('a session set under the free option gives back every Heart Die within the count, and only those', () => {
  const boxes = ticked('heart1', 'heart3', 'heart4', 'extraHeart')
  expect(sessionFill(boxes, KEYS, 2, 5)).toEqual({ heart1: false, heart3: false, heart4: false, extraHeart: false })
  expect(sessionFill(boxes, KEYS, 2, 3)).toEqual({ heart1: false, heart3: false })
  expect(sessionFill({}, KEYS, 2, 5)).toEqual({})
})
