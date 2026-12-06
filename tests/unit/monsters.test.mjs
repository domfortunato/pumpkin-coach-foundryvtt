// Stat blocks over invented pages laid out the way the books lay out theirs: kitchen creatures, no book text.
import fs from 'node:fs'
import { describe, expect, test } from 'vitest'
import { attackParts, monsterBlocks, monstersToText, parseMonsterRows, parseTable, parseTitle } from '../../scripts/rulebook/tables.mjs'
import { MONSTER_SPECS, resolveSpec } from '../../scripts/rulebook/catalogue.mjs'
import { iconFor } from '../../scripts/rulebook/monster-icons.mjs'
import { FALLBACK_ICON, actorDigest, characterData, characterKeys, firstActorDigest, giftDiceOfBlock, spellsOfBlock, atWillOfBlock } from '../../scripts/rulebook/world-actors.mjs'

const WIDTH = 400
/** An item as pageItems() shapes it: 4.5 points per character unless a width is given; 9-point text. */
const it = (str, x, y, size = 9, w = str.length * 4.5) => ({ str, x, y, w, size })
/** A block: its name set large, the stat line, the attack, then text lines 12 points apart. */
const block = (x, y, name, stats, attack, lines, nameSize = 22) => [
  it(name, x, y, nameSize, name.length * 11),
  it(stats, x, y + 12),
  ...(attack ? [it(attack, x, y + 24)] : []),
  ...lines.map((l, i) => it(l, x, y + (attack ? 44 : 32) + i * 12))
]

test('two columns of blocks: each keeps its own lines, the description wraps and the page number goes', () => {
  const items = [
    it('A heading over the page', 40, 30, 28, 200),
    ...block(30, 70, 'Teapot Golem', 'HP 3 SAVE 7 Armor 1', 'Spout (d4)', ['Pours itself into', 'any cup it meets.']),
    ...block(210, 70, 'Spoon Swarm', 'HP 2 SAVE 9 Armor 0', 'Attacks twice: Scoop (d4) and Clang (d6)', ['A rattle of cutlery.']),
    ...block(30, 200, 'Kettle Wyrm', 'HP 13 SAVE 3 Armor 2', 'Steam (d10, ignores Armor)', ['Whistles when angry.']),
    it('42', 30, 590)
  ]
  const rows = monsterBlocks(items, { pageWidth: WIDTH })
  expect(rows.map(r => r.name)).toEqual(['Teapot Golem', 'Spoon Swarm', 'Kettle Wyrm'])
  expect(rows[0]).toMatchObject({ hp: 3, save: 7, armor: 1, attack: 'Spout (d4)', description: 'Pours itself into any cup it meets.' })
  expect(rows[1]).toMatchObject({ attack: 'Attacks twice: Scoop (d4) and Clang (d6)', description: 'A rattle of cutlery.' })
  expect(rows[2]).toMatchObject({ hp: 13, save: 3, armor: 2, description: 'Whistles when angry.' })
})

test('a block with no attack line, paragraphs, a wrapped attack and a heading that ends the text', () => {
  const items = [
    ...block(40, 60, 'Bread Ghost', 'HP 2 SAVE 19 Armor 1', null, ['Drifts through ovens.']),
    it('Leaves crumbs behind.', 40, 112),
    it('Pot Knight', 40, 200, 11, 50),
    it('HP 7 SAVE 11 Armor 2', 40, 212),
    it('Lunges thrice:', 40, 224),
    it('Ladle (d6) and Lid (d4)', 40, 236),
    it('Polishes its helm.', 40, 256),
    it('A New Section', 40, 300, 18, 120),
    it('Story text that is not the knight.', 40, 320)
  ]
  const [ghost, knight] = monsterBlocks(items, { pageWidth: WIDTH })
  expect(ghost).toMatchObject({ name: 'Bread Ghost', attack: '', description: 'Drifts through ovens.\nLeaves crumbs behind.' })
  expect(knight).toMatchObject({ name: 'Pot Knight', attack: 'Lunges thrice: Ladle (d6) and Lid (d4)', description: 'Polishes its helm.' })
})

