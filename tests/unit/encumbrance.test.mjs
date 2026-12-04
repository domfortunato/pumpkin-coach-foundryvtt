// Encumbrance: her load, her load against her RESOLVE, and what a change does to her Weary. Invented things.
import { describe, expect, test } from 'vitest'
import { heavier, loadOf, loadState, newlyOverloaded, wearyChange } from '../../scripts/encumbrance.mjs'

describe('her load', () => {
  test('things and spells count their weight times their quantity; features count nothing', () => {
    const items = [
      { type: 'item', system: { quantity: 3, weight: 1 } }, // three teaspoons
      { type: 'item', system: { quantity: 1, weight: 2 } }, // a cast-iron pan
      { type: 'spell', system: { weight: 1 } }, // a recipe card: a spell has no quantity, so it is one
      { type: 'feature', system: { quantity: 4, weight: 5 } },
      { type: 'item', system: { quantity: 10, weight: 0 } } // coins
    ]
    expect(loadOf(items)).toBe(6)
    expect(loadOf([])).toBe(0)
    expect(loadOf(undefined)).toBe(0)
  })
})

describe('her load against her RESOLVE', () => {
  test('at her RESOLVE she is not over; past it amber, past double red', () => {
    expect(loadState(4, 4)).toEqual({ load: 4, limit: 4, max: 8, over: false, overloaded: false, tone: '' })
    expect(loadState(5, 4)).toMatchObject({ over: true, overloaded: false, tone: 'warn' })
    expect(loadState(8, 4)).toMatchObject({ over: true, overloaded: false, tone: 'warn' })
    expect(loadState(9, 4)).toMatchObject({ over: true, overloaded: true, tone: 'alert' })
  })

  test('a RESOLVE of 0, blank or a fraction', () => {
    expect(loadState(0, 0)).toMatchObject({ limit: 0, max: 0, over: false })
    expect(loadState(1, 0)).toMatchObject({ over: true, overloaded: true })
    expect(loadState(1, '')).toMatchObject({ limit: 0, overloaded: true })
    expect(loadState(3, 3.9)).toMatchObject({ limit: 3, max: 6, over: false })
    expect(loadState(1, -2)).toMatchObject({ limit: 0 })
  })

  test('a warning only when the change left her overloaded, or more so', () => {
    const at = (load, resolve) => loadState(load, resolve)
    expect(newlyOverloaded(at(8, 4), at(9, 4))).toBe(true)
    expect(newlyOverloaded(at(10, 4), at(9, 4))).toBe(false)
    expect(newlyOverloaded(at(9, 5), at(9, 4))).toBe(true)
    expect(newlyOverloaded(null, at(9, 4))).toBe(true)
    expect(newlyOverloaded(at(5, 4), at(6, 4))).toBe(false)
  })
})

describe('her Weary', () => {
  test('over and not Weary: Weary, marked as the load\'s', () => {
    expect(wearyChange({ over: true, weary: false, fromLoad: false })).toEqual({ weary: true, fromLoad: true })
    expect(wearyChange({ over: true, weary: false, fromLoad: true })).toEqual({ weary: true, fromLoad: true })
  })

  test('back within it, Weary by the load: unticked and unmarked', () => {
    expect(wearyChange({ over: false, weary: true, fromLoad: true })).toEqual({ weary: false, fromLoad: null })
  })

  test('a Weary of another cause stays, however light she gets', () => {
    expect(wearyChange({ over: false, weary: true, fromLoad: false })).toBeNull()
    expect(wearyChange({ over: true, weary: true, fromLoad: false })).toBeNull()
  })

  test('cleared by hand, by Rest or by Picnic: only the mark goes', () => {
    expect(wearyChange({ over: false, weary: false, fromLoad: true })).toEqual({ fromLoad: null })
  })

  test('a Weary cleared while she is over stays cleared through a change that adds no weight', () => {
    expect(wearyChange({ over: true, weary: false, fromLoad: false, heavier: false })).toBeNull()
    expect(wearyChange({ over: true, weary: false, fromLoad: true, heavier: false })).toEqual({ fromLoad: null })
    expect(wearyChange({ over: true, weary: false, fromLoad: false, heavier: true })).toEqual({ weary: true, fromLoad: true })
    expect(wearyChange({ over: false, weary: true, fromLoad: true, heavier: false })).toEqual({ weary: false, fromLoad: null })
  })

  test('heavier: her load up or her limit down; a Princess just made counts', () => {
    expect(heavier(null, { load: 3, limit: 2 })).toBe(true)
    expect(heavier({ load: 3, limit: 2 }, { load: 4, limit: 2 })).toBe(true)
    expect(heavier({ load: 3, limit: 3 }, { load: 3, limit: 2 })).toBe(true)
    expect(heavier({ load: 3, limit: 2 }, { load: 3, limit: 2 })).toBe(false)
    expect(heavier({ load: 4, limit: 2 }, { load: 3, limit: 2 })).toBe(false)
    expect(heavier({ load: 3, limit: 2 }, { load: 3, limit: 4 })).toBe(false)
  })

  test('nothing to do', () => {
    expect(wearyChange({ over: false, weary: false, fromLoad: false })).toBeNull()
    expect(wearyChange({ over: true, weary: true, fromLoad: true })).toBeNull()
  })
})
