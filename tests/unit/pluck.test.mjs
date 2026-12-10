// Pluck Points (sheet/pluck.mjs; the user's ask, 2026-12-10): 0 to 5, a ceiling while locked.
import { expect, test } from 'vitest'
import { MAX_PLUCK, pluckOf, pluckOn, pluckOpen, pluckPlan, pluckSteps } from '../../scripts/sheet/pluck.mjs'

test('her Pluck and her ceiling are each held to 0 to 5, nothing stored reading as 0', () => {
  expect(MAX_PLUCK).toBe(5)
  expect(pluckOf({})).toEqual({ value: 0, max: 0 })
  expect(pluckOf({ pluck: { value: 3, max: 4 } })).toEqual({ value: 3, max: 4 })
  expect(pluckOf({ pluck: { value: 9, max: -2 } })).toEqual({ value: 5, max: 0 })
  expect(pluckOf({ pluck: { value: '2.6', max: null } })).toEqual({ value: 3, max: 0 })
})

test('unlocked, what is set is her Pluck and her ceiling alike, held to 0 to 5', () => {
  const stored = { value: 2, max: 2 }
  expect(pluckPlan({ stored, sent: { value: 3 }, open: true })).toEqual({ value: 3, max: 3 })
  expect(pluckPlan({ stored, sent: { value: 1 }, open: true })).toEqual({ value: 1, max: 1 })
  expect(pluckPlan({ stored, sent: { value: 8 }, open: true })).toEqual({ value: 5, max: 5 })
  expect(pluckPlan({ stored, sent: { value: -1 }, open: true })).toEqual({ value: 0, max: 0 })
  // A ceiling sent alone follows her Pluck, not the number sent.
  expect(pluckPlan({ stored: { value: 2, max: 4 }, sent: { max: 5 }, open: true })).toEqual({ value: 2, max: 2 })
})

test('locked, only her Pluck moves, from 0 up to her ceiling; a ceiling sent is dropped', () => {
  const stored = { value: 1, max: 3 }
  expect(pluckPlan({ stored, sent: { value: 2 }, open: false })).toEqual({ value: 2, max: 3 })
  expect(pluckPlan({ stored, sent: { value: 3 }, open: false })).toEqual({ value: 3, max: 3 })
  // Above the ceiling: held at it. The GM is held too (the user's pick): the rule has no exception for anyone.
  expect(pluckPlan({ stored, sent: { value: 5 }, open: false })).toEqual({ value: 3, max: 3 })
  expect(pluckPlan({ stored, sent: { value: -4 }, open: false })).toEqual({ value: 0, max: 3 })
  expect(pluckPlan({ stored, sent: { value: 2, max: 5 }, open: false })).toEqual({ value: 2, max: 3 })
  expect(pluckPlan({ stored, sent: { max: 5 }, open: false })).toEqual({ value: 1, max: 3 })
  // At a ceiling of 0, nothing moves her.
  expect(pluckPlan({ stored: { value: 0, max: 0 }, sent: { value: 1 }, open: false })).toEqual({ value: 0, max: 0 })
})

test("the GM's unlock writes both numbers as sent, held to 0 to 5, whatever the lock", () => {
  expect(pluckPlan({ stored: { value: 3, max: 4 }, sent: { value: 0, max: 0 }, open: false, reset: true })).toEqual({ value: 0, max: 0 })
  expect(pluckPlan({ stored: { value: 3, max: 4 }, sent: { value: 0, max: 0 }, open: true, reset: true })).toEqual({ value: 0, max: 0 })
  expect(pluckPlan({ stored: { value: 3, max: 4 }, sent: { max: 9 }, open: false, reset: true })).toEqual({ value: 3, max: 5 })
})

test('a change that touches neither number plans nothing', () => {
  expect(pluckPlan({ stored: { value: 1, max: 2 }, sent: {}, open: true })).toBeNull()
  expect(pluckPlan({ stored: { value: 1, max: 2 }, sent: undefined, open: false })).toBeNull()
})

test('the steps stop at 0, at 5, and at her ceiling while locked', () => {
  expect(pluckSteps({ value: 0, max: 0 }, true)).toEqual({ down: false, up: true })
  expect(pluckSteps({ value: 5, max: 5 }, true)).toEqual({ down: true, up: false })
  expect(pluckSteps({ value: 2, max: 3 }, false)).toEqual({ down: true, up: true })
  expect(pluckSteps({ value: 3, max: 3 }, false)).toEqual({ down: true, up: false })
  expect(pluckSteps({ value: 0, max: 0 }, false)).toEqual({ down: false, up: false })
})

test('without Foundry, the world plays without Pluck Points and nothing is unlocked', () => {
  expect(pluckOn()).toBe(false)
  expect(pluckOpen()).toBe(false)
})
