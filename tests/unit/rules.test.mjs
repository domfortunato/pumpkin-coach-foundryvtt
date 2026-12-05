// The generator's readings of table rows, over invented text in the book's shape. No book text here.
import { expect, test } from 'vitest'
import { ALL_SPECS } from '../../scripts/rulebook/catalogue.mjs'
import { ALL_TABLES, GIFT_FAMILIES, GIFT_KEYS, armorParts, armorText, bonusColumn, damageOf, giftItems, giftKeyFor, giftTalents, itemFromText, kitLine, offersOf, splitSlots } from '../../scripts/chargen/rules.mjs'
import { PRICES_TABLE } from '../../scripts/market/prices.mjs'
import { MAKER_TABLES } from '../../scripts/monsters/monster-maker.mjs'
import { AILMENT_TABLE } from '../../scripts/sheet/ailment-view.mjs'
import { CURSE_TABLE } from '../../scripts/sheet/curse-view.mjs'
import { WOUNDED_TABLE } from '../../scripts/sheet/damage-rules.mjs'
import { HP_TABLE } from '../../scripts/sheet/hp-view.mjs'
import { MAGIC_MISHAPS_TABLE, SPELLS_TABLE } from '../../scripts/sheet/magic-rules.mjs'
import { TRAUMA_TABLE } from '../../scripts/sheet/trauma-view.mjs'
import { VIRTUE_TABLE } from '../../scripts/sheet/virtue-view.mjs'

test('every table the generator looks up is in the catalogue, and every family it knows is a per-Gift one', () => {
  const names = new Set(ALL_SPECS.filter(t => t.name).map(t => t.name))
  for (const n of ALL_TABLES) expect(names.has(n), n).toBe(true)
  expect(new Set(ALL_TABLES).size).toBe(ALL_TABLES.length)
  const families = new Set(ALL_SPECS.filter(t => t.family).map(t => t.family))
  for (const f of Object.values(GIFT_FAMILIES)) expect(families.has(f), f).toBe(true)
})

test("every other table the system looks up by name is in the catalogue: the sheet's, the market's, magic's and the monster maker's", () => {
  // A name the catalogue does not have reads as a table not built, and its catalogue structure as none.
  const names = new Set(ALL_SPECS.filter(t => t.name).map(t => t.name))
  const looked = [AILMENT_TABLE, CURSE_TABLE, HP_TABLE, TRAUMA_TABLE, VIRTUE_TABLE, WOUNDED_TABLE, MAGIC_MISHAPS_TABLE, SPELLS_TABLE, PRICES_TABLE, ...MAKER_TABLES]
  for (const n of looked) expect(names.has(n), n).toBe(true)
})

test('a gift key is the start of each word of the name run together', () => {
  const keys = ['goldcup', 'silvspoon', 'copotlid']
  expect(giftKeyFor('Silver Spoon', keys)).toBe('silvspoon')
  expect(giftKeyFor('copper pot lid', keys)).toBe('copotlid')
  expect(giftKeyFor('Gold Cup', keys)).toBe('goldcup')
  expect(giftKeyFor('Silver', keys)).toBeNull()
  expect(giftKeyFor('Silver Spoon Polish', keys)).toBeNull()
  expect(giftKeyFor('', keys)).toBeNull()
  expect(giftKeyFor('Some Invented Gift', GIFT_KEYS)).toBeNull()
  expect(GIFT_KEYS.every(k => /^[a-z]+$/.test(k))).toBe(true)
})

test('slot markers and damage dice come out of an entry', () => {
  expect(splitSlots('Tin cup (1)')).toEqual({ text: 'Tin cup', slots: 1 })
  expect(splitSlots('Big drum (2) with sticks (1)')).toEqual({ text: 'Big drum with sticks', slots: 2 })
  expect(splitSlots('Lucky pebble')).toEqual({ text: 'Lucky pebble', slots: 0 })
  expect(damageOf('Ladle (d6 damage) for soup')).toEqual({ text: 'Ladle for soup', damage: 'd6' })
  expect(damageOf('Ladle d4 damage. Long.')).toEqual({ text: 'Ladle Long.', damage: 'd4' })
  expect(damageOf('Ladle')).toEqual({ text: 'Ladle', damage: null })
})

test('an item is named by its first clause, the whole kept when it runs on', () => {
  expect(itemFromText('Tin of biscuits (1) (d6 damage) with a tight lid.')).toEqual({ name: 'Tin of biscuits', description: 'Tin of biscuits with a tight lid', slots: 1, damage: 'd6' })
  expect(itemFromText('Lucky pebble')).toEqual({ name: 'Lucky pebble', description: '', slots: 0, damage: null })
  expect(itemFromText('token of your village, could be a ribbon or a stone')).toEqual({ name: 'Token of your village', description: 'token of your village, could be a ribbon or a stone', slots: 0, damage: null })
  expect(giftItems('Trusty ladle (1); Tin of biscuits with d6 uses; ').map(i => i.name)).toEqual(['Trusty ladle', 'Tin of biscuits'])
  expect(giftItems('').length).toBe(0)
})

