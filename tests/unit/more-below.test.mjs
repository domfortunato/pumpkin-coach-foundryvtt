// The "more below" cue's rule (sheet/more-below.mjs).
import { expect, test } from 'vitest'
import { MORE_GAP, hiddenHeight, moreBelow, scrollerOf } from '../../scripts/sheet/more-below.mjs'

test('more below while the page can scroll past the gap, not at the bottom nor with nothing to scroll', () => {
  expect(moreBelow({ scrollHeight: 900, clientHeight: 500, scrollTop: 0 })).toBe(true)
  expect(moreBelow({ scrollHeight: 900, clientHeight: 500, scrollTop: 400 })).toBe(false)
  expect(moreBelow({ scrollHeight: 900, clientHeight: 500, scrollTop: 400 - MORE_GAP })).toBe(false)
  expect(moreBelow({ scrollHeight: 500, clientHeight: 500, scrollTop: 0 })).toBe(false)
  expect(moreBelow(null)).toBe(false)
})

test('the height a box hides, whatever its scroll, rounded up and never below nothing', () => {
  expect(hiddenHeight({ scrollHeight: 900, clientHeight: 500 })).toBe(400)
  expect(hiddenHeight({ scrollHeight: 500.4, clientHeight: 500 })).toBe(1)
  expect(hiddenHeight({ scrollHeight: 400, clientHeight: 500 })).toBe(0)
  expect(hiddenHeight(null)).toBe(0)
})

test('the scroller is the match inside the page, else the page itself', () => {
  const inner = { id: 'inner' }
  const page = { querySelector: sel => (sel === '.box' ? inner : null) }
  expect(scrollerOf(page, '.box')).toBe(inner)
  expect(scrollerOf(page, '.none')).toBe(page)
  expect(scrollerOf(page)).toBe(page)
  expect(scrollerOf(null, '.box')).toBe(null)
})