test('the attacks an attack line names, with their dice, flat amounts and notes', () => {
  expect(attackParts('Spout (d4)')).toEqual([{ name: 'Spout', die: 'd4', note: '' }])
  expect(attackParts('Attacks twice: Scoop (d4) and Clang (d6)').map(a => [a.name, a.die])).toEqual([['Scoop', 'd4'], ['Clang', 'd6']])
  expect(attackParts('Lunges twice Whisk (d8) Fork (d4)').map(a => a.name)).toEqual(['Lunges twice Whisk', 'Fork'])
  expect(attackParts('Attacks twice Whisk (d8)').map(a => a.name)).toEqual(['Whisk'])
  expect(attackParts('Ladle (d4, or d8 when hot)')).toEqual([{ name: 'Ladle', die: 'd4', note: 'or d8 when hot' }])
  expect(attackParts('Nudge (1)')).toEqual([{ name: 'Nudge', die: '1', note: '' }])
  expect(attackParts('Rolling Pin (1d6) or Grater (d4)').map(a => [a.name, a.die])).toEqual([['Rolling Pin', 'd6'], ['Grater', 'd4']])
  expect(attackParts('')).toEqual([])
})

test('the review line round-trips, and a line without a name is dropped', () => {
  const rows = [{ name: 'Teapot Golem', hp: 3, save: 7, armor: 1, attack: 'Spout (d4)', description: 'Pours | itself.\nSecond paragraph.' }]
  const text = monstersToText(rows)
  expect(text).toBe('Teapot Golem | 3 | 7 | 1 | Spout (d4) | Pours / itself. // Second paragraph.')
  expect(parseMonsterRows(`${text}\n | 2 | 2 | 2\nMug | x | 4`)).toEqual([
    { name: 'Teapot Golem', hp: 3, save: 7, armor: 1, attack: 'Spout (d4)', description: 'Pours / itself.\nSecond paragraph.' },
    { name: 'Mug', hp: 0, save: 4, armor: 0, attack: '', description: '' }
  ])
})

test('a page title is its largest text', () => {
  const items = [it('The Grand', 60, 50, 28, 120), it('Pantry Raid', 60, 80, 28, 140), it('An introduction', 60, 110, 18, 90), it('body', 30, 200)]
  expect(parseTitle(items, { pageWidth: WIDTH })).toBe('The Grand Pantry Raid')
  expect(parseTitle([], { pageWidth: WIDTH })).toBe(null)
})

test('parseTable reads a monsters spec page by page, counts against the catalogue and reads the title', () => {
  const spec = { kind: 'monsters', count: 3, refs: [{ source: 'core', pdfIndex: 5, page: 3, region: 'full' }, { source: 'core', pdfIndex: 6, page: 4, region: 'full' }], titleRef: { source: 'core', pdfIndex: 2, region: 'full' } }
  const pages = {
    'core:5': { items: block(30, 70, 'Teapot Golem', 'HP 3 SAVE 7 Armor 1', 'Spout (d4)', ['Pours.']), width: WIDTH },
    'core:6': { items: block(30, 70, 'Mug', 'HP 1 SAVE 5 Armor 0', 'Slosh (d4)', []), width: WIDTH },
    'core:2': { items: [it('Breakfast Peril', 50, 50, 28, 150)], width: WIDTH }
  }
  const read = parseTable(spec, pages, { loaded: new Set(['core']) })
  expect(read.rows.map(r => [r.name, r.page])).toEqual([['Teapot Golem', 3], ['Mug', 4]])
  expect(read.missing).toEqual([3])
  expect(read.title).toBe('Breakfast Peril')
  expect(parseTable(spec, pages, { loaded: new Set(['dragon']) })).toMatchObject({ rows: [], unread: [1] })
})

