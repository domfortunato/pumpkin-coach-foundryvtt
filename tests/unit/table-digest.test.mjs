// The seal a built table carries (rulebook/world-tables.mjs digest; docs/design.md, Tables are the GM's),
// over an invented table. The literal pins the seal's format: a change to it would turn every table
// already sealed into "keep".
import { expect, test } from 'vitest'
import { digest } from '../../scripts/rulebook/world-tables.mjs'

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
