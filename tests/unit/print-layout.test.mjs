// The print page's arithmetic, over invented values.
import { expect, test } from 'vitest'
import { FEATURE_ROWS, GIFT_FIT, HEAD2_FIT, LINE_FIT, NAME_FIT, PAGE, PURSE_COLUMN_ROWS, PURSE_ROWS, ROMAN, STORY_FIT, VIRTUE_FIT, absoluteUrl, capRows, clampToBox, diceBoxes, diceCount, fitLine, fitZone, flatText, fullUses, heartBoxes, isAbsolute, nameFit, portraitOf, splitColumns, talentParts, wholeLines } from '../../scripts/sheet/print-layout.mjs'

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
  expect(GIFT_FIT.at(-1)).toEqual({ intro: 1, items: 1, at: 3 })
  expect(STORY_FIT.at(-1)).toEqual({ story: 3 })
})

test('the Gift column fits no Mishaps, and its first step gives the abilities more room than one page did', () => {
  // The Mishaps print whole on page 2: no step sets a line count for them.
  expect(GIFT_FIT.every(step => !('mishap' in step))).toBe(true)
  for (const step of GIFT_FIT) expect(Object.keys(step).sort()).toEqual(['at', 'intro', 'items'])
  // The one-page sheet's roomiest step was 8 lines an ability and 4 for the introduction.
  expect(GIFT_FIT[0].at).toBeGreaterThan(8)
  expect(GIFT_FIT[0].intro).toBeGreaterThanOrEqual(4)
  // Its curses field gone to page 2, the Story column's roomiest step is roomier too.
  expect(STORY_FIT[0].story).toBeGreaterThan(5)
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

test('the extra dice box is beyond until she has it', () => {
  const keys = ['one', 'two', 'three', 'four', 'extra']
  // The extra box is hers only when she has it (her Gift, or a grant).
  expect(diceBoxes(keys, null, 2).map(b => b.beyond)).toEqual([false, false, true, true, true])
  expect(diceBoxes(keys, null, 2, { extra: true }).map(b => b.beyond)).toEqual([false, false, true, true, false])
  expect(diceBoxes(keys, null, 2).map(b => b.isExtra)).toEqual([false, false, false, false, true])
})

test('the Heart Dice boxes keep their three groups, each box labelled and ticked as stored', () => {
  const groups = { level: ['heart1', 'heart2', 'extraHeart'], bonus: ['bonusHeart'], care: ['care1', 'care2', 'care3'] }
  const page = heartBoxes(groups, { heart2: true, extraHeart: true, care3: true }, { extraLabel: '+', bonusLabel: 'B' })
  // In box order, as the print page lays them out flat.
  expect(Object.keys(page)).toEqual(['level', 'bonus', 'care'])
  expect(page.level).toEqual([
    { key: 'heart1', label: 'I', checked: false },
    { key: 'heart2', label: 'II', checked: true },
    { key: 'extraHeart', label: '+', checked: true }
  ])
  expect(page.bonus).toEqual([{ key: 'bonusHeart', label: 'B', checked: false }])
  expect(page.care.map(b => b.label)).toEqual(['1', '2', '3'])
  expect(page.care.map(b => b.checked)).toEqual([false, false, true])
  // The sheet passes its own words for the extra die and the Bonus Die.
  const sheet = heartBoxes(groups, null, { extraLabel: 'Spare', bonusLabel: 'Treat' })
  expect(sheet.level.map(b => b.label)).toEqual(['I', 'II', 'Spare'])
  expect(sheet.bonus.map(b => b.label)).toEqual(['Treat'])
  expect(Object.values(sheet).flat().some(b => b.checked)).toBe(false)
  const empty = heartBoxes({ level: [], bonus: [], care: [] }, {}, { extraLabel: '+', bonusLabel: 'B' })
  expect(empty).toEqual({ level: [], bonus: [], care: [] })
})

test('four Level dice are numbered I to IV, the numerals every dice box and Trauma box shares', () => {
  expect(ROMAN).toEqual(['I', 'II', 'III', 'IV'])
  const level = ['heart1', 'heart2', 'heart3', 'heart4', 'extraHeart']
  expect(heartBoxes({ level, bonus: [], care: [] }, {}, { extraLabel: '+', bonusLabel: 'B' }).level.map(b => b.label)).toEqual([...ROMAN, '+'])
})

/** A one-line text 15 px wide a point of its size, in a box of `room` px. */
const line = room => {
  const style = { fontSize: '' }
  return { style, clientWidth: room, get scrollWidth () { return Math.max(room, parseFloat(style.fontSize) * 15) } }
}

test('a long name steps down to fit its width, never below the smallest size', () => {
  expect(fitLine(line(400))).toBe(NAME_FIT.max)
  const longer = line(300)
  expect(fitLine(longer)).toBe(20)
  expect(longer.style.fontSize).toBe('20pt')
  expect(fitLine(line(50))).toBe(NAME_FIT.min)
  expect(fitLine(null)).toBe(null)
})

/** A face half a pixel wide per letter and point (a stand-in for the print page's measuring span). */
const halfPx = (text, pt) => text.length * pt * 0.5
/** Page 1's fit with its second line as large as its first, to read the breaks alone. */
const EVEN = { ...NAME_FIT, second: 1, lead: ' of ' }

test("a name too long for one line takes two at its full size, the name form's joining words starting the second", () => {
  const name = 'Princess Teacup of Umber Tarn'
  expect(nameFit(name, halfPx, 400, EVEN)).toEqual({ size: 22, second: null, text: name, lines: 1, fits: true })
  // 319 px on one line: two lines, still 22pt, her title and name above "of" and her realm.
  expect(nameFit(name, halfPx, 200, EVEN)).toEqual({ size: 22, second: 22, text: 'Princess Teacup\nof Umber Tarn', lines: 2, fits: true })
  // No realm: balanced over two lines.
  expect(nameFit('Princess Teacup Marmalade Crumpet', halfPx, 220, EVEN).text).toBe('Princess Teacup\nMarmalade Crumpet')
})

test('her title and name too long for a line of their own: the whole balanced over two lines before any step down', () => {
  // Before "of", her first line would need 363px of 300: balanced whole, still 22pt.
  expect(nameFit('Princess Teacup Marmalade Crumpet of Umber Tarn', halfPx, 300, EVEN))
    .toEqual({ size: 22, second: 22, text: 'Princess Teacup Marmalade\nCrumpet of Umber Tarn', lines: 2, fits: true })
  // No two lines fit at 22pt either way: stepped down to the largest size where two do.
  expect(nameFit('Princess Teacup of Umber Tarn', halfPx, 120, EVEN))
    .toEqual({ size: 16, second: 16, text: 'Princess Teacup\nof Umber Tarn', lines: 2, fits: true })
})

test("page 1's second line is three quarters of the first's size, and is measured at it", () => {
  expect(NAME_FIT).toEqual({ max: 22, min: 14, step: 0.5, second: 0.75 })
  const fit = { ...NAME_FIT, lead: ' of ' }
  // Her realm at 16.5pt: 13 letters take 107px where 22pt would take 143.
  expect(nameFit('Princess Teacup of Umber Tarn', halfPx, 170, fit)).toEqual({ size: 22, second: 16.5, text: 'Princess Teacup\nof Umber Tarn', lines: 2, fits: true })
  // A realm too wide at 22pt fits at the smaller size, so the name keeps its size.
  expect(nameFit('Princess Teacup of the Lower Pantry Shelves', halfPx, 230, { ...fit, second: 1 }).size).toBeLessThan(22)
  expect(nameFit('Princess Teacup of the Lower Pantry Shelves', halfPx, 230, fit)).toEqual({ size: 22, second: 16.5, text: 'Princess Teacup\nof the Lower Pantry Shelves', lines: 2, fits: true })
  // Stepped down, the second line follows at the same share.
  const small = nameFit('Princess Teacup of Umber Tarn', halfPx, 120, fit)
  expect(small.second).toBe(small.size * 0.75)
  expect(small.text).toBe('Princess Teacup\nof Umber Tarn')
})

test("the name form's joining words never end a line, at any width, on either page", () => {
  const names = ['Princess Teacup of Umber Tarn', 'Princess Teacup Marmalade Crumpet of Umber Tarn', 'Princess Scone of Jam of the Lower Pantry Shelves']
  for (const name of names) {
    for (let width = 30; width <= 420; width += 10) {
      const fits = [[name, { ...NAME_FIT, lead: ' of ' }], [name, EVEN], [`${name} · Gold Cup`, { ...HEAD2_FIT, joiner: ' · ', lead: ' of ' }]]
      for (const [text, fit] of fits) {
        const out = nameFit(text, halfPx, width, fit)
        const rows = out.text.split('\n')
        expect(rows.some(r => /(^| )of$/.test(r)), `${text} at ${width}px: ${JSON.stringify(rows)}`).toBe(false)
        expect(rows.length).toBeLessThanOrEqual(2)
        expect(rows.join(' ')).toBe(text)
      }
    }
  }
  // Words of more than one: each space inside them is bound too.
  expect(nameFit('Princess Teacup de la Umber Tarn', halfPx, 200, { ...EVEN, lead: ' de la ' }).text).toBe('Princess Teacup\nde la Umber Tarn')
})

test('a name that fits nowhere stops at the smallest size, the first line filled as full as it fits, for its ellipsis to cut', () => {
  const out = nameFit('Princess Teacup of Umber Tarn', halfPx, 50, EVEN)
  expect(out).toEqual({ size: 14, second: 14, text: 'Princess\nTeacup of Umber Tarn', lines: 2, fits: false })
  // The first line is filled as full as it fits, not left at a balanced break's narrower first line.
  const long = nameFit('Princess Teacup Marmalade Crumpet Scone Jam Butter Tart', halfPx, 200, { ...NAME_FIT, second: 1 })
  expect(long).toEqual({ size: 14, second: 14, text: 'Princess Teacup Marmalade\nCrumpet Scone Jam Butter Tart', lines: 2, fits: false })
  // One word wider than the box: one line, for its ellipsis.
  expect(nameFit('Featherstonehaughington', halfPx, 50, EVEN)).toMatchObject({ lines: 1, fits: false, size: 14 })
})

test("page 2's running head puts her Gift on a second line when the whole does not fit", () => {
  expect(HEAD2_FIT).toEqual({ max: 12, min: 9, step: 0.5 })
  const head = 'Princess Teacup of Umber Tarn · Gold Cup'
  expect(nameFit(head, halfPx, 300, { ...HEAD2_FIT, joiner: ' · ', lead: ' of ' }).lines).toBe(1)
  // The joiner stays on the first line here; the page leaves a joiner that is no word off its end (print.mjs fitName).
  expect(nameFit(head, halfPx, 200, { ...HEAD2_FIT, joiner: ' · ', lead: ' of ' })).toEqual({ size: 12, second: 12, text: 'Princess Teacup of Umber Tarn ·\nGold Cup', lines: 2, fits: true })
})

test('the level line starts at 12.5pt and steps down to fit, to 9.5pt at the least', () => {
  expect(LINE_FIT).toEqual({ max: 12.5, min: 9.5 })
  expect(fitLine(line(300), LINE_FIT)).toBe(12.5)
  // 15 px a point: 10.5pt is the first size within 160 px (and its pixel of rounding).
  const longer = line(160)
  expect(fitLine(longer, LINE_FIT)).toBe(10.5)
  expect(longer.style.fontSize).toBe('10.5pt')
  expect(fitLine(line(50), LINE_FIT)).toBe(9.5)
})

test('the Virtue names start at 9pt and step down to fit their column', () => {
  expect(VIRTUE_FIT.max).toBe(9)
  expect(VIRTUE_FIT.min).toBeLessThan(VIRTUE_FIT.max)
  expect(fitLine(line(200), VIRTUE_FIT)).toBe(9)
  expect(fitLine(line(120), VIRTUE_FIT)).toBe(8)
  expect(fitLine(line(10), VIRTUE_FIT)).toBe(VIRTUE_FIT.min)
})

test('a box holds so many whole lines, a pixel of rounding allowed', () => {
  expect(wholeLines(60, 15)).toBe(4)
  expect(wholeLines(59, 15)).toBe(4)
  expect(wholeLines(58, 15)).toBe(3)
  expect(wholeLines(14, 15)).toBe(1)
  expect(wholeLines(0, 15)).toBe(0)
  expect(wholeLines(-30, 15)).toBe(0)
  expect(wholeLines(60, 0)).toBe(0)
  expect(wholeLines(undefined, 15)).toBe(0)
})

/** A box `room` px tall whose custom properties are kept. */
const box = room => {
  const props = {}
  return { props, clientHeight: room, style: { setProperty: (k, v) => { props[k] = v } } }
}

test('a text is clamped to the whole lines its box holds, one at the least', () => {
  const roomy = box(90)
  expect(clampToBox(roomy, 15)).toBe(6)
  expect(roomy.props['--lines']).toBe('6')
  const between = box(50)
  expect(clampToBox(between, 15)).toBe(3)
  const squeezed = box(4)
  expect(clampToBox(squeezed, 15)).toBe(1)
  expect(squeezed.props['--lines']).toBe('1')
  expect(clampToBox(null, 15)).toBe(null)
})

test("the Talents section names each part's source, and leaves out a part with nothing in it", () => {
  const labels = { gift: 'From the copper kettle', other: 'Besides' }
  expect(talentParts({ gift: 'ladle tossing, kettle humming and spoon balancing', other: 'tin cup stacking' }, labels)).toEqual([
    { key: 'gift', label: 'From the copper kettle', text: 'ladle tossing, kettle humming and spoon balancing' },
    { key: 'other', label: 'Besides', text: 'tin cup stacking' }
  ])
  // No Gift, or its talents table not built: only her other talents.
  expect(talentParts({ gift: '', other: ' tin cup stacking ' }, labels)).toEqual([{ key: 'other', label: 'Besides', text: 'tin cup stacking' }])
  expect(talentParts({ gift: 'ladle tossing', other: '' }, labels).map(p => p.key)).toEqual(['gift'])
  expect(talentParts({ gift: '  ', other: null }, labels)).toEqual([])
  expect(talentParts()).toEqual([])
})

test("the paper starts a thing's uses full", () => {
  expect(fullUses({ value: 2, max: 6 })).toEqual({ value: 6, max: 6 })
  expect(fullUses(null)).toBe(null)
})

test("a row's count says how many dice are available, and how many spent only when some are", () => {
  const F = (key, data) => `${key.split('.').pop()}${JSON.stringify(data)}`
  const boxes = (...ticks) => ticks.map(checked => ({ checked }))
  expect(diceCount(boxes(false, false), F)).toBe('DiceCount{"available":2}')
  expect(diceCount(boxes(false, true), F)).toBe('DiceCountSpent{"available":1,"spent":1}')
  expect(diceCount(boxes(true, true), F)).toBe('DiceCountSpent{"available":0,"spent":2}')
  // A row with no dice shows no count.
  expect(diceCount([], F)).toBe('')
  expect(diceCount(undefined, F)).toBe('')
})
