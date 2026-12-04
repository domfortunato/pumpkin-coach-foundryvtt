// The pure parts of review #3's fixes, over invented values.
import { afterEach, describe, expect, test } from 'vitest'
import { DIE_SIZES, armorFrom, dieOptions } from '../../scripts/system-fields.mjs'
import { clearedPaths } from '../../scripts/sheet/form-numbers.mjs'
import { arrivalData } from '../../scripts/give/offer-state.mjs'
import { plural } from '../../scripts/i18n.mjs'
import { itemEntries } from '../../scripts/changelog/audit.mjs'

test('the die select keeps a stored die the list does not offer, and selects it', () => {
  const d3 = dieOptions('d3', 'none')
  expect(d3.map(o => o.value)).toEqual(['', ...DIE_SIZES, 'd3'])
  expect(d3.filter(o => o.selected).map(o => o.value)).toEqual(['d3'])
  const d6 = dieOptions('D6', 'none')
  expect(d6.map(o => o.value)).toEqual(['', ...DIE_SIZES])
  expect(d6.find(o => o.selected).value).toBe('d6')
  expect(dieOptions(undefined, 'none').find(o => o.selected)).toEqual({ value: '', label: 'none', selected: true })
})

test('an emptied number box is left out only where the field may not be null', () => {
  const strict = new Set(['system.hp.value', 'system.quantity'])
  const flat = { 'system.hp.value': null, 'system.quantity': 3, 'system.notes': null, name: 'Kettle' }
  expect(clearedPaths(flat, p => strict.has(p))).toEqual(['system.hp.value'])
  expect(clearedPaths({}, () => true)).toEqual([])
  expect(clearedPaths(undefined, () => true)).toEqual([])
})

test('an item arriving on another Princess is given, at the bottom, never a creation step nor coins', () => {
  const scope = 'pumpkin-coach'
  const kit = { _id: 'abc', name: 'Ladle', type: 'item', sort: 300000, system: { quantity: 2 }, flags: { [scope]: { source: 'kit', other: 1 }, core: { x: 1 } } }
  const out = arrivalData(kit, { scope })
  expect(out).toMatchObject({ name: 'Ladle', sort: 0, system: { quantity: 2 }, flags: { [scope]: { source: 'given', other: 1 }, core: { x: 1 } } })
  expect(out._id).toBeUndefined()
  expect(kit.flags[scope].source).toBe('kit')
  expect(arrivalData({ name: 'Buttons', flags: { [scope]: { coins: true } } }, { scope })).toBeNull()
  expect(arrivalData(null, { scope })).toBeNull()
})

afterEach(() => { delete globalThis.game })

/** A language with `own` strings over English's `fallback`, as Foundry's Localization answers. */
const i18n = (own, fallback, select = n => (n === 1 ? 'one' : 'other')) => {
  const get = (o, k) => k.split('.').reduce((v, p) => v?.[p], o)
  return {
    pluralRules: { select },
    has: (k, fb = true) => typeof get(own, k) === 'string' || (fb && typeof get(fallback, k) === 'string'),
    format: (k, data) => String(get(own, k) ?? get(fallback, k) ?? k).replace(/\{(\w+)\}/g, (_, x) => data[x])
  }
}

test("a translation's own plural forms win over English's", () => {
  const en = { K: { one: '{n} picture', other: '{n} pictures' } }
  globalThis.game = { i18n: i18n({ K: { other: '{n} images' } }, en) }
  expect(plural('K', 1)).toBe('1 images')
  globalThis.game = { i18n: i18n({}, en) }
  expect(plural('K', 1)).toBe('1 picture')
  expect(plural('K', 2)).toBe('2 pictures')
})

describe('armorFrom: her Armor from what she carries, or a value typed over it', () => {
  const gear = (armor, equipped, type = 'item', name = 'Pot coat') => ({ type, name, system: { armor, equipped } })
  test('her best body armor, carried, whether or not it was ever equipped; a feature is no armor', () => {
    expect(armorFrom([gear(2, true), gear(1, true), gear(1, false), gear(3, true, 'feature')], null)).toEqual({ value: 2, worn: 2, overridden: false, fromGift: false })
    expect(armorFrom([gear(2, false)], null).value).toBe(2)
  })
  test('a value typed over it wins, and an empty one does not count', () => {
    expect(armorFrom([gear(2, true)], 0)).toEqual({ value: 0, worn: 2, overridden: true, fromGift: false })
    expect(armorFrom([gear(2, true)], '')).toEqual({ value: 2, worn: 2, overridden: false, fromGift: false })
  })
  test("a Gift's own Armor while she wears no armor: 1, then 2 from level 4; a shield counts toward it", () => {
    expect(armorFrom([], null, { gift: 'spriteag', level: 1 })).toEqual({ value: 1, worn: 1, overridden: false, fromGift: true })
    expect(armorFrom([], null, { gift: 'spriteag', level: 4 }).value).toBe(2)
    expect(armorFrom([gear(1, true, 'item', 'Shield')], null, { gift: 'spriteag', level: 4 })).toEqual({ value: 2, worn: 2, overridden: false, fromGift: true })
    expect(armorFrom([gear(1, true)], null, { gift: 'spriteag', level: 4 })).toEqual({ value: 1, worn: 1, overridden: false, fromGift: false })
    expect(armorFrom([gear(1, false)], null, { gift: 'spriteag', level: 1 })).toEqual({ value: 1, worn: 1, overridden: false, fromGift: false })
    expect(armorFrom([], null, { gift: 'kitchmag', level: 4 }).value).toBe(0)
  })
})

describe('the change log tells armor put on and taken off', () => {
  test('an equipped change is an entry with its new state', () => {
    expect(itemEntries({ 'system.equipped': false }, { name: 'Pot helmet', system: { equipped: true } })).toEqual([{ k: 'equip', name: 'Pot helmet', on: true }])
    expect(itemEntries({ 'system.equipped': true }, { name: 'Pot helmet', system: { equipped: true } })).toEqual([])
  })
})
