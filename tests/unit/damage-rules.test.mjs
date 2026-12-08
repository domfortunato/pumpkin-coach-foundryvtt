// Damage, Wounds and first aid as numbers. No book text here.
import { expect, test } from 'vitest'
import { AILMENT_OF, afterDamage, ailmentFor, canFirstAid, cardDamage, damageTaken, fellToZero, needsHomely, nextTrauma, restEnds, woundEffects, woundList, woundToRemove } from '../../scripts/sheet/damage-rules.mjs'
import { BOOK_TABLES } from '../../scripts/rulebook/catalogue.mjs'
import { AILMENTS, TRAUMA, VIRTUES } from '../../scripts/system-fields.mjs'

test('Armor comes off a physical hit, never below nothing, and not when it is ignored', () => {
  expect(damageTaken({ amount: 5, armor: 2 })).toEqual({ raw: 5, armor: 2, taken: 3 })
  expect(damageTaken({ amount: 1, armor: 3 })).toEqual({ raw: 1, armor: 1, taken: 0 })
  expect(damageTaken({ amount: 5, armor: 2, physical: false })).toEqual({ raw: 5, armor: 0, taken: 5 })
  expect(damageTaken({ amount: 5, armor: 2, ignoreArmor: true })).toEqual({ raw: 5, armor: 0, taken: 5 })
  expect(damageTaken({ amount: -4, armor: 2 })).toEqual({ raw: 0, armor: 0, taken: 0 })
  expect(damageTaken({ amount: 'x' })).toEqual({ raw: 0, armor: 0, taken: 0 })
})

test('a fall to 0 from above it wounds; a hit of double her maximum or more is a Trauma', () => {
  expect(afterDamage({ hp: 6, max: 8, taken: 2 })).toEqual({ hp: 4, wounded: false, trauma: false })
  expect(afterDamage({ hp: 3, max: 8, taken: 3 })).toEqual({ hp: 0, wounded: true, trauma: false })
  expect(afterDamage({ hp: 3, max: 8, taken: 9 })).toEqual({ hp: 0, wounded: true, trauma: false })
  expect(afterDamage({ hp: 8, max: 8, taken: 15 }).trauma).toBe(false)
  expect(afterDamage({ hp: 8, max: 8, taken: 16 })).toEqual({ hp: 0, wounded: true, trauma: true })
  // Already at 0: nothing more to fall to, but a huge hit still marks.
  expect(afterDamage({ hp: 0, max: 4, taken: 2 })).toEqual({ hp: 0, wounded: false, trauma: false })
  expect(afterDamage({ hp: 0, max: 4, taken: 8 }).trauma).toBe(true)
  expect(afterDamage({ hp: 5, max: 8, taken: 0 })).toEqual({ hp: 5, wounded: false, trauma: false })
  expect(afterDamage({ hp: 5, max: 0, taken: 1 }).trauma).toBe(false)
})

test('the next Trauma box is the first not marked', () => {
  expect(nextTrauma({}, TRAUMA)).toBe(TRAUMA[0])
  expect(nextTrauma({ [TRAUMA[0]]: true }, TRAUMA)).toBe(TRAUMA[1])
  expect(nextTrauma(Object.fromEntries(TRAUMA.map(k => [k, true])), TRAUMA)).toBeNull()
})

test('the Wounded spec marks only Ailments and Trauma the sheet knows, on rows of its die', () => {
  const effects = BOOK_TABLES.find(s => s.name === 'Wounded').effects
  for (const [row, e] of Object.entries(effects)) {
    expect(Number(row) >= 1 && Number(row) <= 8, row).toBe(true)
    for (const k of e.ailments ?? []) expect(AILMENTS.includes(k), k).toBe(true)
  }
  expect(woundEffects(effects, 6).ailments.length).toBe(2)
  expect(woundEffects(effects, 8)).toEqual({ ailments: [], trauma: true })
  expect(woundEffects(effects, 1)).toEqual({ ailments: [], trauma: false })
  expect(woundEffects(null, 3)).toEqual({ ailments: [], trauma: false })
})

test('a fall to 0 is a write that takes her Heart Points from above 0 to 0, however it is made', () => {
  expect(fellToZero(3, 0)).toBe(true)
  expect(fellToZero(1, -2)).toBe(true)
  expect(fellToZero(0, 0)).toBe(false)
  expect(fellToZero(3, 1)).toBe(false)
  expect(fellToZero(3, undefined)).toBe(false)
  expect(fellToZero(3, null)).toBe(false)
})

test("her wounds are listed in the order rolled, a row twice listed twice, named by the GM's table or by number", () => {
  const rows = [{ name: 'Spilt Tea', description: 'A scald on the hand.', range: [1, 1] }, { name: 'Dropped Pie', description: '', range: [4, 4] }]
  expect(woundList(rows, [4, 1, 4, 7], n => `Wound ${n}`)).toEqual([
    { index: 0, row: 4, name: 'Dropped Pie', text: '' },
    { index: 1, row: 1, name: 'Spilt Tea', text: 'A scald on the hand.' },
    { index: 2, row: 4, name: 'Dropped Pie', text: '' },
    { index: 3, row: 7, name: 'Wound 7', text: '' }
  ])
  expect(woundList(null, undefined)).toEqual([])
})

