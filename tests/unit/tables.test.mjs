// The parser over invented pages laid out the way the books lay out their tables. No book text here.
import { expect, test } from 'vitest'
import { markedBlocks, markedToHtml } from '../../scripts/rulebook/marks.mjs'
import { HEAD_SEPARATOR, choices, colonParts, giftName, itemParts, keyOf, magicWeaponParts, namedParts, shapeRow, spellParts, titleCase, weaponParts } from '../../scripts/rulebook/row-shapes.mjs'
import { fontNames, isBoldFace, pageItems, pageKey, pageLoader, parseBlock, parseGiftHead, parseHeaded, parseList, parseParagraph, parseRegion, parseRows, parseRun, parseTable, parseTitled, readTable, readsPerRef, rowsToText, specRefs, subjectName } from '../../scripts/rulebook/tables.mjs'

const WIDTH = 400
/** An item as pageItems() shapes it: 5 points per character, unless a width is given; 9-point text. */
const it = (str, x, y, w = str.length * 5, size = 9) => ({ str, x, y, w, size })
/** A resolved page ref, and a parser's pages map for one book. */
const ref = (pdfIndex, source = 'core', region = 'full') => ({ source, pdfIndex, region })
const book = (pages, source = 'core') => Object.fromEntries(Object.entries(pages).map(([i, items]) => [`${source}:${i}`, { items, width: WIDTH }]))

