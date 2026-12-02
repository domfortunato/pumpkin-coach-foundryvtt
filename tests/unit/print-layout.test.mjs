// The print page's arithmetic, over invented values.
import { expect, test } from 'vitest'
import { FEATURE_ROWS, GIFT_FIT, PAGE, PURSE_COLUMN_ROWS, PURSE_ROWS, STORY_FIT, absoluteUrl, capRows, diceBoxes, fitZone, flatText, isAbsolute, portraitOf, splitColumns } from '../../scripts/sheet/print-layout.mjs'

test('the page is the A4 and Letter intersection, and the caps are set', () => {
  expect(PAGE).toEqual({ width: 186, height: 261 })
  expect(PURSE_ROWS).toBeGreaterThan(FEATURE_ROWS)
  expect(PURSE_ROWS % PURSE_COLUMN_ROWS).toBe(0)
})

test('the purse splits into lists of so many rows, the first list first', () => {
  expect(splitColumns(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']])
  expect(splitColumns(['a', 'b'], 7)).toEqual([['a', 'b']])
  expect(splitColumns([], 7)).toEqual([[]])
  expect(splitColumns(undefined, 7)).toEqual([[]])
})

test('each fit step is no roomier than the one before it', () => {
  for (const steps of [GIFT_FIT, STORY_FIT]) {
    for (let i = 1; i < steps.length; i++) {
      for (const key of Object.keys(steps[0])) expect(steps[i][key]).toBeLessThanOrEqual(steps[i - 1][key])
    }
  }
  expect(GIFT_FIT.at(-1)).toEqual({ intro: 1, items: 1, at: 3, mishap: 1 })
  expect(STORY_FIT.at(-1)).toEqual({ story: 3 })
})

/** A zone whose content is 20 px a line of `at`, in a box of `room` px. */
const zone = room => {
  const props = {}
  return { props, clientHeight: room, style: { setProperty: (k, v) => { props[k] = v } }, get scrollHeight () { return Number(props['--at'] ?? 3) * 20 } }
}

test('a zone keeps the roomiest step that fits its box, or the tightest when none does', () => {
  const steps = [{ at: 8 }, { at: 5 }, { at: 3 }]
  const roomy = zone(200)
  expect(fitZone(roomy, steps)).toEqual({ at: 8 })
  expect(roomy.props['--at']).toBe('8')
  const middling = zone(110)
  expect(fitZone(middling, steps)).toEqual({ at: 5 })
  const tight = zone(10)
  expect(fitZone(tight, steps)).toEqual({ at: 3 })
  expect(tight.props['--at']).toBe('3')
  expect(fitZone(null, steps)).toBe(null)
  expect(fitZone(zone(10), [])).toBe(null)
})

test('rows past the cap are counted, not shown', () => {
  const rows = ['a', 'b', 'c', 'd']
  expect(capRows(rows, 3)).toEqual({ rows: ['a', 'b', 'c'], more: 1 })
  expect(capRows(rows, 10)).toEqual({ rows, more: 0 })
  expect(capRows(rows, 0)).toEqual({ rows: [], more: 4 })
  expect(capRows(undefined, 3)).toEqual({ rows: [], more: 0 })
})

test('the portrait falls back from the blank picture to the token, then to none', () => {
  const blank = 'icons/blank.svg'
  expect(portraitOf({ img: 'faces/fern.png', tokenImg: 'tokens/fern.png', blank })).toBe('faces/fern.png')
  expect(portraitOf({ img: blank, tokenImg: 'tokens/fern.png', blank })).toBe('tokens/fern.png')
  expect(portraitOf({ img: blank, tokenImg: blank, blank })).toBe('')
  expect(portraitOf({ img: '', tokenImg: undefined, blank })).toBe('')
  expect(portraitOf()).toBe('')
})

test('a URL of its own passes through; a path takes the route and the origin', () => {
  const route = p => `/prefix/${p}`
  const origin = 'https://vtt.example/'
  expect(isAbsolute('https://cdn.example/a.png')).toBe(true)
  expect(isAbsolute('//cdn.example/a.png')).toBe(true)
  expect(isAbsolute('data:image/png;base64,AAAA')).toBe(true)
  expect(isAbsolute('systems/x/a.png')).toBe(false)
  expect(absoluteUrl('https://cdn.example/a.png', { route, origin })).toBe('https://cdn.example/a.png')
  expect(absoluteUrl('systems/x/a.png', { route, origin })).toBe('https://vtt.example/prefix/systems/x/a.png')
  expect(absoluteUrl('', { route, origin })).toBe('')
  expect(absoluteUrl('a b.png', { origin })).toBe('https://vtt.example/a%20b.png')
})

test('enriched HTML flattens to one run of text', () => {
  expect(flatText('<p>Kind &amp; <b>brave</b>.</p><p>Loves&nbsp;cake</p>')).toBe('Kind & brave. Loves cake')
  expect(flatText('one<br>two<ul><li>three</li><li>four</li></ul>')).toBe('one two three four')
  expect(flatText('&lt;tag&gt; &quot;q&quot; &#39;s&#039;')).toBe('<tag> "q" \'s\'')
  expect(flatText('  spaced \n out ')).toBe('spaced out')
  expect(flatText(null)).toBe('')
})

test('the dice boxes carry their labels and dim past the level', () => {
  const keys = ['one', 'two', 'three', 'four', 'extra']
  const boxes = diceBoxes(keys, { two: true, extra: true }, 2, { extra: true })
  expect(boxes.map(b => b.label)).toEqual(['I', 'II', 'III', 'IV', '+'])
  expect(boxes.map(b => b.checked)).toEqual([false, true, false, false, true])
  expect(boxes.map(b => b.beyond)).toEqual([false, false, true, true, false])
  const own = diceBoxes(keys, null, 4, { numerals: ['1', '2', '3', '4'], extraLabel: 'Extra', extra: true })
  expect(own.map(b => b.label)).toEqual(['1', '2', '3', '4', 'Extra'])
  expect(own.every(b => !b.beyond && !b.checked)).toBe(true)
})

test('dice boxes past a set count are beyond, the extra one included', () => {
  const keys = ['one', 'two', 'three', 'four', 'extra']
  expect(diceBoxes(keys, null, 1, { available: 2 }).map(b => b.beyond)).toEqual([false, false, true, true, true])
  expect(diceBoxes(keys, null, 1, { available: 5 }).map(b => b.beyond)).toEqual([false, false, false, false, false])
  // The extra box is hers only when she has it (her Gift, or a grant).
  expect(diceBoxes(keys, null, 2).map(b => b.beyond)).toEqual([false, false, true, true, true])
  expect(diceBoxes(keys, null, 2, { extra: true }).map(b => b.beyond)).toEqual([false, false, true, true, false])
  expect(diceBoxes(keys, null, 2).map(b => b.isExtra)).toEqual([false, false, false, false, true])
})
