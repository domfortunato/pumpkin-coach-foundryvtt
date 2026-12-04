// Review #6's import fixes, over invented names: a rebuild keeps a table the GM renamed
// (rulebook/world-tables.mjs rebuiltName), and the books a read leaves unread, each with its rows
// (rulebook/reader.mjs unreadBySource), so a book that could not be opened is told apart.
import { describe, expect, test } from 'vitest'
import { rebuiltName } from '../../scripts/rulebook/world-tables.mjs'
import { unreadBySource } from '../../scripts/rulebook/reader.mjs'

describe('the name a rebuild gives a table', () => {
  test('a table still bearing the name last written takes the name offered, a corrected one too', () => {
    expect(rebuiltName({ current: 'Spoons', stamp: 'Spoons', offered: 'Spoons' })).toBe('Spoons')
    expect(rebuiltName({ current: 'Mishaps: Whisk', stamp: 'Mishaps: Whisk', offered: 'Mishaps: Whisky' })).toBe('Mishaps: Whisky')
  })

  test("a table the GM renamed keeps the GM's name", () => {
    expect(rebuiltName({ current: 'My spoons', stamp: 'Spoons', offered: 'Spoons' })).toBeNull()
    expect(rebuiltName({ current: 'My spoons', stamp: 'Spoons', offered: 'Ladles' })).toBeNull()
  })

  test('a table built before the stamp keeps the name it has, whatever is offered', () => {
    expect(rebuiltName({ current: 'Spoons', offered: 'Spoons' })).toBe('Spoons')
    expect(rebuiltName({ current: 'My spoons', stamp: null, offered: 'Spoons' })).toBeNull()
    expect(rebuiltName({ current: 'Mishaps: Whisk', offered: 'Mishaps: Whisky' })).toBeNull()
  })
})

describe('the books a read leaves unread', () => {
  const ref = source => ({ source })

  test('a table whose pages are in a book not read: every row, under that book', () => {
    const t = { kind: 'region', refs: [ref('pantry')], unread: [1, 2, 3] }
    expect(unreadBySource(t, new Set(['cellar']))).toEqual({ pantry: [1, 2, 3] })
  })

  test('appended rows go under their own books; the rows of the books read are not listed', () => {
    const t = { kind: 'gift', refs: [ref('pantry')], append: [{ n: 4, ref: ref('cellar') }, { n: 5, ref: ref('attic') }], unread: [4, 5] }
    expect(unreadBySource(t, new Set(['pantry']))).toEqual({ cellar: [4], attic: [5] })
    expect(unreadBySource({ ...t, unread: [5] }, new Set(['pantry', 'cellar']))).toEqual({ attic: [5] })
  })

  test("a whole table unread for its first book: an appended row whose book was read goes under the table's", () => {
    const t = { kind: 'gift', refs: [ref('pantry')], append: [{ n: 3, ref: ref('cellar') }], unread: [1, 2, 3] }
    expect(unreadBySource(t, new Set(['cellar']))).toEqual({ pantry: [1, 2, 3] })
  })

  test("a paragraphs table's rows go under their own pages' books", () => {
    const t = { kind: 'paragraphs', refs: [ref('pantry'), ref('cellar'), ref('pantry')], unread: [2] }
    expect(unreadBySource(t, new Set(['pantry']))).toEqual({ cellar: [2] })
  })

  test('nothing unread, nothing listed', () => {
    expect(unreadBySource({ kind: 'region', refs: [ref('pantry')], unread: [] }, new Set())).toEqual({})
    expect(unreadBySource(null, new Set())).toEqual({})
  })
})
