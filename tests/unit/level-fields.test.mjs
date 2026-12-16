// Levelling up, pure (chargen/level-fields.mjs), and its card (sheet/roll-cards.mjs). Invented Gifts.
import { describe, expect, test } from 'vitest'
import { MAX_LEVEL, abilitiesBelow, abilityChoices, currentLevel, hasStep, levelChange, levelChoices, levelReady, nextAbility, rollHp, rollLevels, rollVirtues, sameGift, startLevelData, stepPatch, stepsOf, withDone, withoutLevel } from '../../scripts/chargen/level-fields.mjs'
import { cardView } from '../../scripts/sheet/roll-cards.mjs'

/** Dice that give these totals in turn. */
const dice = (...totals) => async () => {
  const total = totals.shift()
  return { total, dice: [total] }
}

describe('who changes her level, and what it leaves pending', () => {
  test('only a Game Master', () => {
    expect(levelChange({ from: 1, to: 2, isGM: false })).toEqual({ allowed: false })
  })

  test('a raise adds the levels gained to those pending', () => {
    expect(levelChange({ from: 1, to: 3, isGM: true })).toEqual({ allowed: true, value: 3, pending: [2, 3], gained: [2, 3] })
    expect(levelChange({ from: 2, to: 3, isGM: true, pending: [2] })).toEqual({ allowed: true, value: 3, pending: [2, 3], gained: [3] })
  })

  test('a raise goes no higher than level 4, nor lowers one who stands above it', () => {
    expect(MAX_LEVEL).toBe(4)
    expect(levelChange({ from: 3, to: 9, isGM: true })).toEqual({ allowed: true, value: 4, pending: [4], gained: [4] })
    expect(levelChange({ from: 6, to: 7, isGM: true })).toEqual({ allowed: true, value: 6, pending: [], gained: [] })
  })

  test('a lowering drops the pending levels above it', () => {
    expect(levelChange({ from: 4, to: 2, isGM: true, pending: [3, 4] })).toEqual({ allowed: true, value: 2, pending: [], gained: [] })
    expect(levelChange({ from: 3, to: 2, isGM: true, pending: [2, 3] })).toEqual({ allowed: true, value: 2, pending: [2], gained: [] })
  })

  test('the level worked on is the lowest pending; done, it goes', () => {
    expect(currentLevel({ pending: [3, 2] })).toBe(2)
    expect(currentLevel({})).toBeNull()
    expect(withoutLevel([2, 3], 2)).toEqual([3])
    expect(withDone([3], 2)).toEqual([2, 3])
    expect(withDone(undefined, 2)).toEqual([2])
  })

  test('a level she worked through is not opened again by lowering her and raising her back', () => {
    expect(levelChange({ from: 2, to: 4, isGM: true, done: [2, 3] })).toEqual({ allowed: true, value: 4, pending: [4], gained: [4] })
    expect(levelChange({ from: 1, to: 3, isGM: true, done: [2, 3] })).toEqual({ allowed: true, value: 3, pending: [], gained: [] })
  })

  test("a new Princess takes the Game Master's starting level, the levels above 1 pending", () => {
    expect(startLevelData({ start: 1, isGM: true })).toEqual({ value: 1, pending: [] })
    expect(startLevelData({ start: 3, isGM: true })).toEqual({ value: 3, pending: [2, 3] })
    expect(startLevelData({ start: 2, isGM: false })).toEqual({ value: 2, pending: [2] })
    // A level her copy has worked through already is not opened again.
    expect(startLevelData({ start: 3, sent: 1, isGM: true, done: [2] })).toEqual({ value: 3, pending: [3] })
  })

  test("a player's sent level is ignored, pending levels and all; a Game Master's above 1 is kept", () => {
    expect(startLevelData({ start: 1, sent: 4, isGM: false, pending: [2, 3, 4] })).toEqual({ value: 1, pending: [] })
    expect(startLevelData({ start: 2, sent: 4, isGM: false })).toEqual({ value: 2, pending: [2] })
    expect(startLevelData({ start: 1, sent: 3, isGM: true, pending: [3] })).toEqual({ value: 3, pending: [3] })
    expect(startLevelData({ start: 1, sent: 6, isGM: true })).toEqual({ value: 6, pending: [] })
    // A Game Master's level 1 is no level named: she takes the start.
    expect(startLevelData({ start: 2, sent: 1, isGM: true })).toEqual({ value: 2, pending: [2] })
    // A copy's or an import's is hers, level 1 too; a player's copy takes the start all the same.
    expect(startLevelData({ start: 3, sent: 1, isGM: true, copy: true })).toEqual({ value: 1, pending: [] })
    expect(startLevelData({ start: 3, isGM: true, copy: true })).toEqual({ value: 1, pending: [] })
    expect(startLevelData({ start: 1, sent: 3, isGM: true, copy: true, pending: [3] })).toEqual({ value: 3, pending: [3] })
    expect(startLevelData({ start: 2, sent: 1, isGM: false, copy: true })).toEqual({ value: 2, pending: [2] })
  })

  test('her sheet offers levels 1 to 4, and the level she stands at above that', () => {
    const upTo4 = { 1: '1', 2: '2', 3: '3', 4: '4' }
    expect(levelChoices(2)).toEqual(upTo4)
    expect(levelChoices(4)).toEqual(upTo4)
    expect(levelChoices(6)).toEqual({ ...upTo4, 6: '6' })
    expect(Object.keys(levelChoices(6))).toEqual(['1', '2', '3', '4', '6'])
  })
})

