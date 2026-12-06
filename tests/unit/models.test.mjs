// The data models against the field map the sheets write through, against system.json (the
// server cleans only the HTML fields the manifest names, so the two lists must be the same), and
// against the legacy seals' lists of fields added since (docs/design.md, The books' stat blocks are
// built as characters, in Other Characters).
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { ALL_PATHS, ITEM_TYPES } from '../../scripts/system-fields.mjs'
import { ACTOR_ADDED_SINCE_FIRST, ADDED_SINCE_FIRST } from '../../scripts/rulebook/world-actors.mjs'
import { ADDED_SINCE_WHOLE } from '../../scripts/rulebook/world-items.mjs'
import { ArrayField, Field, HTMLField, NumberField, SchemaField, SetField, loadModels } from './stand-ins.mjs'

let models
beforeAll(async () => { models = await loadModels() })

const manifest = JSON.parse(readFileSync(new URL('../../system.json', import.meta.url), 'utf8'))
const fieldAt = (schema, path) => path.split('.').reduce((f, k) => (f instanceof SchemaField ? f.fields[k] : f?.[k]), schema)

describe('the data models', () => {
  test('every path the Princess sheet writes is a declared field', () => {
    const schema = models.CharacterData.defineSchema()
    for (const path of ALL_PATHS) expect(fieldAt(schema, path), path).toBeInstanceOf(Field)
  })

  test('the level is a whole number of one at least, so text from an older export is cast', () => {
    const level = fieldAt(models.CharacterData.defineSchema(), 'level.value')
    expect(level).toBeInstanceOf(NumberField)
    expect(level.options).toMatchObject({ integer: true, min: 1, initial: 1 })
  })

  test('a new item rolls no die until it is given one', () => {
    expect(fieldAt(models.GearData.defineSchema(), 'roll.diceSize').options.initial).toBe('')
  })

  test("a thing's pages are plain strings, so no HTML field hides inside the list where the server would not clean it", () => {
    const pages = models.GearData.defineSchema().spells
    expect(pages).toBeInstanceOf(ArrayField)
    for (const f of Object.values(pages.element.fields)) expect(f).not.toBeInstanceOf(HTMLField)
  })

  test("a Princess's and anyone else's curses are a set of row numbers, never words", () => {
    for (const model of [models.CharacterData, models.NpcData]) {
      const curses = model.defineSchema().curses
      expect(curses).toBeInstanceOf(SetField)
      expect(curses.element).toBeInstanceOf(NumberField)
      expect(curses.element.options).toMatchObject({ integer: true, min: 1, nullable: false })
    }
  })

  test('a thing has at most four Gift Dice of its own', () => {
    expect(fieldAt(models.GearData.defineSchema(), 'magic.dice').options).toMatchObject({ min: 0, max: 4, initial: 0 })
  })

  test('a Princess stored with a typed Armor keeps it as the value typed over it', () => {
    expect(models.CharacterData.migrateData({ armor: { value: 3 } }).armor).toEqual({ value: 3, override: 3 })
    expect(models.CharacterData.migrateData({ armor: { value: 2 } }, { partial: false }).armor.override).toBe(2)
    expect(models.CharacterData.migrateData({ armor: { value: 0 } }).armor).toEqual({ value: 0 })
    expect(models.CharacterData.migrateData({ armor: { value: 3, override: null } }).armor.override).toBeNull()
  })

  test("an update's changes are not migrated: Armor's stored value written alone pins no override", () => {
    expect(models.CharacterData.migrateData({ armor: { value: 3 } }, { partial: true }).armor).toEqual({ value: 3 })
    expect(models.CharacterData.migrateData({ hp: { value: 4 }, armor: { value: 2 } }, { partial: true }).armor).toEqual({ value: 2 })
  })

  test("the manifest's types and HTML fields are the models'", () => {
    for (const [doc, types] of [['Actor', models.ACTOR_DATA_MODELS], ['Item', models.ITEM_DATA_MODELS]]) {
      expect(Object.keys(manifest.documentTypes[doc]).sort()).toEqual(Object.keys(types).sort())
      for (const [type, model] of Object.entries(types)) {
        expect([...manifest.documentTypes[doc][type].htmlFields].sort(), `${doc}.${type}`).toEqual(models.htmlFieldsOf(model).sort())
      }
    }
  })
})

