// The Rulebook compendium's pages (rulebook/book-pages.mjs): structure only, page numbers and keys.
import { describe, expect, test } from 'vitest'
import { SOURCE_IDS, SOURCES } from '../../scripts/rulebook/catalogue.mjs'
import { WHOLE_BOOK, bookPages, pageFor, pageKey, pageSection, pdfPageOf, withHash } from '../../scripts/rulebook/book-pages.mjs'
import { pageDigest } from '../../scripts/rulebook/world-journal.mjs'

// Invented specs in the catalogue's shape: a kitchen book of two sections and an adventure.
const SPECS = [
  { name: 'Spoons', pages: [12], section: 'creation' },
  { name: 'Forks', pages: [9, 10] },
  { name: 'Ladles', pages: [{ source: 'pantry', page: 4 }], section: 'magic' },
  { name: 'Whisks', pages: [30], section: 'magic' },
  { key: 'mugs-1', family: 'mugs', gift: 1, pages: [20] },
  { key: 'mugs', family: 'mugs', pages: [18] }
]
const MONSTERS = [
  { key: 'core-monsters', source: 'core', pages: [{ source: 'core', page: 40 }] },
  { key: 'teapot-tale', source: 'core', titleRef: { source: 'core', page: 50 }, pages: [{ source: 'core', page: 55 }] }
]

describe('bookPages', () => {
  const pages = bookPages('core', { specs: SPECS, monsters: MONSTERS })

  test('the whole book first, then each section at its first printed page, in page order', () => {
    expect(pages.map(p => [p.section, p.page])).toEqual([
      [WHOLE_BOOK, null], ['creation', 9], ['gifts', 18], ['magic', 30], ['monsters', 40], ['adventure:teapot-tale', 50]
    ])
  })

  test('a Gift\'s own tables fold into the Gifts\' page; keys are book and section', () => {
    expect(pages.filter(p => p.section === 'gift')).toEqual([])
    expect(pages.map(p => p.key)).toContain('core:gifts')
    expect(pageKey('core', 'gift')).toBe('core:gifts')
    expect(pageSection('magic')).toBe('magic')
  })

  test('a book keeps only its own pages; a book with no tables has the whole book alone', () => {
    expect(bookPages('pantry', { specs: SPECS, monsters: MONSTERS }).map(p => [p.section, p.page])).toEqual([[WHOLE_BOOK, null], ['magic', 4]])
    expect(bookPages('cellar', { specs: SPECS, monsters: MONSTERS })).toEqual([{ key: 'cellar:book', section: WHOLE_BOOK, page: null }])
  })

  test('every book of the catalogue: unique keys, pages inside the book', () => {
    for (const id of SOURCE_IDS) {
      const list = bookPages(id)
      expect(new Set(list.map(p => p.key)).size, id).toBe(list.length)
      expect(list.length, id).toBeGreaterThan(1)
      for (const p of list.slice(1)) expect(p.page + SOURCES[id].offset, `${id} ${p.section}`).toBeLessThanOrEqual(SOURCES[id].pdfPages)
    }
  })
})

describe('pageFor', () => {
  const pages = bookPages('core', { specs: SPECS, monsters: MONSTERS })

  test('the page of its section first', () => {
    expect(pageFor(pages, { source: 'core', section: 'magic', page: 31 }).key).toBe('core:magic')
    expect(pageFor(pages, { source: 'core', section: 'gift', page: 20 }).key).toBe('core:gifts')
  })

  test('else the last section starting at or before its page, else the whole book', () => {
    expect(pageFor(pages, { source: 'core', section: 'treasure', page: 45 }).key).toBe('core:monsters')
    expect(pageFor(pages, { source: 'core', page: 3 }).section).toBe(WHOLE_BOOK)
    expect(pageFor(pages, { source: 'core' }).section).toBe(WHOLE_BOOK)
    expect(pageFor([], { source: 'core' })).toBeNull()
  })
})

test('a printed page opens at printed page + offset; the whole book at 1', () => {
  expect(pdfPageOf(38, 2)).toBe(40)
  expect(pdfPageOf(38)).toBe(38)
  expect(pdfPageOf(null, 2)).toBe(1)
  expect(pdfPageOf(1, -5)).toBe(1)
})

test('the viewer address carries the file and, after it, the page', () => {
  const params = new URLSearchParams({ file: 'books/kitchen.pdf' })
  const out = withHash(params, 'page=40')
  expect(`viewer.html?${out}`).toBe('viewer.html?file=books%2Fkitchen.pdf#page=40')
  expect('' + out).toBe('file=books%2Fkitchen.pdf#page=40')
  expect(out.get('file')).toBe('books/kitchen.pdf')
})

test('a page\'s digest follows its name, file and heading level, nothing else', () => {
  const page = { name: 'Magic', src: 'books/kitchen.pdf', title: { show: true, level: 1 }, sort: 100 }
  expect(pageDigest({ ...page, sort: 900 })).toBe(pageDigest(page))
  expect(pageDigest({ ...page, name: 'Spells' })).not.toBe(pageDigest(page))
  expect(pageDigest({ ...page, src: 'books/other.pdf' })).not.toBe(pageDigest(page))
  expect(pageDigest({ ...page, title: { level: 2 } })).not.toBe(pageDigest(page))
})
