import { expect, test } from 'vitest'
import { AILING_DEFAULT, D20, D20_DEFAULT, D20_MODES, attackOutcome, attackVirtue, critFormula, d20Outcome, isRanged, modeButtons, weaponIcon } from '../../scripts/sheet/attack.mjs'

test("the d20's three ways, in order: advantage keeps the lower die, disadvantage the higher", () => {
  expect(D20).toEqual({ advantage: '2d20kl', normal: '1d20', disadvantage: '2d20kh' })
  expect(D20_MODES).toEqual(['advantage', 'normal', 'disadvantage'])
})

test('only the preset way submits, so Enter never takes advantage', () => {
  const plain = modeButtons()
  expect(plain.map(b => b.action)).toEqual(['advantage', 'normal', 'disadvantage'])
  expect(plain.map(b => b.label)).toEqual(['PUMPKINCOACH.Sheet.Roll.advantage', 'PUMPKINCOACH.Sheet.Roll.normal', 'PUMPKINCOACH.Sheet.Roll.disadvantage'])
  expect(plain.map(b => [b.type, b.default])).toEqual([['button', false], ['submit', true], ['button', false]])
  expect(plain.some(b => 'callback' in b)).toBe(false)
  const ailing = modeButtons(null, 'disadvantage')
  expect(ailing.map(b => [b.type, b.default])).toEqual([['button', false], ['button', false], ['submit', true]])
})

test('the preset way is filled with the accent, the way an Ailment made the default glows in its place, and no other wears a mark', () => {
  expect(AILING_DEFAULT).toBe('pc-ailing-default')
  expect(D20_DEFAULT).toBe('pc-d20-default')
  const ailing = modeButtons(null, 'disadvantage', { ailing: true })
  expect(ailing.map(b => b.class ?? null)).toEqual([null, null, 'pc-ailing-default'])
  // A preset not from an Ailment, or a plain dialog's, is filled.
  expect(modeButtons(null, 'disadvantage').map(b => b.class ?? null)).toEqual([null, null, 'pc-d20-default'])
  expect(modeButtons().map(b => b.class ?? null)).toEqual([null, 'pc-d20-default', null])
  // With a callback too (the attack and first aid dialogs).
  expect(modeButtons(mode => mode, 'disadvantage', { ailing: true }).map(b => b.class ?? null)).toEqual([null, null, 'pc-ailing-default'])
  expect(modeButtons(mode => mode).map(b => b.class ?? null)).toEqual([null, 'pc-d20-default', null])
})

test("with a callback, each way's button answers it with its own mode", () => {
  const seen = []
  const buttons = modeButtons((mode, event, button) => { seen.push([mode, event, button]); return { mode } })
  const event = { type: 'click' }
  const button = { name: 'kettle' }
  expect(buttons.map(b => b.callback(event, button))).toEqual([{ mode: 'advantage' }, { mode: 'normal' }, { mode: 'disadvantage' }])
  expect(seen).toEqual([['advantage', event, button], ['normal', event, button], ['disadvantage', event, button]])
})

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
