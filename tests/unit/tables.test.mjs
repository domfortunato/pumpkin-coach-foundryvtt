// The parser over invented pages laid out the way the books lay out their tables. No book text here.
import { expect, test } from 'vitest'
import { choices, colonParts, giftName, keyOf, namedParts, pageItems, pageKey, parseBlock, parseGiftHead, parseHeaded, parseList, parseParagraph, parseRegion, parseRows, parseTable, rowsToText, shapeRow, titleCase, weaponParts } from '../../scripts/rulebook/tables.mjs'

const WIDTH = 400
/** An item as pageItems() shapes it: 5 points per character, unless a width is given; 9-point text. */
const it = (str, x, y, w = str.length * 5, size = 9) => ({ str, x, y, w, size })
/** A resolved page ref, and a parser's pages map for one book. */
const ref = (pdfIndex, source = 'core', region = 'full') => ({ source, pdfIndex, region })
const book = (pages, source = 'core') => Object.fromEntries(Object.entries(pages).map(([i, items]) => [`${source}:${i}`, { items, width: WIDTH }]))

test('pageItems flips y to grow downward, keeps the font size and drops blank items', () => {
  const content = { items: [{ str: 'Alpha', transform: [12, 0, 0, 12, 20, 500], width: 30 }, { str: '  ', transform: [1, 0, 0, 1, 0, 0], width: 1 }, { foo: 1 }] }
  expect(pageItems(content, 600)).toEqual([{ str: 'Alpha', x: 20, y: 100, w: 30, size: 12 }])
  expect(pageKey({ source: 'bog', pdfIndex: 1 })).toBe('bog:1')
})

test('three tables side by side, each read from its own third of the page', () => {
  const items = [it('Roll for each column', 100, 50)]
  const cols = [[20, ['Alpha or Bravo', 'Charlie or Delta', 'Echo or Foxtrot']], [190, ['Red', 'Green', 'Blue']], [290, ['Cup', 'Bowl', 'Plate']]]
  for (const [x, words] of cols) words.forEach((w, i) => items.push(it(`${i + 1}. ${w}`, x, 100 + i * 13)))
  items.push(it('7', 20, 590)) // the page number, in the first column and in no table's range
  const read = region => parseRegion(items, { pageWidth: WIDTH, region, below: 'Roll for each', first: 1, last: 3 })
  expect(read({ x: [0, 0.45] }).map(e => e.text)).toEqual(['Alpha or Bravo', 'Charlie or Delta', 'Echo or Foxtrot'])
  expect(read({ x: [0.45, 0.68] }).map(e => e.text)).toEqual(['Red', 'Green', 'Blue'])
  expect(read({ x: [0.68, 1] }).map(e => e.text)).toEqual(['Cup', 'Bowl', 'Plate'])
})

test('a number set apart from its text joins it, and a bare page number is dropped', () => {
  const items = [it('Title', 120, 30), it('1.', 120, 60, 8), it('Alpha', 138, 60), it('2.', 120, 75, 8), it('Bravo', 138, 75), it('3. Charlie', 120, 90), it('33', 360, 590)]
  const rows = parseRegion(items, { pageWidth: WIDTH, first: 1, last: 3 })
  expect(rows).toEqual([{ n: 1, to: 1, text: 'Alpha' }, { n: 2, to: 2, text: 'Bravo' }, { n: 3, to: 3, text: 'Charlie' }])
})

test('range blocks side by side: the label stands over its lines', () => {
  const items = [it('Roll for the thing:', 40, 100)]
  const blocks = [['1-2:', 'Heavy and', 'a cover'], ['3–5:', 'Heavy', 'plates'], ['6-15:', 'Light', 'cloth'], ['16-20:', 'None', 'at all']]
  blocks.forEach((b, i) => b.forEach((line, j) => items.push(it(line, 40 + i * 85, 120 + j * 12))))
  const rows = parseRegion(items, { pageWidth: WIDTH, below: 'Roll for the thing', first: 1, last: 20 })
  expect(rows).toEqual([
    { n: 1, to: 2, text: 'Heavy and a cover' }, { n: 3, to: 5, text: 'Heavy plates' },
    { n: 6, to: 15, text: 'Light cloth' }, { n: 16, to: 20, text: 'None at all' }
  ])
  const table = parseTable({ refs: [ref(9)], below: 'Roll for the thing', first: 1, last: 20 }, book({ 9: items }))
  expect(table.rows.map(r => r.range)).toEqual([[1, 2], [3, 5], [6, 15], [16, 20]])
  expect(table.missing).toEqual([])
  expect(table.unread).toEqual([])
})

