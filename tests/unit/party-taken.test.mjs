// A unique party (chargen/party-taken.mjs, fields.mjs ctx.take's `avoid`; the user's ask, 2026-12-09):
// what the Party folder's other Princesses have, read off each, and the rolls that steer clear of it.
// Invented kitchen and geese words only; no book text here.
import { expect, test } from 'vitest'
import { nameParts, plainText, takenFrom, traitsOf } from '../../scripts/chargen/party-taken.mjs'
import { SKIP_TRIES, blankRecord, context, FIELDS, normName, takenGift, takenName } from '../../scripts/chargen/fields.mjs'
import { giftPickGroups } from '../../scripts/chargen/gift-pick.mjs'
import { REFUSALS, refusalKey } from '../../scripts/chargen/request.mjs'
import { TABLES } from '../../scripts/chargen/rules.mjs'
import { chargenFakes, chargenWorld, rows } from './stand-ins.mjs'

const JOINER = ' of '
const none = () => ({ gift: new Set(), godmother: new Set(), first: new Set(), realm: new Set() })
const taken = (sets = {}) => ({ ...none(), ...Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, new Set(v)])) })

test('a name is read by the name form: her title the first word, her realm after the last joining words', () => {
  expect(nameParts('Princess Teacup of Umber Tarn', JOINER)).toEqual({ first: 'Teacup', realm: 'Umber Tarn' })
  expect(nameParts('  Princess   Teacup  ', JOINER)).toEqual({ first: 'Teacup', realm: null })
  expect(nameParts('Teacup', JOINER)).toEqual({ first: 'Teacup', realm: null })
  // A realm holds no joining words, so the last of them splits the name.
  expect(nameParts('Lady Bell of the Mill of Pale Scarp', JOINER)).toEqual({ first: 'Bell of the Mill', realm: 'Pale Scarp' })
  expect(nameParts('', JOINER)).toEqual({ first: null, realm: null })
  expect(nameParts('Princess Teacup of Umber Tarn', null)).toEqual({ first: 'Teacup of Umber Tarn', realm: null })
})

test("a prose field's words are read out of its HTML", () => {
  expect(plainText('<p>A tall LAMPLIGHTER &amp; her &quot;lamp&quot;.</p>')).toBe('A tall LAMPLIGHTER & her "lamp".')
  expect(plainText('<p>The goose&#x27;s  friend</p><p></p>')).toBe("The goose's friend")
  expect(plainText(null)).toBe('')
})

test("a Princess's traits come from her record, her name and her sheet, as normName keeps them", () => {
  const record = { first: 'Teacup', realm: 'Umber Tarn', godmother: 'A patient TORTOISE.', gift: { n: 2, key: 'goldcup' } }
  expect(traitsOf({ name: 'Princess Teacup of Umber Tarn', record, giftKey: 'goldcup', giftN: 2, godmotherText: '<p>A patient TORTOISE.</p>' }, JOINER)).toEqual({
    gift: ['goldcup', '#2'],
    godmother: ['a patient tortoise.'],
    first: ['teacup'],
    realm: ['umber tarn']
  })
  // Renamed by hand: both names steer the rolls.
  expect(traitsOf({ name: 'Duchess Crumpet of Pale Scarp', record }, JOINER)).toMatchObject({ first: ['teacup', 'crumpet'], realm: ['umber tarn', 'pale scarp'] })
  // Made by hand, with no record: her name and her sheet alone.
  expect(traitsOf({ name: 'Princess Toffee of Pale Tarn', giftKey: 'silspoon', godmotherText: '<p>A goose</p>' }, JOINER))
    .toEqual({ gift: ['silspoon'], godmother: ['a goose'], first: ['toffee'], realm: ['pale tarn'] })
})

test("her sheet's Gift and godmother are the word: one changed by hand frees the one she was rolled", () => {
  const record = { godmother: 'A patient TORTOISE.', gift: { n: 2, key: 'goldcup' } }
  // Another Gift chosen on her sheet: the rolled one's number no longer counts.
  expect(traitsOf({ record, giftKey: 'silspoon', giftN: 2, godmotherText: '' }, JOINER)).toMatchObject({ gift: ['silspoon'], godmother: [] })
  // Her Gift taken away: none counts.
  expect(traitsOf({ record, giftKey: null, giftN: 2 }, JOINER).gift).toEqual([])
  // A Gift whose name no key matches shows as none on the sheet: its number counts.
  expect(traitsOf({ record: { gift: { n: 11, key: null } }, giftKey: null, giftN: 11 }, JOINER).gift).toEqual(['#11'])
  // No sheet text given (a caller with only the record): the record's godmother.
  expect(traitsOf({ record }, JOINER).godmother).toEqual(['a patient tortoise.'])
})

test('the sets are every other Princessâ€™s traits together', () => {
  const sets = takenFrom([{ gift: ['goldcup', '#2'], godmother: ['a goose'], first: ['teacup'], realm: [] }, { gift: ['#11'], first: ['crumpet'] }, null])
  expect([...sets.gift]).toEqual(['goldcup', '#2', '#11'])
  expect([...sets.first]).toEqual(['teacup', 'crumpet'])
  expect(sets.realm.size).toBe(0)
  expect(takenGift(sets.gift, { key: 'goldcup', n: 7 })).toBe(true)
  expect(takenGift(sets.gift, { key: null, n: 11 })).toBe(true)
  expect(takenGift(sets.gift, { key: 'silspoon', n: 1 })).toBe(false)
  expect(takenName(sets.first, '  TeaCup ')).toBe(true)
  expect(takenName(new Set(), 'Teacup')).toBe(false)
  expect(normName('  Pale   Tarn ')).toBe('pale tarn')
})

