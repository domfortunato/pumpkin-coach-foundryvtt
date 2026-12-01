import { readdirSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { GALLERY, galleryPool, galleryPortraits, galleryToken } from '../../scripts/portraits/gallery.mjs'
import { clientPathPrefix, folderLabel, foldersOf, pickFrom, poolFor } from '../../scripts/portraits/paths.mjs'

const enc = s => encodeURI(s)

test('the folder prefix is encoded once, with its trailing slash', () => {
  expect(clientPathPrefix('', enc)).toBe('')
  expect(clientPathPrefix('my portraits/', enc)).toBe('my%20portraits/')
  expect(clientPathPrefix('my%20portraits', enc)).toBe('my%20portraits/')
})

test('the scanned paths split into loose pictures and subfolders, by label', () => {
  const root = 'kitchen faces'
  const paths = [
    'kitchen%20faces/teapot.webp',
    'kitchen%20faces/spoons/ladle.png',
    'kitchen%20faces/spoons/whisk.png',
    'kitchen%20faces/cups/tall%20mugs/mug.webp',
    'elsewhere/kettle.webp'
  ]
  const { loose, folders } = foldersOf(paths, root, enc)
  expect(loose).toEqual(['kitchen%20faces/teapot.webp', 'elsewhere/kettle.webp'])
  expect(folders.map(f => f.key)).toEqual(['cups/tall%20mugs', 'spoons'])
  expect(folders[1].names).toEqual(['ladle.png', 'whisk.png'])
  expect(folderLabel('cups/tall%20mugs')).toBe('Cups / Tall Mugs')
})

test("the die rolls from the current picture's own subfolder, else the whole folder", () => {
  const all = ['p/a.png', 'p/b.png', 'p/s/c.png', 'p/s/d.png']
  expect(poolFor('p/s/c.png', all)).toEqual(['p/s/c.png', 'p/s/d.png'])
  expect(poolFor('p/a.png', all)).toEqual(['p/a.png', 'p/b.png'])
  expect(poolFor('icons/svg/mystery-man.svg', all)).toEqual(all)
})

test('a roll never gives the current picture back while there is another', () => {
  expect(pickFrom([], 'x')).toBe(null)
  expect(pickFrom(['x'], 'x')).toBe('x')
  expect(pickFrom(['x', 'y'], 'x', () => 0)).toBe('y')
  expect(pickFrom(['x', 'y', 'z'], 'y', () => 0.99)).toBe('z')
})

describe('the gallery that comes with the system', () => {
  const base = 'systems/kitchen'
  const dir = new URL('../../art/lydia-comer/', import.meta.url)
  const stems = sub => readdirSync(new URL(sub, dir)).filter(f => f.endsWith('.webp')).map(f => f.replace(/\.webp$/, '')).sort()

  test('its list is the folder, each portrait with its token', () => {
    expect(stems('portraits/')).toEqual([...GALLERY].sort())
    expect(stems('tokens/')).toEqual([...GALLERY].sort())
  })

  test('a gallery portrait brings its token; any other picture none', () => {
    const [first] = galleryPortraits(base)
    expect(galleryToken(first, base)).toBe(first.replace('/portraits/', '/tokens/'))
    expect(galleryToken('worlds/soup/ladle.webp', base)).toBeNull()
  })

  test('the die rolls the gallery from a gallery portrait or with no folder of the GM, else leaves it to the folder', () => {
    const all = galleryPortraits(base)
    expect(galleryPool(all[3], base, true)).toEqual(all)
    expect(galleryPool('worlds/soup/ladle.webp', base, false)).toEqual(all)
    expect(galleryPool('worlds/soup/ladle.webp', base, true)).toBeNull()
  })
})
