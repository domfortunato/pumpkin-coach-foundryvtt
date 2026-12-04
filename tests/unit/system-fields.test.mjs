// The field map's own helpers; its paths are held against the data models in models.test.mjs.
import { expect, test } from 'vitest'
import { levelOf, rollFormula, slotsOf } from '../../scripts/system-fields.mjs'

test('the level reads as a number, one at least', () => {
  expect(levelOf({ level: { value: '3' } })).toBe(3)
  expect(levelOf({ level: { value: 2.7 } })).toBe(2)
  expect(levelOf({ level: { value: '' } })).toBe(1)
  expect(levelOf({ level: { value: 0 } })).toBe(1)
  expect(levelOf(null)).toBe(1)
})

test('an item\'s roll is a formula only when it names a die and a count', () => {
  expect(rollFormula({ diceNum: 1, diceSize: 'd6', diceBonus: '' })).toBe('1d6')
  expect(rollFormula({ diceNum: 2, diceSize: 'D4', diceBonus: '1' })).toBe('2d4 + 1')
  expect(rollFormula({ diceNum: null, diceSize: 'd8' })).toBe('1d8')
  expect(rollFormula({ diceNum: 0, diceSize: 'd6' })).toBeNull()
  expect(rollFormula({ diceNum: 1, diceSize: '' })).toBeNull()
  expect(rollFormula({ diceNum: 1, diceSize: '6' })).toBeNull()
  expect(rollFormula(null)).toBeNull()
})

test('slots are quantity times weight', () => {
  expect(slotsOf({ quantity: 3, weight: 1 })).toBe(3)
  expect(slotsOf({ quantity: 1, weight: 0 })).toBe(0)
  expect(slotsOf({ quantity: '2', weight: '2' })).toBe(4)
  expect(slotsOf(null)).toBe(0)
  // A spell has no quantity: one thing, its weight once.
  expect(slotsOf({ weight: 1 })).toBe(1)
  expect(slotsOf({ quantity: 0, weight: 2 })).toBe(0)
})
