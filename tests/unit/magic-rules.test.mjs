// Magic's pure rules (sheet/magic-rules.mjs), the Robes & Hats die (system-fields.mjs), the magic
// kinds (chargen/order.mjs), the change log's magic entries (changelog/audit.mjs) and the spell card
// (sheet/roll-cards.mjs). Invented kitchen spells, never the book's.
import { describe, expect, test } from 'vitest'
import { castMax, castSource, diceRangeKey, isDiceRange, ownDiceOf, ownKeys, pageFromSpell, pageKey, pagesOf, plainOf, withPage, withoutPage } from '../../scripts/sheet/magic-rules.mjs'
import { giftDieFromItems, hasExtra } from '../../scripts/system-fields.mjs'
import { itemKind, usesOf } from '../../scripts/chargen/order.mjs'
import { itemEntries, lineOf, stashItem } from '../../scripts/changelog/audit.mjs'
import { cardView } from '../../scripts/sheet/roll-cards.mjs'

const thing = (system = {}, name = 'Butter Dish') => ({ type: 'item', name, system: { relicDice: {}, spells: [], magic: { dice: 0 }, ...system } })
const spell = (name, system = {}) => ({ type: 'spell', name, system: { description: '', range: '', save: '', scroll: false, uses: { value: 1, max: 1 }, ...system } })

describe('how a thing casts', () => {
  test('a scroll, a spell she knows, a thing with its own dice, a grimoire, or nothing', () => {
    expect(castSource(spell('Whisk Away', { scroll: true }))).toBe('scroll')
    expect(castSource(spell('Whisk Away'))).toBe('known')
    expect(castSource(thing({ magic: { dice: 2 } }))).toBe('own')
    expect(castSource(thing({ grimoire: true }))).toBe('grimoire')
    expect(castSource(thing())).toBeNull()
    expect(castSource({ type: 'feature', system: {} })).toBeNull()
  })

  test('own dice win over a grimoire: a relic that is also a book casts with its own', () => {
    expect(castSource(thing({ grimoire: true, magic: { dice: 1 } }))).toBe('own')
  })

  test('a thing has 0 to 4 dice of its own, ticked in the first boxes', () => {
    expect(ownDiceOf(thing({ magic: { dice: 7 } }))).toBe(4)
    expect(ownDiceOf(thing({ magic: { dice: -1 } }))).toBe(0)
    expect(ownKeys(thing({ magic: { dice: 2 } }))).toEqual(['relic1', 'relic2'])
  })

  test('a scroll rolls its one die; anything else as many as are left', () => {
    expect(castMax('scroll', 1)).toBe(1)
    expect(castMax('scroll', 0)).toBe(0)
    expect(castMax('grimoire', 3)).toBe(3)
  })
})

