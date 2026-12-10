// Heart Dice help on a failed Virtue test: the roll lowered, who may help, and what the card's writer accepts. Invented names.
import { describe, expect, test } from 'vitest'
import { helpTotal, helpableTest, helpedAttack, helpedOutcome, helperCandidates, judgeHelp } from '../../scripts/sheet/heart-help.mjs'

describe('the roll with its helps', () => {
  test('a help that brings it to the Virtue makes it a success, and no more help is taken', () => {
    expect(helpedOutcome({ total: 12, value: 10, natural: null, helps: [{ face: 2 }] })).toEqual({ lowered: 10, success: true, canHelp: false })
  })

  test('still over the Virtue: still failing, and more help is taken', () => {
    expect(helpedOutcome({ total: 15, value: 10, natural: null, helps: [{ face: 3 }] })).toEqual({ lowered: 12, success: false, canHelp: true })
    expect(helpedOutcome({ total: 15, value: 10, natural: null, helps: [] })).toMatchObject({ lowered: 15, canHelp: true })
    expect(helpTotal([{ face: 3 }, { face: 4 }, null])).toBe(7)
    expect(helpTotal(undefined)).toBe(0)
  })

  test('a natural 1 succeeds; a natural 20 stays failed and takes no help, however low', () => {
    expect(helpedOutcome({ total: 1, value: 0, natural: 1, helps: [] })).toMatchObject({ success: true, canHelp: false })
    expect(helpedOutcome({ total: 20, value: 10, natural: 20, helps: [] })).toEqual({ lowered: 20, success: false, canHelp: false })
    expect(helpedOutcome({ total: 20, value: 19, natural: 20, helps: [{ face: 4 }] })).toMatchObject({ success: false, canHelp: false })
  })

  test('a success needs no help', () => {
    expect(helpedOutcome({ total: 6, value: 10, natural: null })).toMatchObject({ success: true, canHelp: false })
  })
})

describe('who may help', () => {
  const princesses = [{ id: 'roller' }, { id: 'mine' }, { id: 'mine2' }, { id: 'theirs' }, { id: 'spent' }]
  const owned = new Set(['roller', 'mine', 'mine2', 'spent'])
  const rules = (extra = {}) => ({ rollerId: 'roller', owns: p => owned.has(p.id), unspent: p => (p.id === 'spent' ? 0 : 2), ...extra })
  const ids = list => list.map(p => p.id)

  test('her own Princesses other than the roller, with a Heart Die left', () => {
    expect(ids(helperCandidates(princesses, rules()))).toEqual(['mine', 'mine2'])
  })

  test('a Princess helps a roll once', () => {
    expect(ids(helperCandidates(princesses, rules({ helps: [{ actorId: 'mine' }] })))).toEqual(['mine2'])
  })

  test('a GM may help with any Princess but the roller', () => {
    expect(ids(helperCandidates(princesses, rules({ isGM: true })))).toEqual(['mine', 'mine2', 'theirs'])
  })

  test('with dice not kept track of, every Princess of hers may', () => {
    expect(ids(helperCandidates(princesses, rules({ unspent: () => null })))).toEqual(['mine', 'mine2', 'spent'])
  })

  test('one die per player: none once the user has helped this roll, whichever Princess helped', () => {
    expect(helperCandidates(princesses, rules({ userId: 'u1', helps: [{ actorId: 'mine', userId: 'u1' }] }))).toEqual([])
    expect(ids(helperCandidates(princesses, rules({ userId: 'u1', helps: [{ actorId: 'theirs', userId: 'u2' }] })))).toEqual(['mine', 'mine2'])
  })

  test('none for a player who owns the roller; a GM owns no roll and helps once with each Princess', () => {
    expect(helperCandidates(princesses, rules({ userId: 'u1', ownsRoller: true }))).toEqual([])
    expect(ids(helperCandidates(princesses, rules({ userId: 'gm', isGM: true, ownsRoller: true })))).toEqual(['mine', 'mine2', 'theirs'])
    expect(ids(helperCandidates(princesses, rules({ userId: 'gm', isGM: true, helps: [{ actorId: 'mine', userId: 'gm' }] })))).toEqual(['mine2', 'theirs'])
  })
})

