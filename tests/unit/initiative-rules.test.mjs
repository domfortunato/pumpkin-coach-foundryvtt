import { describe, expect, test } from 'vitest'
import { SIDE_VALUE, compareCombatants, dropOrder, initiativeResult, initiativeSide, showsTwoActions, testsInitiative } from '../../scripts/combat/initiative-rules.mjs'
import { cardView } from '../../scripts/sheet/roll-cards.mjs'
import { CURSE_ACTS_FIRST } from '../../scripts/sheet/cursed.mjs'
import { d20Outcome } from '../../scripts/sheet/attack.mjs'
import { markedI18n } from './stand-ins.mjs'

const i18n = markedI18n()

describe('initiative', () => {
  test('a stored initiative reads as a side: above 0 first, 0 the enemies, below 0 last, none not rolled', () => {
    expect(initiativeSide(1)).toBe('first')
    expect(initiativeSide(7)).toBe('first')
    expect(initiativeSide(0)).toBe('enemies')
    expect(initiativeSide(-1)).toBe('last')
    expect(initiativeSide(-3)).toBe('last')
    expect(initiativeSide(null)).toBeNull()
    expect(initiativeSide(undefined)).toBeNull()
    expect(initiativeSide(NaN)).toBeNull()
  })

  test('a Princess tests whatever her token, and so does anyone on a friendly token; the rest are enemies', () => {
    expect(testsInitiative({ type: 'character', disposition: 0 })).toBe(true)
    expect(testsInitiative({ type: 'character', disposition: -1 })).toBe(true)
    expect(testsInitiative({ type: 'npc', disposition: 1 })).toBe(true)
    expect(testsInitiative({ type: 'npc', disposition: 0 })).toBe(false)
    expect(testsInitiative({ type: 'npc', disposition: -1 })).toBe(false)
    expect(testsInitiative({ type: 'npc' })).toBe(false)
    expect(testsInitiative({})).toBe(false)
  })

  test('a success acts first and a failure last; a natural 1 brings two Actions; her curse puts her first with none', () => {
    expect(initiativeResult(d20Outcome(9, 12))).toEqual({ side: 'first', initiative: 1, twoActions: false })
    expect(initiativeResult(d20Outcome(15, 12))).toEqual({ side: 'last', initiative: -1, twoActions: false })
    // The book's ends: a 1 always succeeds, even at 0, and gives two Actions; a 20 always fails.
    expect(initiativeResult(d20Outcome(1, 0))).toEqual({ side: 'first', initiative: 1, twoActions: true })
    expect(initiativeResult(d20Outcome(20, 20))).toEqual({ side: 'last', initiative: -1, twoActions: false })
    expect(initiativeResult({}, { curse: true })).toEqual({ side: 'first', initiative: 1, twoActions: false })
    expect(SIDE_VALUE).toEqual({ first: 1, enemies: 0, last: -1 })
  })

  test('the tracker orders by side, unrolled last, then by the drag, then by id', () => {
    const rows = [
      { id: 'e', initiative: null },
      { id: 'b', initiative: -1 },
      { id: 'd', initiative: 1, sort: 20 },
      { id: 'a', initiative: 0 },
      { id: 'c', initiative: 1, sort: 10 },
      { id: 'f', initiative: 1 }
    ]
    expect([...rows].sort(compareCombatants).map(r => r.id)).toEqual(['f', 'c', 'd', 'a', 'b', 'e'])
  })

  test('two Actions show on her first turn only: before the fight, and in round 1 until the turn passes her', () => {
    const her = { twoActions: true, side: 'first', index: 2 }
    expect(showsTwoActions({ ...her, started: false, round: 0, turn: null })).toBe(true)
    expect(showsTwoActions({ ...her, started: true, round: 1, turn: 0 })).toBe(true)
    expect(showsTwoActions({ ...her, started: true, round: 1, turn: 2 })).toBe(true)
    expect(showsTwoActions({ ...her, started: true, round: 1, turn: 3 })).toBe(false)
    expect(showsTwoActions({ ...her, started: true, round: 2, turn: 0 })).toBe(false)
    // Rolled again into the last side, or with no 1, there is nothing to show.
    expect(showsTwoActions({ ...her, side: 'last', started: false, round: 0, turn: null })).toBe(false)
    expect(showsTwoActions({ ...her, twoActions: false, started: false, round: 0, turn: null })).toBe(false)
  })

  test('a drag orders a side in one write, and refuses to cross sides or land on a row not rolled', () => {
    const turns = [{ id: 'a', side: 'first' }, { id: 'b', side: 'first' }, { id: 'c', side: 'first' }, { id: 'x', side: 'enemies' }, { id: 'n', side: null }]
    expect(dropOrder(turns, 'a', 'c', true)).toEqual([{ id: 'b', sort: 10 }, { id: 'c', sort: 20 }, { id: 'a', sort: 30 }])
    expect(dropOrder(turns, 'c', 'a', false)).toEqual([{ id: 'c', sort: 10 }, { id: 'a', sort: 20 }, { id: 'b', sort: 30 }])
    expect(dropOrder(turns, 'x', 'a', false)).toBeNull()
    expect(dropOrder(turns, 'a', 'n', true)).toBeNull()
    expect(dropOrder(turns, 'a', 'a', true)).toBeNull()
    expect(dropOrder(turns, 'gone', 'a', true)).toBeNull()
  })

  test('the curse that puts her first is a row of the catalogue, by number only', () => {
    expect(CURSE_ACTS_FIRST).toEqual([11])
  })
})

describe('the initiative card', () => {
  test('says the test, the side it gives, two Actions on a 1, and the Ailment that made it disadvantage', () => {
    expect(cardView('initiative', { virtue: 'wits', value: 12, total: 1, success: true, natural: 1, mode: 'normal', ailment: null }, i18n)).toMatchObject({
      title: '«Title»{"virtue":"«wits»"}',
      value: 12,
      plain: true,
      ailing: null,
      success: true,
      outcome: '«ActsFirst»',
      crit: { success: true },
      twoActions: '«TwoActions»'
    })
    const ailing = cardView('initiative', { virtue: 'wits', value: 12, total: 16, success: false, natural: null, mode: 'disadvantage', ailment: 'befuddled' }, i18n)
    expect(ailing).toMatchObject({ plain: false, success: false, outcome: '«ActsLast»', twoActions: null, ailing: '«Ailing»{"ailment":"«befuddled»"}' })
    // An ally tests the SAVE, and a 1 brings two Actions to anyone who rolls.
    expect(cardView('initiative', { virtue: 'save', value: 8, total: 1, success: true, natural: 1, mode: 'normal' }, i18n)).toMatchObject({ title: '«Title»{"virtue":"«Save»"}', twoActions: '«TwoActions»' })
  })

  test('her curse puts her first with no roll, named by the GM or by its row when the table lacks it', () => {
    expect(cardView('initiative', { curse: { row: 11, name: 'Jumpy Kettle' } }, i18n)).toMatchObject({ success: true, outcome: '«ActsFirst»', cursed: '«CurseFirst»{"curse":"Jumpy Kettle"}' })
    expect(cardView('initiative', { curse: { row: 11, name: '' } }, i18n).cursed).toBe('«CurseFirst»{"curse":"«CurseN»{\\"n\\":11}"}')
  })

  test('wears her badges, as every card of a roll she makes', () => {
    const cursed = [{ row: 11, name: 'Jumpy Kettle', tip: 'It whistles.' }]
    expect(cardView('initiative', { virtue: 'wits', value: 12, total: 4, success: true, natural: null, mode: 'normal', cursed }, i18n).badges).toHaveLength(1)
  })
})
