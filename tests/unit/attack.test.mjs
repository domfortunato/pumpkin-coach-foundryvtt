import { expect, test } from 'vitest'
import { attackOutcome, attackVirtue, critFormula, d20Outcome, isRanged, weaponIcon } from '../../scripts/sheet/attack.mjs'

test('a ranged weapon is read from its name or its range note', () => {
  expect(isRanged({ name: 'Pea shooter', description: '<p>d4 damage. Range: across the kitchen.</p>' })).toBe(true)
  expect(isRanged({ name: 'Toy crossbow' })).toBe(true)
  expect(isRanged({ name: 'Rolling pin', description: 'Heavy.' })).toBe(false)
  expect(isRanged({ name: 'Rainbow ladle' })).toBe(false)
  expect(attackVirtue({ name: 'Sling of socks' })).toBe('grace')
  expect(attackVirtue({ name: 'Wooden spoon' })).toBe('resolve')
})

test('a 1 is a critical hit, a 20 always misses; otherwise at or under the Virtue hits', () => {
  expect(attackOutcome(1, 0)).toEqual({ critical: true, fumble: false, success: true })
  expect(attackOutcome(8, 8)).toEqual({ critical: false, fumble: false, success: true })
  expect(attackOutcome(9, 8)).toEqual({ critical: false, fumble: false, success: false })
  expect(attackOutcome(20, 25)).toEqual({ critical: false, fumble: true, success: false })
})

test('a natural 1 always succeeds and a natural 20 always fails, whatever the value', () => {
  expect(d20Outcome(1, 0)).toEqual({ natural: 1, success: true })
  expect(d20Outcome(1, 12)).toEqual({ natural: 1, success: true })
  expect(d20Outcome(20, 20)).toEqual({ natural: 20, success: false })
  expect(d20Outcome(20, 3)).toEqual({ natural: 20, success: false })
  expect(d20Outcome(12, 12)).toEqual({ natural: null, success: true })
  expect(d20Outcome(13, 12)).toEqual({ natural: null, success: false })
  // The total is the die kept by advantage or disadvantage, so a kept 1 or 20 counts the same.
  expect(d20Outcome('1', '9').natural).toBe(1)
})

test('a critical hit rolls two of the damage dice', () => {
  expect(critFormula('1d6')).toBe('2d6')
  expect(critFormula('d8')).toBe('2d8')
  expect(critFormula('2d4')).toBe('4d4')
  expect(critFormula('1d6+1')).toBe('(1d6+1) + (1d6+1)')
  expect(critFormula('')).toBe('')
})

test("a weapon macro's picture: its own, else Foundry's weapon art by the words in its name", () => {
  expect(weaponIcon({ name: 'Toy crossbow', img: 'icons/svg/item-bag.svg' })).toBe('icons/weapons/crossbows/crossbow-heavy.webp')
  expect(weaponIcon({ name: 'Butter knife' })).toBe('icons/tools/cooking/knife-chef-steel-brown.webp')
  expect(weaponIcon({ name: 'Grandpa\'s walking stick' })).toBe('icons/weapons/staves/staff-forked-wood.webp')
  expect(weaponIcon({ name: 'Mystery thing' })).toBe('icons/weapons/swords/shortsword-broad.webp')
  expect(weaponIcon({ name: 'Toy crossbow', img: 'worlds/mine/crossbow.png' })).toBe('worlds/mine/crossbow.png')
})
