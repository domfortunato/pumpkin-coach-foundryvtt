import { expect, test } from 'vitest'
import { curseEffect, curseList, curseNames, sentences, tickedRows, withCurse } from '../../scripts/sheet/curse-view.mjs'

// Invented rows in the table's shape: a name, then what it does and how it ends.
const rows = [
  { name: 'SOGGY TOAST', description: 'Every slice goes limp. Cure by baking a fresh loaf.', range: [1, 1] },
  { name: 'LOST SPOON', description: 'Nothing can be stirred. Cure by finding a drawer.', range: [2, 2] },
  { name: 'BURNT KETTLE', description: 'Tea tastes of smoke.', range: [3, 3] }
]
const unnamed = n => `Curse ${n}`

test('one tick per row of the GM table, the name its label, its whole text and what it does', () => {
  const list = curseList(rows, [2], unnamed)
  expect(list.map(c => c.row)).toEqual([1, 2, 3])
  expect(list[1]).toEqual({ row: 2, name: 'LOST SPOON', text: 'Nothing can be stirred. Cure by finding a drawer.', tip: 'Nothing can be stirred.', checked: true })
  expect(list.filter(c => c.checked)).toHaveLength(1)
  expect(curseNames(list)).toEqual(['LOST SPOON'])
})

test('a ticked row the table no longer has stays, by its number, so it can be unticked', () => {
  const list = curseList(rows, [3, 7], unnamed)
  expect(list.at(-1)).toEqual({ row: 7, name: 'Curse 7', text: '', tip: '', checked: true })
  expect(curseNames(list)).toEqual(['BURNT KETTLE', 'Curse 7'])
})

test('unbuilt, only the ticked numbers show', () => {
  expect(curseList(null, [])).toEqual([])
  expect(curseList(null, new Set([4]), unnamed)).toEqual([{ row: 4, name: 'Curse 4', text: '', tip: '', checked: true }])
})

test('the ticks run in row order, whatever order the table keeps its results in', () => {
  expect(curseList([rows[2], rows[0], rows[1]], [9], unnamed).map(c => c.row)).toEqual([1, 2, 3, 9])
})

test('a row repeated or without a number is shown once or not at all', () => {
  const list = curseList([...rows, { name: 'AGAIN', range: [1, 1] }, { name: 'NONE' }], [], unnamed)
  expect(list.map(c => c.name)).toEqual(['SOGGY TOAST', 'LOST SPOON', 'BURNT KETTLE'])
})

test('ticking and unticking keep a sorted set of whole numbers', () => {
  expect(withCurse([3, 1], 2, true)).toEqual([1, 2, 3])
  expect(withCurse([1, 2], 2, true)).toEqual([1, 2])
  expect(withCurse([1, 2], 1, false)).toEqual([2])
  expect(tickedRows(['2', 0, -1, 1.5, 2, null])).toEqual([2])
  expect(tickedRows(undefined)).toEqual([])
})

// An invented row with a mood, two harms and an ending, as the book's rows mix them.
const pantry = 'The pantry sulks. Jars will not open; lids stick fast. Bread goes stale— by noon. After a week the mood lifts. Cure by dusting every shelf.'

test('a row splits into sentences at a stop before a capital, never at a dash or a semicolon', () => {
  expect(sentences(pantry)).toEqual(['The pantry sulks.', 'Jars will not open; lids stick fast.', 'Bread goes stale— by noon.', 'After a week the mood lifts.', 'Cure by dusting every shelf.'])
  expect(sentences('')).toEqual([])
  expect(sentences(undefined)).toEqual([])
})

test("the catalogue's reading picks what the curse does while the row is as the book has it", () => {
  expect(curseEffect(pantry, { of: 5, keep: [2, 3] })).toBe('Jars will not open; lids stick fast. Bread goes stale— by noon.')
  expect(curseEffect('Ovens go cold.', { of: 1, keep: [1] })).toBe('Ovens go cold.')
})

test('a row edited away from the reading keeps every sentence but the cure', () => {
  expect(curseEffect(pantry, { of: 4, keep: [2] })).toBe('The pantry sulks. Jars will not open; lids stick fast. Bread goes stale— by noon. After a week the mood lifts.')
  expect(curseEffect(pantry)).toBe(curseEffect(pantry, { of: 9, keep: [1] }))
  expect(curseEffect('')).toBe('')
})

test('the tip follows the effects given by row number', () => {
  const list = curseList([{ name: 'PANTRY', description: pantry, range: [5, 5] }], [], unnamed, { 5: { of: 5, keep: [3] } })
  expect(list[0]).toMatchObject({ text: pantry, tip: 'Bread goes stale— by noon.' })
})
