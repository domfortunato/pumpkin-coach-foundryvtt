// The "more below" cue's rule (sheet/more-below.mjs).
import { expect, test } from 'vitest'
import { MORE_GAP, moreBelow } from '../../scripts/sheet/more-below.mjs'

test('more below while the page can scroll past the gap, not at the bottom nor with nothing to scroll', () => {
  expect(moreBelow({ scrollHeight: 900, clientHeight: 500, scrollTop: 0 })).toBe(true)
  expect(moreBelow({ scrollHeight: 900, clientHeight: 500, scrollTop: 400 })).toBe(false)
  expect(moreBelow({ scrollHeight: 900, clientHeight: 500, scrollTop: 400 - MORE_GAP })).toBe(false)
  expect(moreBelow({ scrollHeight: 500, clientHeight: 500, scrollTop: 0 })).toBe(false)
  expect(moreBelow(null)).toBe(false)
})
