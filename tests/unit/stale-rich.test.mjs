// The Gift ability tables an older version built flat (rulebook/world-tables.mjs staleRich), over invented table data.
import { expect, test } from 'vitest'
import { RICH_FAMILIES, RICH_FORMAT, staleRich } from '../../scripts/rulebook/world-tables.mjs'

test('the rich families are the Gift abilities', () => {
  expect(RICH_FAMILIES).toEqual(['Innate Abilities', 'Special Abilities'])
  expect(RICH_FORMAT).toBe(1)
})

test('a built, unedited Gift ability table without the stamp is stale; stamped, edited, hand-made or another family is not', () => {
  const t = (name, fields) => ({ name, family: 'Special Abilities', built: true, status: 'replace', format: undefined, ...fields })
  const tables = [
    t('flat'),
    t('flat innate', { family: 'Innate Abilities' }),
    t('stamped', { format: RICH_FORMAT }),
    t('edited', { status: 'keep' }),
    t('by hand', { built: false }),
    t('mishaps', { family: 'Mishaps' }),
    t('no family', { family: null })
  ]
  expect(staleRich(tables).map(x => x.name)).toEqual(['flat', 'flat innate'])
  expect(staleRich(null)).toEqual([])
})