describe("what the card's writer accepts", () => {
  const card = (extra = {}) => ({ name: 'virtue-test', data: { virtue: 'wits', value: 9, natural: null, total: 13, actorId: 'roller', helps: [], ...extra } })
  const help = (extra = {}) => ({ kind: 'heartHelp', of: 'test1', actorId: 'mine', ...extra })
  const facts = (extra = {}) => ({ testId: 'test1', helpAuthorIsUser: true, userIsGM: false, userOwnsHelper: true, helperExists: true, face: 3, ...extra })

  test('a help of the asking user, for this test, from a Princess of theirs', () => {
    expect(judgeHelp(card(), help(), facts())).toEqual({ ok: true, face: 3 })
    expect(judgeHelp(card(), help(), facts({ userOwnsHelper: false, userIsGM: true }))).toEqual({ ok: true, face: 3 })
  })

  test('refused: not the asker\'s help card, another test\'s, or a Princess not theirs', () => {
    expect(judgeHelp(card(), help(), facts({ helpAuthorIsUser: false })).refusal).toBe('notYours')
    expect(judgeHelp(card(), help({ of: 'other' }), facts()).refusal).toBe('notYours')
    expect(judgeHelp(card(), help({ kind: 'heart' }), facts()).refusal).toBe('notYours')
    expect(judgeHelp(card(), help(), facts({ userOwnsHelper: false })).refusal).toBe('notYours')
    expect(judgeHelp(card(), help(), facts({ face: 7 })).refusal).toBe('notYours')
  })

  test('refused: the roller herself, a second help of one Princess, a test that no longer fails', () => {
    expect(judgeHelp(card(), help({ actorId: 'roller' }), facts()).refusal).toBe('own')
    expect(judgeHelp(card({ helps: [{ actorId: 'mine', face: 1 }] }), help(), facts()).refusal).toBe('twice')
    expect(judgeHelp(card({ helps: [{ actorId: 'other', face: 4 }] }), help(), facts()).refusal).toBe('settled')
    expect(judgeHelp(card({ natural: 20, total: 20 }), help(), facts()).refusal).toBe('settled')
  })

  test('refused: a second die from the same player, or a player helping their own Princess', () => {
    expect(judgeHelp(card({ helps: [{ actorId: 'mine2', userId: 'u1', face: 1 }] }), help(), facts({ userId: 'u1' })).refusal).toBe('twice')
    expect(judgeHelp(card({ helps: [{ actorId: 'mine2', userId: 'u2', face: 1 }] }), help(), facts({ userId: 'u1' }))).toEqual({ ok: true, face: 3 })
    expect(judgeHelp(card(), help(), facts({ userId: 'u1', userOwnsRoller: true })).refusal).toBe('own')
    expect(judgeHelp(card(), help(), facts({ userId: 'gm', userIsGM: true, userOwnsRoller: true }))).toEqual({ ok: true, face: 3 })
    expect(judgeHelp(card({ helps: [{ actorId: 'mine2', userId: 'gm', face: 1 }] }), help(), facts({ userId: 'gm', userIsGM: true }))).toEqual({ ok: true, face: 3 })
    expect(judgeHelp(card({ helps: [{ actorId: 'mine', userId: 'gm', face: 1 }] }), help(), facts({ userId: 'gm', userIsGM: true })).refusal).toBe('twice')
  })

  test('refused: a SAVE, or a card from before the total was kept', () => {
    expect(judgeHelp(card({ virtue: 'save' }), help(), facts()).refusal).toBe('notTest')
    expect(judgeHelp(card({ total: undefined }), help(), facts()).refusal).toBe('notTest')
    expect(judgeHelp({ name: 'd20', data: {} }, help(), facts()).refusal).toBe('notTest')
  })
})

describe('an attack takes help as a Virtue test does', () => {
  const attack = (extra = {}) => ({ name: 'attack', data: { virtue: 'resolve', value: 10, natural: null, total: 13, actorId: 'roller', helps: [], success: false, damage: null, damageFormula: null, weaponFormula: '1d6', ...extra } })
  const help = { kind: 'heartHelp', of: 'test1', actorId: 'mine' }
  const facts = { testId: 'test1', helpAuthorIsUser: true, userIsGM: false, userOwnsHelper: true, helperExists: true, face: 3 }

  test('an attack that kept its total is a test a help may be added to; an older one, or another card, is not', () => {
    expect(helpableTest(attack())).toMatchObject({ total: 13 })
    expect(helpableTest(attack({ total: undefined }))).toBeNull()
    expect(helpableTest({ name: 'item-roll', data: { total: 3, actorId: 'roller' } })).toBeNull()
    expect(judgeHelp(attack(), help, facts)).toEqual({ ok: true, face: 3 })
    expect(judgeHelp(attack({ natural: 20, total: 20 }), help, facts).refusal).toBe('settled')
  })

  test('a help that brings the miss to the Virtue makes it a hit, with the damage rolled for it', () => {
    const data = attack().data
    expect(helpedAttack(data, [{ actorId: 'mine', face: 3 }], { total: 4, formula: '1d6' })).toMatchObject({ success: true, damage: 4, damageFormula: '1d6' })
    expect(helpedAttack(data, [{ actorId: 'mine', face: 2 }], { total: 4, formula: '1d6' })).toMatchObject({ success: false, damage: null, damageFormula: null })
  })

  test('a help taken off again makes it a miss once more, with no damage', () => {
    const hit = { ...attack().data, success: true, damage: 4, damageFormula: '1d6', helps: [{ actorId: 'mine', face: 3, messageId: 'h1' }] }
    expect(helpedAttack(hit, [])).toMatchObject({ success: false, damage: null, damageFormula: null, helps: [] })
    expect(helpedAttack(hit, hit.helps)).toMatchObject({ success: true, damage: 4 })
  })
})
