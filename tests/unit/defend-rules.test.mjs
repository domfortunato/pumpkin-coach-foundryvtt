// The test before the damage (sheet/defend.mjs; damage-rules.mjs): half rounds down, a failure takes it all
// and a natural 20 passes Armor, a success takes half or nothing, which rows an Apply deals with, and which
// test a row keeps. Invented names only.
import { expect, test } from 'vitest'
import { DEFEND_VIRTUES, ON_SUCCESS, defendHit, defendPending, defendRows, defendState, forgetTest, halfDamage, keptResult } from '../../scripts/sheet/damage-rules.mjs'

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
  expect(defendPending(null, 'none')).toEqual({ now: [], dice: [], gone: [] })
})

test('a row still waiting whose target is gone is for the Apply to mark; a tested or dealt-with one is not', () => {
  const rows = [
    { id: 'spoon', result: null },
    { id: 'ladle', result: null },
    { id: 'whisk', result: { success: false } },
    { id: 'kettle', result: null, hit: { gone: true, taken: 0 } }
  ]
  const here = id => id === 'ladle'
  expect(defendPending(rows, 'none', here).gone.map(r => r.id)).toEqual(['spoon'])
  // Everyone here unless told otherwise.
  expect(defendPending(rows, 'none').gone).toEqual([])
})

test('a deleted test sends its row back to waiting, only while the row holds it and has not been hit', () => {
  const rows = [
    { id: 'spoon', result: { success: false, testId: 'm1' }, hit: null },
    { id: 'ladle', result: { success: true, testId: 'm2' }, hit: { avoided: true, taken: 0 } }
  ]
  expect(forgetTest(rows, 'spoon', 'm1')).toBe(0)
  // A friend's Heart Die moved the row to the test's new card before the old one went.
  expect(forgetTest(rows, 'spoon', 'm0')).toBe(-1)
  // Dealt with already: the hit stands, and so does the test it was dealt by.
  expect(forgetTest(rows, 'ladle', 'm2')).toBe(-1)
  expect(forgetTest(rows, 'whisk', 'm1')).toBe(-1)
  expect(forgetTest(null, 'spoon', 'm1')).toBe(-1)
  expect(forgetTest([{ id: 'spoon', result: { success: false } }], 'spoon', undefined)).toBe(-1)
})

test("a defend card's rows read their results and hits by number, or from the rows of an older card", () => {
  const targets = [{ id: 'spoon', name: 'spoon' }, { id: 'ladle', name: 'ladle' }]
  expect(defendRows({ targets, results: { 1: { success: true } }, hits: { 0: { taken: 2 } } })).toEqual([
    { id: 'spoon', name: 'spoon', result: null, hit: { taken: 2 } },
    { id: 'ladle', name: 'ladle', result: { success: true }, hit: null }
  ])
  // An older card's rows hold them; what is written since, a result taken off too, stands over them.
  const old = [{ id: 'spoon', result: { success: false }, hit: null }, { id: 'ladle', result: { success: true }, hit: { avoided: true } }]
  expect(defendRows({ targets: old })).toEqual(old)
  expect(defendRows({ targets: old, results: { 0: null }, hits: {} })[0]).toEqual({ id: 'spoon', result: null, hit: null })
  expect(defendRows(null)).toEqual([])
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