test('stacked tables with the same numbering are told apart by their headings', () => {
  const items = [it('First I notice', 30, 100), it('1. Hair', 30, 115), it('2. Eyes', 30, 130), it('People think', 30, 160), it('1. Bold', 30, 175), it('2. Kind', 30, 190), it('Inside', 30, 220), it('1. Shy', 30, 235), it('2. Vain', 30, 250)]
  const read = (below, above) => parseRegion(items, { pageWidth: WIDTH, region: { x: [0, 0.5] }, below, above, first: 1, last: 2 }).map(e => e.text)
  expect(read('First I notice', 'People think')).toEqual(['Hair', 'Eyes'])
  expect(read('People think', 'Inside')).toEqual(['Bold', 'Kind'])
  expect(read('Inside', null)).toEqual(['Shy', 'Vain'])
  expect(parseRegion(items, { pageWidth: WIDTH, below: 'Not on this page', first: 1, last: 2 })).toEqual([])
})

test('wrapped entries join their number in their sub-column; stray lines above are dropped', () => {
  const items = [it('Roll or choose', 40, 100), it('Big heading', 100, 130), it('1. First ALPHA ONE. Because', 40, 200), it('of this and that', 40, 212), it('2. Then BRAVO', 40, 230), it('TWO. Which is', 40, 242),
    it('3. Also CHARLIE', 210, 200), it('THREE. More', 210, 212), it('4. Last DELTA FOUR.', 210, 240)]
  const rows = parseRegion(items, { pageWidth: WIDTH, below: 'Roll or choose', first: 1, last: 4 })
  expect(rows.map(e => e.text)).toEqual(['First ALPHA ONE. Because of this and that', 'Then BRAVO TWO. Which is', 'Also CHARLIE THREE. More', 'Last DELTA FOUR.'])
  expect(rows.map(e => giftName(e.text))).toEqual(['Alpha One', 'Bravo Two', 'Charlie Three', 'Delta Four'])
})

test('a slot marker set off its line joins the name it sits beside, not the column below', () => {
  const items = [it('1. Spoon', 80, 100), it('(1)', 125, 97, 10), it('d4 damage. Small.', 80, 113), it('2. Ladle', 230, 100), it('d6 damage. Long.', 230, 113), it('3. Pot', 80, 160), it('d4 damage. Round.', 80, 173)]
  // Entries come back sub-column by sub-column; parseTable sorts them by number.
  const rows = parseRegion(items, { pageWidth: WIDTH, first: 1, last: 3 }).sort((a, b) => a.n - b.n)
  expect(rows.map(e => e.text)).toEqual(['Spoon (1) d4 damage. Small.', 'Ladle d6 damage. Long.', 'Pot d4 damage. Round.'])
  expect(weaponParts(rows[0].text)).toEqual({ name: 'Spoon', slots: 1, damage: 'd4', description: 'Small.' })
  expect(weaponParts(rows[1].text)).toEqual({ name: 'Ladle', slots: null, damage: 'd6', description: 'Long.' })
  expect(weaponParts('No dice here')).toBeNull()
})

test('an unnumbered list between two headings, one line each', () => {
  const items = [it('The bag holds', 30, 100), it('things:', 30, 112), it('3d6 coins', 30, 130), it('4 sticks (1)', 30, 142), it('A hat', 30, 154), it('Now roll on', 30, 200)]
  expect(parseList(items, { pageWidth: WIDTH, below: 'things:', above: 'Now roll' }).map(e => e.text)).toEqual(['3d6 coins', '4 sticks (1)', 'A hat'])
  const table = parseTable({ kind: 'list', count: 4, refs: [ref(3)], below: 'things:', above: 'Now roll' }, book({ 3: items }))
  expect(table.rows.map(r => r.text)).toEqual(['3d6 coins', '4 sticks (1)', 'A hat'])
  expect(table.missing).toEqual([4])
})

