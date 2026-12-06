import { afterEach, describe, expect, test } from 'vitest'
import { carryOf, diceLeft, hpTone, inMarchingOrder, isHurt, movedInOrder, tableGroups, usesTotal } from '../../scripts/dashboard/rows.mjs'
import { TABLES, specKey } from '../../scripts/rulebook/catalogue.mjs'

describe('the Party page', () => {
  const members = [{ id: 'c', name: 'Clementine' }, { id: 'a', name: 'Apricot' }, { id: 'b', name: 'Bramble' }]

  test('the marching order keeps the stored ids still in the party, then the rest by name', () => {
    expect(inMarchingOrder(members, ['b', 'gone', 'c']).map(m => m.id)).toEqual(['b', 'c', 'a'])
    expect(inMarchingOrder(members, null).map(m => m.id)).toEqual(['a', 'b', 'c'])
  })

  test('a row dropped on a later row goes after it, on an earlier row before it', () => {
    expect(movedInOrder(['a', 'b', 'c'], 'a', 'b')).toEqual(['b', 'a', 'c'])
    expect(movedInOrder(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b'])
    expect(movedInOrder(['a', 'b', 'c'], 'a', 'a')).toBeNull()
    expect(movedInOrder(['a', 'b'], 'x', 'a')).toBeNull()
  })

  test('the warnings: Heart Points, what she carries against her RESOLVE and double it, dice and uses', () => {
    expect([hpTone(0, 6), hpTone(3, 6), hpTone(6, 6)]).toEqual(['alert', 'warn', ''])
    // The splotch: below her most, at none too; never at her most, nor with no most to fall below.
    expect([isHurt(0, 6), isHurt(5, 6), isHurt(6, 6), isHurt(0, 0)]).toEqual([true, true, false, false])
    expect(carryOf(9, 4)).toEqual({ used: 9, max: 8, tone: 'alert' })
    expect(carryOf(8, 4).tone).toBe('warn')
    expect(carryOf(5, 4).tone).toBe('warn')
    expect(carryOf(4, 4).tone).toBe('')
    expect(carryOf(3, 4).tone).toBe('')
    expect(diceLeft({ a: true, b: false, c: true }, ['a', 'b', 'c', 'd', 'e'], 3)).toEqual({ left: 1, of: 3, tone: '' })
    expect(diceLeft({ a: true }, ['a', 'b'], 1)).toEqual({ left: 0, of: 1, tone: 'alert' })
    expect(usesTotal([{ value: 2 }, null, { value: 3 }])).toBe(5)
  })
})

describe('the Tables page', () => {
  const creation = TABLES.find(t => t.group !== 'sheet')
  const sheet = TABLES.find(t => t.group === 'sheet')
  const book = (id, key, extra = {}) => ({ id, name: `Table ${id}`, flags: { 'pumpkin-coach': { key, rulebook: { source: 'core' }, ...extra } } })

  test("the books' tables go on Creation and Gifts by the import's flags, the GM's on Market and Yours", () => {
    const groups = tableGroups([
      book('s', specKey(sheet)),
      book('c', specKey(creation)),
      book('g2', 'jam-2', { gift: 2 }),
      book('g1', 'jam-1', { gift: 1 }),
      book('shared', 'not-in-the-catalogue'),
      { id: 'm', name: 'Market: Teacups', flags: {} },
      { id: 'y', name: 'Biscuit tins', flags: {} }
    ], { giftName: n => `Gift ${n}: Marmalade` })
    expect(groups.creation.map(g => [g.head, g.tables.map(t => t.id)])).toEqual([['creation', ['c']], ['sheet', ['s']]])
    expect(groups.gifts.map(g => g.head)).toEqual(['shared', 'Gift 1: Marmalade', 'Gift 2: Marmalade'])
    expect(groups.market[0].tables.map(t => t.id)).toEqual(['m'])
    expect(groups.yours[0].tables.map(t => t.id)).toEqual(['y'])
  })

  test("the book's other tables are on their own tab, under each section in the catalogue's order", () => {
    const groups = tableGroups([
      book('t', 'treasure'),
      book('w', 'town-wrinkles'),
      book('d', 'dungeon-wrinkles'),
      book('r', 'rumors'),
      book('p', 'gear-prices'),
      book('gone', 'no-longer-catalogued', { rulebook: { section: 'curses' } })
    ], { sectionName: s => `«${s}»` })
    expect(groups.book.map(g => [g.head, g.tables.map(t => t.id)])).toEqual([
      ['«wrinkles»', ['d', 'w']], ['«curses»', ['gone']], ['«treasure»', ['p', 't']], ['«adventure:core-adventure-1»', ['r']]
    ])
    expect(groups.creation).toEqual([])
  })

  test('a tab with nothing on it has no groups', () => {
    const groups = tableGroups([{ id: 'y', name: 'Spoons', flags: {} }])
    expect(groups.creation).toEqual([])
    expect(groups.market).toEqual([])
  })
})

describe('a dashboard draw card', () => {
  afterEach(() => { delete globalThis.game; delete globalThis.foundry })
  // A rendered card as the hook sees it: its flag, whether this reader may see it, and its flavor line.
  const drawn = visible => {
    const line = { textContent: 'rolled privately' }
    const message = { isContentVisible: visible, getFlag: (_scope, key) => key === 'tableDraw' ? { name: 'Pantry Draws', n: 1 } : null }
    return { line, message, html: { querySelector: sel => sel === '.flavor-text' ? line : null } }
  }

  test("its line names the table in the reader's words only to a reader who may see the draw", async () => {
    // The module defines a window class at its top, so a stand-in base is there before it loads.
    globalThis.foundry = { applications: { api: { ApplicationV2: class {} } } }
    const { bindDrawCard } = await import('../../scripts/dashboard/tables.mjs')
    globalThis.game = { i18n: { format: (k, d) => `${k}: ${d.name}` } }
    const hidden = drawn(false)
    bindDrawCard(hidden.message, hidden.html)
    expect(hidden.line.textContent).toBe('rolled privately')
    const shown = drawn(true)
    bindDrawCard(shown.message, shown.html)
    expect(shown.line.textContent).toBe('TABLE.DrawFlavor: Pantry Draws')
  })
})
