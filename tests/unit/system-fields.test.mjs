// The field map's own helpers; its paths are held against the data models in models.test.mjs.
import { expect, test } from 'vitest'
import { armorLine, armorOverrideFor, armorOverrideTyped, dieGlyph, levelOf, ownershipDefault, princessTokenDefaults, rollFormula, slotsOf, tokenRenames } from '../../scripts/system-fields.mjs'
import { armorParagraph } from '../../scripts/sheet/item-rows.mjs'

// The language's format, as a stand-in: the key and the number it was given.
const format = (key, data) => `${key}=${data.n}`

test("an armor's or a shield's description ends with the Armor it gives, and nothing for none", () => {
  expect(armorLine(2, format)).toBe('PUMPKINCOACH.Sheet.ArmorLine=2')
  expect(armorLine(1, format)).toBe('PUMPKINCOACH.Sheet.ArmorLine=1')
  expect(armorLine('3', format)).toBe('PUMPKINCOACH.Sheet.ArmorLine=3')
  expect(armorLine(0, format)).toBe('')
  expect(armorLine(-1, format)).toBe('')
  expect(armorLine(undefined, format)).toBe('')
  // As the description's last paragraph, its words escaped.
  expect(armorParagraph(2, format)).toBe('<p class="pc-armor-line" data-pc-armor="2">PUMPKINCOACH.Sheet.ArmorLine=2</p>')
  expect(armorParagraph(1, () => 'Kettle <lid>')).toBe('<p class="pc-armor-line" data-pc-armor="1">Kettle &lt;lid&gt;</p>')
  expect(armorParagraph(0, format)).toBe('')
})

test('the level reads as a number, one at least', () => {
  expect(levelOf({ level: { value: '3' } })).toBe(3)
  expect(levelOf({ level: { value: 2.7 } })).toBe(2)
  expect(levelOf({ level: { value: '' } })).toBe(1)
  expect(levelOf({ level: { value: 0 } })).toBe(1)
  expect(levelOf(null)).toBe(1)
})

