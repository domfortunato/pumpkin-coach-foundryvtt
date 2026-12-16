// Spending Pluck to take a d20 roll back (chat/pluck-rules.mjs; the user's house rule, 2026-12-15).
import { expect, test } from 'vitest'
import { D20_CARDS, linkedCards, ownHelps, pluckCard, pluckPayer, spentTo } from '../../scripts/chat/pluck-rules.mjs'

test('only a d20 test that holds its roll can be taken back', () => {
  for (const name of ['virtue-test', 'd20', 'attack', 'first-aid']) expect(pluckCard({ name, d20: true })).toBe(true)
  // First aid with a kit rolls nothing, and a pool's card renamed holds no d20.
  expect(pluckCard({ name: 'first-aid', d20: false })).toBe(false)
  expect(pluckCard({ name: 'd20' })).toBe(false)
  // Pools, the Heart and Gift Dice, a help's d4, an item's roll, spells, damage and table rolls are no d20 test.
  for (const name of ['pool', 'heart-dice', 'gift-dice', 'heart-help', 'item-roll', 'spell', 'damage', 'damage-taken', 'wounded', 'curse', 'rest']) {
    expect(pluckCard({ name, d20: true })).toBe(false)
  }
  expect(pluckCard({})).toBe(false)
  expect(D20_CARDS.has('defend')).toBe(false)
})

test('an initiative card is taken back only when it rolled and names its combatant', () => {
  expect(pluckCard({ name: 'initiative', d20: true, combatant: 'Scene.a.Combat.b.Combatant.c' })).toBe(true)
  // Posted before the card named its combatant: its number could not be cleared.
  expect(pluckCard({ name: 'initiative', d20: true })).toBe(false)
  // A curse that settled it rolled nothing.
  expect(pluckCard({ name: 'initiative', d20: false, combatant: 'Scene.a.Combat.b.Combatant.c' })).toBe(false)
})

test('the assigned Princess pays, else the only one owned, else the player picks', () => {
  expect(pluckPayer({ assigned: 'b', owned: ['a', 'b'] })).toEqual({ id: 'b', pick: [] })
  expect(pluckPayer({ assigned: null, owned: ['a'] })).toEqual({ id: 'a', pick: [] })
  // Assigned a character they do not own (or no Princess): as if none were assigned.
  expect(pluckPayer({ assigned: 'z', owned: ['a'] })).toEqual({ id: 'a', pick: [] })
  expect(pluckPayer({ assigned: null, owned: ['a', 'c'] })).toEqual({ id: null, pick: ['a', 'c'] })
  expect(pluckPayer({ assigned: 'z', owned: [] })).toBeNull()
  expect(pluckPayer()).toBeNull()
})

test('the cards that changed it come back first, newest first; others are left', () => {
  const card = { id: 'roll', uuid: 'ChatMessage.roll', helps: ['help1'] }
  const messages = [
    { id: 'roll', timestamp: 1, record: { ops: [{ type: 'update', uuid: 'Actor.x', changes: [] }] } },
    { id: 'help1', timestamp: 2, record: { ops: [{ type: 'help', helpId: 'help1' }] } },
    { id: 'hit', timestamp: 3, record: { ops: [{ type: 'update', uuid: 'ChatMessage.roll', changes: [] }, { type: 'update', uuid: 'Actor.y', changes: [] }] } },
    { id: 'other', timestamp: 4, record: { ops: [{ type: 'update', uuid: 'ChatMessage.elsewhere', changes: [] }] } },
    { id: 'plain', timestamp: 5 }
  ]
  expect(linkedCards(card, messages)).toEqual(['hit', 'help1'])
  expect(linkedCards({ id: 'roll', uuid: 'ChatMessage.roll' }, [])).toEqual([])
  // One with no record holds nothing to put back: it is never taken away.
  expect(linkedCards({ id: 'roll', uuid: 'ChatMessage.roll', helps: ['plain'] }, messages)).toEqual(['hit'])
})

test("a card's helps are only help cards, by who asked them, that no other card names", () => {
  const test = { id: 'roll', helps: [{ messageId: 'h1', userId: 'ann' }, { messageId: 'h2', userId: 'bo' }, { messageId: 'note', userId: 'gm' }, { messageId: 'h3', userId: 'ann' }, { messageId: 'lost', userId: 'ann' }] }
  const messages = [
    test,
    { id: 'h1', help: true, author: 'ann' },
    // Named as another's than who asked it.
    { id: 'h2', help: true, author: 'ann' },
    // No help at all: somebody's note.
    { id: 'note', help: false, author: 'gm' },
    // A help given to another test.
    { id: 'h3', help: true, author: 'ann' },
    { id: 'other', helps: [{ messageId: 'h3', userId: 'ann' }] }
  ]
  expect(ownHelps('roll', messages)).toEqual(['h1'])
  expect(ownHelps('nobody', messages)).toEqual([])
  expect(ownHelps('roll', null)).toEqual([])
})

test('who paid reads the card a private roll leaves', () => {
  expect(spentTo([], 'ann')).toEqual([])
  expect(spentTo(['gm'], 'ann')).toEqual(['gm', 'ann'])
  expect(spentTo(['gm', 'ann'], 'ann')).toEqual(['gm', 'ann'])
})