describe('pages', () => {
  test('a spell written in keeps its name, range, save and its text as plain words', () => {
    const page = pageFromSpell(spell('Kettle Song', { range: 'Nearby', save: 'WITS', description: '<p>The kettle sings [SUM] notes &amp; then <em>stops</em>.</p>' }))
    expect(page).toEqual({ key: 'kettle-song', name: 'Kettle Song', range: 'Nearby', save: 'WITS', text: 'The kettle sings [SUM] notes & then stops.' })
  })

  test('keys never repeat in one book', () => {
    expect(pageKey('Tea Cosy', [{ key: 'tea-cosy' }, { key: 'tea-cosy-2' }])).toBe('tea-cosy-3')
  })

  test('the same spell is not written twice; a page comes out by its key', () => {
    const one = withPage([], spell('Tea Cosy'))
    expect(one.map(p => p.name)).toEqual(['Tea Cosy'])
    expect(withPage(one, spell('tea cosy'))).toBeNull()
    const two = withPage(one, spell('Sugar Rain'))
    expect(withoutPage(two, 'tea-cosy').map(p => p.name)).toEqual(['Sugar Rain'])
  })

  test('only named pages count', () => {
    expect(pagesOf(thing({ spells: [{ key: 'a', name: '' }, { key: 'b', name: 'Crumb Trail' }] })).map(p => p.key)).toEqual(['b'])
  })

  test('plain text drops tags and reads the common entities', () => {
    expect(plainOf('<p>One</p><p>Two&nbsp;&lt;three&gt;</p>')).toBe('One Two <three>')
  })

  test('a spell written in leaves its secret blocks behind', () => {
    const page = pageFromSpell(spell('Kettle Song', { description: '<p>The kettle sings.</p><section class="secret" id="secret-ab12"><p>It is really the teapot.</p></section><p>Then it stops.</p>' }))
    expect(page.text).toBe('The kettle sings. Then it stops.')
  })

  test('plain text keeps a revealed secret and a plain section, as core does with secrets off', () => {
    expect(plainOf('<section class="secret revealed" id="secret-cd34"><p>Shown now.</p></section>')).toBe('Shown now.')
    expect(plainOf('<section class="note"><p>Stir well.</p></section>')).toBe('Stir well.')
    expect(plainOf("<p>Pour.</p><section class='secret'><p>Hidden.</p></section>")).toBe('Pour.')
  })

  test('a section inside a secret goes with it, and a secret left open hides the rest', () => {
    expect(plainOf('<p>A</p><section class="secret"><section class="note"><p>B</p></section><p>C</p></section><p>D</p>')).toBe('A D')
    expect(plainOf('<p>A</p><section class="secret"><p>B</p>')).toBe('A')
  })
})

describe('the [DICE] range', () => {
  test('one die reaches near, two the middle, three or more far', () => {
    expect([1, 2, 3, 4].map(diceRangeKey)).toEqual(['nearby', 'stone', 'yonder', 'yonder'])
    expect(isDiceRange('[DICE]')).toBe(true)
    expect(isDiceRange('[ dice ]')).toBe(true)
    expect(isDiceRange('Nearby')).toBe(false)
  })
})

describe('a thing that gives a Gift Die', () => {
  const robe = { type: 'item', name: 'Apron of Stars', system: { equipped: true, giftDie: true, armor: 0 } }
  test('a thing she carries that gives a Gift Die gives it while she carries no body armor', () => {
    expect(giftDieFromItems([robe])).toBe(true)
    // Everything carried counts as worn (EQUIP_TOGGLE off): an old equipped tick is not read.
    expect(giftDieFromItems([{ ...robe, system: { ...robe.system, equipped: false } }])).toBe(true)
    expect(giftDieFromItems([robe, { type: 'item', name: 'Padded Oven Mitt', system: { equipped: true, armor: 1 } }])).toBe(false)
    expect(giftDieFromItems([robe, { type: 'item', name: 'Padded Oven Mitt', system: { equipped: false, armor: 1 } }])).toBe(false)
  })

  test('a shield is no armor worn', () => {
    expect(giftDieFromItems([robe, { type: 'item', name: 'Baking Tray Shield', system: { equipped: true, armor: 1 } }])).toBe(true)
  })

  test('the prepared system carries it as her extra Gift Die, never her extra Heart Die', () => {
    expect(hasExtra({ extraDice: { fromItem: true } }, 'gift')).toBe(true)
    expect(hasExtra({ extraDice: { fromItem: true } }, 'heart')).toBe(false)
  })
})

describe('the magic kinds', () => {
  test('a scroll, a spell, a grimoire, a magic thing; an enchanted weapon stays a weapon', () => {
    expect(itemKind(spell('x', { scroll: true }))).toBe('scroll')
    expect(itemKind(spell('x'))).toBe('spell')
    expect(itemKind(thing({ grimoire: true }))).toBe('grimoire')
    expect(itemKind(thing({ magic: { dice: 1 } }))).toBe('magic')
    expect(itemKind(thing({ giftDie: true }))).toBe('magic')
    expect(itemKind(thing({ magic: { dice: 1 }, roll: { diceNum: 1, diceSize: 'd8' } }))).toBe('weapon')
  })

  test('a magic thing has no uses of its own to count', () => {
    expect(usesOf(thing({ grimoire: true }, 'Candle Ledger'))).toBeNull()
  })
})

