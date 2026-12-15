// Magic's pure rules (sheet/magic-rules.mjs), the Robes & Hats die (system-fields.mjs), the magic
// kinds (chargen/order.mjs), the change log's magic entries (changelog/audit.mjs) and the spell card
// (sheet/roll-cards.mjs). Invented kitchen spells, never the book's.
import { describe, expect, test } from 'vitest'
import { AT_WILL_DICE, castDiceLeft, castMax, castMessageMode, castRefusal, castSource, castSpell, castsAsPrincess, diceRangeKey, isDiceRange, ownDiceOf, ownKeys, pageFromSpell, pageKey, pagesOf, plainOf, takesPages, withPage, withoutPage } from '../../scripts/sheet/magic-rules.mjs'
import { giftDieFromItems, hasExtra } from '../../scripts/system-fields.mjs'
import { itemKind } from '../../scripts/chargen/order.mjs'
import { usesOf } from '../../scripts/sheet/uses-rules.mjs'
import { itemEntries, lineOf, stashItem } from '../../scripts/changelog/audit.mjs'
import { cardView } from '../../scripts/sheet/roll-cards.mjs'

const thing = (system = {}, name = 'Butter Dish') => ({ type: 'item', name, system: { relicDice: {}, spells: [], magic: { dice: 0 }, ...system } })
const spell = (name, system = {}) => ({ type: 'spell', name, system: { description: '', range: '', save: '', scroll: false, uses: { value: 1, max: 1 }, ...system } })
/** A Princess at `level`, her prepared system; `ticked` her spent Gift Dice boxes. */
const princess = (level, ticked = {}) => ({ type: 'character', name: 'Princess Marmalade', system: { level: { value: level }, giftDice: ticked, extraDice: {} } })
/** Anyone who is no Princess, with the Gift Dice the GM gave them. */
const cook = (given, ticked = {}) => ({ type: 'npc', name: 'Head Cook', system: { giftDiceGiven: given, giftDice: ticked, extraDice: {} } })

