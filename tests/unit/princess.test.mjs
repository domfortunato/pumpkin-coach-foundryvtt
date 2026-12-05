// The procedure over fake services and invented tables in the book's shape. No book text here.
import { expect, test } from 'vitest'
import { rollPrincess } from '../../scripts/chargen/princess.mjs'
import { TABLES } from '../../scripts/chargen/rules.mjs'
import { chargenFakes, chargenWorld, rows } from './stand-ins.mjs'

const WORLD = chargenWorld({
  [TABLES.kit]: rows(['1 3d6 copper buttons', '2 4 candles (1)', '3 A blanket (1)', '4 A tin whistle'])
})
const fakes = (world = WORLD) => chargenFakes(world)

test('a whole Princess, step by step', async () => {
  const { record, steps } = await rollPrincess(fakes())
  expect(record.first).toBe('Alba')
  expect(record.realm).toBe('Umber Tarn')
  expect(record.godmother).toBe('A tall LAMPLIGHTER who hums.')
  expect(record.gift).toEqual({ n: 1, name: 'Silver Spoon', description: 'You have a SILVER SPOON. It stirs.', key: null, talents: ['Stirring', 'Tasting'] })
  expect(record.virtues).toEqual({ resolve: 8, grace: 8, wits: 8 })
  expect(record.hp).toBe(6)
  expect(record.personality).toEqual({ appearance: 'freckles', reputation: 'stubborn', secret: 'am afraid of geese', motivation: 'Finding the geese' })
  // The hidden talent stands alone: the Gift's own stay with the Gift.
  expect(record.talent).toBe('Whittling')
  expect(record.clothing).toEqual({ name: 'A Tinker', description: 'Patched coat, brass buttons' })
  expect(record.armor).toMatchObject({ armor: 'heavy', value: 2, shield: 2, name: 'Heavy (2) with a Shield (2)', description: 'Pots and pans.' })
  const names = record.items.map(i => [i.source, i.name, i.quantity, i.slots])
  expect(names).toEqual([
    ['gift', 'Trusty ladle', 1, 1], ['gift', 'Tin of biscuits', 1, 0],
    ['kit', 'Copper buttons', 6, 0], ['kit', '4 candles', 1, 1], ['kit', 'A blanket', 1, 1], ['kit', 'A tin whistle', 1, 0],
    ['armor', 'Heavy', 1, 2], ['armor', 'Shield', 1, 2],
    ['purse', 'Tin cup', 1, 1], ['purse', 'Blue thread', 1, 0], ['purse', 'Lucky pebble', 1, 0],
    // The bonus row sent the roll to column two, whose first row was already in the purse.
    ['purse', 'Red thread', 1, 0],
    ['weapon', 'Ladle', 1, 1]
  ])
  expect(record.items.at(-1)).toMatchObject({ damage: 'd4', description: 'Long reach.' })
  expect(record.items.find(i => i.kind === 'armor')).toMatchObject({ description: 'Pots and pans.' })
  // The sheet knows no such Gift: noted, nothing else skipped.
  expect(record.notes).toEqual([{ key: 'giftKey', table: 'Silver Spoon' }])
  // The steps, in the book's order, with the dice and the offers behind them.
  expect(steps.map(s => s.key)).toEqual(['first', 'adjective', 'place', 'godmother', 'gift', 'giftTalents', 'resolve', 'grace', 'wits', 'hp', 'appearance', 'reputation', 'secret', 'motivation', 'talent', 'kit', 'clothing', 'armor', 'purse', 'purse', 'purse', 'bonus', 'bonusItem', 'weapon'])
  expect(steps[0]).toEqual({ key: 'first', table: TABLES.first, roll: 1, text: 'Alba or Bran', chosen: 'Alba' })
  expect(steps[5]).toEqual({ key: 'giftTalents', table: TABLES.giftTalents, roll: null, text: 'Stirring, Tasting' })
  expect(steps[6]).toEqual({ key: 'resolve', formula: '4d4', roll: 8, dice: [2, 2, 2, 2], text: null })
  expect(steps[15]).toEqual({ key: 'kit', formula: '3d6', roll: 6, dice: [2, 2, 2], text: 'Copper buttons' })
  expect(steps.at(-2)).toEqual({ key: 'bonusItem', table: TABLES.purse[1], roll: 2, text: 'Red thread' })
})

test('a typed name and a chosen Gift are taken as given', async () => {
  const { record, steps } = await rollPrincess(fakes(), { name: ' Pim ', gift: 2 })
  expect(record.first).toBe('Pim')
  expect(steps.some(s => s.key === 'first')).toBe(false)
  expect(record.gift).toMatchObject({ n: 2, name: 'Gold Cup', talents: ['Polishing', 'Gleaming'] })
  expect(steps.find(s => s.key === 'gift')).toEqual({ key: 'gift', table: TABLES.gift, roll: null, text: 'Gold Cup' })
  expect(record.items.filter(i => i.source === 'gift').map(i => i.name)).toEqual(['Polishing cloth', 'Cup stand'])
  // A Gift number the table has no row for is a skipped step, not an invented one.
  const none = await rollPrincess(fakes(), { gift: 9 })
  expect(none.record.gift).toBeNull()
  expect(none.record.notes).toContainEqual({ key: 'gift', table: TABLES.gift })
})

test('a Gift without its own tables is noted, and the Princess still rolls', async () => {
  const world = { ...WORLD }
  delete world[TABLES.giftTalents]
  delete world[TABLES.giftItems]
  const { record, steps } = await rollPrincess(fakes(world), { gift: 1 })
  expect(record.gift).toMatchObject({ n: 1, talents: [] })
  expect(record.items.some(i => i.source === 'gift')).toBe(false)
  expect(steps.some(s => s.key === 'giftTalents')).toBe(false)
  expect(record.notes).toContainEqual({ key: 'giftItems', table: TABLES.giftItems })
  expect(record.notes).toContainEqual({ key: 'giftTalents', table: TABLES.giftTalents })
})

test('a world with no tables still rolls the stats, and notes every table it lacks', async () => {
  const { record, steps } = await rollPrincess(fakes({}))
  expect(record.virtues).toEqual({ resolve: 8, grace: 8, wits: 8 })
  expect(record.hp).toBe(6)
  expect(record.first).toBeNull()
  expect(record.items).toEqual([])
  expect(steps.map(s => s.key)).toEqual(['resolve', 'grace', 'wits', 'hp'])
  const tables = record.notes.map(n => n.table)
  for (const t of [TABLES.first, TABLES.gift, TABLES.kit, TABLES.weapon, ...TABLES.purse]) expect(tables, t).toContain(t)
  // The Gift's items and talents were not looked for without a Gift, and no column without a bonus row.
  expect(tables).not.toContain(TABLES.giftItems)
  expect(tables).not.toContain(TABLES.giftTalents)
})

test('a bonus row that sends the roll to any column, and one that names none', async () => {
  const any = { ...WORLD, [TABLES.bonus]: rows(['1 One more from any column.']) }
  let out = await rollPrincess(fakes(any))
  // random() is 0: column one, whose first row is in the purse, so its second comes.
  expect(out.steps.at(-2)).toMatchObject({ key: 'bonusItem', table: TABLES.purse[0], text: 'Ball of string' })
  const none = { ...WORLD, [TABLES.bonus]: rows(['1 Pick again.']) }
  out = await rollPrincess(fakes(none))
  expect(out.record.notes).toContainEqual({ key: 'bonusColumn', table: 'Pick again.' })
  expect(out.steps.some(s => s.key === 'bonusItem')).toBe(false)
})
