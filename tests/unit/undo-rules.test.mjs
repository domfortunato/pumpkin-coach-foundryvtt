import { describe, expect, it } from 'vitest'
import { absentTop, conflictsOf, inverseOf, same, withoutOwnCards } from '../../scripts/chat/undo-rules.mjs'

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

  it('finds nothing while each field still holds the last value the action wrote', () => {
    expect(conflictsOf(record, () => ({ 'system.hp.value': 1, 'system.sapped': true }))).toEqual([])
  })

  it('names a field written over since, judged by the last write only', () => {
    const conflicts = conflictsOf(record, () => ({ 'system.hp.value': 4, 'system.sapped': true }))
    expect(conflicts.map(c => c.key)).toEqual([`${A}|system.hp.value`])
  })

  it('finds nothing for a document that is gone', () => {
    expect(conflictsOf(record, () => null)).toEqual([])
  })

  it('skips every op on a conflicting path when undoing', () => {
    const skip = new Set(conflictsOf(record, () => ({ 'system.hp.value': 4, 'system.sapped': true })).map(c => c.key))
    expect(inverseOf(record, skip)).toEqual([
      { type: 'delete', uuid: I },
      { type: 'update', uuid: A, patch: { 'system.sapped': false }, drop: [] }
    ])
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
