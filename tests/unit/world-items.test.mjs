// The books' magic things as items (rulebook/world-items.mjs), Foundry-free: what each table's rows
// build, a relic's pages and recharge, and the digest. Invented kitchen things, never the book's.
import { describe, expect, test } from 'vitest'
import { ALL_SPECS, specKey } from '../../scripts/rulebook/catalogue.mjs'
import { ITEM_TABLES, ROW_MARKS, builtAlready, plannedLinks, cutShortOf, damageRoll, healRoll, isConsumed, itemDigest, itemsFromRows, wholeItemDigest, pagesNamed, rechargeOf, spellsOf, textDice } from '../../scripts/rulebook/world-items.mjs'

const words = { scroll: name => `Scroll — ${name}`, armorItem: ({ kind }) => `${kind} suit` }
const row = (n, text) => ({ range: [n, n], text })
const spellRows = [
  row(1, 'Kettle Song Range: Nearby, Save: WITS — The kettle sings [SUM] notes.'),
  row(2, 'Toast Range: [DICE] — Toast appears.'),
  row(3, 'Toast Rain Range: Self — It rains toast.')
]

describe('the tables that build items', () => {
  test('twelve, by key: the magic tables, and the weapons and armor of creation', () => {
    expect(Object.keys(ITEM_TABLES).sort()).toEqual(['adventure-treasure', 'armor', 'enchanted-weapons', 'herbs-mushrooms', 'hoard', 'magic-gear', 'potions', 'potions-of-healing', 'relics', 'spells', 'weapons', 'wondrous-items'])
    expect(Object.keys(ROW_MARKS).every(k => ITEM_TABLES[k])).toBe(true)
  })

  test("each key is a catalogue table's", () => {
    const keys = new Set(ALL_SPECS.map(specKey))
    for (const k of Object.keys(ITEM_TABLES)) expect(keys.has(k), k).toBe(true)
  })
})

