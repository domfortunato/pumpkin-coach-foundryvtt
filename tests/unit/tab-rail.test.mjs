import { describe, expect, it } from 'vitest'
import { DEFAULT_RAIL_SIDE, railHangsLeft } from '../../scripts/sheet/tab-rail.mjs'

// A 44px rail beside a 700px frame in a 1600px browser window.
const at = left => ({ left, right: left + 700 })

describe('railHangsLeft', () => {
  it('hangs on the left by default', () => {
    expect(DEFAULT_RAIL_SIDE).toBe('left')
    expect(railHangsLeft(at(400), 44, 1600)).toBe(true)
  })
  it('hangs on the side asked for when it fits', () => {
    expect(railHangsLeft(at(400), 44, 1600, 'left')).toBe(true)
    expect(railHangsLeft(at(400), 44, 1600, 'right')).toBe(false)
  })
  it('moves to the other side when the asked side has no room and the other has more', () => {
    expect(railHangsLeft(at(10), 44, 1600, 'left')).toBe(false)
    expect(railHangsLeft(at(890), 44, 1600, 'right')).toBe(true)
  })
  it('stays on the asked side when neither side has room but it has more', () => {
    expect(railHangsLeft(at(20), 44, 730, 'left')).toBe(true)
    expect(railHangsLeft(at(10), 44, 730, 'right')).toBe(false)
  })
})
