// Whether a built character already holds what a Build would write (world-actors.mjs sameCharacter;
// Foundry review #9): her notes and her things' descriptions read as the server stores them, and her
// play (asBuilt; the user's ruling, 2026-12-08) no change.
import { expect, test } from 'vitest'
import { asBuilt, carriesPlay, sameCharacter } from '../../scripts/rulebook/world-actors.mjs'

const stored = {
  name: 'Mug',
  type: 'npc',
  img: 'x.svg',
  system: { hp: { value: 1, max: 1 }, notes: '<p><strong>Attack:</strong> Slosh</p><p>Hums "tea time" when full.</p>' },
  items: [{ name: 'Slosh', type: 'item', system: { description: '<p>Spills "hot" tea.</p>' } }]
}
const fresh = {
  ...stored,
  system: { ...stored.system, notes: '<p><strong>Attack:</strong> Slosh</p><p>Hums &quot;tea time&quot; when full.</p>' },
  items: [{ ...stored.items[0], system: { description: '<p>Spills &quot;hot&quot; tea.</p>' } }]
}

test('a quote built as an entity, stored as the character, is no change', () => {
  expect(sameCharacter(stored, fresh)).toBe(true)
})

test('a change in her notes or a thing of hers still shows', () => {
  expect(sameCharacter(stored, { ...fresh, system: { ...fresh.system, notes: '<p>Hums &quot;coffee&quot;.</p>' } })).toBe(false)
  expect(sameCharacter(stored, { ...fresh, items: [{ ...fresh.items[0], system: { description: '<p>Spills &quot;cold&quot; tea.</p>' } }] })).toBe(false)
  expect(sameCharacter(stored, { ...fresh, items: [] })).toBe(false)
})

// The model's initial for the play fields, as digest.mjs systemDefaults gives it.
const initial = () => ({ ailments: { weary: false }, trauma: { scar: false }, curses: [], giftDice: { gift1: false, gift2: false }, extraDice: { gift: false }, sapped: false })
const played = {
  ...stored,
  system: {
    ...stored.system,
    hp: { value: 4, max: 9 },
    ailments: { weary: true },
    trauma: { scar: true },
    curses: [3],
    giftDice: { gift1: false, gift2: true },
    extraDice: { gift: true },
    sapped: true,
    giftDiceGiven: 2
  }
}

test('as a Build leaves her: Heart Points at their most, her play at the initial, the rest as it is', () => {
  const built = asBuilt(played, initial)
  expect(built.system).toEqual({
    ...stored.system,
    hp: { value: 9, max: 9 },
    ailments: { weary: false },
    trauma: { scar: false },
    curses: [],
    giftDice: { gift1: false, gift2: false },
    extraDice: { gift: false },
    sapped: false,
    giftDiceGiven: 2
  })
  // Pure: what was played is left as it was.
  expect(played.system.giftDice.gift2).toBe(true)
  // No initial known: the play fields are left out, on both sides alike.
  expect(asBuilt(played).system).toEqual({ ...stored.system, hp: { value: 9, max: 9 }, giftDiceGiven: 2 })
})

test('her play is no change, but what the book gives her is', () => {
  const book = { ...stored, system: { ...stored.system, hp: { value: 9, max: 9 }, giftDiceGiven: 2 } }
  expect(sameCharacter(played, book, initial)).toBe(true)
  expect(sameCharacter(played, { ...book, system: { ...book.system, hp: { value: 10, max: 10 } } }, initial)).toBe(false)
  expect(sameCharacter(played, { ...book, system: { ...book.system, giftDiceGiven: 3 } }, initial)).toBe(false)
})

// A character the rows no longer make is deleted only while she carries no play (world-actors.mjs
// carriesPlay; Foundry review #10): her seal reads her play aside, so a sealed one may have been played.
test('a character carries play while any of it is off what a Build leaves', () => {
  const unplayed = asBuilt(played, initial)
  expect(carriesPlay(unplayed, initial)).toBe(false)
  expect(carriesPlay(played, initial)).toBe(true)
  // Each piece of play on its own counts, Heart Points lost too; what the book gives does not.
  expect(carriesPlay({ ...unplayed, system: { ...unplayed.system, hp: { value: 8, max: 9 } } }, initial)).toBe(true)
  expect(carriesPlay({ ...unplayed, system: { ...unplayed.system, curses: [3] } }, initial)).toBe(true)
  expect(carriesPlay({ ...unplayed, system: { ...unplayed.system, giftDice: { gift1: true, gift2: false } } }, initial)).toBe(true)
  expect(carriesPlay({ ...unplayed, system: { ...unplayed.system, sapped: true } }, initial)).toBe(true)
  expect(carriesPlay({ ...unplayed, system: { ...unplayed.system, giftDiceGiven: 3, notes: '<p>Steeped.</p>' } }, initial)).toBe(false)
})