describe('how a thing casts', () => {
  test('a scroll, a spell she knows, a thing with its own dice, a grimoire, or nothing', () => {
    expect(castSource(spell('Whisk Away', { scroll: true }))).toBe('scroll')
    expect(castSource(spell('Whisk Away'))).toBe('known')
    expect(castSource(thing({ magic: { dice: 2 } }))).toBe('own')
    expect(castSource(thing({ grimoire: true }))).toBe('grimoire')
    expect(castSource(thing())).toBeNull()
    expect(castSource({ type: 'feature', system: {} })).toBeNull()
  })

  test('a spell cast at will: two dice, always, none needed, never refused; a scroll stays a scroll', () => {
    const free = spell('Whisk Away', { atWill: true })
    expect(castSource(free)).toBe('atWill')
    expect(castSource(spell('Whisk Away', { atWill: true, scroll: true }))).toBe('scroll')
    expect(castDiceLeft(cook(0), free, 'atWill')).toBe(AT_WILL_DICE)
    expect(castDiceLeft(princess(1, { gift1: true }), free, 'atWill')).toBe(2)
    expect(castMax('atWill', 0)).toBe(2)
    expect(castMax('atWill', 4)).toBe(2)
    expect(castRefusal(cook(0), free, 'atWill', 0)).toBeNull()
    expect(castRefusal(princess(1, { gift1: true }), free, 'atWill', 0)).toBeNull()
    expect(castSpell(free, 'atWill')).toMatchObject({ name: 'Whisk Away', html: true })
  })

  test('own dice win over a grimoire: a relic that is also a book casts with its own', () => {
    expect(castSource(thing({ grimoire: true, magic: { dice: 1 } }))).toBe('own')
  })

  test('a grimoire and a thing with its own dice hold pages; a goodie, a spell, a plain thing or nothing does not', () => {
    expect(takesPages(thing({ grimoire: true }))).toBe(true)
    expect(takesPages(thing({ magic: { dice: 2 } }))).toBe(true)
    expect(takesPages(thing({ grimoire: true, magic: { dice: 1 } }))).toBe(true)
    expect(takesPages(thing({ goodie: { dice: 2, sum: 7 } }, 'Honey Bun'))).toBe(false)
    expect(takesPages(spell('Whisk Away'))).toBe(false)
    expect(takesPages(spell('Whisk Away', { scroll: true }))).toBe(false)
    expect(takesPages(thing())).toBe(false)
    expect(takesPages({ type: 'feature', system: { grimoire: true } })).toBe(false)
    expect(takesPages(null)).toBe(false)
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

describe('dice left, refusals and what is cast', () => {
  const ledger = thing({ grimoire: true, spells: [{ key: 'kettle-song', name: 'Kettle Song', range: 'Nearby', save: 'WITS', text: 'The kettle sings.' }] }, 'Candle Ledger')

  test('the caster is a Princess, or anyone else', () => {
    expect(castsAsPrincess(princess(1))).toBe(true)
    expect(castsAsPrincess(cook(2))).toBe(false)
    expect(castsAsPrincess(null)).toBe(false)
    // Anyone else's spell card is whispered to the Game Masters; hers keeps the user's chat mode.
    expect(castMessageMode(cook(2))).toBe('gm')
    expect(castMessageMode(princess(1))).toBeNull()
  })

  test("the dice left: hers by her level, anyone else's as given, a thing's own, or the scroll's one", () => {
    expect(castDiceLeft(princess(2, { gift2: true }), ledger, 'grimoire')).toBe(1)
    expect(castDiceLeft(princess(3), spell('Whisk Away'), 'known')).toBe(3)
    expect(castDiceLeft(cook(3, { gift1: true }), ledger, 'grimoire')).toBe(2)
    expect(castDiceLeft(cook(0), spell('Whisk Away'), 'known')).toBe(0)
    expect(castDiceLeft(princess(1), thing({ magic: { dice: 3 }, relicDice: { relic3: true } }), 'own')).toBe(2)
    expect(castDiceLeft(princess(1), spell('Whisk Away', { scroll: true }), 'scroll')).toBe(1)
    expect(castDiceLeft(princess(1), spell('Whisk Away', { scroll: true, uses: { value: 0, max: 1 } }), 'scroll')).toBe(0)
  })

  test('refused in order: a grimoire with no pages, a scroll spent, a thing with no dice of its own, then the Gift Dice', () => {
    expect(castRefusal(princess(1), thing(), null, 0)).toBeNull()
    // An empty grimoire is told so before her spent dice are.
    expect(castRefusal(princess(1), thing({ grimoire: true }, 'Blank Ledger'), 'grimoire', 0)).toEqual({ key: 'PUMPKINCOACH.Magic.NoPages', format: { item: 'Blank Ledger' } })
    expect(castRefusal(princess(1), spell('Whisk Away', { scroll: true }), 'scroll', 0)).toEqual({ key: 'PUMPKINCOACH.Magic.ScrollSpent', format: { item: 'Whisk Away' } })
    expect(castRefusal(princess(1), thing({ magic: { dice: 1 } }, 'Rolling Pin'), 'own', 0)).toEqual({ key: 'PUMPKINCOACH.Magic.NoOwnDice', format: { item: 'Rolling Pin' } })
    expect(castRefusal(princess(1), ledger, 'grimoire', 0)).toEqual({ key: 'PUMPKINCOACH.Sheet.Roll.NoGiftDice', format: { name: 'Princess Marmalade' } })
    expect(castRefusal(princess(1), spell('Whisk Away'), 'known', 1)).toBeNull()
  })

  test("anyone else's dice: spent ones are told apart from none given", () => {
    expect(castRefusal(cook(2, { gift1: true, gift2: true }), ledger, 'grimoire', 0)).toEqual({ key: 'PUMPKINCOACH.Npc.NoGiftDice', format: { name: 'Head Cook' } })
    expect(castRefusal(cook(0), spell('Whisk Away'), 'known', 0)).toEqual({ key: 'PUMPKINCOACH.Npc.NoGiftDiceGiven', format: { name: 'Head Cook' } })
    expect(castRefusal(cook(2), ledger, 'grimoire', 2)).toBeNull()
  })

  test("what it casts: the spell itself, the page picked, or the thing's own power", () => {
    const whisk = spell('Whisk Away', { range: 'Close', save: 'GRACE', description: '<p>Stirs [SUM] times.</p>' })
    expect(castSpell(whisk, 'known')).toEqual({ name: 'Whisk Away', range: 'Close', save: 'GRACE', text: '<p>Stirs [SUM] times.</p>', html: true })
    expect(castSpell({ ...whisk, system: { ...whisk.system, scroll: true } }, 'scroll').html).toBe(true)
    expect(castSpell(ledger, 'grimoire', 'kettle-song')).toEqual({ name: 'Kettle Song', range: 'Nearby', save: 'WITS', text: 'The kettle sings.', html: false })
    const pin = thing({ magic: { dice: 2 }, description: '<p>Flattens anything.</p>' }, 'Rolling Pin')
    expect(castSpell(pin, 'own', '')).toEqual({ name: 'Rolling Pin', range: '', save: '', text: '<p>Flattens anything.</p>', html: true })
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

  test("a thing's own Armor never takes its own Gift Die away; another's does", () => {
    const crown = { type: 'item', name: 'Colander Crown', system: { giftDie: true, armor: 1 } }
    const mitt = { type: 'item', name: 'Padded Oven Mitt', system: { armor: 1 } }
    expect(giftDieFromItems([crown])).toBe(true)
    expect(giftDieFromItems([crown, { type: 'item', name: 'Baking Tray Shield', system: { armor: 1 } }])).toBe(true)
    expect(giftDieFromItems([crown, mitt])).toBe(false)
    expect(giftDieFromItems([robe, crown])).toBe(true)
    // Two with Armor of their own: each is the other's armor.
    expect(giftDieFromItems([crown, { ...crown, name: 'Teapot Helm' }])).toBe(false)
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
