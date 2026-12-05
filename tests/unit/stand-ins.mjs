// Stand-ins the unit tests share (not a test file itself: vitest collects only `*.test.mjs`): the
// invented chargen world and the fake services the generator runs on (docs/design.md, The generator
// (2026-11-29)), enough of Foundry's fields to build the data models, and a marked language. Invented
// fixtures in the book's shape, kitchen and geese words only; no book text here. Importing this
// module touches no global: only loadModels() sets `foundry`, so a pure module's test stays honest.
import { TABLES } from '../../scripts/chargen/rules.mjs'

/** Rows of a table: "N text" lines, or "N text|description" for shaped rows. */
export const rows = lines => lines.map(l => {
  const [, n, rest] = l.match(/^(\d+)\s+(.*)$/)
  const [name, description = ''] = rest.split('|')
  return { name, description, range: [Number(n), Number(n)] }
})

const WORLD = {
  [TABLES.first]: rows(['1 Alba or Bran', '2 Cress or Dun']),
  [TABLES.adjective]: rows(['1 Umber', '2 Pale']),
  [TABLES.place]: rows(['1 Tarn', '2 Scarp']),
  [TABLES.godmother]: rows(['1 A tall LAMPLIGHTER who hums.', '2 A patient TORTOISE.']),
  [TABLES.gift]: rows(['1 Silver Spoon|You have a SILVER SPOON. It stirs.', '2 Gold Cup|You have a GOLD CUP. It shines.']),
  [TABLES.giftItems]: rows(['1 Trusty ladle (1); Tin of biscuits with d6 uses', '2 Polishing cloth; Cup stand (1)']),
  [TABLES.giftTalents]: rows(['1 Stirring, Tasting', '2 Polishing; Gleaming']),
  [TABLES.appearance]: rows(['1 freckles', '2 boots']),
  [TABLES.reputation]: rows(['1 stubborn', '2 kind']),
  [TABLES.secret]: rows(['1 am afraid of geese', '2 love geese']),
  [TABLES.motivation]: rows(['1 Finding the geese', '2 Feeding the geese']),
  [TABLES.talent]: rows(['1 Whittling or Whistling', '2 Juggling or Jam-making']),
  [TABLES.kit]: rows(['1 3d6 copper buttons', '2 4 candles (1)', '3 A blanket (1)']),
  [TABLES.clothing]: rows(['1 A Tinker|Patched coat, brass buttons', '2 A Baker|Floury apron']),
  [TABLES.armor]: rows(['1 Heavy (2) with a Shield (2)|Pots and pans.', '2 Light (1)|Quilted.']),
  [TABLES.purse[0]]: rows(['1 Tin cup (1)', '2 Ball of string']),
  [TABLES.purse[1]]: rows(['1 Blue thread', '2 Red thread']),
  [TABLES.purse[2]]: rows(['1 Lucky pebble', '2 Odd button']),
  [TABLES.bonus]: rows(['1 One more from column two.', '2 One more from any column.']),
  [TABLES.weapon]: rows(['1 Ladle|Ladle (1) d4 damage. Long reach.', '2 Rolling pin|Rolling pin (2) d6 damage. Held high.'])
}

/** The invented world of chargen tables, a fresh object each call, with any tables of `overrides` in place of its own. */
export const chargenWorld = (overrides = {}) => ({ ...WORLD, ...overrides })

/**
 * Fake services: every die shows 2; a draw takes a table's rows in turn (so a second draw on the
 * same table gives its second row), or the row at `value`; the first of two offers is always picked.
 */
export const chargenFakes = world => {
  const turn = {}
  return {
    roll: async formula => {
      const [, n, , bonus] = formula.replace(/\s+/g, '').match(/^(\d+)d(\d+)(([+-]\d+))?$/)
      const dice = Array.from({ length: Number(n) }, () => 2)
      return { total: dice.reduce((a, b) => a + b, 0) + Number(bonus ?? 0), dice }
    },
    draw: async (table, { value } = {}) => {
      const list = world[table]
      if (!list?.length) return null
      const row = Number.isInteger(value) ? list.find(r => r.range[0] === value) : list[(turn[table] = (turn[table] ?? -1) + 1) % list.length]
      return row ? { ...row, total: row.range[0] } : null
    },
    rows: async table => world[table] ?? null,
    random: () => 0
  }
}

/** Enough of Foundry's fields for the schemas to be built and walked: each keeps its options. */
export class Field { constructor (options = {}) { this.options = options } }
export class SchemaField extends Field { constructor (fields) { super(); this.fields = fields } }
export class StringField extends Field {}
export class HTMLField extends StringField {}
export class NumberField extends Field {}
export class BooleanField extends Field {}
export class ArrayField extends Field { constructor (element, options) { super(options); this.element = element } }
export class SetField extends ArrayField {}

/**
 * The data models over the fields above: sets `foundry` (those fields and a TypeDataModel that
 * migrates nothing and derives nothing), then imports data/models.mjs. Call it from a beforeAll.
 */
export const loadModels = async () => {
  globalThis.foundry = {
    data: { fields: { SchemaField, StringField, HTMLField, NumberField, BooleanField, ArrayField, SetField } },
    abstract: { TypeDataModel: class { static migrateData (source) { return source } prepareDerivedData () {} } }
  }
  return import('../../scripts/data/models.mjs')
}

/** A stand-in language: every key comes back marked by its last part, so a test sees which key was asked for. */
export const markedI18n = ({ has = () => false } = {}) => ({
  L: k => `«${k.split('.').pop()}»`,
  F: (k, d) => `«${k.split('.').pop()}»${JSON.stringify(d)}`,
  P: (k, n) => `${n} «${k.split('.').pop()}»`,
  has,
  list: ns => ns.join(' & ')
})
