// A unique party (chargen/party-taken.mjs, fields.mjs ctx.take's `avoid`; the user's ask, 2026-12-09):
// what the Party folder's other Princesses have, read off each, and the rolls that steer clear of it.
// Invented kitchen and geese words only; no book text here.
import { expect, test } from 'vitest'
import { fullOf, nameParts, openGifts, openGodmothers, partyTaken, plainText, takenFrom, traitsOf } from '../../scripts/chargen/party-taken.mjs'
import { SKIP_TRIES, blankRecord, context, FIELDS, giftHolder, nameHolder, normName, takenGift, takenName } from '../../scripts/chargen/fields.mjs'
import { giftPickGroups, pickedGift } from '../../scripts/chargen/gift-pick.mjs'
import { REFUSALS, fullRefusal, refusalKey } from '../../scripts/chargen/request.mjs'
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
    realm: ['umber tarn'],
    portrait: []
  })
  // Renamed by hand: both names steer the rolls.
  expect(traitsOf({ name: 'Duchess Crumpet of Pale Scarp', record }, JOINER)).toMatchObject({ first: ['teacup', 'crumpet'], realm: ['umber tarn', 'pale scarp'] })
  // Made by hand, with no record: her name and her sheet alone.
  expect(traitsOf({ name: 'Princess Toffee of Pale Tarn', giftKey: 'silspoon', godmotherText: '<p>A goose</p>' }, JOINER))
    .toEqual({ gift: ['silspoon'], godmother: ['a goose'], first: ['toffee'], realm: ['pale tarn'], portrait: [] })
  // Her portrait counts, core's default picture never (the user's ask, 2026-12-10).
  expect(traitsOf({ img: 'pictures/kettle.webp' }, JOINER).portrait).toEqual(['pictures/kettle.webp'])
  expect(traitsOf({ img: 'icons/svg/mystery-man.svg' }, JOINER).portrait).toEqual([])
  expect(traitsOf({ img: null }, JOINER).portrait).toEqual([])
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

