import { expect, test } from 'vitest'
import { REFUSALS, refusalKey, requestOf } from '../../scripts/chargen/request.mjs'

test('a player request is rebuilt from the known fields alone', () => {
  expect(requestOf({ kind: 'rolled', name: ' Marigold ', honorific: 'Duchess', pronouns: 'she/her', gift: 7, tab: 'x', owner: 'someone', ownership: { default: 3 } }))
    .toEqual({ kind: 'rolled', name: 'Marigold', honorific: 'Duchess', pronouns: 'she/her', gift: 7 })
  expect(requestOf({ kind: 'blank' }).kind).toBe('blank')
  // Anything else is a rolled Princess.
  expect(requestOf({ kind: 'npc' }).kind).toBe('rolled')
  expect(requestOf().kind).toBe('rolled')
})

test('strings are cut short, and what is not a string is left out', () => {
  const r = requestOf({ name: 'x'.repeat(200), honorific: 'y'.repeat(99), pronouns: 'z'.repeat(99) })
  expect([r.name.length, r.honorific.length, r.pronouns.length]).toEqual([80, 40, 40])
  expect(requestOf({ name: { toString: () => 'Toast' }, honorific: 5, pronouns: ['a'] })).toEqual({ kind: 'rolled', name: '', honorific: undefined, pronouns: '' })
})

test('a Gift is kept only as a whole number above 0', () => {
  expect(requestOf({ gift: 3 }).gift).toBe(3)
  for (const gift of [0, -2, 1.5, '4', NaN, Infinity, null, undefined, {}]) expect('gift' in requestOf({ gift })).toBe(false)
})

test('a refusal shows one of the known keys, never one the answer names', () => {
  expect(refusalKey('off')).toBe(REFUSALS.off)
  expect(refusalKey('notAllowed')).toBe(REFUSALS.notAllowed)
  // A player whose last Princess is still being made (create.mjs serveCreate; Foundry review #10).
  expect(refusalKey('busy')).toBe('PUMPKINCOACH.Chargen.Busy')
  expect(refusalKey('PUMPKINCOACH.Anything')).toBe(REFUSALS.failed)
  expect(refusalKey('toString')).toBe(REFUSALS.failed)
  expect(refusalKey(undefined)).toBe(REFUSALS.failed)
})
