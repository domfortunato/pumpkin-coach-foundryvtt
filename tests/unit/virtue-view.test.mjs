// What a Virtue is tested for, split from the GM's table row. Invented text, in the book's shape.
import { expect, test } from 'vitest'
import { splitVirtueText, virtueTexts } from '../../scripts/sheet/virtue-view.mjs'

test('the text before the examples is the tip; the examples are one sentence each', () => {
  expect(splitVirtueText('Steady hands at the stove. Keeping calm. E.g. Flipping a pancake. Carrying a full pot.'))
    .toEqual({ about: 'Steady hands at the stove. Keeping calm.', examples: ['Flipping a pancake.', 'Carrying a full pot.'] })
  expect(splitVirtueText('No examples at all.')).toEqual({ about: 'No examples at all.', examples: [] })
  expect(splitVirtueText('Tidy. eg Sweeping.')).toEqual({ about: 'Tidy.', examples: ['Sweeping.'] })
  expect(splitVirtueText('')).toEqual({ about: '', examples: [] })
})

test('rows 1-3 are the Virtues in the system order; an unbuilt table gives nothing', () => {
  const rows = [
    { name: 'Brave at the oven. E.g. Lighting it.', description: '', range: [1, 1] },
    { name: 'Light on the feet. E.g. Dodging the cat.', description: '', range: [2, 2] },
    { name: 'Knows the recipes. E.g. Reading one.', description: '', range: [3, 3] },
    { name: 'A fourth row no Virtue has.', description: '', range: [4, 4] }
  ]
  const out = virtueTexts(rows)
  expect(Object.keys(out)).toEqual(['resolve', 'grace', 'wits'])
  expect(out.grace).toEqual({ about: 'Light on the feet.', examples: ['Dodging the cat.'] })
  expect(virtueTexts(null)).toEqual({})
})
