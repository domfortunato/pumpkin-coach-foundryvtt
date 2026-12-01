// The Gift spreads and the tables they give: structure, not the books.
import { expect, test } from 'vitest'
import { CORE_GIFTS, GIFT_COUNT, GIFT_PARTS, GIFT_SPREADS, giftHeads, giftSpecs, giftTableKey } from '../../scripts/rulebook/gifts.mjs'

test('eleven spreads, numbered in order, the core book\'s first', () => {
  expect(GIFT_COUNT).toBe(11)
  expect(CORE_GIFTS).toBe(8)
  GIFT_SPREADS.forEach((s, i) => {
    expect(s.n).toBe(i + 1)
    if (i < CORE_GIFTS) expect(s.source).toBe('core')
    else expect(s.source).not.toBe('core')
    expect(s.second.page, `Gift ${s.n}`).toBeGreaterThanOrEqual(s.first.page)
  })
  // In the core book every spread is two facing pages, and no two spreads share one.
  const corePages = GIFT_SPREADS.filter(s => s.source === 'core').flatMap(s => [s.first.page, s.second.page])
  expect(new Set(corePages).size).toBe(corePages.length)
  expect(GIFT_SPREADS.filter(s => s.source === 'core').every(s => s.second.page === s.first.page + 1)).toBe(true)
})

test('a one-page spread is split into two halves', () => {
  const one = GIFT_SPREADS.filter(s => s.first.page === s.second.page)
  expect(one.length).toBe(1)
  const [s] = one
  expect(s.first.region.x[1]).toBeLessThanOrEqual(s.second.region.x[0])
})

test('the spreads give two shared tables and three tables per Gift', () => {
  const specs = giftSpecs()
  const shared = specs.filter(s => s.name)
  const perGift = specs.filter(s => s.gift)
  expect(shared.map(s => s.name)).toEqual(['Gift Items', 'Gift Talents'])
  for (const s of shared) {
    expect(s.pages.length).toBe(GIFT_COUNT)
    expect(s.last).toBe(GIFT_COUNT)
    expect(s.formula).toBeNull()
    expect(s.pages.map(p => p.source)).toEqual(GIFT_SPREADS.map(g => g.source))
  }
  expect(perGift.length).toBe(3 * GIFT_COUNT)
  expect(new Set(specs.map(s => s.key)).size).toBe(specs.length)
  for (const s of perGift) {
    expect(s.family).toBeTruthy()
    expect(s.pages.length).toBe(1)
    expect(s.pages[0].source).toBe(GIFT_SPREADS[s.gift - 1].source)
    expect(s.key).toBe(giftTableKey(s.family, s.gift))
  }
  expect(giftTableKey('Mishaps', 3)).toBe('mishaps-3')
  expect(giftTableKey('Special Abilities', 11)).toBe('special-abilities-11')
})

test('every part knows which page of the spread it is on, and the mishaps read doubles', () => {
  for (const p of GIFT_PARTS) expect(['first', 'second']).toContain(p.side)
  const mishaps = GIFT_PARTS.find(p => p.family === 'Mishaps')
  expect(mishaps).toMatchObject({ kind: 'colon', entry: 'doubles', first: 1, last: 6, formula: '1d6' })
})

test('the Gifts table\'s extra rows are the supplement Gifts, each off its first page', () => {
  const heads = giftHeads()
  expect(heads.map(h => h.n)).toEqual([9, 10, 11])
  for (const h of heads) {
    expect(h.kind).toBe('giftHead')
    expect(h.label).toBe('ITEMS:')
    expect(h.ref).toEqual(expect.objectContaining({ source: GIFT_SPREADS[h.n - 1].source, page: GIFT_SPREADS[h.n - 1].first.page }))
  }
  expect(giftHeads(GIFT_SPREADS.slice(0, 8))).toEqual([])
})
