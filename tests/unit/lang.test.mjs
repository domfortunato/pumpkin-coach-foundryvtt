// Every language key the templates and scripts name is a string in lang/en.json: a key that names
// an object (or nothing) shows on the sheet as the key itself.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const root = new URL('../../', import.meta.url)
const dir = name => fileURLToPath(new URL(name, root))
const lang = JSON.parse(readFileSync(new URL('lang/en.json', root), 'utf8'))

const walk = (dir, ext) => readdirSync(dir).flatMap(name => {
  const path = join(dir, name)
  if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : walk(path, ext)
  return path.endsWith(ext) ? [path] : []
})
const lookup = key => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), lang)
const check = (keys, where) => {
  for (const key of keys) {
    const value = lookup(key)
    expect(typeof value, `${key} in ${where}`).toBe('string')
  }
}

// The combat tracker's part is core's template copied (scripts/combat/combat.mjs): its own words are core's
// keys, which core's language files hold, not this system's.
const CORE_COPY = /[\\/]sidebar[\\/]combat-tracker\.hbs$/
const CORE_KEY = /^(COMBAT|COMBATANT)\./

test('every key a template localizes is a string', () => {
  const files = walk(dir('templates'), '.hbs')
  expect(files.length).toBeGreaterThan(5)
  for (const file of files) {
    const html = readFileSync(file, 'utf8')
    const keys = [...html.matchAll(/localize\s+["']([A-Za-z0-9_.]+)["']/g)].map(m => m[1])
    check(CORE_COPY.test(file) ? keys.filter(k => !CORE_KEY.test(k)) : keys, file)
  }
})

test('every literal key a script names is a string', () => {
  const files = walk(dir('scripts'), '.mjs')
  expect(files.length).toBeGreaterThan(5)
  for (const file of files) {
    // A quoted key in full; template literals with ${} are composed at run time and not checked here,
    // and a labelPrefix names a group of keys on purpose.
    const lines = readFileSync(file, 'utf8').split('\n').filter(line => !/labelPrefix/.test(line))
    const text = lines.join('\n')
    // A plural string (i18n.mjs plural, roll-cards.mjs P) is an object of the language's forms, 'other' always among them.
    const plurals = new Set([...text.matchAll(/(?:plural|\bP)\(['"](PUMPKINCOACH\.[A-Za-z0-9_.]+)['"]/g)].map(m => m[1]))
    for (const key of plurals) expect(typeof lookup(key)?.other, `${key}.other in ${file}`).toBe('string')
    const keys = [...text.matchAll(/['"](PUMPKINCOACH\.[A-Za-z0-9_.]+)['"]/g)].map(m => m[1])
      .filter(k => !k.endsWith('.') && !plurals.has(k))
    check(keys, file)
  }
})

test("the Creation page's intro quotes its Done Creating button as the button reads", () => {
  const { ModeIntro, Leave } = lang.PUMPKINCOACH.Chargen
  expect(ModeIntro).toContain(`"${Leave}"`)
})