test('the catalogue: every monsters spec resolves, with its title page, and has a key of its own', () => {
  const keys = MONSTER_SPECS.map(s => s.key)
  expect(new Set(keys).size).toBe(keys.length)
  for (const raw of MONSTER_SPECS) {
    const spec = resolveSpec(raw, { core: 2, dragon: 2 })
    expect(spec.kind).toBe('monsters')
    expect(spec.refs.every(r => r.pdfIndex === r.page + 2)).toBe(true)
    if (raw.titleRef) expect(spec.titleRef.pdfIndex).toBe(raw.titleRef.page + 2)
    expect(raw.titleRef || raw.titleBook || raw.label).toBeTruthy()
  }
})

const icons = JSON.parse(fs.readFileSync(new URL('../../art/game-icons/icons.json', import.meta.url), 'utf8'))

test('icons: every listed file is there, credited, and drawn in ink with no ground or script', () => {
  const credits = fs.readFileSync(new URL('../../art/game-icons/CREDITS.md', import.meta.url), 'utf8')
  for (const icon of icons.icons) {
    const svg = fs.readFileSync(new URL(`../../art/game-icons/${icon.file}`, import.meta.url), 'utf8')
    expect(svg).toContain('fill="#332828"')
    expect(svg).not.toMatch(/M0 0h512v512H0z|<script|href=|<image/i)
    expect(credits).toContain(`\`${icon.file}\``)
  }
  expect(icons.icons.some(i => i.file === icons.fallback)).toBe(true)
  // The fallback used when icons.json cannot be read is the list's own.
  expect(FALLBACK_ICON).toBe(icons.fallback)
})

test('icons are matched by the name from its last word, then the description, else the fallback', () => {
  expect(iconFor({ name: 'Grumpy Bear' }, icons)).toBe('bear-head.svg')
  expect(iconFor({ name: 'Marzipan Dragon' }, icons)).toBe('dragon-head.svg')
  expect(iconFor({ name: 'Dragon Golem' }, icons)).toBe('rock-golem.svg')
  expect(iconFor({ name: 'Palace Guards' }, icons)).toBe('guards.svg')
  expect(iconFor({ name: 'Bartholomew', description: 'A wizard of the larder.' }, icons)).toBe('wizard-face.svg')
  expect(iconFor({ name: 'Teapot Golem' }, icons)).toBe('rock-golem.svg')
  expect(iconFor({ name: 'Pantry Goblin' }, icons)).toBe('goblin.svg')
  expect(iconFor({ name: 'Crumb' }, icons)).toBe(icons.fallback)
})

const words = { attack: 'Attack', unnamed: 'Attack', damage: n => `Damage ${n}` }

test('a stat block as an NPC: stats, notes, one weapon per attack, an unlinked token', () => {
  const row = { name: 'Teapot Golem', hp: 3, save: 7, armor: 1, attack: 'Attacks twice: Spout (d4) and Nudge (1)', description: 'Pours <hot> tea.\nChips easily.' }
  const data = characterData(row, { img: 'systems/pumpkin-coach/art/game-icons/rock-golem.svg', words })
  expect(data).toMatchObject({ name: 'Teapot Golem', type: 'npc', system: { hp: { value: 3, max: 3 }, save: { value: 7 }, armor: { value: 1 } }, prototypeToken: { actorLink: false } })
  expect(data.system.notes).toBe('<p><strong>Attack:</strong> Attacks twice: Spout (d4) and Nudge (1)</p><p>Pours &lt;hot&gt; tea.</p><p>Chips easily.</p>')
  expect(data.items.map(i => [i.name, i.system.roll.diceSize, i.system.description])).toEqual([['Spout', 'd4', ''], ['Nudge', '', '<p>Damage 1</p>']])
  expect(characterData({ ...row, attack: '' }, { img: '', words }).items).toEqual([])
})

test('a character\'s notes keep an apostrophe as it is: built notes are hashed (digest.mjs escapeBuilt)', () => {
  const row = { name: 'Mug', hp: 1, save: 5, armor: 0, attack: 'Slosh (d4)', description: 'The cook\'s "own" mug.' }
  expect(characterData(row, { img: '', words }).system.notes).toBe('<p><strong>Attack:</strong> Slosh (d4)</p><p>The cook\'s &quot;own&quot; mug.</p>')
})