test('a labelled paragraph per page, read down its own column to the next label', () => {
  const five = [it('Big Title', 40, 60), it('Some prose line', 30, 100), it('KIT: Spoon (1); Cup', 250, 100), it('with handle', 250, 113), it('More prose', 30, 113), it('SKILLS: Juggling', 250, 140)]
  const seven = [it('KIT:', 30, 400), it('Rope (1); Hat', 30, 413), it('with feather', 30, 426), it('SKILLS:', 30, 452), it('Not this', 30, 465)]
  expect(parseParagraph(five, { pageWidth: WIDTH, label: 'KIT:', until: 'SKILLS:' })).toBe('Spoon (1); Cup with handle')
  expect(parseParagraph(five, { pageWidth: WIDTH, label: 'NOT HERE:' })).toBeNull()
  const spec = { kind: 'paragraphs', refs: [ref(5), ref(7), ref(9)], first: 1, last: 3, label: 'KIT:', until: 'SKILLS:' }
  const table = parseTable(spec, book({ 5: five, 7: seven, 9: [it('Nothing', 30, 100)] }))
  expect(table.rows).toEqual([{ range: [1, 1], text: 'Spoon (1); Cup with handle' }, { range: [2, 2], text: 'Rope (1); Hat with feather' }])
  expect(table.missing).toEqual([3])
})

test('one page in two halves: each half is its own ref with its own region', () => {
  const page = [it('KIT: Jars (1)', 30, 100), it('and lids', 30, 113), it('SKILLS: Herbs', 30, 140), it('KIT: Not this', 300, 100), it('SKILLS: Nor this', 300, 140)]
  const read = region => parseTable({ kind: 'paragraphs', refs: [ref(1, 'bog', region)], first: 1, last: 1, label: 'KIT:', until: 'SKILLS:' }, book({ 1: page }, 'bog'))
  expect(read({ x: [0, 0.5] }).rows[0].text).toBe('Jars (1) and lids')
  expect(read({ x: [0.5, 1] }).rows[0].text).toBe('Not this')
})

test('entries numbered as doubles, "3s–", read under their heading and shaped at the colon', () => {
  const items = [it('MISHAPS (doubles on dice)', 50, 100), it('1s–Pox: Spotty for a', 50, 115), it('while.', 50, 127), it('2s–Itch: Take d4 damage.', 50, 140), it('6s–Tail: Grows.', 50, 155), it('[DICE] = the dice', 50, 180), it('15', 360, 590)]
  const rows = parseRegion(items, { pageWidth: WIDTH, below: 'MISHAPS', above: '[DICE] =', first: 1, last: 6, entry: 'doubles' })
  expect(rows).toEqual([{ n: 1, to: 1, text: 'Pox: Spotty for a while.' }, { n: 2, to: 2, text: 'Itch: Take d4 damage.' }, { n: 6, to: 6, text: 'Tail: Grows.' }])
  const table = parseTable({ kind: 'colon', entry: 'doubles', refs: [ref(17)], below: 'MISHAPS', above: '[DICE] =', first: 1, last: 6 }, book({ 17: items }))
  expect(table.rows.map(r => r.range[0])).toEqual([1, 2, 6])
  expect(table.missing).toEqual([3, 4, 5])
  expect(shapeRow('colon', table.rows[0])).toEqual({ range: [1, 1], name: 'Pox', description: 'Spotty for a while.' })
  // Plain numbering is not read as doubles, nor the other way round.
  expect(parseRegion(items, { pageWidth: WIDTH, below: 'MISHAPS', above: '[DICE] =', first: 1, last: 6 })).toEqual([])
})

test('named entries set as a short line over their text are given a colon; an inline "4." in the text is no entry', () => {
  const items = [it('Special things', 139, 32, 160, 26), it('1. Stargazer', 54, 51, 72, 10), it('You name a star: 1. Lore', 54, 63), it('4. Sing something old.', 54, 75), it('2. Gardener', 54, 95, 62, 10), it('You grow a bean.', 54, 107), it('3. Hear Echoes: Ask it.', 54, 120), it('MISHAPS (doubles)', 54, 140)]
  const rows = parseRegion(items, { pageWidth: WIDTH, below: 'Special', above: 'MISHAPS', first: 1, last: 4, named: true })
  expect(rows).toEqual([
    { n: 1, to: 1, text: 'Stargazer: You name a star: 1. Lore 4. Sing something old.' },
    { n: 2, to: 2, text: 'Gardener: You grow a bean.' },
    { n: 3, to: 3, text: 'Hear Echoes: Ask it.' }
  ])
  const table = parseTable({ kind: 'colon', refs: [ref(31)], below: 'Special', above: 'MISHAPS', first: 1, last: 4 }, book({ 31: items }))
  expect(table.duplicates).toEqual([])
  expect(table.missing).toEqual([4])
  expect(shapeRow('colon', table.rows[0])).toEqual({ range: [1, 1], name: 'Stargazer', description: 'You name a star: 1. Lore 4. Sing something old.' })
  // Without `named`, the same page reads the inline "4." as an entry of its own.
  expect(parseRegion(items, { pageWidth: WIDTH, below: 'Special', above: 'MISHAPS', first: 1, last: 4 }).map(e => e.n)).toEqual([1, 4, 2, 3])
})

