// The portrait picker's game-icons gallery (portraits/icons.mjs): the manifest and the folders hold the same icons,
// each restyled as the system's other icons, credited, and its category named in the language file.
import fs from 'node:fs'
import { expect, test } from 'vitest'

const dir = new URL('../../art/game-icons/', import.meta.url)
const { categories } = JSON.parse(fs.readFileSync(new URL('manifest.json', dir), 'utf8'))
const lang = JSON.parse(fs.readFileSync(new URL('../../lang/en.json', import.meta.url), 'utf8'))
const SHAPE = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="512" height="512" viewBox="0 0 512 512"><path fill="#332828" d="[^"<>]+"\/><\/svg>$/

test('the gallery holds 2011 icons in 39 categories, the manifest and the folders alike', () => {
  const folders = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()
  expect(categories.map(c => c.key)).toEqual(folders)
  for (const { key, names } of categories) {
    expect(names.length).toBeGreaterThan(0)
    expect(names).toEqual(fs.readdirSync(new URL(`${key}/`, dir)).filter(n => n.endsWith('.svg')).sort())
  }
  expect(categories.reduce((n, c) => n + c.names.length, 0)).toBe(2011)
  expect(categories.length).toBe(39)
})

test('every icon is the ink figure alone at 512 by 512: no ground, no script, no link', () => {
  for (const { key, names } of categories) {
    for (const name of names) expect(fs.readFileSync(new URL(`${key}/${name}`, dir), 'utf8'), `${key}/${name}`).toMatch(SHAPE)
  }
})

test('every icon is credited under its category, with its artist and its page on game-icons.net', () => {
  const credits = fs.readFileSync(new URL('CREDITS.md', dir), 'utf8')
  for (const { key, names } of categories) {
    const part = credits.split(`\n### ${key}\n`)[1]?.split('\n### ')[0] ?? ''
    for (const name of names) {
      expect(part, `${key}/${name}`).toMatch(new RegExp(`^\\| \`${name.replace(/[.]/g, '\\.')}\` \\| [^|]+ \\| <https://game-icons\\.net/1x1/[a-z0-9-]+/[a-z0-9-]+\\.html> \\|$`, 'm'))
    }
  }
})

test('every category has a name in the language file', () => {
  const names = lang.PUMPKINCOACH.Portrait.IconFolder
  for (const { key } of categories) expect(names[key], key).toMatch(/\S/)
  expect(Object.keys(names).sort()).toEqual(categories.map(c => c.key).sort())
})
