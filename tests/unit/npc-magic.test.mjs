// Magic for anyone who is no Princess (the maintainer's ruling, 2026-12-04; docs/design.md, Magic for
// anyone who is no Princess): the Gift Dice a GM gives them (dice-track.mjs giftKeysOf, system-fields.mjs
// givenGiftOf), their model's fields, the GM's grant of the extra die and the one Robes & Hats give
// (data/models.mjs NpcData; the grant ruled 2026-12-04) and its legacy seal (rulebook/world-actors.mjs),
// the rows both sheets share (sheet/item-rows.mjs) and the cast card worded for them (sheet/roll-cards.mjs).
// Invented kitchen things, never the book's.
import { beforeAll, describe, expect, test } from 'vitest'
import { giftKeysOf } from '../../scripts/sheet/dice-track.mjs'
import { GIFT_DICE, MAX_GIVEN_GIFT, giftDieFromItems, givenGiftOf } from '../../scripts/system-fields.mjs'
import { KIND_ICONS, diceMarks, isCoreIcon, kindIcon, magicRow, ownerDiceMarks, rowKind } from '../../scripts/sheet/item-rows.mjs'
import { cardView } from '../../scripts/sheet/roll-cards.mjs'
import { actorDigest, firstActorDigest } from '../../scripts/rulebook/world-actors.mjs'

const robe = { type: 'item', name: 'Apron of Many Pockets', system: { giftDie: true, armor: 0 } }
const mail = { type: 'item', name: 'Padded Oven Mitt', system: { armor: 1 } }
const tray = { type: 'item', name: 'Baking Tray Shield', system: { armor: 1 } }
/**
 * An NPC's prepared system as their model leaves it: the GM's number, the GM's grant of the extra die
 * (stored), and Robes & Hats worked out from their things beside it.
 */
const npc = (given, items = [], gift = false) => ({ giftDiceGiven: given, giftDice: {}, extraDice: { gift, fromItem: giftDieFromItems(items) } })

describe('the Gift Dice a GM gives anyone who is no Princess', () => {
  test('the first boxes, as many as given, none at 0, never by level', () => {
    expect(giftKeysOf('npc', npc(0))).toEqual([])
    expect(giftKeysOf('npc', npc(1))).toEqual(['gift1'])
    expect(giftKeysOf('npc', npc(2))).toEqual(['gift1', 'gift2'])
    expect(giftKeysOf('npc', npc(3))).toEqual(['gift1', 'gift2', 'gift3'])
    expect(giftKeysOf('npc', npc(4))).toEqual(['gift1', 'gift2', 'gift3', 'gift4'])
    // A level on an NPC gives nothing: the GM's number alone counts.
    expect(giftKeysOf('npc', { ...npc(0), level: { value: 4 } })).toEqual([])
  })

  test("the GM's number is held to 0 to 4, whatever is stored", () => {
    expect(MAX_GIVEN_GIFT).toBe(4)
    expect(givenGiftOf({ giftDiceGiven: 9 })).toBe(4)
    expect(givenGiftOf({ giftDiceGiven: -2 })).toBe(0)
    expect(givenGiftOf({ giftDiceGiven: 2.6 })).toBe(3)
    expect(givenGiftOf({ giftDiceGiven: 'x' })).toBe(0)
    expect(givenGiftOf({})).toBe(0)
    expect(givenGiftOf(null)).toBe(0)
  })

  test('Robes & Hats give them the extra die, as hers, while no body armor is worn; a shield is none', () => {
    expect(giftKeysOf('npc', npc(2, [robe]))).toEqual(['gift1', 'gift2', 'extraGift'])
    expect(giftKeysOf('npc', npc(0, [robe]))).toEqual(['extraGift'])
    expect(giftKeysOf('npc', npc(2, [robe, mail]))).toEqual(['gift1', 'gift2'])
    expect(giftKeysOf('npc', npc(2, [robe, tray]))).toEqual(['gift1', 'gift2', 'extraGift'])
    expect(giftKeysOf('npc', npc(4, [robe]))).toEqual(GIFT_DICE)
  })

  test("the GM's grant of the extra die (the maintainer's ruling, 2026-12-04) adds the fifth box to any number given, 0 included", () => {
    expect(giftKeysOf('npc', npc(0, [], true))).toEqual(['extraGift'])
    expect(giftKeysOf('npc', npc(1, [], true))).toEqual(['gift1', 'extraGift'])
    expect(giftKeysOf('npc', npc(2, [], true))).toEqual(['gift1', 'gift2', 'extraGift'])
    expect(giftKeysOf('npc', npc(3, [], true))).toEqual(['gift1', 'gift2', 'gift3', 'extraGift'])
    expect(giftKeysOf('npc', npc(4, [], true))).toEqual(GIFT_DICE)
    // Taken away, the box goes with it.
    expect(giftKeysOf('npc', npc(2, [], false))).toEqual(['gift1', 'gift2'])
  })

  test('the grant and Robes & Hats give the one extra box between them, never two; armor takes only the apron\'s', () => {
    expect(giftKeysOf('npc', npc(2, [robe], true))).toEqual(['gift1', 'gift2', 'extraGift'])
    expect(giftKeysOf('npc', npc(4, [robe], true))).toEqual(GIFT_DICE)
    expect(giftKeysOf('npc', npc(0, [robe], true))).toEqual(['extraGift'])
    // Body armor stops the apron, not the GM's word.
    expect(giftKeysOf('npc', npc(2, [robe, mail], true))).toEqual(['gift1', 'gift2', 'extraGift'])
    expect(giftKeysOf('npc', npc(2, [robe, mail], false))).toEqual(['gift1', 'gift2'])
  })

  test("a Princess's are still by her level, whatever number a stray field holds", () => {
    expect(giftKeysOf('character', { level: { value: 2 }, giftDiceGiven: 4, extraDice: {} })).toEqual(['gift1', 'gift2'])
    expect(giftKeysOf('character', { level: { value: 1 }, extraDice: { gift: true } })).toEqual(['gift1', 'extraGift'])
  })
})