test('paragraphs that open with a name and a colon, unnumbered, under a heading', () => {
  const items = [it('Innate Abilities', 40, 100), it('Tinker: You can mend', 42, 115), it('with string.', 42, 127), it('› 1 GD: not a new one', 50, 139), it('Quick Feet: Off you go.', 42, 152), it('Patience: Things wait.', 42, 167), it('[DICE] = footer', 40, 200)]
  const rows = parseHeaded(items, { pageWidth: WIDTH, below: 'Innate Abilities', above: '[DICE] =' })
  expect(rows.map(r => r.text)).toEqual(['Tinker: You can mend with string. › 1 GD: not a new one', 'Quick Feet: Off you go.', 'Patience: Things wait.'])
  const table = parseTable({ kind: 'headed', count: 2, refs: [ref(16)], below: 'Innate Abilities' }, book({ 16: items }))
  expect(table.rows.length).toBe(3)
  expect(table.missing).toEqual([])
  expect(shapeRow('headed', table.rows[1])).toEqual({ range: [2, 2], name: 'Quick Feet', description: 'Off you go.' })
  expect(parseHeaded([it('No heading here', 40, 100)], { pageWidth: WIDTH, below: 'Innate Abilities' })).toEqual([])
})

test('a name before a colon is short and capitalised, small words allowed inside', () => {
  expect(colonParts('Song of the Sea: Hum a tune.')).toEqual({ name: 'Song of the Sea', rest: 'Hum a tune.' })
  expect(colonParts('Light in the Dark: You glow.')).toEqual({ name: 'Light in the Dark', rest: 'You glow.' })
  expect(colonParts("Owl-Watcher's Gaze: At a glance.")).toEqual({ name: "Owl-Watcher's Gaze", rest: 'At a glance.' })
  expect(colonParts('this is lower: nope')).toEqual({ name: '', rest: 'this is lower: nope' })
  expect(colonParts('› 1 GD: nope')).toEqual({ name: '', rest: '› 1 GD: nope' })
  // An amount as the name, for the price tiers
  expect(colonParts('5sp: Simple things.', 'amount')).toEqual({ name: '5sp', rest: 'Simple things.' })
  expect(colonParts('100sp or more: Rare things.', 'amount')).toEqual({ name: '100sp or more', rest: 'Rare things.' })
  expect(colonParts('5sp: Simple things.')).toEqual({ name: '', rest: '5sp: Simple things.' })
  expect(colonParts('Song of the Sea: Hum a tune.', 'amount')).toEqual({ name: '', rest: 'Song of the Sea: Hum a tune.' })
  expect(shapeRow('amounts', { range: [2, 2], text: '5sp: Simple things.' })).toEqual({ range: [2, 2], name: '5sp', description: 'Simple things.' })
  expect(colonParts('One Two Three Four Five Six Seven: too long')).toEqual({ name: '', rest: 'One Two Three Four Five Six Seven: too long' })
  expect(colonParts('No colon at all')).toEqual({ name: '', rest: 'No colon at all' })
})