test('an item\'s die glyph: the die of its size, else the plain dice', () => {
  expect(dieGlyph({ diceSize: 'd6' })).toBe('fa-dice-d6')
  expect(dieGlyph({ diceSize: 'D20 ' })).toBe('fa-dice-d20')
  expect(dieGlyph({ diceSize: 'd3' })).toBe('fa-dice')
  expect(dieGlyph({ diceSize: '' })).toBe('fa-dice')
  expect(dieGlyph(null)).toBe('fa-dice')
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

test('her Armor set to a number keeps it by hand, unless it lands on what she wears', () => {
  // A number over what she wears is kept as the value typed over it, 0 included.
  expect(armorOverrideFor(3, { worn: 1, override: null })).toBe(3)
  expect(armorOverrideFor(0, { worn: 2, override: null })).toBe(0)
  // Landing on what she wears clears a value typed over it (the token route, as the sheet's steps).
  expect(armorOverrideFor(2, { worn: 2, override: 3 })).toBeNull()
  expect(armorOverrideFor(2, { worn: 2, override: 2 })).toBeNull()
  // A write that changes nothing is none.
  expect(armorOverrideFor(2, { worn: 2, override: null })).toBeUndefined()
  expect(armorOverrideFor(3, { worn: 1, override: 3 })).toBeUndefined()
  // Never below 0, and whole numbers only.
  expect(armorOverrideFor(-2, { worn: 1, override: null })).toBe(0)
  expect(armorOverrideFor(-1, { worn: 0, override: 1 })).toBeNull()
  expect(armorOverrideFor(2.7, { worn: 0, override: null })).toBe(2)
  expect(armorOverrideFor('x', { worn: 1, override: 2 })).toBe(0)
  expect(armorOverrideFor(1, {})).toBe(1)
})

test('a number typed in the shield\'s box follows the same rule, and an emptied box is what she wears', () => {
  // The box gives its text (the maintainer's ruling, 2026-12-04: typing what she wears clears the override).
  expect(armorOverrideTyped('1', { worn: 1, override: 2 })).toBeNull()
  expect(armorOverrideTyped(' 1 ', { worn: 1, override: 2 })).toBeNull()
  expect(armorOverrideTyped('2', { worn: 1, override: 2 })).toBeUndefined()
  expect(armorOverrideTyped('1', { worn: 1, override: null })).toBeUndefined()
  expect(armorOverrideTyped('3', { worn: 1, override: 2 })).toBe(3)
  expect(armorOverrideTyped('0', { worn: 1, override: null })).toBe(0)
  expect(armorOverrideTyped('1.5', { worn: 0, override: null })).toBe(1)
  // An emptied box counts as what she wears: cleared when a value was typed over it, even one equal
  // to it or 0, and nothing when none was (never a pinned 0 for a Princess wearing 1).
  expect(armorOverrideTyped('', { worn: 1, override: 3 })).toBeNull()
  expect(armorOverrideTyped('', { worn: 1, override: 1 })).toBeNull()
  expect(armorOverrideTyped('', { worn: 1, override: 0 })).toBeNull()
  expect(armorOverrideTyped('  ', { worn: 1, override: null })).toBeUndefined()
  expect(armorOverrideTyped('', {})).toBeUndefined()
})

test('a new Princess\'s token takes each default unless her data or the GM\'s overrides say otherwise', () => {
  const VALUES = { actorLink: true, disposition: 1, displayName: 50, 'sight.enabled': true }
  const ALL = { 'prototypeToken.actorLink': true, 'prototypeToken.disposition': 1, 'prototypeToken.displayName': 50, 'prototypeToken.sight.enabled': true }
  const without = (...paths) => Object.fromEntries(Object.entries(ALL).filter(([k]) => !paths.includes(k.replace('prototypeToken.', ''))))
  expect(princessTokenDefaults({ name: 'Plum' }, {}, VALUES)).toEqual(ALL)
  expect(princessTokenDefaults({ prototypeToken: { texture: { src: 'a.webp' } } }, undefined, VALUES)).toEqual(ALL)
  // A duplicate or an import keeps its own: Hostile, a name shown on hover, no sight, an unlinked token.
  expect(princessTokenDefaults({ prototypeToken: { actorLink: false, disposition: -1, displayName: 30, sight: { enabled: false } } }, {}, VALUES)).toEqual({})
  expect(princessTokenDefaults({ prototypeToken: { disposition: 0 } }, {}, VALUES)).toEqual(without('disposition'))
  expect(princessTokenDefaults({ prototypeToken: { displayName: 0 } }, {}, VALUES)).toEqual(without('displayName'))
  // A sight object without `enabled` (a range only) still takes it.
  expect(princessTokenDefaults({ prototypeToken: { sight: { range: 5 } } }, {}, VALUES)).toEqual(ALL)
  // The GM's Prototype Token Overrides, for her type or for every type, are core's to apply, field by field.
  expect(princessTokenDefaults({}, { character: { disposition: -1 } }, VALUES)).toEqual(without('disposition'))
  expect(princessTokenDefaults({}, { base: { disposition: 0 } }, VALUES)).toEqual(without('disposition'))
  expect(princessTokenDefaults({}, { base: {}, character: { displayName: 30 } }, VALUES)).toEqual(without('displayName'))
  expect(princessTokenDefaults({}, { base: { sight: { enabled: false } } }, VALUES)).toEqual(without('sight.enabled'))
  // An override cleared is saved as nothing, which overrides nothing.
  expect(princessTokenDefaults({}, { base: { disposition: null, sight: {} }, character: { displayName: undefined } }, VALUES)).toEqual(ALL)
})

test('a new document\'s default ownership: a new object, only when its data names no default', () => {
  const shared = { default: 0 }
  const own = ownershipDefault({ name: 'Plum' }, shared, 2)
  expect(own).toEqual({ default: 2 })
  expect(own).not.toBe(shared)
  expect(shared).toEqual({ default: 0 })
  // The player she is made for stays her owner.
  expect(ownershipDefault({ ownership: { abc: 3 } }, { abc: 3, default: 0 }, 2)).toEqual({ abc: 3, default: 2 })
  // A duplicate or a maker that names a default keeps it, None included.
  expect(ownershipDefault({ ownership: { default: 0 } }, { default: 0 }, 2)).toBeNull()
  expect(ownershipDefault({ ownership: { default: 1, abc: 3 } }, { default: 1, abc: 3 }, 2)).toBeNull()
  expect(ownershipDefault(undefined, undefined, 1)).toEqual({ default: 1 })
})

test('a rename carries the tokens still on the former name, and only those this user may change', () => {
  const token = (id, actorId, name, isOwner = true, actor) => ({ id, actorId, name, isOwner, actor })
  const tokens = [
    token('t1', 'a1', 'Plum'),
    token('t2', 'a1', 'The Teapot'), // named on purpose
    token('t3', 'a2', 'Plum'), // another actor's
    token('t4', 'a1', 'Plum', false), // not this user's to change
    token('t5', 'a1', 'Plum', true, { name: 'Plum' }), // unlinked, its own actor still on the old name
    token('t6', 'a1', 'Plum', true, { name: 'Damson' })
  ]
  expect(tokenRenames(tokens, 'a1', 'Plum', 'Damson')).toEqual([{ _id: 't1', name: 'Damson' }, { _id: 't6', name: 'Damson' }])
  expect(tokenRenames(tokens, 'a1', 'Gone', 'Damson')).toEqual([])
  expect(tokenRenames(undefined, 'a1', 'Plum', 'Damson')).toEqual([])
})
