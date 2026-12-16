import { describe, expect, it } from 'vitest'
import { absentTop, conflictsOf, inverseOf, judgeRecord, pathAllowed, remakeData, same, splitRecord, touchedBy, withoutOwnCards } from '../../scripts/chat/undo-rules.mjs'

const A = 'Actor.abc'
const I = 'Actor.abc.Item.pan'

describe('same', () => {
  it('compares plain values deeply, null and undefined alike', () => {
    expect(same({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true)
    expect(same({ a: 1 }, { a: 2 })).toBe(false)
    expect(same(null, undefined)).toBe(true)
    expect(same([1], { 0: 1 })).toBe(false)
  })
})

describe('inverseOf', () => {
  it('sets every update back, last op first, and deletes what had no value before', () => {
    const record = {
      ops: [
        { type: 'update', uuid: A, changes: [{ path: 'system.hp.value', before: 5, after: 2, absent: false }] },
        { type: 'update', uuid: A, changes: [{ path: 'flags.x.stamp', before: null, after: true, absent: true }] }
      ]
    }
    expect(inverseOf(record)).toEqual([
      { type: 'update', uuid: A, patch: {}, drop: ['flags.x.stamp'] },
      { type: 'update', uuid: A, patch: { 'system.hp.value': 5 }, drop: [] }
    ])
  })

  it('deletes what was made, makes again what was deleted, and takes a help off', () => {
    const data = { _id: 'jam', name: 'Ladle' }
    const steps = inverseOf({ ops: [{ type: 'create', uuid: I }, { type: 'delete', parent: A, data }, { type: 'help', helpId: 'h1' }] })
    expect(steps).toEqual([
      { type: 'help', helpId: 'h1' },
      { type: 'create', parent: A, data },
      { type: 'delete', uuid: I }
    ])
  })

  it('leaves the skipped paths alone and drops a step left with nothing', () => {
    const record = { ops: [{ type: 'update', uuid: A, changes: [{ path: 'system.hp.value', before: 5, after: 2 }] }] }
    expect(inverseOf(record, new Set([`${A}|system.hp.value`]))).toEqual([])
  })
})

describe('conflictsOf', () => {
  const record = {
    ops: [
      { type: 'update', uuid: A, changes: [{ path: 'system.hp.value', before: 5, after: 3 }] },
      { type: 'update', uuid: A, changes: [{ path: 'system.hp.value', before: 3, after: 1 }, { path: 'system.sapped', before: false, after: true }] },
      { type: 'create', uuid: I }
    ]
  }
  // As undo.mjs nowOf answers: the values now at the paths of the op it is given, and no others.
  const nowFrom = values => op => Object.fromEntries((op.changes ?? []).map(({ path }) => [path, values[path] ?? null]))

  it('finds nothing while each field still holds the last value the action wrote', () => {
    expect(conflictsOf(record, nowFrom({ 'system.hp.value': 1, 'system.sapped': true }))).toEqual([])
  })

  it('names a field written over since, judged by the last write only', () => {
    const conflicts = conflictsOf(record, nowFrom({ 'system.hp.value': 4, 'system.sapped': true }))
    expect(conflicts.map(c => c.key)).toEqual([`${A}|system.hp.value`])
  })

  it('finds nothing for a document that is gone', () => {
    expect(conflictsOf(record, () => null)).toEqual([])
  })

  it('skips every op on a conflicting path when undoing', () => {
    const skip = new Set(conflictsOf(record, nowFrom({ 'system.hp.value': 4, 'system.sapped': true })).map(c => c.key))
    expect(inverseOf(record, skip)).toEqual([
      { type: 'delete', uuid: I },
      { type: 'update', uuid: A, patch: { 'system.sapped': false }, drop: [] }
    ])
  })

  it('reads each op its own paths when two ops change one document (a hit, then the roll it brings)', () => {
    const twice = {
      ops: [
        { type: 'update', uuid: A, changes: [{ path: 'system.hp.value', before: 3, after: 0 }] },
        { type: 'update', uuid: A, changes: [{ path: 'system.marks.whisk', before: false, after: true }] }
      ]
    }
    expect(conflictsOf(twice, nowFrom({ 'system.hp.value': 0, 'system.marks.whisk': true }))).toEqual([])
    expect(inverseOf(twice, new Set())).toEqual([
      { type: 'update', uuid: A, patch: { 'system.marks.whisk': false }, drop: [] },
      { type: 'update', uuid: A, patch: { 'system.hp.value': 3 }, drop: [] }
    ])
  })

  it('reads every field as changed since once the record is undone, so a second Undo writes nothing', () => {
    const undone = conflictsOf(record, nowFrom({ 'system.hp.value': 5, 'system.sapped': false }))
    expect(undone.map(c => c.key).sort()).toEqual([`${A}|system.hp.value`, `${A}|system.sapped`])
    expect(inverseOf(record, new Set(undone.map(c => c.key)))).toEqual([{ type: 'delete', uuid: I }])
  })
})

describe('judgeRecord', () => {
  // A Princess, a thing of hers, an older card; invented ids throughout.
  const P = 'Actor.pan'
  const T = 'Actor.pan.Item.jam'
  const C = 'ChatMessage.old'
  const KINDS = { [P]: 'princess', [T]: 'thing', [C]: 'card', 'Actor.pot': 'other', 'User.cook': 'other', 'Scene.oven': 'other', 'Actor.pan.Item.gone': 'gone', 'Actor.gone': 'gone' }
  const facts = (over = {}) => ({
    kindOf: uuid => KINDS[uuid] ?? 'other',
    mayUpdate: () => true,
    mayDelete: () => true,
    ownsActor: () => true,
    cardByAuthor: id => ({ m1: true, h1: true, theirs: false })[id] ?? null,
    helpByAuthor: () => true,
    itemTypes: ['item', 'feature', 'spell'],
    ...over
  })
  const up = (uuid, ...paths) => ({ type: 'update', uuid, changes: paths.map(path => ({ path, before: 1, after: 2 })) })
  const ok = (record, f = facts()) => judgeRecord(record, f).ok

  it('passes the records the actions in scope keep', () => {
    // A Gift Dice roll that baked a goodie; a Rest that ate a meal, spoiled a goodie and marked her Weary from her load.
    expect(ok({ ops: [up(P, 'system.giftDice.gift1', 'system.sapped'), { type: 'create', uuid: T }], messages: ['m1'] })).toBe(true)
    expect(ok({
      ops: [
        up(P, 'system.hp.value', 'system.heartDice.heart1', 'system.ailments.weary'),
        up(T, 'flags.pumpkin-coach.uses', 'system.quantity'),
        { type: 'delete', parent: P, data: { _id: 'jam', type: 'item', name: 'Ladle' } },
        { type: 'update', uuid: P, changes: [{ path: 'flags.pumpkin-coach', before: null, after: { wearyFromLoad: true }, absent: true }] }
      ],
      messages: ['m1']
    })).toBe(true)
    // A damage card applied (its stamp), a healing card used, a Mishap follow-up marked (both shapes of its mark).
    expect(ok({ ops: [up(P, 'system.hp.value'), up(C, 'flags.pumpkin-coach.damageApplied', 'flags.pumpkin-coach.healApplied')], messages: ['m1'] })).toBe(true)
    expect(ok({ ops: [up(C, 'flags.pumpkin-coach.followDone0'), up(C, 'flags.pumpkin-coach.followDone')], messages: ['m1'] })).toBe(true)
    // A friend's Heart Die help: the die spent and the help, its own card the record's.
    expect(ok({ ops: [up(P, 'system.heartDice.heart2'), { type: 'help', helpId: 'h1' }], messages: ['h1'] })).toBe(true)
    // A test card posted again with a help: its first id is gone, the record kept.
    expect(ok({ ops: [], messages: ['m0'], by: 'cook' })).toBe(true)
  })

  it('tells the kind of each document it judged', () => {
    const verdict = judgeRecord({ ops: [up(P, 'system.hp.value'), { type: 'create', uuid: T }], messages: [] }, facts())
    expect([...verdict.kinds]).toEqual([[P, 'princess'], [T, 'thing']])
  })

  it('lets an op on a document gone since through: nothing is written to it', () => {
    expect(ok({ ops: [up('Actor.pan.Item.gone', 'system.quantity'), { type: 'create', uuid: 'Actor.pan.Item.gone' }, { type: 'delete', parent: 'Actor.gone', data: { type: 'item' } }], messages: [] })).toBe(true)
  })

  it('refuses a write to anything but a Princess, a thing of hers or a card', () => {
    expect(ok({ ops: [up('User.cook', 'system.x')], messages: [] })).toBe(false)
    expect(ok({ ops: [up('Actor.pot', 'system.hp.value')], messages: [] })).toBe(false)
    expect(ok({ ops: [up('Compendium.a.b.Actor.c', 'system.hp.value')], messages: [] })).toBe(false)
    expect(ok({ ops: [up(42, 'system.hp.value')], messages: [] })).toBe(false)
  })

  it("refuses a path an Undo never writes: bookkeeping, her level, core's or another's flags, a card's own fields", () => {
    for (const path of ['ownership.cook', 'ownership', '_stats.modifiedTime', 'sort', 'type', 'folder', 'name', 'img', 'system.level.value', 'flags.core.sheetClass', 'flags.other.x']) {
      expect(ok({ ops: [up(P, path)], messages: [] }), path).toBe(false)
    }
    for (const path of ['content', 'author', 'whisper', 'flags.pumpkin-coach', 'system.hp.value']) {
      expect(ok({ ops: [up(C, path)], messages: [] }), path).toBe(false)
    }
  })

  it('refuses a path that is no plain key: an operator prefix or a prototype', () => {
    for (const path of ['system.-=hp', 'system.==hp', 'system.__proto__.polluted', 'system.constructor.prototype', 'system..hp', 'system.hp value', '']) {
      expect(ok({ ops: [up(P, path)], messages: [] }), path).toBe(false)
    }
    expect(ok({ ops: [{ type: 'update', uuid: P, changes: [{ before: 1 }] }], messages: [] })).toBe(false)
    expect(ok({ ops: [{ type: 'update', uuid: P }], messages: [] })).toBe(false)
  })

  it('refuses a deletion of anything but a thing of a Princess', () => {
    expect(ok({ ops: [{ type: 'create', uuid: C }], messages: [] })).toBe(false)
    expect(ok({ ops: [{ type: 'create', uuid: P }], messages: [] })).toBe(false)
    expect(ok({ ops: [{ type: 'create', uuid: 'Scene.oven' }], messages: [] })).toBe(false)
  })

  it('refuses a thing made again anywhere but on a Princess, or of no type of the system', () => {
    expect(ok({ ops: [{ type: 'delete', parent: C, data: { type: 'item' } }], messages: [] })).toBe(false)
    expect(ok({ ops: [{ type: 'delete', parent: 'Actor.pot', data: { type: 'item' } }], messages: [] })).toBe(false)
    expect(ok({ ops: [{ type: 'delete', parent: T, data: { type: 'item' } }], messages: [] })).toBe(false)
    expect(ok({ ops: [{ type: 'delete', parent: P, data: { type: 'weapon' } }], messages: [] })).toBe(false)
    expect(ok({ ops: [{ type: 'delete', parent: P, data: [] }], messages: [] })).toBe(false)
    expect(ok({ ops: [{ type: 'delete', parent: P }], messages: [] })).toBe(false)
  })

  it('refuses what the card author could not do themselves', () => {
    expect(ok({ ops: [up(P, 'system.hp.value')], messages: [] }, facts({ mayUpdate: () => false }))).toBe(false)
    expect(ok({ ops: [up(C, 'flags.pumpkin-coach.damageApplied')], messages: [] }, facts({ mayUpdate: () => false }))).toBe(false)
    expect(ok({ ops: [{ type: 'create', uuid: T }], messages: [] }, facts({ mayDelete: () => false }))).toBe(false)
    expect(ok({ ops: [{ type: 'delete', parent: P, data: { type: 'item' } }], messages: [] }, facts({ ownsActor: () => false }))).toBe(false)
  })

  it('asks whether the author may write each update as the patch that undoes it', () => {
    const asked = []
    judgeRecord({ ops: [{ type: 'update', uuid: P, changes: [{ path: 'system.hp.value', before: 5, after: 2 }] }], messages: [] }, facts({ mayUpdate: (uuid, patch) => asked.push([uuid, patch]) }))
    expect(asked).toEqual([[P, { 'system.hp.value': 5 }]])
  })

  it("refuses a card listed that is someone else's, and a help that is not the record's own or its author's", () => {
    expect(ok({ ops: [], messages: ['m1', 'theirs'] })).toBe(false)
    expect(ok({ ops: [], messages: 'm1' })).toBe(false)
    expect(ok({ ops: [], messages: [7] })).toBe(false)
    expect(ok({ ops: [{ type: 'help', helpId: 'h9' }], messages: ['h1'] })).toBe(false)
    expect(ok({ ops: [{ type: 'help', helpId: 'h1' }], messages: ['h1'] }, facts({ helpByAuthor: () => false }))).toBe(false)
    expect(ok({ ops: [{ type: 'help', helpId: 'h1' }], messages: ['h1'] }, facts({ helpByAuthor: () => null }))).toBe(true)
  })

  it('refuses a path and one beneath it in one op, and a record a fact cannot read, never throwing', () => {
    // core's expandObject throws on both shapes; the GM must get the refusal, not a dead button.
    expect(ok({ ops: [{ type: 'update', uuid: P, changes: [{ path: 'system.a', before: 5 }, { path: 'system.a.b', before: 1 }] }], messages: [] })).toBe(false)
    expect(ok({ ops: [up(P, 'system.a', 'system.b')], messages: [] })).toBe(true)
    const throws = () => { throw new Error('Maximum object expansion depth exceeded') }
    expect(() => judgeRecord({ ops: [up(P, 'system.hp.value')], messages: [] }, facts({ mayUpdate: throws }))).not.toThrow()
    expect(ok({ ops: [up(P, 'system.hp.value')], messages: [] }, facts({ mayUpdate: throws }))).toBe(false)
    expect(ok({ ops: [], messages: ['m1'] }, facts({ cardByAuthor: throws }))).toBe(false)
  })

  it("lets a Game Master's record set another character's Heart Points back, a world one or a token's own; a player's never", () => {
    const N = 'Actor.goblin'
    const TA = 'Scene.oven.Token.pot.Actor.goblin'
    const npcs = (over = {}) => facts({ kindOf: uuid => ({ [N]: 'npc', [TA]: 'npc' })[uuid] ?? KINDS[uuid] ?? 'other', ...over })
    // A damage card applied by the GM to a token and a Princess: both hits and the card's stamp.
    const hit = { ops: [up(TA, 'system.hp.value'), up(P, 'system.hp.value'), up(C, 'flags.pumpkin-coach.damageApplied')], messages: ['m1'] }
    expect(ok(hit, npcs({ gm: true }))).toBe(true)
    expect(ok({ ops: [up(N, 'system.hp.value')], messages: [] }, npcs({ gm: true }))).toBe(true)
    expect(judgeRecord(hit, npcs({ gm: true })).kinds.get(TA)).toBe('npc')
    // A player's record, however the rest of it reads: refused whole.
    expect(ok(hit, npcs({ gm: false }))).toBe(false)
    expect(ok({ ops: [up(N, 'system.hp.value')], messages: [] }, npcs())).toBe(false)
    // Even a GM's: only their Heart Points, and never a thing deleted from them or made on them.
    expect(ok({ ops: [up(N, 'system.hp.max')], messages: [] }, npcs({ gm: true }))).toBe(false)
    expect(ok({ ops: [up(TA, 'system.trauma.box1')], messages: [] }, npcs({ gm: true }))).toBe(false)
    expect(ok({ ops: [{ type: 'create', uuid: N }], messages: [] }, npcs({ gm: true }))).toBe(false)
    expect(ok({ ops: [{ type: 'delete', parent: N, data: { type: 'item' } }], messages: [] }, npcs({ gm: true }))).toBe(false)
  })

  it('names no other character in the dialog: only Princesses are named', () => {
    const TA = 'Scene.oven.Token.pot.Actor.goblin'
    const record = { ops: [up(TA, 'system.hp.value'), up(P, 'system.hp.value')], messages: [] }
    expect(touchedBy(record, new Map([[TA, 'npc'], [P, 'princess']]))).toEqual([P])
  })

  it('refuses whole a record that is no record, or holds an op of no known type', () => {
    for (const record of [null, 'undo', {}, { ops: 'all' }]) expect(ok(record), JSON.stringify(record)).toBe(false)
    expect(ok({ ops: [up(P, 'system.hp.value'), { type: 'scorch', uuid: P }], messages: [] })).toBe(false)
    expect(ok({ ops: [null], messages: [] })).toBe(false)
  })
})

describe('pathAllowed', () => {
  it("allows a Princess's or a thing's system data and the system's flags, a card only the system's flags under a key", () => {
    expect(pathAllowed('princess', 'system.hp.value')).toBe(true)
    expect(pathAllowed('thing', 'flags.pumpkin-coach')).toBe(true)
    expect(pathAllowed('card', 'flags.pumpkin-coach.followDone1')).toBe(true)
    expect(pathAllowed('card', 'flags.pumpkin-coach')).toBe(false)
    expect(pathAllowed('princess', 'system.level')).toBe(false)
    expect(pathAllowed('princess', 'system.levelNote')).toBe(true)
  })

  it("allows another character only their Heart Points: not the maximum, nor Trauma, nor the system's flags", () => {
    expect(pathAllowed('npc', 'system.hp.value')).toBe(true)
    for (const path of ['system.hp.max', 'system.hp', 'system.trauma.box1', 'system.armor.value', 'flags.pumpkin-coach', 'flags.pumpkin-coach.x', 'name', 'system.hp.value.x']) {
      expect(pathAllowed('npc', path), path).toBe(false)
    }
  })
})

describe('remakeData', () => {
  it('keeps what makes the thing again, its id among it, and leaves out ownership, stats and folder', () => {
    const data = { _id: 'jam', name: 'Ladle', type: 'item', system: { quantity: 2 }, effects: [], sort: 10, ownership: { cook: 3 }, _stats: { modifiedTime: 1 }, folder: 'shelf' }
    expect(remakeData(data)).toEqual({ _id: 'jam', name: 'Ladle', type: 'item', system: { quantity: 2 }, effects: [], sort: 10 })
    expect(data.ownership).toEqual({ cook: 3 })
  })
})

describe('withoutOwnCards', () => {
  it('leaves out the writes to the cards the action posted, keeping those to older cards', () => {
    const ops = [
      { type: 'update', uuid: 'ChatMessage.m1', changes: [] },
      { type: 'update', uuid: 'ChatMessage.old', changes: [] },
      { type: 'create', uuid: I }
    ]
    expect(withoutOwnCards(ops, ['m1']).map(o => o.uuid)).toEqual(['ChatMessage.old', I])
  })
})

describe('absentTop', () => {
  const source = new Set(['flags', 'flags.x', 'flags.x.old', 'system', 'system.hp', 'system.hp.value'])
  const has = p => source.has(p)
  it('names the highest part with no value, so a new flag is deleted whole', () => {
    expect(absentTop('flags.x.stamp.who', has)).toBe('flags.x.stamp')
    expect(absentTop('system.hp.value', has)).toBe(null)
    expect(absentTop('flags.y.z', has)).toBe('flags.y')
  })
})

describe('touchedBy', () => {
  const P1 = 'Actor.rose'
  const P2 = 'Actor.fern'
  const T1 = 'Actor.rose.Item.ladle'
  const C = 'ChatMessage.card'
  const G = 'Actor.gone'
  const kinds = new Map([[P1, 'princess'], [P2, 'princess'], [T1, 'thing'], [C, 'card'], [G, 'gone']])
  const up = (uuid, path) => ({ type: 'update', uuid, changes: [{ path, before: 1, after: 2, absent: false }] })

  it('names each Princess and thing it writes once, first op first', () => {
    const record = { ops: [up(P2, 'system.hp.value'), up(T1, 'system.uses'), up(P2, 'system.heartDice.d1'), up(P1, 'system.hp.value')] }
    expect(touchedBy(record, kinds)).toEqual([P2, T1, P1])
  })

  it('names the Princess a deleted thing is made again on, and a thing made that is deleted', () => {
    const record = { ops: [{ type: 'create', uuid: T1 }, { type: 'delete', parent: P2, data: { _id: 'pot', type: 'item' } }] }
    expect(touchedBy(record, kinds)).toEqual([T1, P2])
  })

  it('leaves out cards, helps, documents gone and paths changed since', () => {
    const record = {
      ops: [up(C, 'flags.pumpkin-coach.applied'), { type: 'help', helpId: 'h1' }, up(G, 'system.hp.value'), up(P1, 'system.hp.value'), up('Actor.unjudged', 'system.hp.value')]
    }
    expect(touchedBy(record, kinds)).toEqual([P1])
    expect(touchedBy(record, kinds, new Set([`${P1}|system.hp.value`]))).toEqual([])
  })

  it('names nobody for a record with no ops, or no kinds', () => {
    expect(touchedBy({ ops: [] }, kinds)).toEqual([])
    expect(touchedBy({ ops: [up(P1, 'system.hp.value')] }, undefined)).toEqual([])
    expect(touchedBy(null, kinds)).toEqual([])
  })
})

describe('splitRecord', () => {
  const card = 'ChatMessage.defend'
  const record = {
    by: 'gm',
    messages: ['dice', 'm1', 'm2'],
    ops: [
      { type: 'update', uuid: A, changes: [{ path: 'system.hp.value', before: 5, after: 3 }] },
      { type: 'update', uuid: 'Actor.abcd', changes: [{ path: 'system.hp.value', before: 4, after: 1 }] },
      { type: 'update', uuid: I, changes: [{ path: 'system.weight', before: 1, after: 2 }] },
      { type: 'create', uuid: 'Actor.abcd.Item.pot' },
      { type: 'delete', parent: A, data: { _id: 'jug' } },
      { type: 'update', uuid: card, changes: [{ path: 'hits.0', before: null, after: { taken: 2 } }, { path: 'hits.1', before: null, after: { taken: 3 } }, { path: 'rolled', before: null, after: 3 }] }
    ]
  }

  it("cuts out what was done to one actor, their things and the card's one path, and leaves the rest", () => {
    const { mine, rest } = splitRecord(record, { uuid: A, card: { uuid: card, path: 'hits.0' }, messages: ['m1'] })
    expect(mine.ops.map(op => op.uuid ?? op.parent)).toEqual([A, I, A, card])
    expect(mine.ops.at(-1).changes.map(c => c.path)).toEqual(['hits.0'])
    expect(mine.messages).toEqual(['m1'])
    // An id that only begins the same is another's.
    expect(rest.ops.map(op => op.uuid)).toEqual(['Actor.abcd', 'Actor.abcd.Item.pot', card])
    expect(rest.ops.at(-1).changes.map(c => c.path)).toEqual(['hits.1', 'rolled'])
    expect(rest.messages).toEqual(['dice', 'm2'])
    expect([mine.by, rest.by]).toEqual(['gm', 'gm'])
  })

  it('cuts nothing out of nothing', () => {
    expect(splitRecord(null, { uuid: A, card: { uuid: card, path: 'hits.0' } })).toEqual({ mine: { ops: [], messages: [], by: null }, rest: { ops: [], messages: [], by: null } })
  })
})
