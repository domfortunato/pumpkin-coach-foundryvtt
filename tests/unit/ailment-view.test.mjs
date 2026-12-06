import { expect, test } from 'vitest'
import { ailmentBadges, ailmentTexts, ailmentTip } from '../../scripts/sheet/ailment-view.mjs'

// Invented text in the page's shape: a heading, a lead-in, one sentence an Ailment, then how they end, then the page number.
const page = 'Ailments Kitchen mishaps leave marks on a cook. Each one spoils a single Virtue: Weary cooks drop the ladle when lifting. Woozy cooks spill the soup when pouring. Befuddled cooks forget the salt when seasoning. A nap usually clears them. A stubborn one may need a cup of mint tea. 12'

test('each Ailment is its own sentence, and how they end is the text after the last', () => {
  const t = ailmentTexts([{ name: page, description: '', range: [1, 1] }])
  expect(t.weary).toEqual({ effect: 'Weary cooks drop the ladle when lifting.', cure: 'A nap usually clears them. A stubborn one may need a cup of mint tea.' })
  expect(t.woozy.effect).toBe('Woozy cooks spill the soup when pouring.')
  expect(t.befuddled.effect).toBe('Befuddled cooks forget the salt when seasoning.')
  expect(ailmentTip(t.woozy)).toBe('Woozy cooks spill the soup when pouring. A nap usually clears them. A stubborn one may need a cup of mint tea.')
})

test('a word that only starts with an Ailment is not it', () => {
  const t = ailmentTexts([{ name: 'Weariness comes later. Weary cooks nap. Rest ends it.', range: [1, 1] }])
  expect(t.weary).toEqual({ effect: 'Weary cooks nap.', cure: 'Rest ends it.' })
})

test('unbuilt, or with no Ailment named, there is nothing', () => {
  expect(ailmentTexts([])).toEqual({})
  expect(ailmentTexts(null)).toEqual({})
  expect(ailmentTexts([{ name: 'Nothing here to see.', range: [1, 1] }])).toEqual({})
  expect(ailmentTip(undefined)).toBe('')
})

test("a roll card keeps her Ailments in the sheet's order, each with its sentence of the GM's table, or none while unbuilt", () => {
  const t = ailmentTexts([{ name: page, description: '', range: [1, 1] }])
  expect(ailmentBadges({ befuddled: true, weary: true, woozy: false }, t)).toEqual([
    { key: 'weary', tip: 'Weary cooks drop the ladle when lifting.' },
    { key: 'befuddled', tip: 'Befuddled cooks forget the salt when seasoning.' }
  ])
  expect(ailmentBadges({ woozy: true }, {})).toEqual([{ key: 'woozy', tip: '' }])
  expect(ailmentBadges({ weary: false }, t)).toEqual([])
  expect(ailmentBadges(undefined, t)).toEqual([])
})
