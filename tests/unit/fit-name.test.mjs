import { describe, expect, test } from 'vitest'
import { NAME_MIN, fittedSize } from '../../scripts/sheet/fit-name.mjs'

describe('fittedSize', () => {
  test('a name that fits keeps the full size', () => {
    expect(fittedSize(90, 438, 40)).toBe(40)
  })

  test('a long name shrinks just enough, in half pixels', () => {
    const size = fittedSize(475, 438, 40)
    expect(size).toBe(36.5)
    expect((475 * size) / 40).toBeLessThanOrEqual(438)
  })

  test('a very long name stops at the smallest size', () => {
    expect(fittedSize(5000, 438, 40)).toBe(NAME_MIN)
  })

  test('nothing to measure keeps the full size', () => {
    expect(fittedSize(0, 438, 40)).toBe(40)
    expect(fittedSize(90, 0, 40)).toBe(40)
  })
})