/** Enough of Foundry's fields for the schemas to be built: each keeps its options. */
class Field { constructor (options = {}) { this.options = options } }
class SchemaField extends Field { constructor (fields) { super(); this.fields = fields } }
class StringField extends Field {}
class HTMLField extends StringField {}
class NumberField extends Field {}
class BooleanField extends Field {}
class ArrayField extends Field { constructor (element, options) { super(options); this.element = element } }
class SetField extends ArrayField {}

describe('their model (NpcData)', () => {
  let models
  beforeAll(async () => {
    globalThis.foundry = {
      data: { fields: { SchemaField, StringField, HTMLField, NumberField, BooleanField, ArrayField, SetField } },
      abstract: { TypeDataModel: class { static migrateData (source) { return source } prepareDerivedData () {} } }
    }
    models = await import('../../scripts/data/models.mjs')
  })

  test('the GM gives 0 to 4 Gift Dice, none at first; the ticks are her boxes; Sapped starts off', () => {
    const schema = models.NpcData.defineSchema()
    expect(schema.giftDiceGiven).toBeInstanceOf(NumberField)
    expect(schema.giftDiceGiven.options).toMatchObject({ required: true, nullable: false, integer: true, min: 0, max: 4, initial: 0 })
    expect(Object.keys(schema.giftDice.fields)).toEqual(GIFT_DICE)
    for (const box of Object.values(schema.giftDice.fields)) expect(box.options).toMatchObject({ initial: false })
    expect(schema.sapped).toBeInstanceOf(BooleanField)
    expect(schema.sapped.options).toMatchObject({ initial: false })
    // The same boxes as hers, so the dice code serves both.
    expect(Object.keys(schema.giftDice.fields)).toEqual(Object.keys(models.CharacterData.defineSchema().giftDice.fields))
  })

  test("the GM's grant of the extra die is stored, off at first; hers holds the Bonus Heart Die too, theirs only the Gift Die", () => {
    const schema = models.NpcData.defineSchema()
    expect(schema.extraDice).toBeInstanceOf(SchemaField)
    expect(Object.keys(schema.extraDice.fields)).toEqual(['gift'])
    expect(schema.extraDice.fields.gift).toBeInstanceOf(BooleanField)
    expect(schema.extraDice.fields.gift.options).toMatchObject({ required: true, initial: false })
    expect(Object.keys(models.CharacterData.defineSchema().extraDice.fields)).toEqual(['heart', 'gift'])
  })

  test('their Robes & Hats are worked out from their things, derived only, added beside the stored grant', () => {
    // Core initializes the stored fields before prepareDerivedData runs: the grant is there already.
    const data = new models.NpcData()
    data.extraDice = { gift: false }
    data.parent = { items: { contents: [robe] } }
    data.prepareDerivedData()
    expect(data.extraDice).toEqual({ gift: false, fromItem: true })
    data.parent = { items: { contents: [robe, mail] } }
    data.prepareDerivedData()
    expect(data.extraDice).toEqual({ gift: false, fromItem: false })
    // The GM's grant stays readable after it: the derived value is added, never put in its place.
    data.extraDice = { gift: true }
    data.parent = null
    data.prepareDerivedData()
    expect(data.extraDice).toEqual({ gift: true, fromItem: false })
    expect('fromItem' in models.NpcData.defineSchema().extraDice.fields).toBe(false)
  })
})