test('a caster\'s Gift Dice: a paragraph opening with a count and GD, held to four; else none', () => {
  expect(giftDiceOfBlock('Stirs the soup.\n2 GD--Can cast Whisk or Sieve.')).toBe(2)
  expect(giftDiceOfBlock('three GD: can cast Ladle.')).toBe(3)
  expect(giftDiceOfBlock('1 Gift Die, can cast Spoon.')).toBe(1)
  expect(giftDiceOfBlock('9 GD--Can cast everything.')).toBe(4)
  expect(giftDiceOfBlock('Keeps a whisk with 2 GD in her apron.')).toBe(0)
  expect(giftDiceOfBlock('20 GDP of crumbs.')).toBe(0)
  expect(giftDiceOfBlock('')).toBe(0)
  expect(giftDiceOfBlock(undefined)).toBe(0)
  const row = { name: 'Kitchen Witch', hp: 4, save: 9, armor: 0, attack: 'Ladle (d4)', description: 'Hums.\n2 GD--Can cast Whisk.' }
  expect(characterData(row, { img: '', words }).system.giftDiceGiven).toBe(2)
  expect(characterData({ ...row, description: 'Hums.' }, { img: '', words }).system.giftDiceGiven).toBe(0)
})

test('a caster\'s Gift Dice may open a later sentence of a paragraph, never sit inside one', () => {
  expect(giftDiceOfBlock('Can cast Sift whenever. 1 GD—Can cast Whisk')).toBe(1)
  expect(giftDiceOfBlock('Hums a tune! two GD: can cast Ladle.')).toBe(2)
  expect(giftDiceOfBlock('Pantry Charm (1 GD) whisks eggs.')).toBe(0)
  expect(giftDiceOfBlock('Hums. Keeps 2 GD in a jar.')).toBe(0)
})

const SPELLS = [{ name: 'Whisk' }, { name: 'Simmer!' }, { name: 'Salt & Pepper' }, { name: 'Lid/Unlid' }, { name: 'Sift' }, { name: 'Stir' }, { name: 'Stir Fry' }, { name: 'whisk' }]
const names = list => list.map(s => s.name)

test('a caster\'s spells: the world\'s spells its Gift Dice sentence names, in its order, each once', () => {
  expect(names(spellsOfBlock('Hums.\n3 GD—Can cast Simmer!, Lid/Unlid and Whisk.', SPELLS))).toEqual(['Simmer!', 'Lid/Unlid', 'Whisk'])
  expect(names(spellsOfBlock('2GD--Can cast Salt & Pepper and Stir (only on soup).', SPELLS))).toEqual(['Salt & Pepper', 'Stir'])
  expect(names(spellsOfBlock('2 GD--Can cast Stir Fry, whisk, Whisk.', SPELLS))).toEqual(['Stir Fry', 'Whisk'])
  expect(names(spellsOfBlock('2 GD--Can cast Stir and Stir Fry.', SPELLS))).toEqual(['Stir', 'Stir Fry'])
  expect(names(spellsOfBlock('1 GD, can cast Whisk or Sieve.', SPELLS))).toEqual(['Whisk'])
})

test('a caster\'s spells: none from a spell cast at will, a later sentence, a thing it carries or a block with no dice', () => {
  expect(names(spellsOfBlock('Can cast Sift whenever. 1 GD—Can cast Whisk', SPELLS))).toEqual(['Whisk'])
  expect(names(spellsOfBlock('2 GD--Can cast Whisk. Keeps a Stir spoon.', SPELLS))).toEqual(['Whisk'])
  expect(names(spellsOfBlock('Can cast Whisk.', SPELLS))).toEqual([])
  expect(names(spellsOfBlock('Pantry Charm (1 GD) can cast Whisk.', SPELLS))).toEqual([])
  expect(names(spellsOfBlock('2 GD--Can cast Whiskers and Lid.', SPELLS))).toEqual([])
  expect(spellsOfBlock('2 GD--Can cast Whisk.', [])).toEqual([])
  expect(spellsOfBlock(undefined, SPELLS)).toEqual([])
})

