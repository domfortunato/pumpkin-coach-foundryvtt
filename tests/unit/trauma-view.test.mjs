// Each step of Trauma's tooltip from the GM's table: invented rows, never the book's.
import { expect, test } from 'vitest'
import { traumaTexts } from '../../scripts/sheet/trauma-view.mjs'

test("each step's text by its number, from the GM's built rows", () => {
  const rows = [
    { range: [1, 1], name: 'The kettle  whistles.', description: '' },
    { range: [2, 2], name: 'The kettle boils over.', description: 'Mop it up.' },
    { range: [3, 3], name: '', description: '' }
  ]
  expect(traumaTexts(rows)).toEqual({ 1: 'The kettle whistles.', 2: 'The kettle boils over. Mop it up.' })
})

test('unbuilt, there is no text, so each box keeps its own tip', () => {
  expect(traumaTexts([])).toEqual({})
  expect(traumaTexts(undefined)).toEqual({})
})
