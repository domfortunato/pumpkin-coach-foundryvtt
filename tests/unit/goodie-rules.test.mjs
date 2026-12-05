// The goodies: the list of six read from an ability's words, over invented text. No book text here.
import { expect, test } from 'vitest'
import { goodieChoices, goodieFaces, goodieNames, goodieOf, isGoodie } from '../../scripts/sheet/goodie-rules.mjs'
import { castSource } from '../../scripts/sheet/magic-rules.mjs'
import { canHaveUses } from '../../scripts/sheet/uses-rules.mjs'
import { GIFT_GOODIES } from '../../scripts/system-fields.mjs'
import { GIFT_KEYS } from '../../scripts/chargen/rules.mjs'

const WORDS = 'Keep up to [DICE] buns in your apron (ask on pages 12–13). They go stale. // **1–Soup Storm 2–Whisk & Whirl 3–Kettle 4–Crumb 5–Hot Ladle 6–Second Plate**'
const SPELLS = ['Soup Storm', 'Whisk & Whirl', 'Kettle', 'Crumb', 'Hot Ladle', 'Second Plate', 'Kettle Drum'].map(name => ({ name, range: 'Nearby', save: '', text: `${name} does [SUM].` }))

test('the six names are read by their faces, a page range and the marks apart', () => {
  expect(goodieNames(WORDS)).toEqual({ 1: 'Soup Storm', 2: 'Whisk & Whirl', 3: 'Kettle', 4: 'Crumb', 5: 'Hot Ladle', 6: 'Second Plate' })
  expect(goodieNames('1-Tea, 2-Jam, 3-Rye, 4-Oat, 5-Fig, 6-Nut.')).toEqual({ 1: 'Tea', 2: 'Jam', 3: 'Rye', 4: 'Oat', 5: 'Fig', 6: 'Nut' })
  expect(goodieNames('Roll 1–2 dice and hope.')).toBeNull()
  expect(goodieNames('1–Tea 2–Jam 3–Rye')).toBeNull()
  expect(goodieNames('')).toBeNull()
})

test('each face is a spell of the world, or there is no list at all', () => {
  const faces = goodieFaces(WORDS, SPELLS)
  expect(faces[3].name).toBe('Kettle')
  expect(faces[2].name).toBe('Whisk & Whirl')
  expect(goodieFaces(WORDS.replace('Whisk & Whirl', 'whisk and  whirl'), SPELLS)).toBeNull()
  expect(goodieFaces(WORDS.replace('Hot Ladle', 'hot  ladle'), SPELLS)[5].name).toBe('Hot Ladle')
  expect(goodieFaces(WORDS, SPELLS.slice(1))).toBeNull()
  expect(goodieFaces('no list', SPELLS)).toBeNull()
})

test('a roll offers one spell for each face rolled, each once', () => {
  const faces = goodieFaces(WORDS, SPELLS)
  expect(goodieChoices(faces, [4]).map(c => c.spell.name)).toEqual(['Crumb'])
  expect(goodieChoices(faces, [6, 1, 6]).map(c => [c.face, c.spell.name])).toEqual([[6, 'Second Plate'], [1, 'Soup Storm']])
  expect(goodieChoices(null, [3])).toEqual([])
})

test('a goodie is a thing that keeps its dice: it casts as one and has no uses', () => {
  const goodie = { type: 'item', name: 'Bun', system: { goodie: { sum: 7, dice: 2 }, spells: [{ key: 'kettle', name: 'Kettle' }] } }
  const plain = { type: 'item', name: 'Bun', system: { goodie: { sum: 0, dice: 0 } } }
  expect(isGoodie(goodie)).toBe(true)
  expect(goodieOf(goodie)).toEqual({ sum: 7, dice: 2 })
  expect(isGoodie(plain)).toBe(false)
  expect(goodieOf(plain)).toBeNull()
  expect(castSource(goodie)).toBe('goodie')
  expect(castSource(plain)).toBeNull()
  expect(canHaveUses(goodie)).toBe(false)
})

test('the Gifts that bake are Gifts, and name one of the four abilities', () => {
  for (const [key, spec] of Object.entries(GIFT_GOODIES)) {
    expect(GIFT_KEYS.includes(key), key).toBe(true)
    expect(spec.ability >= 1 && spec.ability <= 4, key).toBe(true)
  }
})