test('a caster carries a copy of each spell it names after its attacks; no one else carries any', () => {
  const spells = [{ name: 'Whisk', img: 'icons/whisk.svg', system: { range: 'Near', save: 'GRACE', description: '<p>Beats.</p>' } }, { name: 'Sift', system: { range: 'Far' } }]
  const row = { name: 'Kitchen Witch', hp: 4, save: 9, armor: 0, attack: 'Ladle (d4)', description: 'Hums.\n2 GD--Can cast Sift and Whisk.' }
  const data = characterData(row, { img: '', words, spells })
  expect(data.items.map(i => [i.name, i.type])).toEqual([['Ladle', 'item'], ['Sift', 'spell'], ['Whisk', 'spell']])
  expect(data.items[1]).not.toHaveProperty('img')
  expect(data.items[2]).toMatchObject({ img: 'icons/whisk.svg', system: { range: 'Near', save: 'GRACE', description: '<p>Beats.</p>' } })
  data.items[2].system.range = 'Here'
  expect(spells[0].system.range).toBe('Near')
  expect(characterData({ ...row, description: 'Hums.' }, { img: '', words, spells }).items.map(i => i.name)).toEqual(['Ladle'])
  expect(characterData(row, { img: '', words }).items.map(i => i.name)).toEqual(['Ladle'])
})

test('a caster\'s spells cast at will: named before the words at will in one sentence, in any paragraph', () => {
  expect(names(atWillOfBlock('Hums.\nCan cast Sift at will. 2 GD--Can cast Whisk.', SPELLS))).toEqual(['Sift'])
  expect(names(atWillOfBlock('Can cast Stir Fry and Whisk at will, humming.', SPELLS))).toEqual(['Stir Fry', 'Whisk'])
  expect(names(atWillOfBlock('Can cast Simmer! at will.\nAlso can cast Lid/Unlid at will.', SPELLS))).toEqual(['Simmer!', 'Lid/Unlid'])
  expect(names(atWillOfBlock('Can cast Whisk. Hums at will.', SPELLS))).toEqual([])
  expect(names(atWillOfBlock('2 GD--Can cast Whisk.', SPELLS))).toEqual([])
  expect(atWillOfBlock(undefined, SPELLS)).toEqual([])
})

test('a caster\'s Gift Dice may follow a spell cast at will with no full stop between', () => {
  expect(giftDiceOfBlock('Can cast Sift at will 2 GD, can cast Whisk')).toBe(2)
  expect(names(spellsOfBlock('Can cast Sift at will 2 GD, can cast Whisk', SPELLS))).toEqual(['Whisk'])
  expect(giftDiceOfBlock('Waits at will for 2 GD of crumbs.')).toBe(0)
})

test('a caster carries its spells cast at will with the box ticked, each named both ways once', () => {
  const spells = [{ name: 'Whisk', system: { range: 'Near', atWill: true } }, { name: 'Sift', system: { range: 'Far' } }]
  const row = { name: 'Kitchen Witch', hp: 4, save: 9, armor: 0, attack: 'Ladle (d4)', description: 'Hums.\nCan cast Sift at will. 2 GD--Can cast Whisk and Sift.' }
  const data = characterData(row, { img: '', words, spells })
  expect(data.items.map(i => [i.name, i.type, i.system.atWill])).toEqual([['Ladle', 'item', undefined], ['Whisk', 'spell', false], ['Sift', 'spell', true]])
  expect(data.items[2].system.range).toBe('Far')
  expect(spells[1].system).not.toHaveProperty('atWill')
})

test('character keys: the adventure and the name, a second of the same name numbered', () => {
  expect(characterKeys('book-a', [{ name: 'Mug' }, { name: 'Teapot Golem' }, { name: 'Mug' }])).toEqual(['book-a:mug', 'book-a:teapot-golem', 'book-a:mug-2'])
})