describe('the weapons and armor of creation', () => {
  test('a weapon each row: its die, slots and the text after its damage, linked from its row', () => {
    const built = itemsFromRows('weapons', [row(1, 'Ladle (1) d4 damage. Long reach.'), row(2, 'Spoon d6 damage.'), row(3, 'Just words')], { words })
    expect(built).toEqual([
      { key: 'weapons:ladle', n: 1, data: { name: 'Ladle', type: 'item', system: { description: '<p>Long reach.</p>', weight: 1, roll: { diceNum: 1, diceSize: 'd4', diceBonus: '' } } } },
      { key: 'weapons:spoon', n: 2, data: { name: 'Spoon', type: 'item', system: { description: '', weight: 0, roll: { diceNum: 1, diceSize: 'd6', diceBonus: '' } } } }
    ])
  })

  test('each class of armor once, named as dealt, with the first text a row gives it; a shield once; one-piece rows linked', () => {
    const rows = [row(1, 'HEAVY (2) & SHIELD (2)'), row(3, 'HEAVY (2) Pots and pans.'), row(6, 'LIGHT (1) Quilted tea cosy.'), row(16, 'NO ARMOR Just an apron.'), row(18, 'LIGHT (1) Another cosy.')]
    expect(itemsFromRows('armor', rows, { words })).toEqual([
      { key: 'armor:heavy', n: 3, data: { name: 'Heavy suit', type: 'item', system: { description: '<p>Pots and pans.</p>', weight: 2, armor: 2 } } },
      { key: 'armor:shield', n: null, data: { name: 'Shield', type: 'item', system: { description: '', weight: 2, armor: 1 } } },
      { key: 'armor:light', n: 6, data: { name: 'Light suit', type: 'item', system: { description: '<p>Quilted tea cosy.</p>', weight: 1, armor: 1 } } }
    ])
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

  test('a description escapes & < > " and keeps an apostrophe as it is: built descriptions are hashed (digest.mjs escapeBuilt)', () => {
    const [whisk] = itemsFromRows('hoard', [row(5, 'Whisk: The cook\'s "best" whisk & <bowl>.')], { words })
    expect(whisk.data.system.description).toBe('<p>The cook\'s &quot;best&quot; whisk &amp; &lt;bowl&gt;.</p>')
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

  test('a seal over the whole system data still matches once a field is added since, until it is set', () => {
    const initial = () => ({ weight: 0, goodie: { sum: 0, dice: 0 } })
    const sealed = itemDigest(source) // the whole stored data, before the field was there
    const now = { ...source, system: { ...source.system, goodie: { sum: 0, dice: 0 } } }
    expect(itemDigest(now)).not.toBe(sealed)
    expect(wholeItemDigest(now, initial)).toBe(sealed)
    expect(wholeItemDigest({ ...now, system: { ...now.system, goodie: { sum: 5, dice: 1 } } }, initial)).not.toBe(sealed)
    expect(wholeItemDigest({ ...source, type: 'spell' }, initial)).toBe(itemDigest({ ...source, type: 'spell' }))
  })

  test('a field a later version adds, at its initial value, is no change', () => {
    const initial = () => ({ weight: 0, grimoire: false })
    expect(itemDigest({ ...source, system: { weight: 2, grimoire: false } }, initial)).toBe(itemDigest(source, initial))
    expect(itemDigest({ ...source, system: { weight: 2, grimoire: true } }, initial)).not.toBe(itemDigest(source, initial))
  })

  test('its own flags (its key, where it came from) are no change', () => {
    expect(itemDigest(source)).toBe(itemDigest({ ...source, flags: { 'pumpkin-coach': { key: 'other', rulebook: { hash: 'x' } } } }))
  })

  test('a rebuild that would write what is stored writes nothing; any change it would make is written (Foundry review #8)', () => {
    const book = { source: 'core', page: 12, table: 'hoard', built: '0.3.1' }
    const stored = { ...source, flags: { 'pumpkin-coach': { key: 'hoard:ladle', uses: null, rulebook: { ...book, hash: 'abc' } }, core: { sheetClass: 'x' } } }
    const fresh = { ...source, system: { weight: 2, grimoire: false }, flags: { 'pumpkin-coach': { key: 'hoard:ladle', uses: null, rulebook: book } } }
    const initial = () => ({ weight: 0, grimoire: false })
    // Its digest and another package's flags aside, the same: nothing to write.
    expect(builtAlready(stored, fresh, initial)).toBe(true)
    expect(builtAlready(stored, { ...fresh, system: { weight: 3 } }, initial)).toBe(false)
    expect(builtAlready(stored, { ...fresh, name: 'Big Ladle' }, initial)).toBe(false)
    // Where it came from has moved (a page): written again, so its flags say so.
    expect(builtAlready(stored, { ...fresh, flags: { 'pumpkin-coach': { ...fresh.flags['pumpkin-coach'], rulebook: { ...book, page: 13 } } } }, initial)).toBe(false)
    // A newer version building it is no change: it keeps the version that wrote it, as a character does.
    expect(builtAlready(stored, { ...fresh, flags: { 'pumpkin-coach': { ...fresh.flags['pumpkin-coach'], rulebook: { ...book, built: '0.5.0' } } } }, initial)).toBe(true)
    expect(builtAlready(stored, { ...fresh, flags: { 'pumpkin-coach': { ...fresh.flags['pumpkin-coach'], uses: { value: 1, max: 1 } } } }, initial)).toBe(false)
  })

  test('a description is read as the server stores it: a quote built as an entity is no change (Foundry review #9)', () => {
    const book = { source: 'core', page: 12, table: 'hoard', built: '0.3.1' }
    const flags = { 'pumpkin-coach': { key: 'hoard:ladle', uses: null, rulebook: book } }
    const stored = { ...source, system: { weight: 2, description: '<p>Says "stir" twice. Cook\'s own.</p>' }, flags }
    const fresh = { ...source, system: { weight: 2, description: '<p>Says &quot;stir&quot; twice. Cook\'s own.</p>' }, flags }
    expect(builtAlready(stored, fresh)).toBe(true)
    expect(builtAlready(stored, { ...fresh, system: { weight: 2, description: '<p>Says &quot;whisk&quot; twice.</p>' } })).toBe(false)
  })
})

describe('magic gear, healing and treasure', () => {
  test('the magic gear is marked by its place: the first a grimoire, the second gives a Gift Die', () => {
    const [book, apron] = itemsFromRows('magic-gear', [row(1, 'Recipe Books: Hold recipes.'), row(2, 'Aprons & Caps: Worn to cook.')], { words })
    expect(book.data).toMatchObject({ name: 'Recipe Books', system: { grimoire: true } })
    expect(book.data.system.giftDie).toBeUndefined()
    expect(apron.data).toMatchObject({ name: 'Aprons & Caps', system: { giftDie: true } })
  })

  test('a potion heals by the dice its text gives, and has one use', () => {
    const [tea, broth] = itemsFromRows('potions-of-healing', [row(1, 'Mint Tea: Mint teas are calm and mend 2d4 HP.'), row(2, 'Strong Broth: It restores 1d6+3 Heart Points.')], { words })
    expect(tea.data.system.roll).toEqual({ diceNum: 2, diceSize: 'd4', diceBonus: '' })
    expect(broth.data.system.roll).toEqual({ diceNum: 1, diceSize: 'd6', diceBonus: '3' })
    expect(tea.data.flags).toEqual({ 'pumpkin-coach': { uses: { value: 1, max: 1 } } })
    expect(healRoll('Lasts d6 rounds.')).toBeNull()
  })

  test("treasure is told by its own words: a potion or a thing eaten is one use, a die of damage a weapon, its own dice a relic's", () => {
    const spells = spellsOf(spellRows)
    const built = itemsFromRows('adventure-treasure', [
      row(1, 'Soup Potion: Warm. Mends 1d4 HP.'),
      row(2, 'Bread Knife: d6 damage. Cuts loaves.'),
      row(3, 'Sugar Lump: Eat it for a smile.'),
      row(4, 'The Golden Whisk: A thing with 2 GD that casts Toast. Recharge by whisking cream.'),
      row(5, 'Napkin: Folded.')
    ], { spells, words })
    const [soup, knife, sugar, whisk, napkin] = built
    expect(soup.data.system.roll.diceSize).toBe('d4')
    expect(soup.data.flags['pumpkin-coach'].uses).toEqual({ value: 1, max: 1 })
    expect(knife.data.system.roll).toEqual({ diceNum: 1, diceSize: 'd6', diceBonus: '' })
    expect(knife.data.flags).toEqual({})
    expect(sugar.data.flags['pumpkin-coach'].uses.max).toBe(1)
    expect(sugar.data.system.roll.diceSize).toBe('')
    expect(whisk.data.system.magic).toEqual({ dice: 2, recharge: 'Recharge by whisking cream.' })
    expect(whisk.data.system.spells.map(p => p.name)).toEqual(['Toast'])
    expect(napkin.data.system).toMatchObject({ roll: { diceSize: '' }, magic: { dice: 0 } })
    expect(napkin.data.system.spells).toBeUndefined()
  })

  test('the words read', () => {
    expect(textDice('A spoon with 3 GD.')).toBe(3)
    expect(damageRoll('Hits for 2d6 damage.')).toEqual({ diceNum: 2, diceSize: 'd6', diceBonus: '' })
    expect(isConsumed('Fizzy Elixir', '')).toBe(true)
    expect(isConsumed('Cake', 'Best when drunk with tea.')).toBe(true)
    expect(isConsumed('Cake Tin', 'Holds cake.')).toBe(false)
  })
})

describe('a copy of a thing cut short', () => {
  const full = '<p>Keeps hands cool at any heat while baking the largest pies in the land.</p>'
  test('a strict start of the rebuilt text that stops mid-sentence', () => {
    expect(cutShortOf('<p>Keeps hands cool at any heat while baking the largest</p>', full)).toBe(true)
    // Entities read as their characters on both sides.
    expect(cutShortOf('<p>Mitts &amp; gloves keep hands cool at any heat while</p>', '<p>Mitts & gloves keep hands cool at any heat while baking.</p>')).toBe(true)
  })
  test('not a whole sentence, not the same text, not another text, not too little to match on', () => {
    expect(cutShortOf('<p>Keeps hands cool at any heat while baking the largest pies.</p>', '<p>Keeps hands cool at any heat while baking the largest pies. Washable too.</p>')).toBe(false)
    expect(cutShortOf(full, full)).toBe(false)
    expect(cutShortOf('<p>Keeps feet warm at any heat while baking the largest</p>', full)).toBe(false)
    expect(cutShortOf('<p>Keeps hands cool</p>', full)).toBe(false)
    expect(cutShortOf('', full)).toBe(false)
  })
})

describe('what a Build would link', () => {
  test('a thing built before keeps its uuid, a new one has none yet, and a piece of no row links nothing', () => {
    const plan = [{
      tableKey: 'hoard',
      pieces: [
        { b: { n: 1 }, fate: 'same', item: { uuid: 'Item.a' } },
        { b: { n: 2 }, fate: 'change', item: { uuid: 'Item.b' } },
        { b: { n: 3 }, fate: 'keep', item: { uuid: 'Item.c' } },
        { b: { n: 4 }, fate: 'new', item: null },
        { b: { n: null }, fate: 'new', item: null }
      ]
    }]
    expect(plannedLinks(plan)).toEqual({ hoard: { 1: 'Item.a', 2: 'Item.b', 3: 'Item.c', 4: 'new' } })
    expect(plannedLinks(null)).toEqual({})
  })
})