test('a Gift\'s head: the largest text is its name, the small text in the label\'s column its introduction', () => {
  const one = [it('Shimmerdew', 36, 70, 120, 58), it('You shine a lot,', 36, 90), it('all the time.', 36, 102), it('Aside in another column', 250, 95), it('ITEMS: A lamp', 36, 130), it('TALENTS: Lighting', 36, 160)]
  expect(parseGiftHead(one, { pageWidth: WIDTH, label: 'ITEMS:' })).toBe('SHIMMERDEW. You shine a lot, all the time.')
  // A name set over two lines, both the largest size on the page.
  const two = [it('Wild', 41, 75, 85, 49), it('Heart', 87, 117, 97, 49), it('ITEMS: A kite', 29, 433), it('14', 20, 597)]
  expect(parseGiftHead(two, { pageWidth: WIDTH, label: 'ITEMS:' })).toBe('WILD HEART')
  expect(parseGiftHead(two, { pageWidth: WIDTH, label: 'NOT HERE:' })).toBeNull()
  expect(shapeRow('gift', { range: [9, 9], text: 'SHIMMERDEW. You shine a lot, all the time.' })).toEqual({ range: [9, 9], name: 'Shimmerdew', description: 'SHIMMERDEW. You shine a lot, all the time.' })
})

test('appended rows come off their own pages, and a book not read leaves its rows unread, not missing', () => {
  const core13 = [it('Roll or choose', 40, 100), it('1. First ALPHA ONE. Because', 40, 200), it('2. Then BRAVO TWO.', 40, 230)]
  const dragon62 = [it('Charlie', 36, 70, 120, 58), it('Three is here.', 36, 90), it('ITEMS: A thing', 36, 130)]
  const spec = {
    kind: 'gift',
    refs: [ref(15)],
    below: 'Roll or choose',
    first: 1,
    last: 5,
    append: [{ n: 4, kind: 'giftHead', ref: ref(62, 'dragon'), label: 'ITEMS:' }, { n: 5, kind: 'giftHead', ref: ref(1, 'bog', { x: [0, 0.5] }), label: 'ITEMS:' }]
  }
  const pages = { ...book({ 15: core13 }), ...book({ 62: dragon62 }, 'dragon') }
  const t = parseTable(spec, pages, { loaded: new Set(['core', 'dragon']) })
  expect(t.rows.map(r => [r.range[0], shapeRow('gift', r).name])).toEqual([[1, 'Alpha One'], [2, 'Bravo Two'], [4, 'Charlie']])
  expect(t.missing).toEqual([3])
  expect(t.unread).toEqual([5])
  // With every book read, a page that is not there is a missing row.
  const all = parseTable(spec, pages, { loaded: new Set(['core', 'dragon', 'bog']) })
  expect(all.missing).toEqual([3, 5])
  expect(all.unread).toEqual([])
  // A table whose only page is in a book not read is unread as a whole.
  const whole = parseTable({ kind: 'colon', refs: [ref(61, 'dragon')], first: 1, last: 6 }, {}, { loaded: new Set(['core']) })
  expect(whole).toEqual({ rows: [], missing: [], duplicates: [], unread: [1, 2, 3, 4, 5, 6] })
  const para = parseTable({ kind: 'paragraphs', refs: [ref(16), ref(62, 'dragon')], first: 1, last: 2, label: 'ITEMS:' }, pages, { loaded: new Set(['core']) })
  expect(para.rows).toEqual([])
  expect(para.missing).toEqual([1])
  expect(para.unread).toEqual([2])
})

test('a table over two pages, with a doubled and a missing number', () => {
  const pages = book({ 5: [it('1. Alpha', 40, 100), it('2. Bravo', 40, 113)], 6: [it('2. Bravo again', 40, 100), it('4. Delta', 40, 113)] })
  const t = parseTable({ refs: [ref(5), ref(6)], first: 1, last: 4 }, pages)
  expect(t.rows).toEqual([{ range: [1, 1], text: 'Alpha' }, { range: [2, 2], text: 'Bravo' }, { range: [4, 4], text: 'Delta' }])
  expect(t.missing).toEqual([3])
  expect(t.duplicates).toEqual([2])
})

