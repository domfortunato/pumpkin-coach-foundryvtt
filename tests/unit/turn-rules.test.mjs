// turn-rules.mjs: whose line is ahead in a turn over a user's tabs (scripts/turn.mjs), and when a line is a
// closed tab's. What the server's order gives it is dev:review's to check, with two tabs.
import { expect, test } from 'vitest'
import { linesAhead, linesLeft } from '../../scripts/turn-rules.mjs'

const lines = { a: { key: 'cards', at: 10 }, b: { key: 'cards', at: 11 }, c: { key: 'heal:soup', at: 12 } }

test('the lines ahead are the others under the same key, never its own nor another turn\'s', () => {
  expect(linesAhead(lines, 'b', 'cards')).toEqual([{ id: 'a', at: 10 }])
  expect(linesAhead(lines, 'c', 'heal:soup')).toEqual([])
  expect(linesAhead(undefined, 'a', 'cards')).toEqual([])
})

test('a line taken away is waited for no more', () => {
  expect(linesLeft([{ id: 'a', at: 10, since: 0 }], { b: lines.b }, 100, 1000)).toEqual({ left: [], gone: [] })
})

test('a line that changed is a tab still there, however long it has stood', () => {
  const { left, gone } = linesLeft([{ id: 'a', at: 4, since: 0 }], lines, 5000, 1000)
  expect(gone).toEqual([])
  expect(left).toEqual([{ id: 'a', at: 10, since: 5000 }])
})

test('a line unchanged too long is a closed tab\'s, and one unchanged a while is still waited for', () => {
  expect(linesLeft([{ id: 'a', at: 10, since: 0 }], lines, 1000, 1000)).toEqual({ left: [], gone: ['a'] })
  expect(linesLeft([{ id: 'a', at: 10, since: 0 }], lines, 999, 1000)).toEqual({ left: [{ id: 'a', at: 10, since: 0 }], gone: [] })
})

test('a line that comes after, seen while waiting, is not waited for', () => {
  expect(linesLeft([{ id: 'a', at: 10, since: 0 }], { ...lines, d: { key: 'cards', at: 13 } }, 1, 1000).left.map(l => l.id)).toEqual(['a'])
})
