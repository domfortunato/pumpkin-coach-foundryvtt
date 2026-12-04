// Item Piles and Drop's pure rules (scripts/piles/pile-rules.mjs), over invented values.
import { describe, expect, test } from 'vitest'
import { DROP_NOTE_MAX, PILE_TYPES, claimIdOf, cleanDropNote, dropAllowed, isDroppedPileShape } from '../../scripts/piles/pile-rules.mjs'
import { arrivalData, giftData } from '../../scripts/give/offer-state.mjs'

describe('the Dropped Item Pile', () => {
  const pile = { type: 'pile', flagged: true, playerOwned: false, gmWrote: true }
  test('is a flagged pile no player owns, last written by a Game Master', () => {
    expect(isDroppedPileShape(pile)).toBe(true)
  })
  test('a flag planted by a player, on a pile a player owns or on another type makes none', () => {
    expect(isDroppedPileShape({ ...pile, gmWrote: false })).toBe(false)
    expect(isDroppedPileShape({ ...pile, playerOwned: true })).toBe(false)
    expect(isDroppedPileShape({ ...pile, flagged: false })).toBe(false)
    expect(isDroppedPileShape({ ...pile, type: 'npc' })).toBe(false)
    expect(isDroppedPileShape(null)).toBe(false)
  })
  test('holds things and spells, never a feature', () => {
    expect(PILE_TYPES).toEqual(['item', 'spell'])
  })
})

describe('the "where" note', () => {
  test('is trimmed and clamped; a blank one is none', () => {
    expect(cleanDropNote('  behind the bread bin ')).toBe('behind the bread bin')
    expect(cleanDropNote('x'.repeat(DROP_NOTE_MAX + 10))).toHaveLength(DROP_NOTE_MAX)
    expect(cleanDropNote('   ')).toBe('')
    expect(cleanDropNote(undefined)).toBe('')
  })
  test('stays behind when the thing leaves the pile, given or bought', () => {
    const scope = 'pumpkin-coach'
    const dropped = { _id: 'abc', name: 'Colander', type: 'item', system: { quantity: 1 }, flags: { [scope]: { droppedAt: 'by the sink' } } }
    expect(arrivalData(dropped, { scope }).flags[scope]).toEqual({ source: 'given' })
    expect(giftData(dropped, { scope, type: 'item' }).flags[scope]).toEqual({ source: 'given' })
    expect(dropped.flags[scope].droppedAt).toBe('by the sink')
  })
})

describe('the claim', () => {
  test('is the asker\'s id when it is a Foundry id, else the fresh one', () => {
    expect(claimIdOf('AbCdEf0123456789', 'fresh00000000000')).toBe('AbCdEf0123456789')
    expect(claimIdOf('short', 'fresh00000000000')).toBe('fresh00000000000')
    expect(claimIdOf('AbCdEf012345678!', 'fresh00000000000')).toBe('fresh00000000000')
    expect(claimIdOf(undefined, 'fresh00000000000')).toBe('fresh00000000000')
  })
})

describe('what may be dropped', () => {
  const thing = { enabled: true, type: 'item', owner: true, coins: false, quantity: 1, inPack: false, onPile: false }
  test('a thing of her own, one at least, in the world', () => {
    expect(dropAllowed(thing)).toBe(true)
    expect(dropAllowed({ ...thing, quantity: 4 })).toBe(true)
  })
  test('never with the feature off, her coins, none of it, a spell, another\'s, in a pack or on the pile', () => {
    expect(dropAllowed({ ...thing, enabled: false })).toBe(false)
    expect(dropAllowed({ ...thing, coins: true })).toBe(false)
    expect(dropAllowed({ ...thing, quantity: 0 })).toBe(false)
    expect(dropAllowed({ ...thing, type: 'spell' })).toBe(false)
    expect(dropAllowed({ ...thing, owner: false })).toBe(false)
    expect(dropAllowed({ ...thing, inPack: true })).toBe(false)
    expect(dropAllowed({ ...thing, onPile: true })).toBe(false)
    expect(dropAllowed(null)).toBe(false)
  })
})
