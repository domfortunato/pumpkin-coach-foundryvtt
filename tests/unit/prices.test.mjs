// What things cost: the system's reading of the tiers, the GM's prices, a price in a row's text or an item's cost field. Invented text.
import { expect, test } from 'vitest'
import { TIERS, defaultPrice, priceInCost, priceInText, priceOf, slugOf, tierLegend, wholePrice } from '../../scripts/market/prices.mjs'

test('the tiers are whole silver, lowest first', () => {
  expect(TIERS).toEqual([1, 5, 10, 20, 50, 100])
  expect(wholePrice(4.2)).toBe(5)
  expect(wholePrice(-3)).toBe(0)
  expect(wholePrice('7')).toBe(7)
  expect(wholePrice('x')).toBe(0)
})

test('a name slugs the same however it is written', () => {
  expect(slugOf('Tin cup')).toBe('tin-cup')
  expect(slugOf('  TIN  CUP! ')).toBe('tin-cup')
  expect(slugOf("Auntie's Ladle (1)")).toBe('auntie-s-ladle-1')
  expect(slugOf('Crème brûlée')).toBe('creme-brulee')
  expect(slugOf('')).toBe('')
  // Another alphabet's names each have their own key.
  expect(slugOf('Чайник (1)')).toBe('чаиник-1')
  expect(slugOf('鍋')).toBe('鍋')
  expect(slugOf('なべ')).not.toBe(slugOf('なへ'))
  expect(slugOf('Тарелка')).not.toBe(slugOf('Ложка'))
})

test('the default price follows what the item is', () => {
  expect(defaultPrice({ aisle: 'weapons', damage: 'd4' })).toBe(5)
  expect(defaultPrice({ aisle: 'weapons', damage: 'd6' })).toBe(10)
  expect(defaultPrice({ aisle: 'weapons', damage: 'd8' })).toBe(20)
  expect(defaultPrice({ aisle: 'weapons', damage: 'd10' })).toBe(20)
  expect(defaultPrice({ aisle: 'weapons', damage: null })).toBe(5)
  expect(defaultPrice({ aisle: 'armor', armor: 'light' })).toBe(20)
  expect(defaultPrice({ aisle: 'armor', armor: 'heavy' })).toBe(50)
  expect(defaultPrice({ aisle: 'armor', armor: 'shield' })).toBe(20)
  expect(defaultPrice({ aisle: 'kit' })).toBe(1)
  expect(defaultPrice({ aisle: 'gift' })).toBe(10)
  expect(defaultPrice({ aisle: 'purse' })).toBe(5)
  expect(defaultPrice({ aisle: 'market' })).toBe(5)
  for (const aisle of ['kit', 'purse', 'gift', 'market']) expect(TIERS).toContain(defaultPrice({ aisle }))
})

test('the GM\'s price wins, then the item\'s own, then the default', () => {
  const cup = { name: 'Tin cup', aisle: 'purse' }
  expect(priceOf(cup)).toBe(5)
  expect(priceOf(cup, { 'tin-cup': 2 })).toBe(2)
  expect(priceOf(cup, { 'tin-cup': '0' })).toBe(0)
  expect(priceOf(cup, { 'tin-cup': '' })).toBe(5)
  expect(priceOf({ ...cup, price: 12 })).toBe(12)
  expect(priceOf({ ...cup, price: 12 }, { 'tin-cup': 3 })).toBe(3)
})

test('a price in a row\'s text comes out of it', () => {
  expect(priceInText('Kettle (1) 10sp')).toEqual({ text: 'Kettle (1)', price: 10 })
  expect(priceInText('Kettle (1), 10 sp.')).toEqual({ text: 'Kettle (1),', price: 10 })
  expect(priceInText('Rope 5 silver pieces')).toEqual({ text: 'Rope', price: 5 })
  expect(priceInText('Spoon')).toEqual({ text: 'Spoon', price: null })
  expect(priceInText('')).toEqual({ text: '', price: null })
})

test('a price in an item\'s cost field is the number it opens with, else the one before "sp"', () => {
  expect(priceInCost('12 sp')).toBe(12)
  expect(priceInCost('  7  ')).toBe(7)
  expect(priceInCost(7)).toBe(7)
  expect(priceInCost('2.5')).toBe(2)
  expect(priceInCost('costs 3sp')).toBe(3)
  expect(priceInCost('about 4 silver pieces')).toBe(4)
  expect(priceInCost('')).toBe(null)
  expect(priceInCost('   ')).toBe(null)
  expect(priceInCost(null)).toBe(null)
  expect(priceInCost(undefined)).toBe(null)
  expect(priceInCost('free')).toBe(null)
})

test('a linked Market item is priced by the same rule: the GM\'s price, else its cost, else 5', () => {
  const jar = { name: 'Jam jar', aisle: 'market', damage: null, armor: null }
  expect(priceOf({ ...jar, price: priceInCost('') })).toBe(5)
  expect(priceOf({ ...jar, price: priceInCost('7 sp') })).toBe(7)
  expect(priceOf({ ...jar, price: priceInCost('7 sp') }, { 'jam-jar': 2 })).toBe(2)
  expect(priceOf({ ...jar, price: null }, { 'jam-jar': '' })).toBe(5)
})

test('the legend reads the tiers off the GM\'s rows, lowest first', () => {
  const rows = [{ name: '20sp', description: 'Big things.' }, { name: '1sp', description: 'Small things.' }, { name: '100sp or more', description: 'Rare things.' }, { name: 'Prices', description: 'x' }]
  expect(tierLegend(rows)).toEqual([{ amount: 1, text: 'Small things.' }, { amount: 20, text: 'Big things.' }, { amount: 100, text: 'Rare things.' }])
  expect(tierLegend(null)).toEqual([])
})
