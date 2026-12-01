// The picker's entries, over invented rows.
import { expect, test } from 'vitest'
import { RANDOM, matches, parseChoice, pickEntries } from '../../scripts/sheet/pick-list.mjs'

const rows = [
  { name: 'Alba or Bran', description: '', range: [1, 1] },
  { name: 'Tin cup', description: 'Dented, holds water.', range: [2, 3] },
  { name: 'Lucky pebble', description: '', range: [4, 4] }
]

test('the dice come first, then each row, an "X or Y" row as two offers', () => {
  const entries = pickEntries(rows)
  expect(entries[0]).toEqual({ id: RANDOM, random: true })
  expect(entries.slice(1)).toEqual([
    { id: '1:0', n: 1, offer: 0, label: 'Alba', hint: '' },
    { id: '1:1', n: 1, offer: 1, label: 'Bran', hint: '' },
    { id: '2', n: 2, label: 'Tin cup', hint: 'Dented, holds water.' },
    { id: '4', n: 4, label: 'Lucky pebble', hint: '' }
  ])
  expect(pickEntries(null)).toEqual([{ id: RANDOM, random: true }])
})

test('an entry\'s id reads back as the field\'s roll options', () => {
  expect(parseChoice('2')).toEqual({ value: 2 })
  expect(parseChoice('1:1')).toEqual({ value: 1, offer: 1 })
  expect(parseChoice(RANDOM)).toBeNull()
  expect(parseChoice('')).toBeNull()
  expect(parseChoice(null)).toBeNull()
})

test('the filter keeps the dice and the rows whose text has the words', () => {
  const [dice, alba, , cup] = pickEntries(rows)
  expect(matches(dice, 'zzz')).toBe(true)
  expect(matches(alba, 'ALB')).toBe(true)
  expect(matches(alba, 'cup')).toBe(false)
  expect(matches(cup, 'water')).toBe(true)
  expect(matches(cup, '  ')).toBe(true)
})
