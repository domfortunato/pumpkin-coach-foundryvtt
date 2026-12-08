// The themes' names and core's colour scheme for each (sheet/theme.mjs): Goth, the one dark theme,
// last, its windows in the dark scheme, every other theme in the light one.
import { expect, test } from 'vitest'
import { THEMES } from '../../scripts/system-fields.mjs'
import { schemeOf, themedDialogClasses } from '../../scripts/sheet/theme.mjs'

test('Goth is the last of the five themes', () => {
  expect(THEMES).toEqual(['default', 'candy', 'dragon', 'market', 'goth'])
})

test('Goth wears the dark scheme, every other theme the light one, and an unknown theme reads as the first', () => {
  expect(schemeOf('goth')).toBe('theme-dark')
  for (const t of ['default', 'candy', 'dragon', 'market', '', 'nope', undefined]) expect(schemeOf(t)).toBe('theme-light')
  const goth = themedDialogClasses('goth', 'pc-extra')
  expect(goth).toEqual(expect.arrayContaining(['pc-themed', 'pc-theme-goth', 'theme-dark', 'pc-extra']))
  expect(goth).not.toContain('theme-light')
  expect(themedDialogClasses('nope')).toEqual(expect.arrayContaining(['pc-theme-default', 'theme-light']))
})
