import { readdirSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { GALLERY, diePool, galleryPortraits, galleryToken } from '../../scripts/portraits/gallery.mjs'
import { clientPathPrefix, folderLabel, foldersOf, heldPicture, isDefaultPicture, pickFrom, pictureName, poolFor, stripScroll, withCurrent } from '../../scripts/portraits/paths.mjs'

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

test("a picture's name is its file name, decoded when it can be, without its extension", () => {
  expect(pictureName('kitchen%20faces/tea%20pot.webp')).toBe('tea pot')
  expect(pictureName('kitchen/spoons/ladle.big.png')).toBe('ladle.big')
  expect(pictureName('kitchen/whisk')).toBe('whisk')
  expect(pictureName('kitchen/spoons/')).toBe('')
  // A stray "%" keeps the raw name rather than throwing, as folderLabel does.
  expect(pictureName('cups/100%.png')).toBe('100%')
  expect(pictureName('cups/50%off%20mugs.webp')).toBe('50%off%20mugs')
  expect(pictureName(null)).toBe('')
  expect(pictureName(undefined)).toBe('')
  expect(pictureName('')).toBe('')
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

test('in One-Shot Character Mode a roll skips portraits another party Princess has while any is left, then takes any', () => {
  const held = new Map([['y', 'Nell'], ['z', '']])
  expect(pickFrom(['x', 'y', 'z', 'w'], 'x', () => 0, held)).toBe('w')
  expect(pickFrom(['x', 'y', 'z', 'w'], 'x', () => 0.99, held)).toBe('w')
  expect(pickFrom(['y', 'z'], null, () => 0.99, held)).toBe('z')
  expect(pickFrom(['x', 'y'], 'x', () => 0, held)).toBe('y')
  expect(pickFrom(['x', 'y', 'w'], null, () => 0, new Set(['x']))).toBe('y')
  expect(pickFrom(['x', 'y'], null, () => 0, new Map())).toBe('x')
})

test('who has a picture, however its address is typed', () => {
  const held = new Map([['systems/kitchen/p/kettle.webp', 'Nell'], ['/q/ladle.webp', '']])
  expect(heldPicture(held, 'systems/kitchen/p/kettle.webp')).toBe('Nell')
  expect(heldPicture(held, ' /systems/kitchen/p/kettle.webp ')).toBe('Nell')
  expect(heldPicture(held, 'https://table.example/systems/kitchen/p/kettle.webp', 'https://table.example')).toBe('Nell')
  expect(heldPicture(held, 'https://elsewhere.example/systems/kitchen/p/kettle.webp', 'https://table.example')).toBe(null)
  expect(heldPicture(held, 'q/ladle.webp')).toBe('')
  expect(heldPicture(held, 'systems/kitchen/p/spoon.webp')).toBe(null)
  expect(heldPicture(null, 'systems/kitchen/p/kettle.webp')).toBe(null)
  expect(heldPicture(held, '')).toBe(null)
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

  test("the die rolls a GM's picture's own subfolder, and the gallery from anything else: a Princess made at random too", () => {
    const all = galleryPortraits(base)
    const own = ['kitchen/spoons/ladle.webp', 'kitchen/spoons/whisk.webp', 'kitchen/pots/kettle.webp']
    expect(diePool('kitchen/spoons/ladle.webp', base, own)).toEqual(['kitchen/spoons/ladle.webp', 'kitchen/spoons/whisk.webp'])
    // Made at random (no picture yet), the default picture, a gallery portrait, an icon or an address: the
    // gallery, even with pictures in the GM's folder.
    for (const current of [null, 'icons/svg/mystery-man.svg', all[3], 'systems/pumpkin-coach/art/game-icons/food/pear.svg', 'https://example.com/spoon.png']) {
      expect(diePool(current, base, own)).toEqual(all)
    }
    expect(diePool(null, base, [])).toEqual(all)
    expect(diePool('kitchen/pots/kettle.webp', base, undefined)).toEqual(all)
  })

  test('a Princess made at random skips the pictures the party has while any other is left', () => {
    const all = galleryPortraits(base)
    const taken = new Set(all.slice(1))
    expect(pickFrom(diePool(null, base, ['kitchen/spoons/ladle.webp']), null, () => 0.99, taken)).toBe(all[0])
  })
})

describe("the Creation page's strip", () => {
  const strip = [{ src: 'a.webp', label: 'a', selected: false }, { src: 'b.webp', label: 'b', selected: true }]
  test('her picture goes first, selected, when it is none of the strip\'s and no default icon', () => {
    expect(withCurrent(strip, 'kitchen/spoons/ladle.png', 'ladle').map(c => [c.src, c.selected])).toEqual([['kitchen/spoons/ladle.png', true], ['a.webp', false], ['b.webp', true]])
    expect(withCurrent(strip, 'b.webp', 'b')).toBe(strip)
    expect(withCurrent(strip, 'icons/svg/mystery-man.svg', 'x')).toBe(strip)
    expect(withCurrent(strip, '', 'x')).toBe(strip)
    expect(isDefaultPicture(null)).toBe(true)
  })
  test('the strip scrolls as little as it can to show the picked one whole', () => {
    expect(stripScroll({ scrollLeft: 0, width: 300 }, { left: 140, size: 64 })).toBe(0)
    expect(stripScroll({ scrollLeft: 0, width: 300 }, { left: 700, size: 64 })).toBe(464)
    expect(stripScroll({ scrollLeft: 500, width: 300 }, { left: 140, size: 64 })).toBe(140)
  })
})