describe("the change log's magic entries", () => {
  const before = { name: 'Rolling Pin', system: { relicDice: { relic1: false, relic2: true }, spells: [{ key: 'a', name: 'Tea Cosy' }], uses: { value: 1 } } }

  test("a thing's own dice ticked and given back", () => {
    const stash = stashItem(before, { 'system.relicDice.relic1': true, 'system.relicDice.relic2': false })
    const after = { name: 'Rolling Pin', system: { relicDice: { relic1: true, relic2: false } } }
    expect(itemEntries(stash, after)).toEqual([
      { k: 'ownDice', name: 'Rolling Pin', n: 1, on: true },
      { k: 'ownDice', name: 'Rolling Pin', n: 1, on: false }
    ])
  })

  test('a page written in and one taken out', () => {
    const stash = stashItem(before, { 'system.spells': [] })
    const after = { name: 'Rolling Pin', system: { spells: [{ key: 'b', name: 'Sugar Rain' }] } }
    const entries = itemEntries(stash, after)
    expect(entries).toEqual([
      { k: 'page', name: 'Rolling Pin', spell: 'Sugar Rain', added: true },
      { k: 'page', name: 'Rolling Pin', spell: 'Tea Cosy', added: false }
    ])
    const format = (key, data) => `${key.split('.').pop()} ${JSON.stringify(data)}`
    expect(lineOf(entries[0], { format, label: x => x })).toBe('PageAdded {"name":"Rolling Pin","spell":"Sugar Rain"}')
  })
})

describe('the spell card', () => {
  const i18n = {
    L: k => k,
    F: (k, d) => `${k} ${JSON.stringify(d)}`,
    has: () => true,
    list: n => n.join(', ')
  }

  test('a [DICE] range is the reader’s word for how far the dice reach', () => {
    const view = cardView('spell', { spell: 'Kettle Song', item: 'Candle Ledger', source: 'grimoire', range: '[DICE]', save: 'WITS', text: 'Sings 9 notes.', n: 2, doubled: [], mishaps: [] }, i18n)
    expect(view.range).toBe('PUMPKINCOACH.Magic.RangeLine {"range":"PUMPKINCOACH.Magic.Range.stone"}')
    expect(view.from).toBe('PUMPKINCOACH.Magic.CastFrom {"item":"Candle Ledger"}')
    expect(view.save).toBe('PUMPKINCOACH.Magic.SaveLine {"save":"WITS"}')
    expect(view.doubled).toBeNull()
  })

  test('its own dice and a scroll say what they spent in their own words', () => {
    expect(cardView('spell', { source: 'own', n: 2, spent: 1, kept: 1 }, i18n).lines[0]).toMatch(/^PUMPKINCOACH\.Magic\.OwnSpent/)
    expect(cardView('spell', { source: 'scroll', n: 1, spent: 1, kept: 0 }, i18n).lines[0]).toMatch(/^PUMPKINCOACH\.Magic\.ScrollUsed/)
    expect(cardView('spell', { source: 'known', n: 1, spent: 0, kept: 1 }, i18n).lines[0]).toMatch(/^PUMPKINCOACH\.Sheet\.Roll\.GiftSpent/)
  })

  test('doubles without the GM’s table say to look the Mishap up', () => {
    const view = cardView('spell', { source: 'known', n: 2, doubled: [3], mishaps: [{ face: 3, mishap: null }] }, i18n)
    expect(view.doubled).toBe('3')
    expect(view.unread).toBe(true)
  })
})
