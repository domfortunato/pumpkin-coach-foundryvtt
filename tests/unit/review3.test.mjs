// The pure parts of review #3's fixes, over invented values.
import { afterEach, expect, test } from 'vitest'
import { DIE_SIZES, dieOptions } from '../../scripts/system-fields.mjs'
import { clearedPaths } from '../../scripts/sheet/form-numbers.mjs'
import { arrivalData } from '../../scripts/give/offer-state.mjs'
import { plural } from '../../scripts/i18n.mjs'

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