describe('each step of a new level', () => {
  test('Heart Points: a d4, added to her most only', async () => {
    const hp = await rollHp(dice(3))
    expect(hp).toEqual({ roll: 3, dice: [3], gain: 3 })
    expect(stepPatch('hp', hp, { hp: { value: 4, max: 6 } })).toEqual({ 'system.hp.max': 9 })
    expect(stepPatch('hp', hp, { hp: { value: 4, max: 9 } }, -1)).toEqual({ 'system.hp.max': 6 })
  })

  test('Virtues: a d20 each in order; over the Virtue raises it by one', async () => {
    const v = await rollVirtues(dice(12, 9, 9), { resolve: 10, grace: 9, wits: 8 })
    expect(v).toEqual({ resolve: { roll: 12, before: 10, gain: 1 }, grace: { roll: 9, before: 9, gain: 0 }, wits: { roll: 9, before: 8, gain: 1 } })
    expect(stepPatch('virtues', v, { virtues: { resolve: { value: 10 }, grace: { value: 9 }, wits: { value: 8 } } })).toEqual({ 'system.virtues.resolve.value': 11, 'system.virtues.wits.value': 9 })
  })

  test('a level is ready when Heart Points, Virtues and the ability have their results; the dice need none', () => {
    const steps = stepsOf({ steps: { 2: { hp: { gain: 1 }, virtues: {} } } }, 2)
    expect(hasStep(steps, 'dice')).toBe(true)
    expect(levelReady(steps)).toBe(false)
    expect(levelReady({ ...steps, ability: { n: 2 } })).toBe(true)
  })
})

describe('which ability comes next', () => {
  const own = { key: 'kettle', row: 3 }
  const gifts = [{ key: 'kettle', row: 3, name: 'Kettle Song' }, { key: null, row: 5, name: 'Spoon Choir' }]

  test('a Gift is the same by key when both have one, else by its Gifts row', () => {
    expect(sameGift({ key: 'kettle', row: 1 }, { key: 'kettle', row: 9 })).toBe(true)
    expect(sameGift({ key: null, row: 5 }, { key: null, row: 5 })).toBe(true)
    expect(sameGift({ key: null, row: 5 }, { key: 'kettle', row: 3 })).toBe(false)
  })

  test('a level with none taken holds her own Gift\'s ability of its number', () => {
    expect(abilitiesBelow({}, own, 3)).toEqual([{ key: 'kettle', row: 3, n: 1 }, { key: 'kettle', row: 3, n: 2 }])
  })

  test('her own Gift\'s next, and nothing past the fourth', () => {
    expect(nextAbility({}, own, own, 2)).toEqual({ key: 'kettle', row: 3, n: 2 })
    expect(nextAbility({ 2: { ...own, n: 2 }, 3: { ...own, n: 3 }, 4: { ...own, n: 4 } }, own, own, 5)).toBeNull()
  })

  test('without the option, only her own Gift\'s next', () => {
    expect(abilityChoices({ abilities: {}, own, gifts, level: 2, abundant: false })).toEqual([{ key: 'kettle', row: 3, n: 2, own: true }])
  })

  test('with it, another Gift starts at its first; then each Gift goes on from where she is', () => {
    expect(abilityChoices({ abilities: {}, own, gifts, level: 2, abundant: true })).toEqual([
      { key: 'kettle', row: 3, n: 2, own: true },
      { key: null, row: 5, n: 1, own: false, name: 'Spoon Choir' }
    ])
    const took = { 2: { key: null, row: 5, n: 1 } }
    expect(abilityChoices({ abilities: took, own, gifts, level: 3, abundant: true }).map(c => [c.row, c.n])).toEqual([[3, 2], [5, 2]])
  })
})

