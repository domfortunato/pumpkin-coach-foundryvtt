import { describe, expect, test } from 'vitest'
import { whisperable } from '../../scripts/whisper.mjs'
import { serial } from '../../scripts/serial.mjs'
import { pluralKey } from '../../scripts/i18n.mjs'

const gms = new Set(['gm1', 'gm2'])
const isGM = id => gms.has(id)

describe('whisperable', () => {
  test('a user who may whisper keeps every recipient, and is one', () => {
    expect(whisperable(['gm1', 'p2', 'p3'], { selfId: 'p1', isGM, mayWhisper: true })).toEqual(['p1', 'gm1', 'p2', 'p3'])
  })

  test('a user who may not whispers to the GMs and to themselves only', () => {
    expect(whisperable(['gm1', 'p2', 'gm2', 'p1'], { selfId: 'p1', isGM, mayWhisper: false })).toEqual(['p1', 'gm1', 'gm2'])
  })

  test('never an empty list, which would make the card public', () => {
    expect(whisperable(['p2'], { selfId: 'p1', isGM, mayWhisper: false })).toEqual(['p1'])
    expect(whisperable([], { selfId: 'p1', isGM, mayWhisper: true })).toEqual(['p1'])
  })
})

describe('serial', () => {
  test('jobs under one key run one at a time, in order', async () => {
    const log = []
    const job = (name, ms) => async () => {
      log.push(`${name} start`)
      await new Promise(resolve => setTimeout(resolve, ms))
      log.push(`${name} end`)
      return name
    }
    const results = await Promise.all([serial('a', job('one', 20)), serial('a', job('two', 1))])
    expect(results).toEqual(['one', 'two'])
    expect(log).toEqual(['one start', 'one end', 'two start', 'two end'])
  })

  test('a failed job rejects its own caller and does not stop the next', async () => {
    const first = serial('b', async () => { throw new Error('nope') })
    const second = serial('b', async () => 'fine')
    await expect(first).rejects.toThrow('nope')
    await expect(second).resolves.toBe('fine')
  })

  test('other keys do not wait', async () => {
    const log = []
    const slow = serial('c', () => new Promise(resolve => setTimeout(() => { log.push('c'); resolve() }, 20)))
    await serial('d', async () => { log.push('d') })
    await slow
    expect(log).toEqual(['d', 'c'])
  })
})

describe('pluralKey', () => {
  const has = keys => k => keys.includes(k)
  test("the language's own category when the string has it", () => {
    expect(pluralKey('X', 'few', has(['X.one', 'X.few', 'X.other']))).toBe('X.few')
  })
  test("else 'other', never 'one' for a many", () => {
    expect(pluralKey('X', 'many', has(['X.one', 'X.other']))).toBe('X.other')
  })
})
