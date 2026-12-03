// The books' magic things as items (rulebook/world-items.mjs), Foundry-free: what each table's rows
// build, a relic's pages and recharge, and the digest. Invented kitchen things, never the book's.
import { describe, expect, test } from 'vitest'
import { ITEM_TABLES, itemDigest, itemsFromRows, pagesNamed, rechargeOf, spellsOf, textDice } from '../../scripts/rulebook/world-items.mjs'

const words = { scroll: name => `Scroll — ${name}` }
const row = (n, text) => ({ range: [n, n], text })
const spellRows = [
  row(1, 'Kettle Song Range: Nearby, Save: WITS — The kettle sings [SUM] notes.'),
  row(2, 'Toast Range: [DICE] — Toast appears.'),
  row(3, 'Toast Rain Range: Self — It rains toast.')
]

describe('the tables that build items', () => {
  test('seven, by key', () => {
    expect(Object.keys(ITEM_TABLES).sort()).toEqual(['enchanted-weapons', 'herbs-mushrooms', 'hoard', 'potions', 'relics', 'spells', 'wondrous-items'])
  })
})

describe('spells', () => {
  test('each row a spell she may learn, and a scroll of it with one use, linked from the spell', () => {
    const built = itemsFromRows('spells', spellRows.slice(0, 1), { words })
    expect(built).toEqual([
      { key: 'spells:kettle-song', n: 1, data: { name: 'Kettle Song', type: 'spell', system: { description: '<p>The kettle sings [SUM] notes.</p>', range: 'Nearby', save: 'WITS', scroll: false } } },
      { key: 'spells-scrolls:kettle-song', n: null, folder: 'spells-scrolls', data: { name: 'Scroll — Kettle Song', type: 'spell', system: { description: '<p>The kettle sings [SUM] notes.</p>', range: 'Nearby', save: 'WITS', scroll: true, uses: { value: 1, max: 1 } } } }
    ])
  })

  test('a row that does not read builds nothing', () => {
    expect(itemsFromRows('spells', [row(1, 'Just words')], { words })).toEqual([])
  })
})

describe('things', () => {
  test('slots, text, a die and Gift Dice of its own from the leading brackets', () => {
    const [ladle] = itemsFromRows('hoard', [row(4, 'Ladle: (2) (d8 damage, 1 GD) Clangs on pots & pans.')], { words })
    expect(ladle.key).toBe('hoard:ladle')
    expect(ladle.n).toBe(4)
    expect(ladle.data).toMatchObject({ name: 'Ladle', type: 'item', system: { weight: 2, roll: { diceNum: 1, diceSize: 'd8' }, magic: { dice: 1 }, armor: 0, description: '<p>Clangs on pots &amp; pans.</p>' } })
  })

  test('a shield by the plain word gives a shield\'s Armor', () => {
    const [tray] = itemsFromRows('wondrous-items', [row(1, 'Tray Shield: Shines like new.')], { words })
    expect(tray.data.system.armor).toBe(1)
  })

  test('a potion or a herb has one use', () => {
    const [jam] = itemsFromRows('potions', [row(2, 'Jam of Courage: Sweet and brave.')], { words })
    expect(jam.data.flags).toEqual({ 'pumpkin-coach': { uses: { value: 1, max: 1 } } })
  })

  test('an enchanted weapon keeps its die and Gift Dice; its name is set in title case', () => {
    const [fork] = itemsFromRows('enchanted-weapons', [row(1, 'GRAND FORK (1) : (d6 damage, 2 GD) Spears peas.')], { words })
    expect(fork.data).toMatchObject({ name: 'Grand Fork', system: { weight: 1, roll: { diceSize: 'd6' }, magic: { dice: 2 } } })
  })

  test('Gift Dice told in words count when the brackets give none, and bring the recharge sentence', () => {
    const [whisk] = itemsFromRows('hoard', [row(3, 'Whisk: (d4 damage) This whisk has two Gift Dice. Recharge by beating eggs at dawn.')], { words })
    expect(whisk.data.system.magic).toEqual({ dice: 2, recharge: 'Recharge by beating eggs at dawn.' })
    expect(textDice('It has one Gift Die.')).toBe(1)
    expect(textDice('Gift Dice are fun.')).toBeNull()
  })

  test('a thing with no dice of its own has no recharge', () => {
    const [cup] = itemsFromRows('wondrous-items', [row(1, 'Teacup: Recharge never.')], { words })
    expect(cup.data.system.magic).toEqual({ dice: 0, recharge: '' })
  })

  test('two rows of one name keep two keys', () => {
    const built = itemsFromRows('wondrous-items', [row(1, 'Spoon: One.'), row(2, 'Spoon: Two.')], { words })
    expect(built.map(b => b.key)).toEqual(['wondrous-items:spoon', 'wondrous-items:spoon-2'])
  })
})

describe('relics', () => {
  const spells = spellsOf(spellRows)

  test('the spells its text names become its pages, the longer name first, in the order named', () => {
    const pages = pagesNamed('Casts Toast Rain and then Kettle Song.', spells)
    expect(pages.map(p => p.name)).toEqual(['Toast Rain', 'Kettle Song'])
    expect(pages[1]).toEqual({ key: 'kettle-song', name: 'Kettle Song', range: 'Nearby', save: 'WITS', text: 'The kettle sings [SUM] notes.' })
  })

  test('a name inside a word is no spell named', () => {
    expect(pagesNamed('Toasted crumbs.', spells)).toEqual([])
  })

  test('its recharge is the first sentence that speaks of recharging', () => {
    expect(rechargeOf('Hums softly. Recharge: leave it on a windowsill at dawn. Smells of mint.')).toBe('Recharge: leave it on a windowsill at dawn.')
    expect(rechargeOf('Hums. The spoon recharges when stirred thrice. Mint.')).toBe('The spoon recharges when stirred thrice.')
    expect(rechargeOf('No such sentence.')).toBe('')
  })

  test('a relic row builds a thing with its own dice, pages and recharge', () => {
    const [pin] = itemsFromRows('relics', [row(1, 'Rolling Pin: (2 GD) Holds Toast. Recharge: dust it with flour.')], { spells, words })
    expect(pin.data.system).toMatchObject({ magic: { dice: 2, recharge: 'Recharge: dust it with flour.' } })
    expect(pin.data.system.spells.map(p => p.name)).toEqual(['Toast'])
  })
})

describe('the digest', () => {
  const source = { name: 'Ladle', type: 'item', img: 'icons/x.webp', system: { weight: 2 }, flags: { 'pumpkin-coach': { key: 'hoard:ladle', uses: null } } }

  test('the same whatever order the keys are in; changed by a change to the thing', () => {
    expect(itemDigest(source)).toBe(itemDigest({ ...source, system: { weight: 2 } }))
    expect(itemDigest(source)).not.toBe(itemDigest({ ...source, system: { weight: 3 } }))
    expect(itemDigest(source)).not.toBe(itemDigest({ ...source, name: 'Big Ladle' }))
  })

  test('its own flags (its key, where it came from) are no change', () => {
    expect(itemDigest(source)).toBe(itemDigest({ ...source, flags: { 'pumpkin-coach': { key: 'other', rulebook: { hash: 'x' } } } }))
  })
})
