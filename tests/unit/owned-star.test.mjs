// The star on a Princess a user plays, in the Actors sidebar (owned-star.mjs; the user's picks, 2026-12-10 and
// 2026-12-16): a player's own by name or as their character, and for the Game Master the players who play her.
// Invented names only.
import { expect, test } from 'vitest'
import { playerOwners, starFor } from '../../scripts/owned-star.mjs'

const OWNER = 3
const gm = { id: 'gm', name: 'Head Cook', isGM: true }
const ladle = { id: 'p1', name: 'Ladle', isGM: false }
const whisk = { id: 'p2', name: 'Whisk', isGM: false }
const users = [gm, ladle, whisk]

test('a player sees a star only on a Princess they are given Owner on by name', () => {
  expect(starFor({ default: 2, gm: 3, p1: 3 }, users, ladle, OWNER)).toEqual([])
  expect(starFor({ default: 2, gm: 3, p1: 3 }, users, whisk, OWNER)).toBeNull()
  // Observer or Limited by name is no star.
  expect(starFor({ default: 0, p2: 2 }, users, whisk, OWNER)).toBeNull()
})

test('the default level never counts, even at Owner', () => {
  expect(starFor({ default: 3, gm: 3 }, users, ladle, OWNER)).toBeNull()
  expect(starFor({ default: 3, gm: 3 }, users, gm, OWNER)).toBeNull()
})

test('the Game Master sees the players who own her, never a Game Master', () => {
  expect(starFor({ default: 2, gm: 3, p1: 3 }, users, gm, OWNER)).toEqual(['Ladle'])
  expect(starFor({ default: 0, gm: 3, p1: 3, p2: 3 }, users, gm, OWNER)).toEqual(['Ladle', 'Whisk'])
  // Only the GM's own Owner: no star.
  expect(starFor({ default: 2, gm: 3 }, users, gm, OWNER)).toBeNull()
  // An owner id with no user left (deleted) names no one.
  expect(starFor({ default: 0, gm: 3, gone: 3 }, users, gm, OWNER)).toBeNull()
})

test('no viewer, or no ownership, gives no star', () => {
  expect(starFor({ p1: 3 }, users, null, OWNER)).toBeNull()
  expect(starFor(undefined, users, ladle, OWNER)).toBeNull()
  expect(starFor(undefined, users, gm, OWNER)).toBeNull()
})

test("her sheet's title bar names her players in the users' order, never a Game Master; none names no one", () => {
  expect(playerOwners({ default: 2, gm: 3, p2: 3, p1: 3 }, users, OWNER)).toEqual(['Ladle', 'Whisk'])
  expect(playerOwners({ default: 3, gm: 3 }, users, OWNER)).toEqual([])
  expect(playerOwners({ p1: 2 }, users, OWNER)).toEqual([])
  expect(playerOwners(undefined, users, OWNER)).toEqual([])
})

test('a player assigned her as their character plays her too, without Owner on her by name', () => {
  const spoon = { id: 'p3', name: 'Spoon', isGM: false, character: 'her' }
  const all = [gm, ladle, whisk, spoon]
  expect(playerOwners({ default: 3, gm: 3 }, all, OWNER, 'her')).toEqual(['Spoon'])
  expect(playerOwners({ default: 0, p1: 3 }, all, OWNER, 'her')).toEqual(['Ladle', 'Spoon'])
  // Assigned another: not hers. Without her id, no assignment is looked at.
  expect(playerOwners({ default: 3 }, all, OWNER, 'other')).toEqual([])
  expect(playerOwners({ default: 3 }, all, OWNER)).toEqual([])
  // A Game Master assigned her is no player.
  expect(playerOwners({}, [{ ...gm, character: 'her' }], OWNER, 'her')).toEqual([])
  // A User's character is the actor itself, not its id.
  expect(playerOwners({}, [{ id: 'p4', name: 'Fork', isGM: false, character: { id: 'her' } }], OWNER, 'her')).toEqual(['Fork'])
  // Her star: the assigned player's own, and the Game Master's with the name.
  expect(starFor({ default: 2 }, all, spoon, OWNER, 'her')).toEqual([])
  expect(starFor({ default: 2 }, all, ladle, OWNER, 'her')).toBeNull()
  expect(starFor({ default: 2 }, all, gm, OWNER, 'her')).toEqual(['Spoon'])
})