/** Every leaf of a schema as a path: into each SchemaField, and into a list of them as `name[].key`. */
const leafPaths = (schema, prefix = '') => Object.entries(schema).flatMap(([k, f]) => {
  if (f instanceof SchemaField) return leafPaths(f.fields, `${prefix}${k}.`)
  if (f instanceof ArrayField && f.element instanceof SchemaField) return leafPaths(f.element.fields, `${prefix}${k}[].`)
  return [`${prefix}${k}`]
})
const topOf = path => path.split(/[.[]/)[0]

// What each legacy seal hashed, frozen as written then (read from git, never from today's constants):
// a 0.1.0 character's own data and her items', and an item sealed over its whole data.
const NPC_AT_0_1_0 = ['hp.value', 'hp.max', 'armor.value', 'level.value', 'ailments.weary', 'ailments.woozy',
  'ailments.befuddled', 'trauma.box1', 'trauma.box2', 'trauma.box3', 'save.value', 'notes']
const GEAR_AT_0_1_0 = ['description', 'quantity', 'weight', 'cost', 'armor', 'equipped', 'relicDice.relic1',
  'relicDice.relic2', 'relicDice.relic3', 'relicDice.relic4', 'relicDice.extraRelic', 'roll.diceNum',
  'roll.diceSize', 'roll.diceBonus']
const GEAR_AT_WHOLE = [...GEAR_AT_0_1_0, 'grimoire', 'giftDie', 'magic.dice', 'magic.recharge', 'spells[].key',
  'spells[].name', 'spells[].range', 'spells[].save', 'spells[].text']
const SPELL_AT_WHOLE = ['description', 'range', 'save', 'scroll', 'uses.value', 'uses.max', 'weight', 'cost']

/**
 * A model against a legacy seal: every name on the seal's list is a field of it, and the model less
 * those fields is still, leaf by leaf, what the seal hashed.
 */
const expectSealHolds = (where, list, model, added, baseline) => {
  const schema = model.defineSchema()
  for (const name of added) expect(Object.keys(schema), `${where}: ${list} names ${name}, which is no field of the model`).toContain(name)
  const left = leafPaths(schema).filter(p => !added.includes(topOf(p)))
  const tops = new Set(baseline.map(topOf))
  const extra = left.filter(p => !baseline.includes(p))
  expect(extra.filter(p => !tops.has(topOf(p))), `${where}: name each new field in ${list}, or every such seal stops matching`).toEqual([])
  expect(extra.filter(p => tops.has(topOf(p))), `${where}: a key added inside a field the seal hashed cannot be fixed by naming it in ${list}: withoutAdded (rulebook/digest.mjs) must first learn nested paths`).toEqual([])
  expect(baseline.filter(p => !left.includes(p)), `${where}: a field the seal hashed is gone, so every such seal stops matching`).toEqual([])
}

describe('the legacy seals against the models', () => {
  test("a character sealed by 0.1.0, her own data and her items': every field added since is named", () => {
    expectSealHolds('npc', 'ACTOR_ADDED_SINCE_FIRST', models.NpcData, ACTOR_ADDED_SINCE_FIRST.npc, NPC_AT_0_1_0)
    expectSealHolds('gear', 'ADDED_SINCE_FIRST', models.GearData, ADDED_SINCE_FIRST[ITEM_TYPES.gear], GEAR_AT_0_1_0)
  })

  test('an item sealed over its whole data: every field added since is named', () => {
    expectSealHolds('gear', 'ADDED_SINCE_WHOLE', models.GearData, ADDED_SINCE_WHOLE[ITEM_TYPES.gear], GEAR_AT_WHOLE)
    expectSealHolds('spell', 'ADDED_SINCE_WHOLE', models.SpellData, ADDED_SINCE_WHOLE[ITEM_TYPES.spell], SPELL_AT_WHOLE)
  })
})
