// The test before the damage (sheet/defend.mjs; damage-rules.mjs): half rounds down, a failure takes it all
// and a natural 20 passes Armor, a success takes half or nothing, which rows an Apply deals with, and which
// test a row keeps. Invented names only.
import { expect, test } from 'vitest'
import { DEFEND_VIRTUES, ON_SUCCESS, defendHit, defendPending, defendState, halfDamage, keptResult } from '../../scripts/sheet/damage-rules.mjs'

test('the choices: three Virtues, GRACE first, and nothing or a half when the test passes', () => {
  expect(DEFEND_VIRTUES[0]).toBe('grace')
  expect(DEFEND_VIRTUES).toEqual(['grace', 'resolve', 'wits'])
  expect(ON_SUCCESS).toEqual(['none', 'half'])
})

test('half a hit rounds down, and is never below nothing', () => {
  expect([7, 6, 1, 0, -3, 'x'].map(halfDamage)).toEqual([3, 3, 0, 0, 0, 0])
})

test('a failure takes it all, past her Armor on a natural 20', () => {
  expect(defendHit({ success: false, natural: null }, { amount: 7, onSuccess: 'half' })).toEqual({ amount: 7, half: false, avoided: false, ignoreArmor: false })
  expect(defendHit({ success: false, natural: 20 }, { amount: 5 })).toEqual({ amount: 5, half: false, avoided: false, ignoreArmor: true })
})

test('a success takes half, rounded down, or nothing, as the card asked', () => {
  expect(defendHit({ success: true }, { amount: 7, onSuccess: 'half' })).toEqual({ amount: 3, half: true, avoided: false, ignoreArmor: false })
  expect(defendHit({ success: true, natural: 1 }, { amount: 7, onSuccess: 'none' })).toEqual({ amount: 0, half: false, avoided: true, ignoreArmor: false })
  expect(defendHit({ success: true }, { amount: 7 }).avoided).toBe(true)
})

test("a row's state follows its test and its hit", () => {
  expect(defendState({ result: null, hit: null })).toBe('waiting')
  expect(defendState({ result: { success: true } })).toBe('passed')
  expect(defendState({ result: { success: false } })).toBe('failed')
  expect(defendState({ result: { success: false }, hit: { taken: 2 } })).toBe('hit')
})

test('an Apply deals with the rows tested and not yet hit; the dice are for those a hit reaches', () => {
  const rows = [
    { id: 'spoon', result: { success: false } },
    { id: 'ladle', result: { success: true } },
    { id: 'whisk', result: null },
    { id: 'kettle', result: { success: false }, hit: { taken: 4 } }
  ]
  const none = defendPending(rows, 'none')
  expect(none.now.map(r => r.id)).toEqual(['spoon', 'ladle'])
  expect(none.dice.map(r => r.id)).toEqual(['spoon'])
  expect(defendPending(rows, 'half').dice.map(r => r.id)).toEqual(['spoon', 'ladle'])
  expect(defendPending(null, 'none')).toEqual({ now: [], dice: [] })
})

test('a row keeps its first test, then only the same roll with more Heart Dice on it', () => {
  const first = { raw: 15, natural: null, helps: 0, success: false }
  expect(keptResult(null, first)).toBe(first)
  // A friend's Heart Die posts the test again: the same d20, one die more.
  const helped = { ...first, helps: 1, success: true }
  expect(keptResult(first, helped)).toBe(helped)
  // The same card again, or a second roll of the test, is not taken.
  expect(keptResult(helped, helped)).toBe(null)
  expect(keptResult(first, { raw: 4, natural: null, helps: 1, success: true })).toBe(null)
  // Nothing once the row was dealt with, and nothing for no test.
  expect(keptResult(first, helped, { hit: true })).toBe(null)
  expect(keptResult(first, null)).toBe(null)
})