test("the maps are every other Princess's traits together, each to who has it", () => {
  const sets = takenFrom([
    { gift: ['goldcup', '#2'], godmother: ['a goose'], first: ['teacup'], realm: [], holder: 'Nell' },
    { gift: ['#11', 'goldcup'], first: ['crumpet'], holder: 'Game Master' },
    { gift: ['#5'] },
    null
  ])
  expect([...sets.gift]).toEqual([['goldcup', 'Nell'], ['#2', 'Nell'], ['#11', 'Game Master'], ['#5', '']])
  expect([...sets.first.keys()]).toEqual(['teacup', 'crumpet'])
  expect(sets.realm.size).toBe(0)
  expect(takenFrom([{ portrait: ['p/kettle.webp'], holder: 'Nell' }, { portrait: ['p/kettle.webp', 'p/ladle.webp'] }]).portrait)
    .toEqual(new Map([['p/kettle.webp', 'Nell'], ['p/ladle.webp', '']]))
  // Who has it, as the pickers' badge names her: the first to have it; '' when none is named; null when no one has it.
  expect(giftHolder(sets.gift, { key: 'goldcup', n: 7 })).toBe('Nell')
  expect(giftHolder(sets.gift, { key: null, n: 11 })).toBe('Game Master')
  expect(giftHolder(sets.gift, { key: null, n: 5 })).toBe('')
  expect(giftHolder(sets.gift, { key: 'silspoon', n: 1 })).toBe(null)
  expect(nameHolder(sets.godmother, '  A GOOSE ')).toBe('Nell')
  expect(nameHolder(sets.godmother, 'A swan')).toBe(null)
  // A plain Set (no holders) still answers whether one is taken.
  expect(giftHolder(new Set(['#3']), { n: 3 })).toBe('')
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

test('every Gift taken: no repeat, ever; she gets none, and the note says why', async () => {
  const world = { ...chargenWorld(), [TABLES.gift]: rows(['1 Silver Spoon|You have a SILVER SPOON.', '2 Gold Cup|You have a GOLD CUP.', '3 Pewter Thimble|You have a PEWTER THIMBLE.']) }
  const sets = taken({ gift: ['#1', '#2', '#3'] })
  const { record, ctx, step } = await roll('gift', sets, { world })
  expect(record.gift).toBe(null)
  expect(step).toBeUndefined()
  expect(ctx.notes).toEqual([{ key: 'giftTaken', table: TABLES.gift }])
  // The only Gift not taken is switched off: none either.
  const off = await roll('gift', taken({ gift: ['#1', '#2'] }), { world, giftOff: ({ n }) => n === 3 })
  expect(off.record.gift).toBe(null)
  expect(off.ctx.notes.map(n => n.key)).toEqual(['giftTaken'])
  // One left open: always that one, even when the draws keep landing on the others.
  const fakes = chargenFakes(world)
  const draw = async (table, opts = {}) => (table === TABLES.gift && !Number.isInteger(opts.value) ? { ...world[table][0], total: 1 } : fakes.draw(table, opts))
  const stuck = blankRecord({ honorific: 'Princess' })
  const ctx2 = context({ ...fakes, draw, taken: taken({ gift: ['#1', '#3'] }) }, stuck)
  await FIELDS.gift.roll(ctx2)
  expect(stuck.gift.n).toBe(2)
  expect(ctx2.steps.find(s => s.key === 'gift').roll).toBe(null)
})

test('a godmother another Princess has is rolled again; with every one taken, none and a note', async () => {
  const one = await roll('godmother', taken({ godmother: ['a tall lamplighter who hums.'] }))
  expect(one.record.godmother).toBe('A patient TORTOISE.')
  expect(one.step.roll).toBe(2)
  const all = await roll('godmother', taken({ godmother: ['a tall lamplighter who hums.', 'a patient tortoise.'] }))
  expect(all.record.godmother).toBe(null)
  expect(all.ctx.notes).toEqual([{ key: 'godmotherTaken', table: TABLES.godmother }])
})

test('a Fairy Godmother the GM chose for all is taken whatever is rolled or asked for, held by the party or not', async () => {
  // ctx.godmother: her number (gift-switch.mjs chosenGodmother; the user's ask, 2026-12-14). The party
  // holding her refuses nothing, and a row asked for by number gives her all the same; no roll shows.
  for (const options of [{}, { value: 1 }]) {
    const record = blankRecord({ honorific: 'Princess' })
    const ctx = context({ ...chargenFakes(chargenWorld()), godmother: 2, taken: taken({ godmother: ['a patient tortoise.'] }) }, record)
    await FIELDS.godmother.roll(ctx, options)
    expect(record.godmother).toBe('A patient TORTOISE.')
    expect(ctx.steps).toEqual([{ key: 'godmother', table: TABLES.godmother, roll: null, text: 'A patient TORTOISE.' }])
    expect(ctx.notes).toEqual([])
  }
  // None chosen: the book's roll, as before.
  const free = blankRecord({ honorific: 'Princess' })
  const ctx = context({ ...chargenFakes(chargenWorld()), godmother: null }, free)
  await FIELDS.godmother.roll(ctx, { value: 1 })
  expect(free.godmother).toBe('A tall LAMPLIGHTER who hums.')
})

test('first names and realms still let a repeat through when every one is taken: only Gifts and godmothers are hard', async () => {
  const first = await roll('first', taken({ first: ['alba', 'bran', 'cress'] }))
  expect(first.record.first).toBeTruthy()
  expect(first.ctx.notes).toEqual([])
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

test("the Gift picker lists the party's Gifts for everyone, each with who has it, and none of them can be chosen", () => {
  const gifts = [{ n: 1, key: 'silspoon', name: 'Silver Spoon', intro: '' }, { n: 2, key: 'goldcup', name: 'Gold Cup', intro: '' }, { n: 11, key: null, name: 'Tin Whistle', intro: '' }]
  const held = new Map([['goldcup', 'Nell'], ['#11', 'Game Master']])
  const listed = groups => groups.flatMap(g => g.gifts.map(x => [x.n, x.taken]))
  expect(listed(giftPickGroups(gifts, { taken: held }))).toEqual([[1, null], [2, 'Nell'], [11, 'Game Master']])
  // Switched off and not shown stays out; the GM's view shows it, still taken or not.
  expect(listed(giftPickGroups(gifts, { off: new Set(['goldcup']), taken: held }))).toEqual([[1, null], [11, 'Game Master']])
  expect(listed(giftPickGroups(gifts, { off: new Set(['silspoon']), showOff: true, taken: held }))).toEqual([[1, null], [2, 'Nell'], [11, 'Game Master']])
  expect(listed(giftPickGroups(gifts))).toEqual([[1, null], [2, null], [11, null]])
  // Chosen anyway (the form tampered with): nothing.
  const groups = giftPickGroups(gifts, { taken: held })
  expect(pickedGift('2', groups)).toBe(false)
  expect(pickedGift('11', groups)).toBe(false)
  expect(pickedGift('1', groups)).toEqual({ n: 1, key: 'silspoon' })
})

test('the Gifts and godmothers one may still have, and when the party is full', () => {
  const gifts = [{ key: 'silspoon', n: 1 }, { key: 'goldcup', n: 2 }, { key: null, n: 11 }]
  const godmothers = [{ name: 'A goose' }, { name: 'A patient TORTOISE.' }]
  expect(openGifts(gifts, new Set(['silspoon']), new Map([['#11', 'Nell']]))).toEqual([{ key: 'goldcup', n: 2 }])
  expect(openGodmothers(godmothers, new Map([['a goose', 'Nell']]))).toEqual([{ name: 'A patient TORTOISE.' }])
  const all = takenFrom([{ gift: ['silspoon', 'goldcup'], godmother: ['a goose'], holder: 'Nell' }, { gift: ['#11'], godmother: ['a patient tortoise.'] }])
  expect(fullOf({ gifts, godmothers, taken: all })).toBe('gift')
  // A Gift switched off counts as none to have.
  const two = takenFrom([{ gift: ['silspoon', 'goldcup'] }])
  expect(fullOf({ gifts, godmothers, off: new Set(['#11']), taken: two })).toBe('gift')
  expect(fullOf({ gifts, godmothers, taken: two })).toBe(null)
  // Every godmother held, a Gift still open.
  expect(fullOf({ gifts, godmothers, taken: takenFrom([{ godmother: ['a goose', 'a patient tortoise.'] }]) })).toBe('godmother')
  // No Party folder (no taken), or a table not built: never full.
  expect(fullOf({ gifts, godmothers, taken: null })).toBe(null)
  expect(fullOf({ gifts: [], godmothers: null, taken: all })).toBe(null)
})

test("One-Shot Character Mode's refusals show their own words", () => {
  expect(refusalKey('oneShot')).toBe(REFUSALS.oneShot)
  expect(refusalKey('oneShotHave')).toBe('PUMPKINCOACH.Chargen.OneShotHave')
  expect(REFUSALS.oneShot).toBe('PUMPKINCOACH.Chargen.OneShotNoBlank')
})

test("a full party's refusal names what is held", () => {
  expect(fullRefusal('gift')).toBe('partyFullGift')
  expect(fullRefusal('godmother')).toBe('partyFullGodmother')
  expect(refusalKey(fullRefusal('gift'))).toBe('PUMPKINCOACH.Chargen.PartyFullGift')
  expect(refusalKey(fullRefusal('godmother'))).toBe('PUMPKINCOACH.Chargen.PartyFullGodmother')
})

test("the party is unique only in One-Shot Character Mode: with it off, nothing is taken (the user's ruling, 2026-12-10)", () => {
  const was = { game: globalThis.game, CONST: globalThis.CONST }
  let oneShot = false
  const princess = (id, name, img, owner) => ({
    id, name, img, type: 'character', ownership: owner ? { [owner]: 3 } : {}, system: { giftChoice: { value: 'goldcup' }, fairyGodmother: '<p>A goose</p>' }, getFlag: () => null
  })
  const party = { type: 'Actor', name: 'Party', getFlag: () => true, contents: [princess('a', 'Princess Teacup of Umber Tarn', 'p/kettle.webp', 'u1'), princess('b', 'Princess Toffee', 'icons/svg/mystery-man.svg', null)] }
  try {
    globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } }
    globalThis.game = {
      settings: { get: (scope, key) => scope === 'pumpkin-coach' && key === 'one-shot' && oneShot },
      folders: [party],
      users: [{ id: 'u1', name: 'Nell', isGM: false }],
      i18n: { localize: k => (k === 'PUMPKINCOACH.Chargen.NameForm' ? '{name} of {realm}' : k), getListFormatter: () => ({ format: l => l.join(', ') }) }
    }
    expect(partyTaken()).toBe(null)
    oneShot = true
    const sets = partyTaken({ except: 'b' })
    expect(sets.portrait).toEqual(new Map([['p/kettle.webp', 'Nell']]))
    expect(sets.gift.get('goldcup')).toBe('Nell')
    expect(sets.first.has('teacup')).toBe(true)
    // The default picture of a Princess no player has never counts; she is the Game Master's.
    expect(partyTaken({ except: 'a' }).portrait.size).toBe(0)
    expect(partyTaken({ except: 'a' }).gift.get('goldcup')).toBe('PUMPKINCOACH.Chargen.TakenGm')
  } finally {
    globalThis.game = was.game
    globalThis.CONST = was.CONST
  }
})

test('with a Fairy Godmother chosen for all, the party holds no godmother; one the table lacks holds as before', () => {
  const was = { game: globalThis.game, CONST: globalThis.CONST, document: globalThis.document }
  let chosen = 3
  const princess = (id, name) => ({ id, name, img: '', type: 'character', ownership: {}, system: { giftChoice: { value: 'goldcup' }, fairyGodmother: '<p>A goose</p>' }, getFlag: () => null })
  const party = { type: 'Actor', name: 'Party', getFlag: () => true, contents: [princess('a', 'Princess Teacup'), princess('b', 'Princess Toffee')] }
  const godmothers = { name: TABLES.godmother, flags: {}, _stats: {}, results: [{ name: 'A goose', description: '', range: [1, 2] }, { name: 'A swan', description: '', range: [3, 3] }] }
  try {
    globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } }
    // The rows' descriptions are read as plain text through an element (world-rows.mjs plainText).
    globalThis.document = { createElement: () => ({ get innerHTML () { return this.text }, set innerHTML (v) { this.text = v.replace(/<[^>]*>/g, '') }, get textContent () { return this.text } }) }
    globalThis.game = {
      settings: { get: (scope, key) => (scope !== 'pumpkin-coach' ? undefined : key === 'one-shot' ? true : key === 'one-godmother' ? chosen : undefined) },
      folders: [party],
      tables: [godmothers],
      users: [],
      i18n: { localize: k => (k === 'PUMPKINCOACH.Chargen.NameForm' ? '{name} of {realm}' : k), getListFormatter: () => ({ format: l => l.join(', ') }) }
    }
    const sets = partyTaken({ except: 'b' })
    expect(sets.godmother.size).toBe(0)
    expect(sets.gift.get('goldcup')).toBe('PUMPKINCOACH.Chargen.TakenGm')
    // A number no row of the table has: creation is the book's again, and the party's godmothers count.
    chosen = 7
    expect(partyTaken({ except: 'b' }).godmother.has('a goose')).toBe(true)
    chosen = 0
    expect(partyTaken({ except: 'b' }).godmother.has('a goose')).toBe(true)
  } finally {
    globalThis.game = was.game
    globalThis.CONST = was.CONST
    globalThis.document = was.document
  }
})
