// The Heart Points tip, over invented text in the book's shape (a block ending with a page number).
import { expect, test } from 'vitest'
import { HP_TABLE, hpTip } from '../../scripts/sheet/hp-view.mjs'

test('the block is one line, without the page number it ends with', () => {
  expect(hpTip([{ name: 'Kettle Points (KP)', description: 'How much tea is left.\n  A kettle refills at teatime.   31' }])).toBe('Kettle Points (KP) How much tea is left. A kettle refills at teatime.')
})

test('unbuilt, there is no tip', () => {
  expect(hpTip([])).toBe('')
  expect(hpTip(undefined)).toBe('')
  expect(HP_TABLE).toBe('Heart Points')
})
