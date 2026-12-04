// The fields of character creation: one at a time, as the sheet's creation mode uses them, and all
// together, as the generator does. Invented tables in the book's shape; no book text here.
import { expect, test } from 'vitest'
import { FIELDS, ORDER, actorData, blankRecord, context, isDefaultName, itemData, itemsOf, merge, nameOf } from '../../scripts/chargen/fields.mjs'
import { rollPrincess } from '../../scripts/chargen/princess.mjs'
import { TABLES, VIRTUES } from '../../scripts/chargen/rules.mjs'

const rows = lines => lines.map(l => {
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

/** Fake services, as princess.test.mjs has them: every die shows 2; a table's rows come in turn, or the row at `value`. */
const fakes = (world = WORLD) => {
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

/** The language file's texts, as create.mjs would give them. */
const STRINGS = {
  unnamed: 'New Princess',
  nameForm: ({ name, realm }) => `${name} of ${realm}`,
  dressedLike: ({ name, clothes }) => `${name}: ${clothes}`,
  armorItem: ({ kind }) => `${kind} armor`
}

test('every field has what the sheet and the procedure need, in the book\'s order', () => {
  expect(ORDER).toEqual(['first', 'adjective', 'place', 'godmother', 'gift', 'resolve', 'grace', 'wits', 'hp', 'appearance', 'reputation', 'secret', 'motivation', 'talent', 'kit', 'clothing', 'armor', 'purse', 'weapon'])
  for (const key of ORDER) {
    const f = FIELDS[key]
    for (const fn of ['roll', 'patch', 'has', 'clear', 'text']) expect(typeof f[fn], `${key}.${fn}`).toBe('function')
    expect(Array.isArray(f.tables), `${key}.tables`).toBe(true)
    if (f.pick) expect(f.tables.length, `${key} picks from its first table`).toBeGreaterThan(0)
    if (f.dice) expect(f.tables.length, `${key} is dice`).toBe(0)
  }
  // A pickable step is one roll on one table; the kit, the purse and the dice are not picked.
  expect(ORDER.filter(k => FIELDS[k].pick)).toEqual(['first', 'adjective', 'place', 'godmother', 'gift', 'appearance', 'reputation', 'secret', 'motivation', 'talent', 'clothing', 'armor', 'weapon'])
  expect(ORDER.filter(k => FIELDS[k].itemSource).map(k => FIELDS[k].itemSource)).toEqual(['gift', 'kit', 'armor', 'purse', 'weapon'])
})

test('the whole Princess as actor data: the merge of every field\'s patch, with the record kept', async () => {
  const { record } = await rollPrincess(fakes(), { honorific: 'Lady', pronouns: 'she/her' })
  const data = actorData(record, STRINGS, { version: '0.1.0' })
  expect(data.name).toBe('Lady Alba of Umber Tarn')
  expect(data.type).toBe('character')
  expect(data.system).toEqual({
    giftChoice: { value: '' },
    armor: { override: null },
    fairyGodmother: '<p>A tall LAMPLIGHTER who hums.</p>',
    personalityQuestion1: '<p>freckles</p>',
    personalityQuestion2: '<p>stubborn</p>',
    personalityQuestion3: '<p>am afraid of geese</p>',
    personalityQuestion4: '<p>Finding the geese</p>',
    otherTalents: '<p>Whittling</p>',
    appearance: '<p>A Tinker: Patched coat, brass buttons</p>',
    virtues: { resolve: { value: 8 }, grace: { value: 8 }, wits: { value: 8 } },
    hp: { value: 6, max: 6 },
    pronouns: { value: 'she/her' }
  })
  expect(data.flags['pumpkin-coach'].chargen).toMatchObject({ version: '0.1.0', gift: { n: 1, name: 'Silver Spoon' }, mode: false, handBuilt: false })
  expect(data.flags['pumpkin-coach'].chargen.record).toEqual(record)
  expect(data.flags['pumpkin-coach'].chargen.record).not.toBe(record)
  // The items, as before: the armor named as armor, a damage die as the roll, the source flagged.
  const items = itemData(record.items, STRINGS)
  expect(items.map(i => i.name)).toEqual(['Trusty ladle', 'Tin of biscuits', 'Copper buttons', '4 candles', 'A blanket', 'Heavy armor', 'Shield', 'Tin cup', 'Blue thread', 'Lucky pebble', 'Red thread', 'Ladle'])
  expect(items.at(-1)).toMatchObject({ type: 'item', system: { quantity: 1, weight: 1, cost: '', description: '<p>Long reach.</p>', roll: { diceNum: 1, diceSize: 'd4', diceBonus: '' } }, flags: { 'pumpkin-coach': { source: 'weapon' } } })
  // Armor and a shield are dealt equipped with the Armor their class gives; anything else carries none.
  expect(items[5].system).toMatchObject({ armor: 2, equipped: true })
  expect(items[6].system).toMatchObject({ armor: 1, equipped: true })
  expect(items[2].system.armor).toBeUndefined()
  expect(items[2].system).toMatchObject({ quantity: 6, weight: 0 })
  expect(items[2].system.roll).toBeUndefined()
  // The kit's dice line is the coins, flagged so the marketplace finds them; nothing else is
  expect(items[2].flags['pumpkin-coach']).toEqual({ source: 'kit', coins: true })
  expect(items.filter(i => i.flags['pumpkin-coach'].coins).length).toBe(1)
})

test('a blank Princess: nothing rolled, a typed name kept, no patches that say anything', () => {
  const record = blankRecord({ honorific: 'Princess', first: 'Pim', pronouns: '' })
  expect(ORDER.filter(k => FIELDS[k].has(record))).toEqual(['first'])
  const data = actorData(record, STRINGS, { mode: true, handBuilt: true })
  expect(data.name).toBe('Princess Pim')
  expect(data.system).toEqual({
    giftChoice: { value: '' },
    armor: { override: null },
    fairyGodmother: '',
    personalityQuestion1: '',
    personalityQuestion2: '',
    personalityQuestion3: '',
    personalityQuestion4: '',
    otherTalents: '',
    appearance: ''
  })
  expect(data.flags['pumpkin-coach'].chargen).toMatchObject({ mode: true, handBuilt: true, gift: null })
  expect(nameOf(blankRecord(), STRINGS)).toBe('New Princess')
  expect(nameOf(blankRecord({ honorific: 'Princess' }), STRINGS)).toBe('New Princess')
  expect(nameOf({ ...blankRecord({ honorific: 'Princess' }), realm: 'Umber Tarn' }, STRINGS)).toBe('New Princess of Umber Tarn')
})

test('one field at a time: rolled, taken at a row, offered, cleared', async () => {
  const record = blankRecord({ honorific: 'Princess' })
  const ctx = context(fakes(), record)
  await FIELDS.godmother.roll(ctx, { value: 2 })
  expect(record.godmother).toBe('A patient TORTOISE.')
  expect(ctx.steps).toEqual([{ key: 'godmother', table: TABLES.godmother, roll: null, text: 'A patient TORTOISE.' }])
  expect(FIELDS.godmother.patch(record, STRINGS)).toEqual({ system: { fairyGodmother: '<p>A patient TORTOISE.</p>' } })
  expect(FIELDS.godmother.text(record)).toBe('A patient TORTOISE.')
  // The second offer of an "X or Y" row, by hand
  await FIELDS.first.roll(ctx, { value: 2, offer: 1 })
  expect(record.first).toBe('Dun')
  expect(ctx.steps.at(-1)).toEqual({ key: 'first', table: TABLES.first, roll: null, text: 'Cress or Dun', chosen: 'Dun' })
  expect(FIELDS.first.patch(record, STRINGS)).toEqual({ name: 'Princess Dun' })
  // The realm comes together once both halves are there, and either half writes the name
  await FIELDS.place.roll(ctx, { value: 2 })
  expect(record.realm).toBeNull()
  expect(FIELDS.place.patch(record, STRINGS)).toEqual({ name: 'Princess Dun' })
  await FIELDS.adjective.roll(ctx, {})
  expect(record.realm).toBe('Umber Scarp')
  expect(FIELDS.adjective.patch(record, STRINGS)).toEqual({ name: 'Princess Dun of Umber Scarp' })
  // A typed name needs no roll
  await FIELDS.first.roll(ctx, { typed: '  Pim  ' })
  expect(record.first).toBe('Pim')
  // Cleared: the value goes, the patch writes it empty
  FIELDS.godmother.clear(record)
  expect(FIELDS.godmother.has(record)).toBe(false)
  expect(FIELDS.godmother.patch(record, STRINGS)).toEqual({ system: { fairyGodmother: '' } })
  FIELDS.adjective.clear(record)
  expect(record.realm).toBeNull()
  // A row number the table does not have is a note, not a value
  await FIELDS.talent.roll(ctx, { value: 9 })
  expect(record.talent).toBeNull()
  expect(record.notes).toContainEqual({ key: 'talent', table: TABLES.talent })
})

test('dice fields roll their formula, and read as numbers', async () => {
  const record = blankRecord()
  const ctx = context(fakes(), record)
  for (const v of VIRTUES) expect(FIELDS[v].dice).toBe('4d4')
  expect(FIELDS.hp.dice).toBe('1d4 + 4')
  await FIELDS.grace.roll(ctx)
  await FIELDS.hp.roll(ctx)
  expect(record.virtues).toEqual({ grace: 8 })
  expect(record.hp).toBe(6)
  expect(ctx.steps.map(s => s.key)).toEqual(['grace', 'hp'])
  expect(FIELDS.grace.patch(record)).toEqual({ system: { virtues: { grace: { value: 8 } } } })
  expect(FIELDS.resolve.patch(record)).toEqual({})
  expect(FIELDS.hp.patch(record)).toEqual({ system: { hp: { value: 6, max: 6 } } })
  expect(FIELDS.hp.text(record)).toBe('6')
  FIELDS.hp.clear(record)
  expect(FIELDS.hp.has(record)).toBe(false)
})

test('a field with items replaces exactly its own when rolled again', async () => {
  const record = blankRecord()
  const ctx = context(fakes(), record)
  await FIELDS.gift.roll(ctx, { value: 1 })
  await FIELDS.kit.roll(ctx)
  await FIELDS.armor.roll(ctx, { value: 1 })
  await FIELDS.weapon.roll(ctx, { value: 1 })
  await FIELDS.purse.roll(ctx)
  const before = record.items.map(i => [i.source, i.name])
  expect(before).toEqual([
    ['gift', 'Trusty ladle'], ['gift', 'Tin of biscuits'],
    ['kit', 'Copper buttons'], ['kit', '4 candles'], ['kit', 'A blanket'],
    ['armor', 'Heavy'], ['armor', 'Shield'],
    ['weapon', 'Ladle'],
    ['purse', 'Tin cup'], ['purse', 'Blue thread'], ['purse', 'Lucky pebble'], ['purse', 'Red thread']
  ])
  // The Gift swapped: its items go, its talents follow, nothing else moves
  await FIELDS.gift.roll(ctx, { value: 2 })
  expect(record.gift).toMatchObject({ n: 2, name: 'Gold Cup', talents: ['Polishing', 'Gleaming'] })
  expect(itemsOf(record, 'gift').map(i => i.name)).toEqual(['Polishing cloth', 'Cup stand'])
  expect(record.items.filter(i => i.source !== 'gift').map(i => i.name)).toEqual(before.filter(([s]) => s !== 'gift').map(([, n]) => n))
  expect(FIELDS.gift.text(record)).toBe('Gold Cup')
  // The kit dealt again is still one kit; the armor rolled again replaces both its pieces
  await FIELDS.kit.roll(ctx)
  expect(itemsOf(record, 'kit').length).toBe(3)
  await FIELDS.armor.roll(ctx, { value: 2 })
  expect(itemsOf(record, 'armor').map(i => i.name)).toEqual(['Light'])
  expect(FIELDS.armor.patch(record)).toEqual({ system: { armor: { override: null } } })
  // Cleared: the items of that source go with it
  FIELDS.gift.clear(record)
  expect(record.gift).toBeNull()
  expect(itemsOf(record, 'gift')).toEqual([])
  expect(FIELDS.gift.patch(record)).toEqual({ system: { giftChoice: { value: '' } }, flags: { 'pumpkin-coach': { chargen: { gift: null } } } })
  FIELDS.purse.clear(record)
  expect(FIELDS.purse.has(record)).toBe(false)
  expect(FIELDS.weapon.has(record)).toBe(true)
  expect(FIELDS.weapon.text(record)).toBe('Ladle')
  expect(FIELDS.kit.text(record)).toBe('Copper buttons ×6, 4 candles, A blanket')
  // In the language's words when the strings are given
  const s = { list: a => a.join(' / '), times: d => `${d.n} of ${d.name}` }
  expect(FIELDS.kit.text(record, s)).toBe('6 of Copper buttons / 4 candles / A blanket')
})

test('a missing table leaves a field empty and noted, never invented', async () => {
  const world = { ...WORLD }
  delete world[TABLES.armor]
  delete world[TABLES.kit]
  const record = blankRecord()
  const notes = []
  const ctx = context(fakes(world), record, { notes })
  await FIELDS.armor.roll(ctx)
  await FIELDS.kit.roll(ctx)
  expect(record.armor).toBeNull()
  expect(record.items).toEqual([])
  expect(notes).toEqual([{ key: 'armor', table: TABLES.armor }, { key: 'kit', table: TABLES.kit }])
  // Notes went where the caller asked, not into the record
  expect(record.notes).toEqual([])
  expect(FIELDS.armor.patch(record)).toEqual({ system: { armor: { override: null } } })
})

test('merge joins plain objects and replaces arrays', () => {
  expect(merge({ a: { b: 1, c: [1, 2] }, d: 1 }, { a: { c: [3], e: null }, f: 'x' })).toEqual({ a: { b: 1, c: [3], e: null }, d: 1, f: 'x' })
  expect(merge({ a: { b: 1 } }, { a: null })).toEqual({ a: null })
  expect(merge(null, { a: 1 })).toEqual({ a: 1 })
  const a = { x: { y: 1 } }
  merge(a, { x: { z: 2 } })
  expect(a).toEqual({ x: { y: 1 } })
})

test('a default name is no name: core\'s type name, with or without its number, and the unnamed label', () => {
  const defaults = ['Princess', 'New Princess']
  expect(isDefaultName('Princess', defaults)).toBe(true)
  expect(isDefaultName('Princess (2)', defaults)).toBe(true)
  expect(isDefaultName('  new princess ', defaults)).toBe(true)
  expect(isDefaultName('', defaults)).toBe(true)
  expect(isDefaultName('Princess Marmalade', defaults)).toBe(false)
  expect(isDefaultName('Clementine', defaults)).toBe(false)
})

test('armor dealt from a row of armor and a shield with no text takes the class text from another row', async () => {
  const world = { ...WORLD, [TABLES.armor]: rows(['1 Heavy (2) with a Shield (2)', '2 Heavy (2)|Plates.']) }
  const record = blankRecord()
  await FIELDS.armor.roll(context(fakes(world), record), { value: 1 })
  expect(itemsOf(record, 'armor').map(i => [i.name, i.description ?? ''])).toEqual([['Heavy', 'Plates.'], ['Shield', '']])
})