describe('every level at once, for a Princess made at random above level 1', () => {
  const own = { key: 'kettle', row: 3 }
  const her = { hp: { value: 6, max: 6 }, virtues: { resolve: { value: 10 }, grace: { value: 9 }, wits: { value: 8 } } }

  test('each level in turn: its d4 on her most, its d20s against her Virtues as they then stand, her own Gift\'s next ability; then her Heart Points full', async () => {
    // Level 2: d4 3; d20s 12 (RESOLVE 10 up), 9 (GRACE 9 stays), 9 (WITS 8 up). Level 3: d4 2; d20s 11 (RESOLVE now 11, stays), 15 (GRACE up), 3.
    const out = await rollLevels({ roll: dice(3, 12, 9, 9, 2, 11, 15, 3), system: her, pending: [2, 3], own })
    expect(out.system).toEqual({
      'system.hp.max': 11,
      'system.hp.value': 11,
      'system.virtues.resolve.value': 11,
      'system.virtues.grace.value': 10,
      'system.virtues.wits.value': 9
    })
    expect(out.pending).toEqual([])
    expect(out.done).toEqual([2, 3])
    expect(out.levels.map(l => [l.level, l.hp.gain, l.max, l.ability])).toEqual([
      [2, 3, 9, { key: 'kettle', row: 3, n: 2 }],
      [3, 2, 11, { key: 'kettle', row: 3, n: 3 }]
    ])
    expect(out.levels[1].virtues.resolve).toEqual({ roll: 11, before: 11, gain: 0 })
  })

  test('a level she has worked through is not rolled again, and with nothing pending nothing changes', async () => {
    const out = await rollLevels({ roll: dice(4, 1, 1, 1), system: her, pending: [2, 3], done: [2], own })
    expect(out.levels.map(l => l.level)).toEqual([3])
    expect(out.done).toEqual([2, 3])
    expect(out.system).toEqual({ 'system.hp.max': 10, 'system.hp.value': 10 })
    expect(await rollLevels({ roll: dice(), system: her, pending: [], own })).toEqual({ system: {}, pending: [], done: [], levels: [] })
  })

  test('her own Gift\'s next even when another Gift\'s was taken before; none when her Gift is not known', async () => {
    const took = { 2: { key: null, row: 5, n: 1 } }
    const out = await rollLevels({ roll: dice(1, 1, 1, 1), system: her, pending: [3], abilities: took, own })
    expect(out.levels[0].ability).toEqual({ key: 'kettle', row: 3, n: 2 })
    const blind = await rollLevels({ roll: dice(1, 1, 1, 1), system: her, pending: [2], own: { key: null, row: null } })
    expect(blind.levels[0].ability).toBeNull()
  })

  test('each level keeps the Rolls its card throws, its d4 then its d20s; none from dice that give no Roll', async () => {
    let n = 0
    const withRolls = async () => { n += 1; return { total: 1, dice: [1], roll: { id: n, dice: [{}] } } }
    const out = await rollLevels({ roll: withRolls, system: her, pending: [2, 3], own })
    expect(out.levels.map(l => l.thrown.map(r => r.id))).toEqual([[1, 2, 3, 4], [5, 6, 7, 8]])
    const bare = await rollLevels({ roll: dice(1, 1, 1, 1), system: her, pending: [2], own })
    expect(bare.levels[0].thrown).toEqual([])
  })
})

describe('the level-up card', () => {
  const i18n = { L: k => k, F: (k, d) => `${k} ${JSON.stringify(d)}`, has: () => true, list: n => n.join(', ') }

  test('a raise says the levels and carries the button to her sheet', () => {
    const view = cardView('level-up', { kind: 'raise', name: 'Pip', actorId: 'abc', from: 1, to: 2 }, i18n)
    expect(view.actorId).toBe('abc')
    expect(view.title).toBe('PUMPKINCOACH.Level.RaiseTitle {"name":"Pip","level":2}')
  })

  test('a level done tells each step in the reader\'s words, the ability in the GM\'s', () => {
    const view = cardView('level-up', {
      kind: 'done',
      name: 'Pip',
      level: 2,
      hp: { roll: 3, dice: [3], max: 9 },
      virtues: [{ key: 'resolve', roll: 12, value: 11, up: true }, { key: 'grace', roll: 4, value: 9, up: false }],
      ability: { n: 1, name: 'Spoon Hum', gift: 'Spoon Choir' }
    }, i18n)
    expect(view.actorId).toBeNull()
    expect(view.lines).toEqual([
      'PUMPKINCOACH.Level.CardHp {"roll":3,"max":9,"dice":"3"}',
      'PUMPKINCOACH.Level.VirtueUp {"virtue":"PUMPKINCOACH.Sheet.Virtue.resolve","roll":12,"value":11}',
      'PUMPKINCOACH.Level.VirtueSame {"virtue":"PUMPKINCOACH.Sheet.Virtue.grace","roll":4,"value":9}',
      'PUMPKINCOACH.Level.AbilityOther {"n":1,"name":"Spoon Hum","gift":"Spoon Choir"}',
      'PUMPKINCOACH.Level.DiceValue'
    ])
  })
})