describe("the GM's grant and the legacy seals", () => {
  // Invented models, as monsters.test.mjs builds them: what core would fill in for a missing field.
  const giftDice = { gift1: false, gift2: false, gift3: false, gift4: false, extraGift: false }
  const initial = (doc, type) => ({
    'Actor.npc': { hp: { value: 5, max: 5 }, notes: '', curses: [], giftDiceGiven: 0, giftDice, extraDice: { gift: false }, sapped: false }
  })[`${doc}.${type}`]
  const old = { name: 'Saucepan Imp', type: 'npc', img: 'x.svg', system: { hp: { value: 2, max: 2 }, notes: '' }, items: [] }
  // The same character once core has filled in every field added since 0.1.0, the grant among them.
  const now = { ...old, system: { ...old.system, curses: [], giftDiceGiven: 0, giftDice, extraDice: { gift: false }, sapped: false } }

  test('a book character built before the grant still reads as unchanged; one given it does not', () => {
    const sealed = actorDigest(old) // 0.1.0 hashed the whole stored data
    expect(firstActorDigest(now, initial)).toBe(sealed)
    expect(actorDigest(now, initial)).toBe(actorDigest(old, initial))
    const granted = { ...now, system: { ...now.system, extraDice: { gift: true } } }
    expect(firstActorDigest(granted, initial)).not.toBe(sealed)
    expect(actorDigest(granted, initial)).not.toBe(actorDigest(now, initial))
  })
})

describe('the rows the Purse and the NPC sheet share', () => {
  const thing = (system = {}, name = 'Butter Dish', extra = {}) => ({ type: 'item', name, img: 'icons/svg/item-bag.svg', system: { relicDice: {}, spells: [], magic: { dice: 0 }, ...system }, ...extra })
  const spell = (name, system = {}, extra = {}) => ({ type: 'spell', name, img: '', system: { description: '', range: '', save: '', scroll: false, uses: { value: 1, max: 1 }, ...system }, ...extra })
  const word = k => (k.endsWith('ScrollPrefix') ? 'Scroll — ' : k.endsWith('SpellPrefix') ? 'Spell — ' : k)

  test("a row's dice as marks, the dice left first; none when it has none", () => {
    expect(diceMarks(1, 3, { own: true, sapped: false })).toEqual({ left: 1, max: 3, own: true, sapped: false, marks: [true, false, false] })
    expect(diceMarks(9, 2, { own: false, sapped: true }).left).toBe(2)
    expect(diceMarks(0, 0, { own: true, sapped: false })).toBeNull()
  })

  test("the actor's own Gift Dice as a grimoire shows them: their boxes, their ticks and Sapped", () => {
    expect(ownerDiceMarks({ giftDice: { gift2: true }, sapped: true }, ['gift1', 'gift2'])).toEqual({ left: 1, max: 2, own: false, sapped: true, marks: [true, false] })
    expect(ownerDiceMarks({ giftDice: {} }, [])).toBeNull()
  })

  test('a grimoire casts with the actor\'s dice; a thing with its own shows its own, sapped with its holder, and offers its recharge once one is spent', () => {
    const herDice = { left: 1, max: 2, own: false, sapped: false, marks: [true, false] }
    const book = magicRow(thing({ grimoire: true, spells: [{ key: 'kettle-song', name: 'Kettle Song', range: 'Nearby', save: 'WITS', text: 'The kettle sings.' }] }, 'Recipe Book'), { herDice, word })
    expect(book).toMatchObject({ kind: 'grimoire', icon: KIND_ICONS.grimoire, cast: true, ownDice: herDice, recharge: false, into: false, prefix: '' })
    expect(book.pages).toEqual([{ key: 'kettle-song', name: 'Kettle Song', range: 'Nearby', save: 'WITS', text: 'The kettle sings.' }])
    const relic = magicRow(thing({ magic: { dice: 2 }, relicDice: { relic2: true } }, 'Singing Ladle'), { herDice, sapped: true, word })
    expect(relic.ownDice).toEqual({ left: 1, max: 2, own: true, sapped: true, marks: [true, false] })
    expect(relic).toMatchObject({ kind: 'magic', cast: true, recharge: true })
    expect(magicRow(thing({ magic: { dice: 2 } }, 'Singing Ladle'), { word }).recharge).toBe(false)
  })

  test('a spell is prefixed and offers Into the grimoire only when the actor carries one; a scroll cast is used up', () => {
    const known = magicRow(spell('Sugar Rain'), { grimoire: true, word })
    expect(known).toMatchObject({ kind: 'spell', prefix: 'Spell — ', cast: true, into: true, scrollSpent: false, pages: [], ownDice: null })
    expect(magicRow(spell('Sugar Rain'), { grimoire: false, word }).into).toBe(false)
    const fresh = magicRow(spell('Whisk Away', { scroll: true }), { grimoire: true, word })
    expect(fresh).toMatchObject({ kind: 'scroll', prefix: 'Scroll — ', cast: true, into: false, scrollSpent: false })
    const spent = magicRow(spell('Whisk Away', { scroll: true, uses: { value: 0, max: 1 } }), { word })
    expect(spent).toMatchObject({ cast: false, scrollSpent: true })
    // A name with the prefix already, or a scroll the import built, gets no second one.
    expect(magicRow(spell('Spell — Sugar Rain'), { word }).prefix).toBe('')
    expect(magicRow(spell('Whisk Away', { scroll: true }, { flags: { 'pumpkin-coach': { rulebook: { key: 'x' } } } }), { word }).prefix).toBe('')
  })

  test("a plain thing or a feature has no magic; a ranged weapon is a bow, a picture of the GM's own is kept", () => {
    const pot = magicRow(thing({}, 'Copper Pot'), { word })
    expect(pot).toMatchObject({ cast: false, ownDice: null, recharge: false, into: false, pages: [], prefix: '', icon: KIND_ICONS.other, custom: false })
    const knack = { type: 'feature', name: 'Quick Hands', img: 'worlds/kitchen/hands.webp', system: { description: '' } }
    expect(rowKind(knack)).toBe('feature')
    expect(magicRow(knack, { word })).toMatchObject({ kind: 'feature', icon: KIND_ICONS.feature, cast: false, custom: true, pages: [] })
    const sling = thing({ roll: { diceNum: 1, diceSize: 'd4', diceBonus: '' } }, 'Pea Sling')
    expect(kindIcon(sling, 'weapon')).toBe(KIND_ICONS.ranged)
    expect(isCoreIcon('icons/svg/item-bag.svg')).toBe(true)
    expect(isCoreIcon('')).toBe(true)
  })
})

