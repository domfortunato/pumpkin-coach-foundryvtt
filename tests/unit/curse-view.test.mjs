import { expect, test } from 'vitest'
import { curseList, curseNames, tickedRows, withCurse } from '../../scripts/sheet/curse-view.mjs'

// Invented rows in the table's shape: a name, then what it does and how it ends.
const rows = [
  { name: 'SOGGY TOAST', description: 'Every slice goes limp. Cure by baking a fresh loaf.', range: [1, 1] },
  { name: 'LOST SPOON', description: 'Nothing can be stirred. Cure by finding a drawer.', range: [2, 2] },
  { name: 'BURNT KETTLE', description: 'Tea tastes of smoke.', range: [3, 3] }
]
const unnamed = n => `Curse ${n}`

test('one tick per row of the GM table, the name its label and the text its tip', () => {
  const list = curseList(rows, [2], unnamed)
  expect(list.map(c => c.row)).toEqual([1, 2, 3])
  expect(list[1]).toEqual({ row: 2, name: 'LOST SPOON', tip: 'Nothing can be stirred. Cure by finding a drawer.', checked: true })
  expect(list.filter(c => c.checked)).toHaveLength(1)
  expect(curseNames(list)).toEqual(['LOST SPOON'])
})

test('a ticked row the table no longer has stays, by its number, so it can be unticked', () => {
  const list = curseList(rows, [3, 7], unnamed)
  expect(list.at(-1)).toEqual({ row: 7, name: 'Curse 7', tip: '', checked: true })
  expect(curseNames(list)).toEqual(['BURNT KETTLE', 'Curse 7'])
})

test('unbuilt, only the ticked numbers show', () => {
  expect(curseList(null, [])).toEqual([])
  expect(curseList(null, new Set([4]), unnamed)).toEqual([{ row: 4, name: 'Curse 4', tip: '', checked: true }])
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
