// The one-time armor upgrade's pure half, over invented things.
import { expect, test } from 'vitest'
import { dealtArmorValue, upgradeUpdates } from '../../scripts/data/armor-upgrade.mjs'

const thing = (id, name, source, system = {}) => ({ _id: id, name, type: 'item', system: { armor: 0, equipped: false, ...system }, flags: { 'pumpkin-coach': { source } } })

test('a dealt armor or shield gets its class Armor by the word in its name', () => {
  expect(dealtArmorValue('Light tea apron')).toBe(1)
  expect(dealtArmorValue('Heavy pan coat')).toBe(2)
  expect(dealtArmorValue('Shield')).toBe(1)
  expect(dealtArmorValue('Tea cosy')).toBe(0)
})

test('dealt armor and the dealt weapon are equipped; bought, given or valued things are left alone', () => {
  const updates = upgradeUpdates([
    thing('a', 'Light tea apron', 'armor'),
    thing('b', 'Shield', 'armor'),
    thing('c', 'Rolling pin', 'weapon'),
    thing('d', 'Heavy pan coat', 'armor', { armor: 2, equipped: false }),
    thing('e', 'Light tea apron', 'market'),
    thing('f', 'Teapot', 'kit'),
    { _id: 'g', name: 'Brave', type: 'feature', system: {}, flags: {} }
  ])
  expect(updates).toEqual([
    { _id: 'a', 'system.armor': 1, 'system.equipped': true },
    { _id: 'b', 'system.armor': 1, 'system.equipped': true },
    { _id: 'c', 'system.equipped': true }
  ])
})
