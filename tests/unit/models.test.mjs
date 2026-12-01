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

let models
beforeAll(async () => {
  globalThis.foundry = {
    data: { fields: { SchemaField, StringField, HTMLField, NumberField, BooleanField } },
    abstract: { TypeDataModel: class {} }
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

  test("the manifest's types and HTML fields are the models'", () => {
    for (const [doc, types] of [['Actor', models.ACTOR_DATA_MODELS], ['Item', models.ITEM_DATA_MODELS]]) {
      expect(Object.keys(manifest.documentTypes[doc]).sort()).toEqual(Object.keys(types).sort())
      for (const [type, model] of Object.entries(types)) {
        expect([...manifest.documentTypes[doc][type].htmlFields].sort(), `${doc}.${type}`).toEqual(models.htmlFieldsOf(model).sort())
      }
    }
  })
})
