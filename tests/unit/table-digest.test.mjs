// The seal a built table carries (rulebook/world-tables.mjs digest; docs/design.md, Tables are the GM's),
// over an invented table. The literal pins the seal's format: a change to it would turn every table
// already sealed into "keep".
import { expect, test } from 'vitest'
import { digest, sameRows, storedHtml, unreadRows } from '../../scripts/rulebook/world-tables.mjs'

const row = (range, fields) => ({ _source: { range, type: 'text', ...fields } })
const table = {
  name: 'Pantry Finds',
  formula: '1d6',
  replacement: true,
  results: [
    row([1, 2], { name: 'A Copper Ladle', description: '<p>Dented, still stirs.</p>', img: 'icons/svg/d20-black.svg', weight: 2 }),
    row([3, 4], { type: 'document', name: 'Butter Churn', documentUuid: 'Item.churn0000000001', weight: 2 }),
    row([5, 6], { name: 'A Sack of Turnips' })
  ]
}

test('the seal of a table is fixed, whatever order its rows are stored in', () => {
  expect(digest(table)).toBe('pt1nq')
  expect(digest({ ...table, results: [...table.results].reverse() })).toBe('pt1nq')
})

test('the name is outside the seal; the formula, the replacement and every row field are in it', () => {
  expect(digest({ ...table, name: 'Larder Finds' })).toBe('pt1nq')
  expect(digest({ ...table, formula: '1d8' })).toBe('jfwnqg')
  expect(digest({ ...table, replacement: false })).toBe('1s42hgx')
  const edited = fields => digest({ ...table, results: [row([5, 6], { name: 'A Sack of Turnips', ...fields }), ...table.results.slice(0, 2)] })
  for (const fields of [{ range: [5, 5] }, { type: 'document' }, { name: 'A Sack of Leeks' }, { description: 'Muddy.' }, { documentUuid: 'Item.leek' }, { img: 'icons/svg/item-bag.svg' }, { weight: 3 }]) {
    expect(edited(fields)).not.toBe('pt1nq')
  }
  expect(edited({})).toBe('pt1nq')
})

test('a rebuild that would write the very rows stored writes none (Foundry review #8)', () => {
  // The rows as resultData makes them: no img, no uuid on a text row, in any order.
  const fresh = [
    { type: 'text', name: 'A Sack of Turnips', description: '', range: [5, 6], weight: 2 },
    { type: 'document', documentUuid: 'Item.churn0000000001', name: 'Butter Churn', description: '', range: [3, 4], weight: 2 },
    { type: 'text', name: 'A Copper Ladle', description: '<p>Dented, still stirs.</p>', range: [1, 2], weight: 2 }
  ]
  const stored = {
    formula: '1d6',
    replacement: true,
    results: [
      row([1, 2], { name: 'A Copper Ladle', description: '<p>Dented, still stirs.</p>', img: null, weight: 2 }),
      row([3, 4], { type: 'document', name: 'Butter Churn', description: '', documentUuid: 'Item.churn0000000001', weight: 2 }),
      row([5, 6], { name: 'A Sack of Turnips', description: '', documentUuid: null, weight: 2 })
    ]
  }
  expect(sameRows(stored, { formula: '1d6', results: fresh })).toBe(true)
  // A row corrected in the box, another formula, a row more, or a table not drawn with replacement: written again.
  expect(sameRows(stored, { formula: '1d6', results: [{ ...fresh[0], name: 'A Sack of Leeks' }, ...fresh.slice(1)] })).toBe(false)
  expect(sameRows(stored, { formula: '1d8', results: fresh })).toBe(false)
  expect(sameRows(stored, { formula: '1d6', results: [...fresh, { type: 'text', name: 'Crumbs', description: '', range: [7, 7], weight: 1 }] })).toBe(false)
  expect(sameRows({ ...stored, replacement: false }, { formula: '1d6', results: fresh })).toBe(false)
})

test('a description is compared as the server stores it: an escaped apostrophe or quote is the same row', () => {
  // The build escapes as core's escapeHTML does; the server stores the characters (seen on 14.371).
  const built = '<p>the cook&#x27;s &quot;best&quot; pan &amp; lid</p>'
  const served = '<p>the cook\'s "best" pan &amp; lid</p>'
  expect(storedHtml(built)).toBe(served)
  expect(storedHtml('<p>a&nbsp;b</p>')).toBe(storedHtml('<p>a\u00a0b</p>'))
  const fresh = [{ type: 'text', name: 'A Copper Ladle', description: built, range: [1, 2], weight: 2 }]
  const stored = { formula: '1d4', replacement: true, results: [row([1, 2], { name: 'A Copper Ladle', description: served, weight: 2 })] }
  expect(sameRows(stored, { formula: '1d4', results: fresh })).toBe(true)
  // Words changed are still a change.
  expect(sameRows(stored, { formula: '1d4', results: [{ ...fresh[0], description: '<p>the cook&#x27;s worst pan</p>' }] })).toBe(false)
})

test("the rows a read left unread are the table's own, but for one a row read now covers", () => {
  const stored = [{ range: [1, 2], name: 'Ladle' }, { range: [3, 3], name: 'Sieve' }, { range: [4, 4], name: 'Churn' }]
  expect(unreadRows(stored, { unread: [3, 4], rows: [{ range: [1, 2] }] }).map(r => r.name)).toEqual(['Sieve', 'Churn'])
  // Typed into the box all the same: the typed one is the row.
  expect(unreadRows(stored, { unread: [3, 4], rows: [{ range: [1, 3] }] }).map(r => r.name)).toEqual(['Churn'])
  expect(unreadRows(stored, { unread: [], rows: [] })).toEqual([])
  expect(unreadRows(null, { unread: [3] })).toEqual([])
})
