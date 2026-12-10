// The Character Creation settings for the Virtues (the user's asks, 2026-12-08): the formula they are
// rolled with, and three Virtues all 9 or less rolled again until one is 10 or more. Scripted dice; no book text.
import { expect, test } from 'vitest'
import { FIELDS, blankRecord, context } from '../../scripts/chargen/fields.mjs'
import { rollPrincess } from '../../scripts/chargen/princess.mjs'
import { DICE, RETIRED_VIRTUE_DICE, VIRTUES, VIRTUE_DICE, VIRTUE_REROLL, virtueFormula, virtuesLow } from '../../scripts/chargen/rules.mjs'
import { chargenFakes, chargenWorld } from './stand-ins.mjs'

/** The fakes, with each Virtue roll's total taken in turn from `totals` (the last one kept once they run out). */
const scripted = (totals, extra = {}) => {
  const base = chargenFakes(chargenWorld())
  const formulas = new Set(Object.values(VIRTUE_DICE))
  let i = 0
  const made = []
  return {
    ...base,
    ...extra,
    made,
    roll: async formula => {
      if (!formulas.has(formula)) return base.roll(formula)
      const total = totals[Math.min(i++, totals.length - 1)]
      made.push({ formula, total })
      return { total, dice: [total] }
    }
  }
}

const virtueSteps = steps => steps.filter(s => VIRTUES.includes(s.key))

test('a retired key names a key still offered, and is offered no more (gift-switch.mjs upgradeVirtueDice)', () => {
  expect(RETIRED_VIRTUE_DICE).toEqual({ plus4: 'plus3' })
  for (const [old, now] of Object.entries(RETIRED_VIRTUE_DICE)) {
    expect(Object.hasOwn(VIRTUE_DICE, now)).toBe(true)
    expect(Object.hasOwn(VIRTUE_DICE, old)).toBe(false)
  }
})

test("the formulas: the book's 4d4 first and the default, 3d4 + 3 the other; any other key is the book's", () => {
  expect(Object.keys(VIRTUE_DICE)).toEqual(['book', 'plus3'])
  expect(virtueFormula('book')).toBe('4d4')
  expect(virtueFormula('plus3')).toBe('3d4 + 3')
  for (const key of [undefined, null, '', '3d4+3', 'plus4', 'toString', '__proto__', 'constructor']) expect(virtueFormula(key)).toBe(DICE.virtue)
})

test('a Virtue rolls with the formula the services give, and the book\'s without one', async () => {
  const record = blankRecord()
  const ctx = context({ ...chargenFakes(chargenWorld()), virtueDice: '3d4 + 3' }, record)
  await FIELDS.grace.roll(ctx)
  // The fakes throw every die as a 2: 3 × 2 + 3.
  expect(record.virtues.grace).toBe(9)
  expect(ctx.steps.at(-1)).toMatchObject({ key: 'grace', formula: '3d4 + 3', roll: 9 })
  const plain = context(chargenFakes(chargenWorld()), blankRecord())
  await FIELDS.wits.roll(plain)
  expect(plain.steps.at(-1)).toMatchObject({ key: 'wits', formula: '4d4', roll: 8 })
  // The sheet's static dice stay the book's: the Creation page asks the setting for its label.
  for (const v of VIRTUES) expect(FIELDS[v]).toMatchObject({ dice: '4d4', virtue: true })
})

test('low: all three set and each 9 or less (since 2026-12-10; it was 10 or less)', () => {
  expect(VIRTUE_REROLL).toEqual({ least: 10, tries: 200 })
  expect(virtuesLow({ resolve: 9, grace: 9, wits: 9 })).toBe(true)
  expect(virtuesLow({ resolve: 4, grace: 10, wits: 4 })).toBe(false)
  expect(virtuesLow({ resolve: 10, grace: 10, wits: 10 })).toBe(false)
  expect(virtuesLow({ resolve: 4, grace: 4 })).toBe(false)
  expect(virtuesLow({ resolve: 4, grace: 4, wits: null })).toBe(false)
  expect(virtuesLow({})).toBe(false)
  expect(virtuesLow(undefined)).toBe(false)
})