test('the items of a Gift set with commas after their slot markers, or as sentences, are each their own thing', () => {
  // Commas after slot markers; what is left is a plain list of things.
  expect(giftItems('Button Tin (1), waxed thread, sack of old corks').map(i => [i.name, i.slots])).toEqual([['Button Tin', 1], ['Waxed thread', 0], ['Sack of old corks', 0]])
  // An "and" in what is left makes it one thing, named by its first word with the whole as its description.
  const mixed = giftItems('A crate of spoons and forks (1), a camp stove with grill, pot, and kettle (2), pegs, string, and cloth for kites')
  expect(mixed.map(i => [i.name, i.slots])).toEqual([['Crate of spoons and forks', 1], ['Camp stove', 2], ['Pegs', 0]])
  expect(mixed[1].description).toBe('a camp stove with grill, pot, and kettle')
  expect(mixed[2].description).toBe('pegs, string, and cloth for kites')
  // Sentences: a sentence that goes on about the thing before it is its description; the die is read whole.
  const told = giftItems('A battered family ladle which deals d6 damage. They come in copper, tin, or pewter. A borrowed apron, cap, glove or other kitchen badge.')
  expect(told).toEqual([
    { name: 'Battered family ladle', description: 'They come in copper, tin, or pewter.', slots: 0, damage: 'd6' },
    { name: 'Borrowed apron', description: 'A borrowed apron, cap, glove or other kitchen badge', slots: 0, damage: null }
  ])
  // One thing with a comma in it and no slot markers stays one thing.
  expect(giftItems('Whisk (1) with spare wires, a hook and a strap').length).toBe(1)
})

test('a Gift\'s talents are a short list, set apart by commas or semicolons', () => {
  expect(giftTalents('Stirring, Tasting, Plate Spinning.')).toEqual(['Stirring', 'Tasting', 'Plate Spinning'])
  expect(giftTalents('Polishing; Gleaming')).toEqual(['Polishing', 'Gleaming'])
  expect(giftTalents('')).toEqual([])
})

test('a kit line is a quantity to roll, or one item as written', () => {
  expect(kitLine('3d6 copper buttons')).toEqual({ name: 'Copper buttons', formula: '3d6', quantity: null, slots: 0 })
  expect(kitLine('2d4 + 1 ribbons (1)')).toEqual({ name: 'Ribbons', formula: '2d4+1', quantity: null, slots: 0 })
  expect(kitLine('4 candles (1)')).toEqual({ name: '4 candles', formula: null, quantity: 1, slots: 1 })
  expect(kitLine('a tin whistle')).toEqual({ name: 'A tin whistle', formula: null, quantity: 1, slots: 0 })
})

test('an armor row gives its class, its value and its items', () => {
  expect(armorParts('HEAVY (2) with a SHIELD (2)')).toEqual({ armor: 'heavy', word: 'Heavy', value: 2, slots: 2, shield: 2, shieldWord: 'Shield' })
  expect(armorParts('Light (1)')).toEqual({ armor: 'light', word: 'Light', value: 1, slots: 1, shield: null, shieldWord: null })
  expect(armorParts('Light')).toEqual({ armor: 'light', word: 'Light', value: 1, slots: 1, shield: null, shieldWord: null })
  expect(armorParts('No armor at all')).toEqual({ armor: null, word: null, value: 0, slots: 0, shield: null, shieldWord: null })
})

test('a bonus row names a column, any column, or none', () => {
  expect(bonusColumn('One more from column two.')).toBe(2)
  expect(bonusColumn('One more from Column Three')).toBe(3)
  expect(bonusColumn('One more from any column.')).toBe('any')
  expect(bonusColumn('Pick again.')).toBeNull()
})

test('offers', () => {
  expect(offersOf('Alba or Bran')).toEqual(['Alba', 'Bran'])
  expect(offersOf('Alba')).toEqual(['Alba'])
})

test('the text of a class of armor is that of the first row giving that class with text', () => {
  const rows = [{ name: 'Heavy (2) with a Shield (2)', description: '' }, { name: 'Heavy (2)', description: 'Plates.' }, { name: 'Light (1)', description: 'Quilted.' }]
  expect(armorText(rows, 'heavy')).toBe('Plates.')
  expect(armorText(rows, 'light')).toBe('Quilted.')
  expect(armorText(rows, null)).toBe('')
  expect(armorText(null, 'heavy')).toBe('')
})
