// A token's name as nameplate lines (scripts/canvas/name-lines.mjs). Widths are counted in letters here.
import { expect, test } from 'vitest'
import { nameLines, realmJoiner } from '../../scripts/canvas/name-lines.mjs'

const letters = text => text.length

test('the joiner is what the name form puts between a name and her realm', () => {
  expect(realmJoiner('{name} of {realm}')).toBe(' of ')
  expect(realmJoiner('{name}, {realm}')).toBe(', ')
  expect(realmJoiner('{realm}: {name}')).toBeNull()
  expect(realmJoiner('{name}{realm}')).toBeNull()
  expect(realmJoiner('{name} {realm}')).toBeNull()
  expect(realmJoiner(undefined)).toBeNull()
  // Its spaces as a name's are read: a non-breaking or doubled one is a plain space.
  expect(realmJoiner('{name}\u00a0de  {realm}')).toBe(' de ')
  expect(realmJoiner('{name}\u00a0{realm}')).toBeNull()
})

test("a form's joiner with odd spaces still finds a name written with them", () => {
  expect(nameLines('Princess Plum\u00a0de Saucepan Shelf', letters, 24, realmJoiner('{name}\u00a0de {realm}'))).toBe('Princess Plum de\nSaucepan Shelf')
})

test('a name that fits stays one line', () => {
  expect(nameLines('Princess Plum', letters, 20, ' of ')).toBe('Princess Plum')
  expect(nameLines('  Princess   Plum ', letters, 20, ' of ')).toBe('Princess Plum')
  expect(nameLines('', letters, 20, ' of ')).toBe('')
})

test('a name too wide breaks after the joiner: her title and name on top, her realm below', () => {
  // Filling the first line would have taken "Saucepan" up and left "Shelf" alone.
  expect(nameLines('Princess Plum of Saucepan Shelf', letters, 24, ' of ')).toBe('Princess Plum of\nSaucepan Shelf')
  // The first joiner: a realm with the word in it stays whole.
  expect(nameLines('Princess Plum of the Shelf of Spoons', letters, 24, ' of ')).toBe('Princess Plum of\nthe Shelf of Spoons')
  // No joiner given, or none in the name: the lines are only balanced.
  expect(nameLines('Princess Plum of Saucepan Shelf', letters, 24)).toBe('Princess Plum of\nSaucepan Shelf')
})

test('each part still too wide is broken evenly, with no last word alone', () => {
  // Filling would give "aaa bbb ccc ddd eee" over "fff".
  expect(nameLines('aaa bbb ccc ddd eee fff', letters, 20)).toBe('aaa bbb ccc\nddd eee fff')
  // A long head and a long realm: each balanced on its own.
  expect(nameLines('Princess Wilhelmina Marigold of the Rattling Colander', letters, 20, ' of '))
    .toBe('Princess Wilhelmina\nMarigold of\nthe Rattling\nColander')
  // Two breaks as narrow: the longer first line.
  expect(nameLines('aaaa bb cc dddd', letters, 12)).toBe('aaaa bb\ncc dddd')
})

test('a word wider than the width stays whole', () => {
  expect(nameLines('Featherstonehaughington', letters, 10)).toBe('Featherstonehaughington')
  expect(nameLines('Lady Featherstonehaughington', letters, 10)).toBe('Lady\nFeatherstonehaughington')
  // A joiner at the very start or end is no break.
  expect(nameLines('of Saucepan Shelf Spoons', letters, 12, ' of ')).toBe('of Saucepan\nShelf Spoons')
})