test('on, three low Virtues are all rolled again until one is 10 or more; the card keeps the kept rolls and a count', async () => {
  const services = scripted([8, 9, 7, 7, 6, 5, 7, 12, 5], { virtueReroll: true })
  const record = blankRecord()
  const ctx = context(services, record)
  for (const v of VIRTUES) await FIELDS[v].roll(ctx)
  expect(record.virtues).toEqual({ resolve: 7, grace: 12, wits: 5 })
  expect(ctx.rerolls).toBe(2)
  expect(virtueSteps(ctx.steps).map(s => s.roll)).toEqual([7, 12, 5])
  expect(ctx.steps.at(-1)).toEqual({ key: 'rerolled', roll: 2 })
  expect(services.made).toHaveLength(9)
})

test('off, three low Virtues stay as rolled', async () => {
  const services = scripted([8, 9, 7, 7, 12, 5])
  const record = blankRecord()
  const ctx = context(services, record)
  for (const v of VIRTUES) await FIELDS[v].roll(ctx)
  expect(record.virtues).toEqual({ resolve: 8, grace: 9, wits: 7 })
  expect(ctx.rerolls).toBe(0)
  expect(ctx.steps.some(s => s.key === 'rerolled')).toBe(false)
})

test('one Virtue of 10 or more is enough, a 10 included, and nothing is rolled again before all three are set', async () => {
  const high = scripted([3, 10, 4], { virtueReroll: true })
  const ctx = context(high, blankRecord())
  for (const v of VIRTUES) await FIELDS[v].roll(ctx)
  expect(ctx.rerolls).toBe(0)
  const partial = scripted([4, 4, 12], { virtueReroll: true })
  const two = context(partial, blankRecord())
  await FIELDS.resolve.roll(two)
  await FIELDS.grace.roll(two)
  expect(two.record.virtues).toEqual({ resolve: 4, grace: 4 })
  expect(partial.made).toHaveLength(2)
})

test('in creation mode the roll that completes the three rolls the other two again too', async () => {
  // Resolve and Wits were rolled earlier (or typed over on the sheet; the record holds the rolls).
  const record = { ...blankRecord(), virtues: { resolve: 9, wits: 8 } }
  const services = scripted([6, 13, 2, 8], { virtueReroll: true })
  const ctx = context(services, record)
  await FIELDS.grace.roll(ctx)
  expect(record.virtues).toEqual({ resolve: 13, grace: 2, wits: 8 })
  expect(ctx.rerolls).toBe(1)
  expect(virtueSteps(ctx.steps).map(s => [s.key, s.roll])).toEqual([['resolve', 13], ['grace', 2], ['wits', 8]])
})

test('the re-rolls stop at the cap, keeping the last throw', async () => {
  const services = scripted([4], { virtueReroll: true })
  const ctx = context(services, blankRecord())
  for (const v of VIRTUES) await FIELDS[v].roll(ctx)
  expect(ctx.rerolls).toBe(VIRTUE_REROLL.tries)
  expect(services.made).toHaveLength(3 + 3 * VIRTUE_REROLL.tries)
  expect(virtueSteps(ctx.steps)).toHaveLength(3)
  expect(ctx.steps.filter(s => s.key === 'rerolled')).toEqual([{ key: 'rerolled', roll: VIRTUE_REROLL.tries }])
})

test('the generator rolls with the formula and the re-roll the services give', async () => {
  const services = scripted([6, 7, 8, 14, 6, 6], { virtueReroll: true, virtueDice: '3d4 + 3' })
  const { record, steps } = await rollPrincess(services)
  expect(record.virtues).toEqual({ resolve: 14, grace: 6, wits: 6 })
  expect(services.made.every(m => m.formula === '3d4 + 3')).toBe(true)
  expect(steps.filter(s => s.key === 'rerolled')).toEqual([{ key: 'rerolled', roll: 1 }])
  // Heart Points are rolled after the Virtues, on their own dice.
  expect(steps.findIndex(s => s.key === 'hp')).toBeGreaterThan(steps.findIndex(s => s.key === 'rerolled'))
})
