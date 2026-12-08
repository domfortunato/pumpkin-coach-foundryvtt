import { describe, expect, test } from 'vitest'
import { SIDE_VALUE, arrivalSorts, compareCombatants, dropOrder, initiativeAsks, initiativeResult, initiativeSide, owedInitiative, showsTwoActions, testsInitiative } from '../../scripts/combat/initiative-rules.mjs'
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

  test('a number typed by hand sorts as its side, so the drag orders it among that side (Foundry review #9)', () => {
    const order = rows => [...rows].sort(compareCombatants).map(r => r.id)
    // A 5 and a 1 typed on the first side: the drag's numbers order them, not the typed ones.
    const typed = [
      { id: 'p', initiative: 5, sort: 20 },
      { id: 'q', initiative: 1, sort: 10 },
      { id: 'x', initiative: 0 },
      { id: 'r', initiative: -4, sort: 10 },
      { id: 's', initiative: -1, sort: 5 },
      { id: 'n', initiative: null }
    ]
    expect(order(typed)).toEqual(['q', 'p', 'x', 's', 'r', 'n'])
    // Undragged, a side's typed numbers fall back on core's order by id.
    expect(order([{ id: 'b', initiative: 9 }, { id: 'a', initiative: 2 }])).toEqual(['a', 'b'])
    // And the drag's order of that side agrees: a drop between them is a real move.
    const turns = order(typed).map(id => ({ id, side: initiativeSide(typed.find(t => t.id === id).initiative) }))
    expect(dropOrder(turns, 'q', 'p', true)).toEqual([{ id: 'p', sort: 10 }, { id: 'q', sort: 20 }])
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

  test('a roll that brings someone onto a side the GM dragged puts them last there; elsewhere it clears their old number', () => {
    const order = rows => [...rows].sort(compareCombatants).map(r => r.id)
    // The first side mixes dragged rows (a, b) with one never dragged (u); x has 0 from an undragged side.
    const combat = [
      { id: 'a', side: 'first', sort: 10 },
      { id: 'b', side: 'first', sort: 20 },
      { id: 'u', side: 'first' },
      { id: 'n', side: null },
      { id: 'm', side: null, sort: 30 },
      { id: 'k', side: 'last', sort: 0 },
      { id: 's', side: 'first', sort: 30 }
    ]
    // A first roll onto the dragged side, then another in the same batch: each goes one past the last.
    const two = arrivalSorts(combat, [{ id: 'n', side: 'first' }, { id: 'k', side: 'first' }])
    expect([...two]).toEqual([['n', 40], ['k', 50]])
    const side = [...combat.filter(c => c.side === 'first'), { id: 'n', sort: 40 }, { id: 'k', sort: 50 }].map(c => ({ ...c, initiative: 1 }))
    expect(order(side)).toEqual(['u', 'a', 'b', 's', 'n', 'k'])
    // Leaving a dragged side for one nobody dragged: its old number goes (0). A first roll there writes nothing.
    expect([...arrivalSorts(combat, [{ id: 's', side: 'last' }, { id: 'n', side: 'last' }])]).toEqual([['s', 0]])
    // A stale number kept from an earlier fight is cleared on an undragged side too.
    expect([...arrivalSorts(combat, [{ id: 'm', side: 'enemies' }])]).toEqual([['m', 0]])
    // Staying on its side keeps its place, and an unknown id is passed over.
    expect(arrivalSorts(combat, [{ id: 'a', side: 'first' }, { id: 'gone', side: 'first' }]).size).toBe(0)
  })

  test('a combat nobody dragged gets no drag numbers from its rolls, so core\'s order by side and id holds', () => {
    const combat = [{ id: 'c', side: null }, { id: 'a', side: null }, { id: 'b', side: null }]
    const rolls = [{ id: 'c', side: 'first' }, { id: 'a', side: 'enemies' }, { id: 'b', side: 'first' }]
    expect(arrivalSorts(combat, rolls).size).toBe(0)
    const rolled = [{ id: 'c', initiative: 1 }, { id: 'a', initiative: 0 }, { id: 'b', initiative: 1 }]
    expect([...rolled].sort(compareCombatants).map(r => r.id)).toEqual(['b', 'c', 'a'])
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

describe('asking for initiative as a Princess joins a combat', () => {
  const rows = [
    { id: 'clem', type: 'character', initiative: null, hidden: false, owners: ['pat'] },
    { id: 'apri', type: 'character', initiative: null, hidden: false, owners: ['pat', 'sam'] },
    { id: 'away', type: 'character', initiative: null, hidden: false, owners: [] },
    { id: 'done', type: 'character', initiative: 1, hidden: false, owners: ['pat'] },
    { id: 'zero', type: 'character', initiative: 0, hidden: false, owners: ['pat'] },
    { id: 'shy', type: 'character', initiative: null, hidden: true, owners: ['pat'] },
    { id: 'jug', type: 'npc', initiative: null, hidden: false, owners: [] },
    { id: 'pal', type: 'npc', initiative: null, hidden: false, owners: ['pat'] }
  ]

  test('her players who are on are asked, each about their own Princesses not yet rolled and not hidden', () => {
    expect(initiativeAsks(rows, { user: 'pat' })).toEqual(['clem', 'apri'])
    expect(initiativeAsks(rows, { user: 'sam' })).toEqual(['apri'])
    expect(initiativeAsks(rows, { user: 'kim' })).toEqual([])
  })

  test('the active GM is asked only about a Princess none of whose players is on; another GM about none', () => {
    expect(initiativeAsks(rows, { user: 'gm', isGM: true, activeGM: true })).toEqual(['away'])
    expect(initiativeAsks(rows, { user: 'gm2', isGM: true, activeGM: false })).toEqual([])
    expect(initiativeAsks()).toEqual([])
  })

  test('a prompt is still owed for those not yet rolled and still in the combat', () => {
    const now = [{ id: 'clem', initiative: null }, { id: 'apri', initiative: -1 }]
    expect(owedInitiative(['clem', 'apri', 'gone'], now)).toEqual(['clem'])
    expect(owedInitiative(['apri'], now)).toEqual([])
    expect(owedInitiative()).toEqual([])
  })
})