test('row shapes', () => {
  expect(titleCase('A TAILOR')).toBe('A Tailor')
  expect(titleCase('HELM (1) and a CLOAK (1)')).toBe('Helm (1) and a Cloak (1)')
  expect(namedParts('A TAILOR Thimble hat, odd socks')).toEqual({ name: 'A Tailor', rest: 'Thimble hat, odd socks' })
  expect(namedParts('HELM (1) and a CLOAK (1)')).toEqual({ name: 'Helm (1) and a Cloak (1)', rest: '' })
  expect(namedParts('LIGHT (1) Quilted vest')).toEqual({ name: 'Light (1)', rest: 'Quilted vest' })
  expect(namedParts('no capitals here')).toEqual({ name: '', rest: 'no capitals here' })
  expect(choices('Baking or Knitting')).toEqual(['Baking', 'Knitting'])
  expect(choices('Only one')).toEqual(['Only one'])
  expect(shapeRow('named', { range: [1, 1], text: 'A BAKER Floury apron' })).toEqual({ range: [1, 1], name: 'A Baker', description: 'Floury apron' })
  expect(shapeRow('named', { range: [3, 5], text: 'HELM (1) and a CLOAK (1)' })).toEqual({ range: [3, 5], name: 'Helm (1) and a Cloak (1)', description: '' })
  expect(shapeRow('gift', { range: [1, 1], text: 'You have a QUIET STEP. Because' })).toEqual({ range: [1, 1], name: 'Quiet Step', description: 'You have a QUIET STEP. Because' })
  expect(shapeRow('weapon', { range: [2, 2], text: 'Ladle (1) d6 damage. Long.' })).toEqual({ range: [2, 2], name: 'Ladle', description: 'Ladle (1) d6 damage. Long.' })
  expect(shapeRow('weapon', { range: [2, 2], text: 'No dice at all' })).toEqual({ range: [2, 2], name: 'No dice at all', description: '' })
  expect(shapeRow('colon', { range: [2, 2], text: 'no name here' })).toEqual({ range: [2, 2], name: 'no name here', description: '' })
  expect(shapeRow('either', { range: [1, 1], text: 'As is' })).toEqual({ range: [1, 1], name: 'As is', description: '' })
  expect(keyOf('Purse Column One')).toBe('purse-column-one')
  expect(keyOf('  Déjà Vu! ')).toBe('deja-vu')
})

test('the review text round trip', () => {
  const rows = [{ range: [1, 1], text: 'Alpha' }, { range: [2, 5], text: 'Bravo: with, punctuation.' }, { range: [6, 6], text: 'Charlie' }]
  const text = rowsToText(rows)
  expect(text).toBe('1 Alpha\n2-5 Bravo: with, punctuation.\n6 Charlie')
  expect(parseRows(text)).toEqual(rows)
  // What a GM may type: a period or colon after the number, an en dash, a line without a number
  expect(parseRows('1. Alpha\n3–5: Bravo\nCharlie\n\n  7) Delta  ')).toEqual([
    { range: [1, 1], text: 'Alpha' }, { range: [3, 5], text: 'Bravo' }, { range: [6, 6], text: 'Charlie' }, { range: [7, 7], text: 'Delta' }
  ])
  expect(parseRows('')).toEqual([])
})

test('blocks: three blocks of text side by side under one row of headings, each one row, the box below left out', () => {
  // Invented: three kitchen headings in a row, a block under each, a boxed note across the page below.
  const items = [it('Read each column', 20, 30), it('LADLE', 20, 60), it('KETTLE', 150, 60), it('SPOON', 280, 60)]
  const blocks = [[20, ['Stirs the soup.', 'Ex. a stew. A sauce.']], [150, ['Boils the water.', 'Ex. tea.']], [280, ['Tastes it first.', 'Ex. a broth.']]]
  for (const [x, lines] of blocks) lines.forEach((l, i) => items.push(it(l, x, 80 + i * 12)))
  items.push(it('Pantry Notes', 20, 200), it('Keep the lids on.', 20, 214))
  const third = i => ({ x: [[0, 0.33, 0.66][i], [0.33, 0.66, 1][i]] })
  expect(parseBlock(items, { pageWidth: WIDTH, region: third(0), below: 'Ladle', above: 'Pantry Notes' })).toBe('Stirs the soup. Ex. a stew. A sauce.')
  expect(parseBlock(items, { pageWidth: WIDTH, region: third(0), below: 'Not here' })).toBeNull()
  const spec = { kind: 'blocks', refs: [0, 1, 2].map(i => ref(4, 'core', third(i))), first: 1, last: 3, below: 'Ladle', above: 'Pantry Notes' }
  const out = parseTable(spec, book({ 4: items }))
  expect(out.rows.map(r => r.text)).toEqual(['Stirs the soup. Ex. a stew. A sauce.', 'Boils the water. Ex. tea.', 'Tastes it first. Ex. a broth.'])
  expect(out.missing).toEqual([])
  // A block whose book is not read is unread, not missing.
  expect(parseTable(spec, {}, { loaded: new Set(['dragon']) }).unread).toEqual([1, 2, 3])
})