const roll = async (key, sets, { world = chargenWorld(), giftOff, setup } = {}) => {
  const record = blankRecord({ honorific: 'Princess' })
  setup?.(record)
  const ctx = context({ ...chargenFakes(world), taken: sets, ...(giftOff ? { giftOff } : {}) }, record)
  await FIELDS[key].roll(ctx)
  return { record, ctx, step: ctx.steps.find(s => s.key === key) }
}

test('a Gift another Princess has is rolled again, and so is one switched off', async () => {
  const world = { ...chargenWorld(), [TABLES.gift]: rows(['1 Silver Spoon|You have a SILVER SPOON.', '2 Gold Cup|You have a GOLD CUP.', '3 Pewter Thimble|You have a PEWTER THIMBLE.']) }
  const { record, step } = await roll('gift', taken({ gift: ['#1'] }), { world, giftOff: ({ n }) => n === 2 })
  expect(record.gift.n).toBe(3)
  expect(step).toMatchObject({ roll: 3, text: 'Pewter Thimble' })
})

test('every Gift taken: a repeat stands, but never a Gift switched off', async () => {
  const world = { ...chargenWorld(), [TABLES.gift]: rows(['1 Silver Spoon|You have a SILVER SPOON.', '2 Gold Cup|You have a GOLD CUP.', '3 Pewter Thimble|You have a PEWTER THIMBLE.']) }
  const sets = taken({ gift: ['#1', '#2', '#3'] })
  const off = ({ n }) => n === 1
  const { record } = await roll('gift', sets, { world, giftOff: off })
  expect(record.gift.n).not.toBe(1)
  // A draw that always lands on the Gift switched off is taken off it, to a repeat.
  const fakes = chargenFakes(world)
  const draw = async (table, opts = {}) => (table === TABLES.gift && !Number.isInteger(opts.value) ? { ...world[table][0], total: 1 } : fakes.draw(table, opts))
  const stuck = blankRecord({ honorific: 'Princess' })
  const ctx = context({ ...fakes, draw, giftOff: off, taken: sets }, stuck)
  await FIELDS.gift.roll(ctx)
  expect(stuck.gift.n).toBe(2)
  expect(ctx.steps.find(s => s.key === 'gift').roll).toBe(null)
})

test('a godmother another Princess has is rolled again; with every one taken, a repeat', async () => {
  const one = await roll('godmother', taken({ godmother: ['a tall lamplighter who hums.'] }))
  expect(one.record.godmother).toBe('A patient TORTOISE.')
  expect(one.step.roll).toBe(2)
  const all = await roll('godmother', taken({ godmother: ['a tall lamplighter who hums.', 'a patient tortoise.'] }))
  expect(['A tall LAMPLIGHTER who hums.', 'A patient TORTOISE.']).toContain(all.record.godmother)
})

test("a first name another Princess has: the row's other offer, or another row when both are taken", async () => {
  expect((await roll('first', taken({ first: ['alba'] }))).record.first).toBe('Bran')
  const both = await roll('first', taken({ first: ['alba', 'bran'] }))
  expect(both.record.first).toBe('Cress')
  expect(both.step.roll).toBe(2)
  // Nothing taken: the first offer, as before.
  expect((await roll('first', none())).record.first).toBe('Alba')
})

test('a realm another Princess has: the place steers clear of it beside her adjective, the whole realm compared', async () => {
  const sets = taken({ realm: ['umber tarn'] })
  const { record } = await roll('place', sets, { setup: r => { r.adjective = 'Umber' } })
  expect(record.place).toBe('Scarp')
  expect(record.realm).toBe('Umber Scarp')
  // Another adjective with the same place is another realm.
  expect((await roll('place', sets, { setup: r => { r.adjective = 'Pale' } })).record.realm).toBe('Pale Tarn')
  // The adjective rolled again beside a place she has steers clear the same way.
  expect((await roll('adjective', sets, { setup: r => { r.place = 'Tarn' } })).record.realm).toBe('Pale Tarn')
  // With neither half yet, nothing is avoided.
  expect((await roll('adjective', sets)).record.adjective).toBe('Umber')
})

test('a value taken by hand is never refused by the roll itself (creation mode refuses a taken pick before it)', async () => {
  const record = blankRecord({ honorific: 'Princess' })
  const ctx = context({ ...chargenFakes(chargenWorld()), taken: taken({ godmother: ['a tall lamplighter who hums.'] }) }, record)
  await FIELDS.godmother.roll(ctx, { value: 1 })
  expect(record.godmother).toBe('A tall LAMPLIGHTER who hums.')
  expect(SKIP_TRIES).toBeGreaterThan(0)
})

test("the Gift picker leaves out the party's Gifts for everyone, the GM's switched-off view included", () => {
  const gifts = [{ n: 1, key: 'silspoon', name: 'Silver Spoon', intro: '' }, { n: 2, key: 'goldcup', name: 'Gold Cup', intro: '' }, { n: 11, key: null, name: 'Tin Whistle', intro: '' }]
  const listed = groups => groups.flatMap(g => g.gifts.map(x => x.n))
  expect(listed(giftPickGroups(gifts, { taken: new Set(['goldcup', '#11']) }))).toEqual([1])
  expect(listed(giftPickGroups(gifts, { off: new Set(['silspoon']), showOff: true, taken: new Set(['goldcup']) }))).toEqual([1, 11])
  expect(listed(giftPickGroups(gifts))).toEqual([1, 2, 11])
})

test("One-shot Princesses' refusals show their own words", () => {
  expect(refusalKey('oneShot')).toBe(REFUSALS.oneShot)
  expect(refusalKey('oneShotHave')).toBe('PUMPKINCOACH.Chargen.OneShotHave')
  expect(REFUSALS.oneShot).toBe('PUMPKINCOACH.Chargen.OneShotNoBlank')
})