describe('a cast card of anyone who is no Princess', () => {
  const i18n = {
    L: k => `«${k.split('.').pop()}»`,
    F: (k, d) => `«${k.split('.').pop()}»${JSON.stringify(d)}`,
    P: (k, n) => `${n} «${k.split('.').pop()}»`,
    has: () => false,
    list: ns => ns.join(' & ')
  }

  test('words their Gift Dice as given back by the GM, with no Rest, and their Sapped as theirs', () => {
    const card = cardView('spell', { spell: 'Kettle Song', source: 'grimoire', item: 'Recipe Book', n: 2, doubled: [3], mishaps: [], sapped: true, sappedNow: true, spent: 2, kept: 0, short: 1, npc: true }, i18n)
    expect(card.lines).toEqual(['«NpcSpentSapped»{"spent":2,"kept":0}', '1 «NpcShort»'])
    expect(card.sappedLines).toEqual(['«Sapped»', '«NpcSappedNow»'])
    expect(cardView('spell', { spell: 'Sugar Rain', source: 'known', n: 1, doubled: [], mishaps: [], spent: 1, kept: 0, npc: true }, i18n).lines).toEqual(['«NpcSpent»{"spent":1,"kept":0}'])
  })

  test("a thing's own dice and a scroll read as hers do; her own card is unchanged", () => {
    expect(cardView('spell', { spell: 'Kettle Song', source: 'own', n: 2, doubled: [], mishaps: [], spent: 1, kept: 1, npc: true }, i18n).lines[0]).toMatch(/^«OwnSpent»/)
    expect(cardView('spell', { spell: 'Whisk Away', source: 'scroll', n: 1, doubled: [], mishaps: [], spent: 1, kept: 0, npc: true }, i18n).lines[0]).toMatch(/^«ScrollUsed»/)
    const hers = cardView('spell', { spell: 'Kettle Song', source: 'grimoire', n: 2, doubled: [3], mishaps: [], sappedNow: true, spent: 2, kept: 0, short: 1 }, i18n)
    expect(hers.lines).toEqual(['«GiftSpent»{"spent":2,"kept":0}', '«Short»{"short":1}'])
    expect(hers.sappedLines).toEqual(['«SappedNow»'])
  })
})
