// A consumable's uses (sheet/uses-rules.mjs): the bundle a name gives, the uses stored or named,
// which things may have uses, and the count dialog's update. Invented kitchen things.
import { expect, test } from 'vitest'
import { canHaveUses, countPatch, usesFor, usesOf } from '../../scripts/sheet/uses-rules.mjs'

test("a consumable's uses: a leading count, else the bundle for one space; a lamp has none", () => {
  expect(usesFor('3 torches')).toBe(3)
  expect(usesFor('Torch')).toBe(4)
  expect(usesFor('Spare candles')).toBe(8)
  expect(usesFor('Flask of lamp oil')).toBe(4)
  expect(usesFor('5 meals of jam sandwiches')).toBe(5)
  expect(usesFor('Picnic food')).toBe(6)
  expect(usesFor('Brass lamp')).toBe(0)
  expect(usesFor('Tin cup')).toBe(0)
})

test('uses are stored on the thing, else full from its name; weapons, armor and coins have none', () => {
  expect(usesOf({ name: '3 torches' })).toEqual({ value: 3, max: 3 })
  expect(usesOf({ name: '3 torches', flags: { 'pumpkin-coach': { uses: { value: 1, max: 3 } } } })).toEqual({ value: 1, max: 3 })
  expect(usesOf({ name: '3 torches', flags: { 'pumpkin-coach': { uses: { value: 9, max: 3 } } } })).toEqual({ value: 3, max: 3 })
  expect(usesOf({ name: 'Torch club', system: { roll: { diceNum: 1, diceSize: 'd6' } } })).toBeNull()
  expect(usesOf({ name: 'Oil-cloth armor', flags: { 'pumpkin-coach': { source: 'armor' } } })).toBeNull()
  expect(usesOf({ name: 'Food money pouch', flags: { 'pumpkin-coach': { coins: true } } })).toBeNull()
  expect(usesOf({ name: 'Ladle' })).toBeNull()
  expect(usesOf(null)).toBeNull()
})

test('anything but a weapon, armor or coins may have uses, and uses turned off count by quantity', () => {
  expect(canHaveUses({ name: 'Ladle' })).toBe(true)
  expect(canHaveUses({ name: '12 tapers' })).toBe(true)
  expect(canHaveUses({ name: 'Rolling pin', system: { roll: { diceNum: 1, diceSize: 'd6' } } })).toBe(false)
  expect(canHaveUses({ name: 'Apron', flags: { 'pumpkin-coach': { source: 'armor' } } })).toBe(false)
  expect(canHaveUses({ name: 'Purse', flags: { 'pumpkin-coach': { coins: true } } })).toBe(false)
  expect(usesOf({ name: '5 torches', flags: { 'pumpkin-coach': { uses: { value: 2, max: 4, off: true } } } })).toBeNull()
  expect(usesOf({ name: 'Sugar cubes', flags: { 'pumpkin-coach': { uses: { value: 5, max: 10, off: false } } } })).toEqual({ value: 5, max: 10 })
})

test('the count dialog gives uses, keeping uses left within most uses, or takes them away for a quantity', () => {
  const ladle = { name: 'Ladle', system: { quantity: 1 } }
  expect(countPatch(ladle, { hasUses: true, value: '7', max: '5' })).toEqual({ 'flags.pumpkin-coach.uses': { value: 5, max: 5, off: false } })
  expect(countPatch(ladle, { hasUses: true, value: '-2', max: '0' })).toEqual({ 'flags.pumpkin-coach.uses': { value: 0, max: 1, off: false } })
  expect(countPatch(ladle, { hasUses: false, quantity: '3' })).toEqual({ 'system.quantity': 3 })
  expect(countPatch({ name: '5 torches' }, { hasUses: false, quantity: '2' })).toEqual({ 'system.quantity': 2, 'flags.pumpkin-coach.uses': { off: true } })
  expect(countPatch({ name: 'Rolling pin', system: { roll: { diceNum: 1, diceSize: 'd6' } } }, { hasUses: true, value: 3, max: 3, quantity: 1 })).toEqual({ 'system.quantity': 1 })
})