test('the digest notices an edit and ignores key order and flags', () => {
  const a = { name: 'Mug', img: 'x.svg', system: { hp: { value: 1, max: 1 }, notes: '' }, items: [{ name: 'Slosh', type: 'item', system: { roll: { diceSize: 'd4' } } }], flags: { a: 1 } }
  const reordered = { flags: { b: 2 }, items: a.items, system: { notes: '', hp: { max: 1, value: 1 } }, img: 'x.svg', name: 'Mug' }
  expect(actorDigest(reordered)).toBe(actorDigest(a))
  expect(actorDigest({ ...a, system: { ...a.system, hp: { value: 2, max: 1 } } })).not.toBe(actorDigest(a))
  expect(actorDigest({ ...a, items: [] })).not.toBe(actorDigest(a))
})

describe('the digest across versions', () => {
  // Invented models: what core would fill in for a missing field.
  const initial = (doc, type) => ({
    'Actor.npc': { hp: { value: 5, max: 5 }, notes: '', curses: [], giftDiceGiven: 0, giftDice: { gift1: false, gift2: false, gift3: false, gift4: false, extraGift: false }, sapped: false },
    'Item.item': { roll: { diceSize: '' }, weight: 0, grimoire: false, giftDie: false, magic: { dice: 0, recharge: '' }, spells: [], goodie: { sum: 0, dice: 0 } }
  })[`${doc}.${type}`]
  const old = { name: 'Mug', type: 'npc', img: 'x.svg', system: { hp: { value: 1, max: 1 }, notes: '' }, items: [{ name: 'Slosh', type: 'item', system: { roll: { diceSize: 'd4' }, weight: 0 } }] }
  // The same character once core has filled in the fields added since 0.1.0.
  const now = { ...old, system: { ...old.system, curses: [], giftDiceGiven: 0, giftDice: { gift1: false, gift2: false, gift3: false, gift4: false, extraGift: false }, sapped: false }, items: [{ ...old.items[0], system: { ...old.items[0].system, grimoire: false, giftDie: false, magic: { dice: 0, recharge: '' }, spells: [], goodie: { sum: 0, dice: 0 } } }] }

  test('a field added at its initial value changes nothing; one set does', () => {
    expect(actorDigest(now, initial)).toBe(actorDigest(old, initial))
    const set = { ...now, items: [{ ...now.items[0], system: { ...now.items[0].system, grimoire: true } }] }
    expect(actorDigest(set, initial)).not.toBe(actorDigest(now, initial))
    expect(actorDigest({ ...now, system: { ...now.system, notes: 'Chipped.' } }, initial)).not.toBe(actorDigest(now, initial))
  })

  test("0.1.0's seal still matches her with the new fields filled in, until one is set", () => {
    const sealed = actorDigest(old) // 0.1.0 hashed the whole stored data
    expect(actorDigest(now)).not.toBe(sealed)
    expect(firstActorDigest(now, initial)).toBe(sealed)
    const set = { ...now, items: [{ ...now.items[0], system: { ...now.items[0].system, magic: { dice: 2, recharge: '' } } }] }
    expect(firstActorDigest(set, initial)).not.toBe(sealed)
    expect(firstActorDigest({ ...now, system: { ...now.system, curses: [3] } }, initial)).not.toBe(sealed)
  })

  test("the Gift Dice a GM gives and Sapped (NPC magic) leave 0.1.0's seal matching until one is set", () => {
    const sealed = actorDigest(old)
    expect(firstActorDigest(now, initial)).toBe(sealed)
    expect(actorDigest(now, initial)).toBe(actorDigest(old, initial))
    for (const set of [{ giftDiceGiven: 2 }, { giftDice: { ...now.system.giftDice, gift1: true } }, { sapped: true }]) {
      const changed = { ...now, system: { ...now.system, ...set } }
      expect(firstActorDigest(changed, initial), JSON.stringify(set)).not.toBe(sealed)
      expect(actorDigest(changed, initial), JSON.stringify(set)).not.toBe(actorDigest(now, initial))
    }
  })
})
