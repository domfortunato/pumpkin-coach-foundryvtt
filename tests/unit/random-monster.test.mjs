// The Monster Maker's row over invented rows: kitchen things, no book text.
import { expect, test } from 'vitest'
import { MAKER_TABLES, MONSTER_DICE, damageDie, monsterRow } from '../../scripts/monsters/monster-maker.mjs'
import { characterData } from '../../scripts/rulebook/world-actors.mjs'

const words = { lair: t => `Lair: ${t}.`, wants: t => `Wants: ${t}.`, lore: t => `Lore: ${t}` }
const drawn = ['Copper', 'Kettle', 'Steamy', 'Pantry', 'Warm crumbs', 'Hot spout', 'It whistles at dawn.']

test('seven tables, in the page order', () => {
  expect(MAKER_TABLES).toEqual(['Monster Maker 1', 'Monster Maker 2', 'Monster Maker 3', 'Monster Maker 4', 'Monster Maker 5', 'Monster Maker 6', 'Monster Maker 7'])
})

test('the damage die a d6 picks, held to the list', () => {
  expect([1, 2, 3, 4, 5, 6].map(damageDie)).toEqual(['d4', 'd6', 'd6', 'd8', 'd10', 'd12'])
  expect(damageDie(0)).toBe('d4')
  expect(damageDie(9)).toBe('d12')
  expect(MONSTER_DICE).toMatchObject({ hp: '2d6', save: '2d6+3', armor: '1d4-1' })
})

test('a row from the drawn words and the rolls', () => {
  const row = monsterRow(drawn, { hp: 7, save: 10, armor: 2, damage: 4 }, words)
  expect(row).toEqual({
    name: 'Copper Kettle',
    hp: 7,
    save: 10,
    armor: 2,
    attack: 'Hot spout (d8)',
    description: 'Lair: Steamy Pantry.\nWants: Warm crumbs.\nLore: It whistles at dawn.'
  })
})

test('numbers held to their ranges, missing words left out', () => {
  const row = monsterRow(['Copper', '', null, 'Pantry', '', '', ''], { hp: 0, save: -2, armor: 5, damage: 1 }, words)
  expect(row).toMatchObject({ name: 'Copper', hp: 1, save: 1, armor: 3, attack: '', description: 'Lair: Pantry.' })
  expect(monsterRow(drawn, { hp: 2, save: 5, armor: -1, damage: 1 }, words).armor).toBe(0)
})

test('the row makes a character with its weapon die', () => {
  const row = monsterRow(drawn, { hp: 9, save: 8, armor: 0, damage: 6 }, words)
  const data = characterData(row, { img: 'x.svg', words: { attack: 'Attack', unnamed: 'Attack', damage: n => `Damage ${n}` } })
  expect(data).toMatchObject({ name: 'Copper Kettle', type: 'npc', system: { hp: { value: 9, max: 9 }, save: { value: 8 }, armor: { value: 0 } } })
  expect(data.items).toHaveLength(1)
  expect(data.items[0]).toMatchObject({ name: 'Hot spout', system: { roll: { diceNum: 1, diceSize: 'd12' }, equipped: true } })
  expect(data.prototypeToken.actorLink).toBe(false)
})
