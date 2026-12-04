// The catalogue's own consistency: structure, not the books.
import { expect, test } from 'vitest'
import { listLike } from '../../scripts/rulebook/tables.mjs'
import { ALL_SPECS, BOOK_TABLES, MONSTER_SPECS, RULEBOOK, SECTION_KEYS, SOURCES, TABLES, cataloguePage, refsOf, resolveSpec, sectionInRoot, sectionOf, sectionOrder, sectionParent, specKey, tableSpec } from '../../scripts/rulebook/catalogue.mjs'

const KINDS = new Set([undefined, 'either', 'gift', 'named', 'weapon', 'list', 'paragraphs', 'headed', 'colon', 'amounts', 'blocks', 'item', 'magic-weapon', 'spell', 'titled', 'run'])

test('the Magic Mishaps sap her on double 3s, this cast included; so does every Gift, seven of them that roll included', async () => {
  const { GIFT_SPREADS } = await import('../../scripts/rulebook/gifts.mjs')
  expect(ALL_SPECS.filter(s => s.saps).map(s => [s.name, s.saps])).toEqual([['Magic Mishaps', { face: 3, now: true }]])
  expect(GIFT_SPREADS.every(s => s.saps?.face === 3)).toBe(true)
  expect(GIFT_SPREADS.filter(s => s.saps.now).map(s => s.n)).toEqual([1, 2, 3, 4, 6, 7, 8])
})

test('every spec has a unique key and pages inside its book', () => {
  const keys = ALL_SPECS.map(specKey)
  expect(new Set(keys).size).toBe(keys.length)
  for (const t of ALL_SPECS) {
    const refs = refsOf(t)
    expect(refs.length, specKey(t)).toBeGreaterThan(0)
    for (const r of [...refs, ...(t.append ?? []).map(a => a.ref)]) {
      const book = SOURCES[r.source]
      expect(book, `${specKey(t)}: book ${r.source}`).toBeTruthy()
      expect(r.page, specKey(t)).toBeGreaterThanOrEqual(1)
      expect(r.page + book.offset, specKey(t)).toBeLessThanOrEqual(book.pdfPages)
    }
  }
})

test('the core book is the one rulebook the first callers knew', () => {
  expect(RULEBOOK).toBe(SOURCES.core)
  for (const t of TABLES) expect(refsOf(t).every(r => r.source === 'core'), t.name).toBe(true)
})

test('dice match the numbers, lists have a count, kinds are known', () => {
  for (const t of ALL_SPECS) {
    const id = specKey(t)
    expect(KINDS.has(t.kind), `${id}: kind ${t.kind}`).toBe(true)
    if (listLike(t)) {
      expect(t.count, id).toBeGreaterThan(0)
      continue
    }
    // 2d6 tables run 2 to 12; every other table from 1.
    if (t.formula === '2d6') {
      expect([t.first, t.last], id).toEqual([2, 12])
      continue
    }
    expect(t.first, id).toBe(1)
    // A null formula follows the rows built (the Gifts and their shared tables, which grow with the supplements).
    if (t.formula !== null) expect(t.formula, id).toBe(`1d${t.last}`)
    if (t.kind === 'paragraphs') {
      expect(refsOf(t).length, id).toBe(t.last)
      // One label for every page, or each page its own.
      expect(Boolean(t.label) || refsOf(t).every(r => r.label), id).toBe(true)
    }
    if (t.kind === 'blocks') {
      expect(refsOf(t).length, id).toBe(t.last)
      // A block starts under a heading; it ends before another, or at the foot of its page.
      expect(t.below, id).toBeTruthy()
    }
  }
})

test('regions are the whole page or a span of its width', () => {
  for (const t of ALL_SPECS) {
    for (const r of refsOf(t)) {
      if (r.region === 'full') continue
      const [from, to] = r.region.x
      expect(from, specKey(t)).toBeGreaterThanOrEqual(0)
      expect(to, specKey(t)).toBeLessThanOrEqual(1)
      expect(from, specKey(t)).toBeLessThan(to)
    }
  }
})

