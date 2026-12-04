// The data models against the field map the sheets write through, and against system.json: the
// server cleans only the HTML fields the manifest names, so the two lists must be the same.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { ALL_PATHS } from '../../scripts/system-fields.mjs'

/** Enough of Foundry's fields for the schemas to be built and walked: each keeps its options. */
class Field { constructor (options = {}) { this.options = options } }
class SchemaField extends Field { constructor (fields) { super(); this.fields = fields } }
class StringField extends Field {}
class HTMLField extends StringField {}
class NumberField extends Field {}
class BooleanField extends Field {}
class ArrayField extends Field { constructor (element, options) { super(options); this.element = element } }
class SetField extends ArrayField {}

let models
beforeAll(async () => {
  globalThis.foundry = {
    data: { fields: { SchemaField, StringField, HTMLField, NumberField, BooleanField, ArrayField, SetField } },
    abstract: { TypeDataModel: class { static migrateData (source) { return source } } }
  }
  models = await import('../../scripts/data/models.mjs')
})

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