test("a wound's cross takes off the wound it was drawn for, read from her list as it is now, and no other", () => {
  // Still in its place: that one.
  expect(woundToRemove([4, 1, 7], 1, 1)).toBe(1)
  // Her list changed under the cross (a roll landed first, another cross pressed): the first of its row.
  expect(woundToRemove([2, 4, 1, 7], 1, 1)).toBe(2)
  expect(woundToRemove([4, 1, 4], 0, 4)).toBe(0)
  expect(woundToRemove([1, 4], 0, 4)).toBe(1)
  // A double click: the second press finds that wound gone, and takes none.
  expect(woundToRemove([1, 7], 1, 4)).toBe(-1)
  expect(woundToRemove([], 0, 4)).toBe(-1)
  // The sheet's data attributes are strings.
  expect(woundToRemove([4, 1, 7], '2', '7')).toBe(2)
  // No row given, or none readable: nothing is taken.
  expect(woundToRemove([4, 1], 0, undefined)).toBe(-1)
  expect(woundToRemove([4, 1], 0, 'x')).toBe(-1)
  expect(woundToRemove(null, 0, 4)).toBe(-1)
})

test('resting or picnicking ends the wounds that end that way, and only the Ailments no wound kept still brings', () => {
  const effects = { 1: { ailments: ['weary'] }, 2: { ailments: ['woozy'], ends: ['rest', 'picnic'] }, 3: { ailments: ['befuddled'], ends: ['rest'] }, 4: { ailments: ['weary', 'woozy'], ends: ['homely'] } }
  expect(restEnds({ effects, wounds: [2, 3, 1], kind: 'picnic' })).toEqual({ kept: [3, 1], ended: [2], ailments: ['woozy'] })
  expect(restEnds({ effects, wounds: [2, 3, 1], kind: 'rest' })).toEqual({ kept: [1], ended: [2, 3], ailments: ['woozy', 'befuddled'] })
  // A wound only a homely Rest ends stays without the box; with it, its Weary stays while another wound brings Weary.
  expect(restEnds({ effects, wounds: [4, 1], kind: 'rest' })).toEqual({ kept: [4, 1], ended: [], ailments: [] })
  expect(restEnds({ effects, wounds: [4, 1], kind: 'rest', homely: true })).toEqual({ kept: [1], ended: [4], ailments: ['woozy'] })
  expect(restEnds({ effects, wounds: [4], kind: 'picnic', homely: true })).toEqual({ kept: [4], ended: [], ailments: [] })
  expect(needsHomely(effects, [1, 4])).toBe(true)
  expect(needsHomely(effects, [1, 2, 3])).toBe(false)
})

test('the Wounded spec ends only with a Rest, a Picnic or a homely Rest, and only rows that bring Ailments', () => {
  const effects = BOOK_TABLES.find(s => s.name === 'Wounded').effects
  for (const [row, e] of Object.entries(effects)) {
    for (const k of e.ends ?? []) expect(['rest', 'picnic', 'homely'].includes(k), `${row} ${k}`).toBe(true)
    if (e.ends?.length) expect((e.ailments ?? []).length > 0, row).toBe(true)
  }
})

test('first aid is for a Princess at 0 with a maximum', () => {
  expect(canFirstAid({ hp: 0, max: 6 })).toBe(true)
  expect(canFirstAid({ hp: 1, max: 6 })).toBe(false)
  expect(canFirstAid({ hp: 0, max: 0 })).toBe(false)
})

test('each Ailment weighs on one Virtue', () => {
  expect(Object.keys(AILMENT_OF).sort()).toEqual([...VIRTUES].sort())
  expect(Object.values(AILMENT_OF).sort()).toEqual([...AILMENTS].sort())
  expect(ailmentFor(AILMENT_OF, { woozy: true }, 'grace')).toBe('woozy')
  expect(ailmentFor(AILMENT_OF, { woozy: true }, 'wits')).toBeNull()
  expect(ailmentFor(AILMENT_OF, {}, 'resolve')).toBeNull()
})

test('a damage card, a non-Princess item roll and an attack that hit hand out damage; her own item roll and a miss do not', () => {
  expect(cardDamage({ name: 'damage', totals: [7] })).toBe(7)
  expect(cardDamage({ name: 'item-roll', totals: [4] })).toBe(4)
  expect(cardDamage({ name: 'item-roll', princess: true, totals: [4] })).toBe(null)
  expect(cardDamage({ name: 'attack', princess: true, hit: true, totals: [3, 6] })).toBe(6)
  expect(cardDamage({ name: 'attack', hit: true, totals: [3, 0] })).toBe(0)
  expect(cardDamage({ name: 'attack', princess: true, hit: false, totals: [18] })).toBe(null)
  expect(cardDamage({ name: 'attack', hit: true, totals: [3] })).toBe(null)
  expect(cardDamage({ name: 'attack', hit: true, totals: [3, null] })).toBe(null)
  expect(cardDamage({ name: 'virtue-test', hit: true, totals: [5, 5] })).toBe(null)
  expect(cardDamage({ name: 'damage', totals: [] })).toBe(null)
  expect(cardDamage()).toBe(null)
})
