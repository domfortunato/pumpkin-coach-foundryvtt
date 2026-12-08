// The GM's Apply on a Gift ability's or a spell's card (sheet/area-damage.mjs), its pure rules
// (sheet/damage-rules.mjs): which cards hand out damage, how much, and the Virtue a Princess tests.
// Invented words only.
import { expect, test } from 'vitest'
import { areaDamage, saveVirtueOf } from '../../scripts/sheet/damage-rules.mjs'

test('a Gift Dice card for an ability whose words mention damage hands out its sum; any other card nothing', () => {
  const steam = { name: 'Kettle Whistle', text: 'A jet of steam scalds the room: [SUM] Damage to all near.' }
  expect(areaDamage({ name: 'gift-dice', data: { n: 2, sum: 7, ability: steam }, total: 7 })).toBe(7)
  // The sum kept on the card is what it hands out.
  expect(areaDamage({ name: 'gift-dice', data: { n: 2, sum: 9, ability: steam }, total: 4 })).toBe(9)
  expect(areaDamage({ name: 'gift-dice', data: { n: 2, sum: 7, ability: { name: 'Tea Leaves', text: 'Read [SUM] futures.' } } })).toBe(null)
  // Other, with no ability, hands out nothing.
  expect(areaDamage({ name: 'gift-dice', data: { n: 2, sum: 7 } })).toBe(null)
  expect(areaDamage({ name: 'attack', data: { text: 'damage' }, total: 3 })).toBe(null)
  expect(areaDamage()).toBe(null)
})

test("a spell's card whose words mention damage hands out its roll's total", () => {
  expect(areaDamage({ name: 'spell', data: { spell: 'Saucepan Storm', text: 'Pans rain down for 11 damage.' }, total: 11 })).toBe(11)
  expect(areaDamage({ name: 'spell', data: { spell: 'Saucepan Storm', text: 'Pans rain down for 11 damage.' }, total: null })).toBe(null)
  expect(areaDamage({ name: 'spell', data: { spell: 'Polish', text: 'The silver shines.' }, total: 5 })).toBe(null)
  // "damaged" is no mention of damage dealt.
  expect(areaDamage({ name: 'spell', data: { spell: 'Mend', text: 'A damaged cup is whole again.' }, total: 5 })).toBe(null)
})

test("a Princess tests the Virtue a spell's Save names, GRACE when it names none", () => {
  expect(saveVirtueOf('WITS')).toBe('wits')
  expect(saveVirtueOf('Resolve')).toBe('resolve')
  expect(saveVirtueOf(' GRACE ')).toBe('grace')
  expect(saveVirtueOf('')).toBe('grace')
  expect(saveVirtueOf(null)).toBe('grace')
  expect(saveVirtueOf('none')).toBe('grace')
})
