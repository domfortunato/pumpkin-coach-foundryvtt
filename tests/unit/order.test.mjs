// Air Bladder's order for a Princess's things: weapons, armor and shields, the rest as made, lights, food.
import { expect, test } from 'vitest'
import { BANDS, bySortThenName, canHaveUses, countPatch, itemKind, orderBand, orderItems, usesFor, usesOf } from '../../scripts/chargen/order.mjs'

const item = (name, source = null, diceSize = '') => ({ name, flags: { 'pumpkin-coach': { source } }, system: { roll: { diceNum: diceSize ? 1 : 0, diceSize, diceBonus: '' } } })

test('a weapon is the weapon step or anything with a damage die; armor is the armor step', () => {
  expect(orderBand(item('Rolling pin', 'weapon'))).toBe(BANDS.weapon)
  expect(orderBand(item('Bread knife', 'market', 'd6'))).toBe(BANDS.weapon)
  expect(orderBand(item('Pot lid', 'armor'))).toBe(BANDS.armor)
  expect(orderBand(item('Tin cup', 'purse'))).toBe(BANDS.other)
  expect(orderBand(item('Hand-made thing'))).toBe(BANDS.other)
  expect(orderBand({})).toBe(BANDS.other)
})

test('the bands keep the order made within them, and the sort values leave room to drag between', () => {
  const made = [item('Tin cup', 'kit'), item('Apron', 'armor'), item('Copper ladle', 'gift'), item('Rolling pin', 'weapon'), item('Oven mitt', 'armor'), item('Bread knife', 'purse', 'd4')]
  const out = orderItems(made, 100)
  expect(out.map(o => o.item.name)).toEqual(['Rolling pin', 'Bread knife', 'Apron', 'Oven mitt', 'Tin cup', 'Copper ladle'])
  expect(out.map(o => o.sort)).toEqual([100, 200, 300, 400, 500, 600])
})

test('a light, its fuel and food are read from the name; the source and the die come first', () => {
  expect(itemKind(item('A glass lantern', 'kit'))).toBe('light')
  expect(itemKind(item('3 kitchen candles', 'kit'))).toBe('light')
  expect(itemKind(item('A flask of oil', 'kit'))).toBe('light')
  expect(itemKind(item('Rations of cheese', 'kit'))).toBe('food')
  expect(itemKind(item('2 picnic meals', 'purse'))).toBe('food')
  expect(itemKind(item('Flaming torch', 'market', 'd6'))).toBe('weapon')
  expect(itemKind({ name: 'Copper pennies', flags: { 'pumpkin-coach': { source: 'kit', coins: true } } })).toBe('coins')
  expect(orderBand({ name: 'Copper pennies', flags: { 'pumpkin-coach': { coins: true } } })).toBe(BANDS.other)
  expect(itemKind(item('A tin whistle', 'kit'))).toBe('other')
})

test('a thing of uses is no weapon for its die (a potion heals by it); with its uses off, it is', () => {
  const tonic = uses => ({ name: 'Ginger tonic', system: { roll: { diceNum: 2, diceSize: 'd4' } }, flags: { 'pumpkin-coach': { uses } } })
  expect(itemKind(tonic({ value: 1, max: 1 }))).toBe('other')
  expect(usesOf(tonic({ value: 1, max: 1 }))).toMatchObject({ value: 1, max: 1 })
  expect(itemKind(tonic({ value: 1, max: 1, off: true }))).toBe('weapon')
  expect(itemKind(tonic(undefined))).toBe('weapon')
})

test('lights come after the rest and food last; each oil goes under the lamp it feeds', () => {
  const made = [item('Rations of cheese', 'kit'), item('A flask of oil', 'kit'), item('3 kitchen candles', 'kit'), item('Tin cup', 'kit'), item('A glass lantern', 'gift'), item('Rolling pin', 'weapon'), item('Apron', 'armor')]
  expect(orderItems(made, 1).map(o => o.item.name)).toEqual(['Rolling pin', 'Apron', 'Tin cup', '3 kitchen candles', 'A glass lantern', 'A flask of oil', 'Rations of cheese'])
})

test('an oil with no lamp stays last among the lights', () => {
  const made = [item('A flask of oil', 'kit'), item('3 kitchen candles', 'kit')]
  expect(orderItems(made, 1).map(o => o.item.name)).toEqual(['3 kitchen candles', 'A flask of oil'])
})

test('the lists read the stored sort, then the name', () => {
  const list = [{ name: 'Whisk', sort: 2 }, { name: 'Bowl', sort: 2 }, { name: 'Kettle', sort: 1 }, { name: 'Spoon' }]
  expect(list.sort(bySortThenName('en')).map(i => i.name)).toEqual(['Spoon', 'Kettle', 'Bowl', 'Whisk'])
})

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