test('pageItems flips y to grow downward, keeps the font size and drops blank items', () => {
  const content = { items: [{ str: 'Alpha', transform: [12, 0, 0, 12, 20, 500], width: 30 }, { str: '  ', transform: [1, 0, 0, 1, 0, 0], width: 1 }, { foo: 1 }] }
  expect(pageItems(content, 600)).toEqual([{ str: 'Alpha', x: 20, y: 100, w: 30, size: 12, bold: false }])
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
  const two = [it('Tea', 41, 75, 85, 49), it('Cosy', 87, 117, 97, 49), it('ITEMS: A kite', 29, 433), it('14', 20, 597)]
  expect(parseGiftHead(two, { pageWidth: WIDTH, label: 'ITEMS:' })).toBe('TEA COSY')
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

test('row shapes: a run and an enchanted weapon keep the whole row; a row a kind cannot read is its own name', () => {
  const run = 'Plain Strawberry Jam: Plain strawberry jams are sweet and mend 1d4 HP.'
  expect(shapeRow('run', { range: [1, 1], text: run })).toEqual({ range: [1, 1], name: 'Plain Strawberry Jam', description: run })
  const weapon = 'LADLE OF DOOM (2) : (d8 damage, 2 GD) Stirs the soup.'
  expect(shapeRow('magic-weapon', { range: [4, 4], text: weapon })).toEqual({ range: [4, 4], name: 'Ladle of Doom', description: weapon })
  expect(shapeRow('amounts', { range: [3, 3], text: '10sp: A copper pan.' })).toEqual({ range: [3, 3], name: '10sp', description: 'A copper pan.' })
  // Each kind's fallback: the text as the name, no description.
  const plain = (kind, text) => expect(shapeRow(kind, { range: [2, 2], text })).toEqual({ range: [2, 2], name: text, description: '' })
  plain('gift', 'you stir the pot until it thickens.')
  plain('named', 'no capitals here')
  plain('headed', 'just a line of text')
  plain('amounts', 'Kettle: not an amount.')
  plain('item', 'no name at all')
  plain('titled', 'a teapot with no name')
  plain('run', 'a run with no name')
  plain('magic-weapon', 'A spoon with no die')
  plain('spell', 'No range here')
  plain('list', 'Whisk: a list keeps its row whole.')
  plain('constructor', 'a kind no table has')
})

test('only paragraphs and blocks read one row per ref', () => {
  expect(readsPerRef({ kind: 'paragraphs' })).toBe(true)
  expect(readsPerRef({ kind: 'blocks' })).toBe(true)
  expect(['list', 'headed', 'colon', 'monsters', undefined].map(kind => readsPerRef({ kind }))).toEqual([false, false, false, false, false])
  expect(readsPerRef(null)).toBe(false)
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

test('a number set with no space after its period, or split in two by the PDF, still starts its entry', () => {
  const items = [it('1. Teapot', 20, 60), it('2.Kettle', 20, 75), it('1 3. Saucer', 20, 90), it('1.5 cups of flour', 20, 105)]
  const rows = parseRegion(items, { pageWidth: WIDTH, first: 1, last: 13 })
  expect(rows.map(e => [e.n, e.text])).toEqual([[1, 'Teapot'], [2, 'Kettle'], [13, 'Saucer 1.5 cups of flour']])
})

test('two entries on one line, where three or more numbers line up, are two segments', () => {
  const items = [it('1. Fork', 20, 60), it('4. Ladle', 70, 60), it('2. Knife', 20, 75), it('5. Whisk', 70, 75), it('3. Grater and', 20, 90, 49), it('6. Sieve', 70, 90)]
  const rows = parseRegion(items, { pageWidth: WIDTH, first: 1, last: 6 })
  expect(rows.map(e => e.n).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6])
  expect(rows.find(e => e.n === 3).text).toBe('Grater and')
})

test('a list set on a slant is read as one column', () => {
  // Each entry starts further right than the last, so far that the third reads as a column of its own.
  const items = [it('1. Jam: on toast', 100, 60), it('every morning.', 110, 72), it('2. Honey: in tea', 115, 84), it('when it rains.', 125, 96), it('3. Butter: soft', 130, 108), it('and salted.', 120, 120)]
  expect(parseRegion(items, { pageWidth: WIDTH, first: 1, last: 3 }).map(e => e.text).at(-1)).toBe('Butter: soft')
  expect(parseRegion(items, { pageWidth: WIDTH, first: 1, last: 3, columns: 1 }).map(e => e.text)).toEqual(['Jam: on toast every morning.', 'Honey: in tea when it rains.', 'Butter: soft and salted.'])
})

test('a short list nested in an entry stays in it, and read alone it is fenced off from its neighbours', () => {
  // Two columns; the right one's second entry holds a d3 set in the same column, as the book sets it.
  const items = [
    ...['Mixing Bowl', 'Rolling Pin', 'Sugar Bowl', 'Tea Towel'].map((name, i) => it(`${i + 1}. ${name}: kitchen.`, 20, 60 + i * 15)),
    it('5. Cake Stand: tall.', 200, 60), it('it wobbles.', 200, 72),
    it('6. Biscuit Tin: roll a d3:', 200, 87), it('1. Ginger', 200, 99), it('2. Oat', 200, 111), it('3. Shortbread', 200, 123),
    it('7. Egg Timer: rings.', 200, 138), it('it rings loudly.', 200, 150)
  ]
  const parent = parseRegion(items, { pageWidth: WIDTH, first: 1, last: 7, nested: true, named: true })
  expect(parent.map(e => e.n)).toEqual([1, 2, 3, 4, 5, 6, 7])
  expect(parent[5].text).toBe('Biscuit Tin: roll a d3: 1. Ginger 2. Oat 3. Shortbread')
  expect(parent[6].text).toBe('Egg Timer: rings. it rings loudly.')
  // Read alone, the right column's own numbers fence the short list in.
  const inner = parseRegion(items, { pageWidth: WIDTH, region: { x: [0.45, 1] }, first: 1, last: 3, fence: true })
  expect(inner.map(e => e.text)).toEqual(['Ginger', 'Oat', 'Shortbread'])
  expect(parseRegion(items, { pageWidth: WIDTH, region: { x: [0.45, 1] }, first: 1, last: 3 }).at(-1).text).toBe('Shortbread 7. Egg Timer: rings. it rings loudly.')
})

test('a gap the book\'s own table leaves is not missing', () => {
  const items = [it('2. Fog', 20, 60), it('3-10. Drizzle', 20, 75), it('12. Snow', 20, 90)]
  const spec = { refs: [ref(1)], first: 2, last: 12 }
  expect(parseTable(spec, book({ 1: items })).missing).toEqual([11])
  expect(parseTable({ ...spec, gaps: [11] }, book({ 1: items })).missing).toEqual([])
})

test('paragraphs with a label of their own on each page ref', () => {
  const items = [it('first Tea goes cold.', 20, 60, 100, 9), it('It stays cold.', 20, 72), it('second Milk goes off.', 20, 90), it('third The pot cracks.', 20, 110)]
  const refs = [['first', 'second'], ['second', 'third'], ['third', null]].map(([label, until]) => ({ ...ref(1), label, until }))
  const { rows, missing } = parseTable({ kind: 'paragraphs', refs }, book({ 1: items }))
  expect(missing).toEqual([])
  expect(rows.map(r => r.text)).toEqual(['Tea goes cold. It stays cold.', 'Milk goes off.', 'The pot cracks.'])
})

test('a spell keeps its first line apart from its text', () => {
  const items = [it('1. Soup Storm Range: Nearby, Save: WITS', 20, 60), it('A cloud of soup', 20, 72), it('falls on [DICE] foes.', 20, 84), it('2. Toast Range: [DICE]', 20, 100), it('Toast appears.', 20, 112)]
  const { rows } = parseTable({ kind: 'spell', refs: [ref(1)], first: 1, last: 2 }, book({ 1: items }))
  expect(rows[0].text).toBe(`Soup Storm Range: Nearby, Save: WITS${HEAD_SEPARATOR}A cloud of soup falls on [DICE] foes.`)
  expect(spellParts(rows[0].text)).toEqual({ name: 'Soup Storm', range: 'Nearby', save: 'WITS', text: 'A cloud of soup falls on [DICE] foes.' })
  expect(spellParts(rows[1].text)).toEqual({ name: 'Toast', range: '[DICE]', save: null, text: 'Toast appears.' })
  // Typed without the separator, the range is its first word.
  expect(spellParts('Toast Range: Self Toast appears.')).toEqual({ name: 'Toast', range: 'Self', save: null, text: 'Toast appears.' })
  expect(spellParts('No range here')).toBeNull()
  expect(shapeRow('spell', { range: [1, 1], text: rows[0].text })).toEqual({ range: [1, 1], name: 'Soup Storm', description: rows[0].text })
})

test('a magic thing\'s row: its name, slots and Gift Dice', () => {
  expect(itemParts('Kettle (1): (2 GD) Whistles a tune.')).toEqual({ name: 'Kettle', slots: 1, gd: 2, die: null, text: 'Whistles a tune.' })
  expect(itemParts('Tea Cosy: Keeps it warm.')).toEqual({ name: 'Tea Cosy', slots: null, gd: null, die: null, text: 'Keeps it warm.' })
  expect(itemParts('Spoon: (2) (d6 stirring) Stirs.')).toEqual({ name: 'Spoon', slots: null, gd: null, die: null, text: '(2) (d6 stirring) Stirs.' })
  // Slots and a damage die after the colon, then a colon of their own.
  expect(itemParts('Ladle: (2) (d8 damage): Clangs on pots.')).toEqual({ name: 'Ladle', slots: 2, gd: null, die: 'd8', text: 'Clangs on pots.' })
  expect(itemParts('Fork: (d4 damage, 1 GD) Prongs.')).toEqual({ name: 'Fork', slots: null, gd: 1, die: 'd4', text: 'Prongs.' })
  expect(itemParts('no name at all')).toBeNull()
  expect(colonParts('Big Kettle (1): text').name).toBe('Big Kettle (1)')
  expect(shapeRow('item', { range: [1, 1], text: 'Kettle (1): (2 GD) Whistles.' })).toEqual({ range: [1, 1], name: 'Kettle', description: 'Kettle (1): (2 GD) Whistles.' })
})

test('an enchanted weapon\'s row: its name, slots, damage die and Gift Dice', () => {
  expect(magicWeaponParts('LADLE OF DOOM (2) : (d12 damage, 3 GD) Stirs the soup.')).toEqual({ name: 'Ladle of Doom', slots: 2, die: 'd12', gd: 3, text: 'Stirs the soup.' })
  expect(magicWeaponParts('BUTTER KNIFE (1) : (d6 damage) Spreads.')).toEqual({ name: 'Butter Knife', slots: 1, die: 'd6', gd: null, text: 'Spreads.' })
  expect(magicWeaponParts('A spoon with no die')).toBeNull()
})

test('titled entries: each under a name set large, in columns, zigzagged or centred, read top to bottom', () => {
  const head = (str, x, y) => it(str, x, y, str.length * 11, 22)
  const items = [
    it('Kitchen Things', 120, 30, 160, 28), // a running head, with nothing under it
    head('Teapot', 40, 70), it('Holds a great deal', 40, 82), it('of tea for four.', 40, 94),
    head('Butter Dish', 220, 70), it('Keeps butter soft', 220, 82), it('in winter.', 220, 94),
    head('Toast Rack:', 220, 150), it('Holds six slices.', 341, 150), it('Never burns them.', 220, 162),
    // Centred: each line's middle under the name's.
    head('Egg Cup:', 60, 220), it('Fits any egg', 150, 220), it('the hen lays, large or small', 65, 232), it('alike.', 120, 244),
    it('12', 360, 590)
  ]
  expect(parseTitled(items, { pageWidth: WIDTH })).toEqual([
    { n: 1, to: 1, text: 'Teapot: Holds a great deal of tea for four.' },
    { n: 2, to: 2, text: 'Butter Dish: Keeps butter soft in winter.' },
    { n: 3, to: 3, text: 'Toast Rack: Holds six slices. Never burns them.' },
    { n: 4, to: 4, text: 'Egg Cup: Fits any egg the hen lays, large or small alike.' }
  ])
  expect(parseTitled(items, { pageWidth: WIDTH, skip: 1, count: 2 }).map(e => e.text.split(':')[0])).toEqual(['Butter Dish', 'Toast Rack'])
  expect(shapeRow('titled', { range: [3, 3], text: 'Toast Rack: Holds six slices.' }).name).toBe('Toast Rack')
})

test('titled entries: a paragraph wrapped round a picture keeps every line, and a neighbour keeps its own', () => {
  const head = (str, x, y) => it(str, x, y, str.length * 11, 22)
  const items = [
    head('Oven Gloves', 40, 70),
    // Its lines start further in as a picture beside them narrows, the last one well in from the name.
    it('Keep hands cool at any', 40, 82), it('heat while baking the', 52, 94), it('largest pies in the land.', 80, 106),
    // A neighbour column's entry, its lines level with the gloves', stays apart.
    head('Sieve', 240, 70), it('Sifts flour finely.', 240, 82), it('Never clogs.', 240, 94),
    // A line far under the last, in no column, belongs to no one.
    it('A stray caption', 150, 200)
  ]
  expect(parseTitled(items, { pageWidth: WIDTH })).toEqual([
    { n: 1, to: 1, text: 'Oven Gloves: Keep hands cool at any heat while baking the largest pies in the land.' },
    { n: 2, to: 2, text: 'Sieve: Sifts flour finely. Never clogs.' }
  ])
})

test('a run of paragraphs: kept apart by gaps, the introduction skipped, each named by its subject', () => {
  const items = [
    it('Jams', 40, 40, 80, 36),
    it('Jams are kept in the pantry', 40, 60), it('for winter.', 40, 71),
    it('Plain strawberry jams are sweet and', 40, 93), it('mend 1d4 HP.', 40, 104),
    it('Best gooseberry jam is sharp. It mends 2d4+2 HP.', 40, 126),
    it('1. Marmalade: Bitter.', 40, 180)
  ]
  const rows = parseRun(items, { pageWidth: WIDTH, below: 'Jams', above: '1.', skip: 1, count: 2 })
  expect(rows).toEqual([
    { n: 1, to: 1, text: 'Plain Strawberry Jam: Plain strawberry jams are sweet and mend 1d4 HP.' },
    { n: 2, to: 2, text: 'Best Gooseberry Jam: Best gooseberry jam is sharp. It mends 2d4+2 HP.' }
  ])
  expect(subjectName('Spoons are shiny.')).toBe('Spoon')
  expect(subjectName('Tiny berries are red.')).toBe('Tiny Berry')
  expect(subjectName('Glass is clear.')).toBe('Glass')
  expect(subjectName('A silver spoon sat by the old kettle, which is warm.')).toBe('')
})

test('a name may hold an ampersand', () => {
  expect(colonParts('Pots & Pans: Clang.')).toEqual({ name: 'Pots & Pans', rest: 'Clang.' })
})

/* -------------------------------------------- */
/*  Bold runs and paragraphs (rich tables)       */
/* -------------------------------------------- */

/** A bold item, as pageItems() marks one set in a bold face. */
const bd = (str, x, y, w = str.length * 5, size = 9) => ({ ...it(str, x, y, w, size), bold: true })

test('a face is bold by its real name, the subset prefix dropped; pageItems marks its items', async () => {
  expect(isBoldFace('ABCDEF+KettleHeavyface')).toBe(true)
  expect(isBoldFace('ABCDEF+Kettle-Bold')).toBe(true)
  expect(isBoldFace('BLACKX+KettlePro')).toBe(false)
  expect(isBoldFace(undefined)).toBe(false)
  const content = { items: [{ str: 'Whisk:', fontName: 'f1', transform: [9, 0, 0, 9, 20, 500], width: 30 }, { str: 'gently', fontName: 'f2', transform: [9, 0, 0, 9, 52, 500], width: 30 }] }
  const page = { getOperatorList: async () => ({}), commonObjs: { get: (id, onFace) => onFace(({ f1: { name: 'ABCDEF+KettleHeavyface' }, f2: { name: 'ABCDEF+KettlePro' } })[id]) } }
  const fonts = await fontNames(page, content)
  expect(pageItems(content, 600, fonts).map(i => i.bold)).toEqual([true, false])
  // A page whose drawing will not load names no face: nothing is bold.
  expect(await fontNames({ getOperatorList: async () => { throw new Error('no') } }, content)).toEqual({})
})

test('a face that loads after the drawing is still named; one that fails or never loads reads unnamed', async () => {
  const content = { items: ['late', 'broken', 'never', 'throws'].map((f, i) => ({ str: `Whisk ${i}`, fontName: f, transform: [9, 0, 0, 9, 20, 500 - 20 * i], width: 30 })) }
  // As pdf.js's PDFObjects: get(id, callback, errorCallback) waits for the face to resolve.
  const commonObjs = {
    get: (id, onFace, fail) => {
      if (id === 'late') setTimeout(() => onFace({ name: 'ABCDEF+KettleHeavyface' }), 20)
      else if (id === 'broken') setTimeout(() => fail(new Error('no face')), 5)
      else if (id === 'throws') throw new Error('no such object')
      return null
    }
  }
  const fonts = await fontNames({ getOperatorList: async () => ({}), commonObjs }, content, 200)
  expect(fonts).toEqual({ late: 'ABCDEF+KettleHeavyface', broken: '', never: '', throws: '' })
  expect(pageItems(content, 600, fonts).map(i => i.bold)).toEqual([true, false, false, false])
})

/** A pdf.js book of `numPages` pages, each one item set in a bold face; `reads` lists each page read. */
const pdfBook = (numPages = 2) => {
  const reads = []
  const getPage = async n => {
    reads.push(n)
    return {
      getViewport: () => ({ width: WIDTH, height: 600 }),
      getTextContent: async () => ({ items: [{ str: `Whisk ${n}`, fontName: 'f1', transform: [9, 0, 0, 9, 20, 500], width: 35 }] }),
      getOperatorList: async () => ({}),
      commonObjs: { get: (_id, onFace) => onFace({ name: 'ABCDEF+KettleHeavyface' }) }
    }
  }
  return { doc: { numPages, getPage }, reads }
}

test('the page loader reads a page once, and again only to name its faces for a rich table', async () => {
  const { doc, reads } = pdfBook()
  const load = pageLoader({ core: doc })
  // A book not open, and a page the book does not have: nothing is read.
  expect(await load(ref(1, 'bog'))).toBeNull()
  expect(await load(ref(0))).toBeNull()
  expect(await load(ref(3))).toBeNull()
  expect(reads).toEqual([])
  // A plain read names no face; the same page again is the one already read.
  const plain = await load(ref(1))
  expect(plain).toEqual({ items: [{ str: 'Whisk 1', x: 20, y: 100, w: 35, size: 9, bold: false }], width: WIDTH, rich: false })
  expect(await load(ref(1))).toBe(plain)
  expect(reads).toEqual([1])
  // A rich table reads it again with its faces named; a plain read after that keeps the rich page.
  const rich = await load(ref(1), true)
  expect(rich).toMatchObject({ rich: true, width: WIDTH })
  expect(rich.items.map(i => i.bold)).toEqual([true])
  expect(await load(ref(1))).toBe(rich)
  expect(reads).toEqual([1, 1])
  // A page read rich first is read once.
  await load(ref(2), true)
  expect((await load(ref(2))).rich).toBe(true)
  expect(reads).toEqual([1, 1, 2])
  // Each loader keeps its own cache.
  await pageLoader({ core: doc })(ref(1))
  expect(reads).toEqual([1, 1, 2, 1])
})

test('a table read loads its pages, its appended rows\' and its title page in turn, rich when the table is', async () => {
  const calls = []
  const items = [it('The cupboard holds:', 30, 100), it('A sieve', 30, 112), it('Two jars', 30, 124)]
  const load = async (r, rich) => {
    calls.push([pageKey(r), rich])
    return r.pdfIndex === 9 ? null : { items, width: WIDTH, rich }
  }
  const spec = { name: 'Cupboard', kind: 'list', count: 3, below: 'The cupboard holds:', refs: [ref(3)], append: [{ n: 4, ref: ref(1, 'bog') }], titleRef: ref(9), rich: true }
  expect(specRefs(spec).map(pageKey)).toEqual(['core:3', 'bog:1', 'core:9'])
  expect(specRefs({ refs: [ref(5)] }).map(pageKey)).toEqual(['core:5'])
  const table = await readTable(spec, load, new Set(['core', 'bog']))
  expect(calls).toEqual([['core:3', true], ['bog:1', true], ['core:9', true]])
  // The spec comes back with parseTable's reading of the pages loaded (a page not found is left out).
  expect(table).toMatchObject({ name: 'Cupboard', refs: spec.refs, missing: [3], duplicates: [], unread: [] })
  expect(table.rows.map(r => r.text)).toEqual(['A sieve', 'Two jars'])
  calls.length = 0
  await readTable({ kind: 'list', count: 1, refs: [ref(3)], append: [] }, load, new Set(['core']))
  expect(calls).toEqual([['core:3', false]])
})

test('a rich entry keeps its paragraphs: a wide gap, a bold lead-in at a line\'s start, a bullet', () => {
  const items = [
    it('Special things', 139, 32, 160, 26),
    it('1. Baker', 54, 51, 40, 10), it('You bake a loaf in the', 54, 63), it('oven. You may either:', 54, 75),
    // A wide gap, then two parts that follow each other with no gap, each a bold lead-in and its words.
    bd('Knead:', 54, 93, 30), it('Push the dough.', 88, 93), it('Twice over.', 54, 105),
    bd('Proof:', 54, 117, 30), it('Leave it be.', 88, 117),
    it('2. Brewer', 54, 141, 45, 10), it('You brew tea, then you:', 54, 153), it('• Pour a cup', 54, 165), it('• Drink it', 54, 177),
    // Bold inside a line is a run, not a paragraph; a line that only wraps starts none.
    it('3. Saucier', 54, 201, 50, 10), it('You simmer a', 54, 213, 50), bd('Hot Stew', 108, 213, 40), it('and then serve', 152, 213), it('it warm.', 54, 225),
    it('MISHAPS (doubles)', 54, 260)
  ]
  const opts = { pageWidth: WIDTH, below: 'Special', above: 'MISHAPS', first: 1, last: 4, named: true }
  expect(parseRegion(items, { ...opts, rich: true }).map(r => r.text)).toEqual([
    'Baker: You bake a loaf in the oven. You may either: // **Knead:** Push the dough. Twice over. // **Proof:** Leave it be.',
    'Brewer: You brew tea, then you: // • Pour a cup // • Drink it',
    'Saucier: You simmer a **Hot Stew** and then serve it warm.'
  ])
  // Without `rich` the same page reads as it always did: one run, no marks.
  expect(parseRegion(items, opts).map(r => r.text)).toEqual([
    'Baker: You bake a loaf in the oven. You may either: Knead: Push the dough. Twice over. Proof: Leave it be.',
    'Brewer: You brew tea, then you: • Pour a cup • Drink it',
    'Saucier: You simmer a Hot Stew and then serve it warm.'
  ])
  const table = parseTable({ kind: 'colon', rich: true, refs: [ref(31)], below: 'Special', above: 'MISHAPS', first: 1, last: 4 }, book({ 31: items }))
  expect(shapeRow('colon', table.rows[0])).toEqual({ range: [1, 1], name: 'Baker', description: 'You bake a loaf in the oven. You may either: // **Knead:** Push the dough. Twice over. // **Proof:** Leave it be.' })
  // The review's text keeps one row a line, marks and all, and reads back the same.
  expect(parseRows(rowsToText(table.rows))).toEqual(table.rows)
})

test('a rich entry whose name the book sets bold keeps a plain name; a note above the first entry is not its text', () => {
  const items = [
    it('Special things', 139, 32, 160, 26), it('One for each level', 220, 47),
    it('1.', 54, 51, 8), bd('Baker:', 64, 51, 30), it('You bake.', 98, 51),
    bd('2. Brewer:', 54, 70, 50), it('You brew.', 108, 70),
    it('MISHAPS (doubles)', 54, 100)
  ]
  const rows = parseRegion(items, { pageWidth: WIDTH, below: 'Special', above: 'MISHAPS', first: 1, last: 4, named: true, rich: true })
  expect(rows.map(r => r.text)).toEqual(['Baker: You bake.', 'Brewer: You brew.'])
})

test('rich paragraphs that open with a name: a bold name is the name, and a wide gap inside one starts a paragraph', () => {
  const items = [it('Innate Abilities', 40, 100), bd('Tinker:', 42, 115, 35), it('You can mend', 80, 115), it('with string.', 42, 127), it('Even kettles.', 42, 145), bd('Quick Feet:', 42, 163, 55), it('Off you go.', 100, 163), it('[DICE] = footer', 40, 200)]
  const rows = parseHeaded(items, { pageWidth: WIDTH, below: 'Innate Abilities', above: '[DICE] =', rich: true })
  expect(rows.map(r => r.text)).toEqual(['Tinker: You can mend with string. // Even kettles.', 'Quick Feet: Off you go.'])
})

test('marked text as paragraphs of runs, as stored HTML', () => {
  const marked = 'Stir <the> pot. // **Taste:** Add salt & pepper. // • Serve'
  expect(markedBlocks(marked)).toEqual([[{ text: 'Stir <the> pot.', bold: false }], [{ text: 'Taste:', bold: true }, { text: ' Add salt & pepper.', bold: false }], [{ text: '• Serve', bold: false }]])
  expect(markedToHtml(marked)).toBe('<p>Stir &lt;the&gt; pot.</p><p><strong>Taste:</strong> Add salt &amp; pepper.</p><p>• Serve</p>')
  // Words without marks are one paragraph; a mark with no partner is plain text; nothing gives nothing.
  expect(markedToHtml('Boil water.')).toBe('<p>Boil water.</p>')
  expect(markedBlocks('Two ** stars alone')).toEqual([[{ text: 'Two ** stars alone', bold: false }]])
  expect(markedBlocks('')).toEqual([])
  expect(markedToHtml(null)).toBe('')
  // Foundry's escapeHTML table, an apostrophe as &#x27;: the stored row HTML is hashed (world-tables.mjs).
  expect(markedToHtml('The cook\'s **"best"** pot.')).toBe('<p>The cook&#x27;s <strong>&quot;best&quot;</strong> pot.</p>')
})
