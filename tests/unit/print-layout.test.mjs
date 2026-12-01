// The print page's arithmetic, over invented values.
import { expect, test } from 'vitest'
import { FEATURE_ROWS, PAGE, PURSE_ROWS, absoluteUrl, capRows, diceBoxes, flatText, isAbsolute, portraitOf } from '../../scripts/sheet/print-layout.mjs'

test('the page is the A4 and Letter intersection, and the caps are set', () => {
  expect(PAGE).toEqual({ width: 186, height: 261 })
  expect(PURSE_ROWS).toBeGreaterThan(FEATURE_ROWS)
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
  const boxes = diceBoxes(keys, { two: true, extra: true }, 2)
  expect(boxes.map(b => b.label)).toEqual(['I', 'II', 'III', 'IV', '+'])
  expect(boxes.map(b => b.checked)).toEqual([false, true, false, false, true])
  expect(boxes.map(b => b.beyond)).toEqual([false, false, true, true, false])
  const own = diceBoxes(keys, null, 4, { numerals: ['1', '2', '3', '4'], extraLabel: 'Extra' })
  expect(own.map(b => b.label)).toEqual(['1', '2', '3', '4', 'Extra'])
  expect(own.every(b => !b.beyond && !b.checked)).toBe(true)
})

test('dice boxes past a set count are beyond, the extra one included', () => {
  const keys = ['one', 'two', 'three', 'four', 'extra']
  expect(diceBoxes(keys, null, 1, { available: 2 }).map(b => b.beyond)).toEqual([false, false, true, true, true])
  expect(diceBoxes(keys, null, 1, { available: 5 }).map(b => b.beyond)).toEqual([false, false, false, false, false])
  expect(diceBoxes(keys, null, 2).map(b => b.beyond)).toEqual([false, false, true, true, false])
})
