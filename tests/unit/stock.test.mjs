// The shop's stock out of invented tables in the book's shape. No book text here.
import { expect, test } from 'vitest'
import { itemData } from '../../scripts/chargen/fields.mjs'
import { AISLES, MARKET_PREFIX, armorStock, boughtItem, stockArmor, filterStock, giftStock, kitStock, marketLabel, marketRowStock, purseStock, stockFromTables, weaponStock } from '../../scripts/market/stock.mjs'

const rows = lines => lines.map((l, i) => {
  const [name, description = ''] = l.split('|')
  return { name, description, range: [i + 1, i + 1] }
})

const TABLES = {
  kit: rows(['3d6 copper buttons', '4 candles (1)', 'A blanket (1)']),
  purse: [rows(['Tin cup (1)', 'Ball of string']), rows(['Blue thread']), rows(['Lucky pebble, smooth and round'])],
  weapons: rows(['Ladle|Ladle (1) d4 damage. Long reach.', 'Rolling pin|Rolling pin (2) d8 damage. Held high.']),
  armor: rows(['Heavy (2) with a Shield (2)|Pots and pans.', 'Light (1)|Quilted.', 'Heavy (2)|Plates.', 'No armor']),
  giftItems: rows(['Trusty ladle (1); Tin of biscuits with d6 uses', '', 'Cup stand (1)']),
  giftNames: ['Silver Spoon', 'Gold Cup', 'Copper Pot'],
  market: [{ id: 't1', label: 'Potions', rows: rows(['Healing draught 25sp', 'Odd tonic']) }]
}

test('the book\'s aisles come in the shop\'s order, less the coins', () => {
  expect(AISLES).toEqual(['kit', 'purse', 'weapons', 'armor'])
  expect(MARKET_PREFIX).toBe('Market:')
  expect(kitStock(TABLES.kit).map(i => [i.key, i.name, i.slots])).toEqual([['kit:0', '4 candles', 1], ['kit:1', 'A blanket', 1]])
  expect(purseStock(TABLES.purse).map(i => [i.name, i.slots, i.description])).toEqual([
    ['Tin cup', 1, ''], ['Ball of string', 0, ''], ['Blue thread', 0, ''], ['Lucky pebble', 0, 'Lucky pebble, smooth and round']
  ])
  expect(weaponStock(TABLES.weapons).map(i => [i.name, i.slots, i.damage, i.description])).toEqual([['Ladle', 1, 'd4', 'Long reach.'], ['Rolling pin', 2, 'd8', 'Held high.']])
  // Each class of armor once, a shield once, no "no armor"
  expect(armorStock(TABLES.armor).map(i => [i.name, i.kind, i.armor, i.slots])).toEqual([['Heavy', 'armor', 'heavy', 2], ['Shield', 'shield', 'shield', 2], ['Light', 'armor', 'light', 1]])
  const gifts = giftStock(TABLES.giftItems, TABLES.giftNames)
  expect(gifts.map(a => [a.id, a.label, a.items.map(i => i.name)])).toEqual([['gift-1', 'Silver Spoon', ['Trusty ladle', 'Tin of biscuits']], ['gift-3', 'Copper Pot', ['Cup stand']]])
  expect(marketRowStock(TABLES.market[0].rows, 't1').map(i => [i.name, i.price])).toEqual([['Healing draught', 25], ['Odd tonic', null]])
})

test('a Market table\'s aisle is named by what follows the prefix, else by its whole name', () => {
  expect(marketLabel('Market: Jams and jellies')).toBe('Jams and jellies')
  expect(marketLabel('Market:Pickles  ')).toBe('Pickles')
  expect(marketLabel('Market:')).toBe('Market:')
  expect(marketLabel('Market:   ')).toBe('Market:   ')
})

test('armor from a row of armor and a shield with no text of its own takes the class text from another row', () => {
  const armor = rows(['Heavy (2) with a Shield (2)', 'Heavy (2)|Plates.', 'Light (1)|Quilted.'])
  expect(armorStock(armor).map(i => [i.name, i.description ?? ''])).toEqual([['Heavy', 'Plates.'], ['Shield', ''], ['Light', 'Quilted.']])
})

test('the whole stock is priced, the GM\'s prices winning', () => {
  const aisles = stockFromTables(TABLES, { 'tin-cup': 2 })
  expect(aisles.map(a => a.id)).toEqual(['kit', 'purse', 'weapons', 'armor', 'gift-1', 'gift-3', 'market-t1'])
  const price = (aisle, name) => aisles.find(a => a.id === aisle).items.find(i => i.name === name).price
  expect(price('kit', 'A blanket')).toBe(1)
  expect(price('purse', 'Tin cup')).toBe(2)
  expect(price('purse', 'Blue thread')).toBe(5)
  expect(price('weapons', 'Ladle')).toBe(5)
  expect(price('weapons', 'Rolling pin')).toBe(20)
  expect(price('armor', 'Heavy')).toBe(50)
  expect(price('armor', 'Light')).toBe(20)
  expect(price('armor', 'Shield')).toBe(20)
  expect(price('gift-1', 'Trusty ladle')).toBe(10)
  expect(price('market-t1', 'Healing draught')).toBe(25)
  expect(price('market-t1', 'Odd tonic')).toBe(5)
  expect(aisles.find(a => a.id === 'market-t1').label).toBe('Potions')
  // Every key is unique
  const keys = aisles.flatMap(a => a.items.map(i => i.key))
  expect(new Set(keys).size).toBe(keys.length)
  // Empty tables make no aisles
  expect(stockFromTables({})).toEqual([])
})

test('the search keeps the items that have the words', () => {
  const aisles = stockFromTables(TABLES)
  const found = filterStock(aisles, '  CUP ')
  expect(found.map(a => [a.id, a.items.map(i => i.name)])).toEqual([['purse', ['Tin cup']], ['gift-3', ['Cup stand']]])
  expect(filterStock(aisles, 'smooth').flatMap(a => a.items.map(i => i.name))).toEqual(['Lucky pebble'])
  expect(filterStock(aisles, '')).toBe(aisles)
})

test('a bought item is one of the thing, with its cost, from the market', () => {
  const aisles = stockFromTables(TABLES)
  const heavy = aisles.find(a => a.id === 'armor').items[0]
  const strings = { armorItem: ({ kind }) => `${kind} armor` }
  const [data] = itemData([boughtItem(heavy, { cost: '50 sp' })], strings)
  expect(data).toMatchObject({ name: 'Heavy armor', type: 'item', system: { quantity: 1, weight: 2, cost: '50 sp', description: '<p>Pots and pans.</p>' }, flags: { 'pumpkin-coach': { source: 'market' } } })
  const ladle = aisles.find(a => a.id === 'weapons').items[0]
  expect(itemData([boughtItem(ladle, { cost: '5 sp' })], strings)[0].system.roll).toEqual({ diceNum: 1, diceSize: 'd4', diceBonus: '' })
})

test("a stock item's Armor, for its row's Armor line: the book's by class, a GM's thing by its own", () => {
  const [heavy, shield, light] = armorStock(TABLES.armor)
  expect([stockArmor(heavy), stockArmor(shield), stockArmor(light)]).toEqual([2, 1, 1])
  expect(stockArmor({ armor: null, data: { system: { armor: 2 } } })).toBe(2)
  expect(stockArmor({ armor: null, data: { system: { armor: 0 } } })).toBe(0)
  expect(stockArmor(weaponStock(TABLES.weapons)[0])).toBe(0)
  expect(stockArmor(null)).toBe(0)
})
