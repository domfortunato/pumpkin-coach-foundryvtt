// Air Bladder's order for a Princess's things: weapons, armor and shields, the rest as made, lights, food.
import { expect, test } from 'vitest'
import { BANDS, SORT_DENSITY, appendSorts, bySortThenName, itemKind, orderBand, orderItems } from '../../scripts/chargen/order.mjs'
import { usesOf } from '../../scripts/sheet/uses-rules.mjs'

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

test('a thing added to an empty list takes the first place, spaced by the density', () => {
  const whisk = { name: 'Whisk' }
  expect(appendSorts([], [whisk])).toEqual([{ item: whisk, sort: SORT_DENSITY }])
  expect(appendSorts(undefined, [whisk], 10)).toEqual([{ item: whisk, sort: 10 }])
  expect(appendSorts([], [])).toEqual([])
})

test('a thing added later counts on from the highest sort she has, never from below 0', () => {
  const have = [{ name: 'Kettle', sort: 300 }, { name: 'Bowl', sort: 700 }, { name: 'Spoon' }, { name: 'Sieve', sort: 500 }]
  expect(appendSorts(have, [{ name: 'Ladle' }], 100).map(o => o.sort)).toEqual([800])
  // Any iterable: an actor's items collection iterates its documents.
  expect(appendSorts(new Set(have), [{ name: 'Ladle' }], 100).map(o => o.sort)).toEqual([800])
  expect(appendSorts([{ name: 'Kettle', sort: -400 }], [{ name: 'Ladle' }], 100).map(o => o.sort)).toEqual([100])
})

test('a batch goes to the bottom in its own order; a sort of its own is kept, and 0 is none', () => {
  const pending = [{ name: 'Tea towel' }, { name: 'Ladle', sort: 0 }, { name: 'Sieve', sort: 250 }, { name: 'Whisk', sort: null }]
  const out = appendSorts([{ name: 'Kettle', sort: 200 }], pending, 100)
  expect(out.map(o => o.item.name)).toEqual(['Tea towel', 'Ladle', 'Whisk'])
  expect(out.map(o => o.sort)).toEqual([300, 400, 500])
  expect(out[0].item).toBe(pending[0])
})

test('a batch takes the sorts that counting one thing at a time on from the last would give', () => {
  // Each thing in turn, counting on from the last value given in the batch, else from her highest.
  const oneByOne = (existing, pending, density) => {
    let last
    return pending.filter(i => !i.sort).map(item => {
      last = (last ?? existing.reduce((max, i) => Math.max(max, i.sort ?? 0), 0)) + density
      return { item, sort: last }
    })
  }
  const existing = [{ name: 'Kettle', sort: 100000 }, { name: 'Bowl', sort: 400000 }, { name: 'Spoon', sort: 0 }]
  const pending = [{ name: 'Whisk' }, { name: 'Sieve', sort: 900000 }, { name: 'Ladle', sort: 0 }, { name: 'Tea towel' }]
  expect(appendSorts(existing, pending, 100000)).toEqual(oneByOne(existing, pending, 100000))
  expect(appendSorts(existing, pending, 100000).map(o => o.sort)).toEqual([500000, 600000, 700000])
})