test('tables on one page either share a span exactly (stacked) or do not overlap (side by side)', () => {
  const byPage = new Map()
  for (const t of TABLES) {
    const r = refsOf(t)[0]
    if (r.region !== 'full') byPage.set(r.page, [...(byPage.get(r.page) ?? []), { name: t.name, x: r.region.x }])
  }
  for (const [page, tables] of byPage) {
    for (const a of tables) {
      for (const b of tables) {
        if (a === b) continue
        const same = a.x[0] === b.x[0] && a.x[1] === b.x[1]
        const apart = a.x[1] <= b.x[0] + 1e-9 || b.x[1] <= a.x[0] + 1e-9
        expect(same || apart, `page ${page}: ${a.name} and ${b.name}`).toBe(true)
      }
    }
  }
})

test('the Gifts table covers every Gift, its last rows read off the supplements', () => {
  const gifts = tableSpec('Gifts')
  expect(gifts.last).toBe(11)
  expect(gifts.core).toBe(8)
  expect(gifts.formula).toBeNull()
  expect(gifts.append.map(a => a.n)).toEqual([9, 10, 11])
  expect(gifts.append.every(a => a.kind === 'giftHead' && a.ref.source !== 'core')).toBe(true)
  const items = tableSpec('Gift Items')
  expect(items.last).toBe(gifts.last)
})

test('resolveSpec adds PDF indexes from each book\'s offset', () => {
  const s = resolveSpec(tableSpec('Gifts'), { core: 2, dragon: 2, bog: 0 })
  expect(s.refs).toEqual([{ source: 'core', page: 13, region: 'full', pdfIndex: 15 }])
  expect(s.append.map(a => a.ref.pdfIndex)).toEqual([62, 64, 1])
  const w = resolveSpec(tableSpec('Weapons'), { core: 3 })
  expect(w.refs.map(r => r.pdfIndex)).toEqual([41, 42])
  expect(w.append).toEqual([])
})

test('lookups', () => {
  expect(refsOf(tableSpec('Weapons')).map(r => r.page)).toEqual([38, 39])
  expect(cataloguePage('Gifts')).toBe(13)
  expect(cataloguePage('Gift Items')).toBe(14)
  expect(cataloguePage('No Such Table')).toBeNull()
  expect(specKey(tableSpec('Purse Column One'))).toBe('purse-column-one')
})

test("the tables the sheet reads are grouped as the sheet's", () => {
  const sheet = ALL_SPECS.filter(t => t.group === 'sheet').map(t => t.name).sort()
  expect(sheet).toEqual(['Ailments', 'Heart Points', 'Trauma', 'Virtue Examples'])
})

test('every table has a section the import, the folders and the dashboard know', () => {
  const adventures = new Set(MONSTER_SPECS.map(m => `adventure:${m.key}`))
  for (const t of ALL_SPECS) {
    const s = sectionOf(t)
    expect(SECTION_KEYS.includes(s) || adventures.has(s) || s === 'gifts' || s === 'gift', `${specKey(t)}: ${s}`).toBe(true)
  }
  // The book's other tables each name theirs, and none is a creation table.
  for (const t of BOOK_TABLES) expect(t.section && !['creation', 'sheet'].includes(t.section), t.name).toBe(true)
  expect(sectionOf(tableSpec('Gear Prices'))).toBe('treasure')
  expect(sectionOf(tableSpec('First Names'))).toBe('creation')
  expect(sectionOf(tableSpec('Gift Items'))).toBe('gifts')
  expect(sectionOf(ALL_SPECS.find(t => t.gift === 3))).toBe('gift')
})

test('sections in order: the fixed ones, then each adventure, then the Gifts', () => {
  expect(sectionOrder('creation')).toBeLessThan(sectionOrder('wrinkles'))
  expect(sectionOrder('treasure')).toBeLessThan(sectionOrder('adventure:core-adventure-1'))
  expect(sectionOrder('adventure:core-adventure-1')).toBeLessThan(sectionOrder('adventure:dragon-adventure'))
  expect(sectionOrder('adventure:dragon-adventure')).toBeLessThan(sectionOrder('gifts'))
  expect(sectionParent('monster-maker')).toBe('monsters')
  expect(sectionParent('magic')).toBeNull()
  expect(['creation', 'sheet', 'gifts', 'gift'].every(sectionInRoot)).toBe(true)
  expect(sectionInRoot('wrinkles')).toBe(false)
})

test('the catalogue reads 106 tables: 58 for creation, the sheet and the Gifts, and 48 of the book\'s others', () => {
  expect(BOOK_TABLES.length).toBe(48)
  expect(ALL_SPECS.length).toBe(106)
})
