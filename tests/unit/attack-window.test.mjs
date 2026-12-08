// A Princess's Attack window, its pure rules (sheet/attack.mjs): the weapons offered, the one it opens
// on, Improvised's die, the targets' groups and the Target fold's head. Invented names only.
import { expect, test } from 'vitest'
import { IMPROVISED, IMPROVISED_FORMULA, UNARMED, UNARMED_FORMULA, attackChoices, attackTargetGroups, critFormula, improvisedFormula, openingWeapon, targetHead } from '../../scripts/sheet/attack.mjs'

test('her weapons come first, each with its way, then Improvised (a d4) and Unarmed (1), both at hand', () => {
  const choices = attackChoices([
    { id: 'pin', name: 'Rolling pin', formula: '1d6', description: '' },
    { id: 'peas', name: 'Pea shooter', formula: '1d4', description: '<p>A ranged toy.</p>' }
  ])
  expect(choices).toEqual([
    { id: 'pin', name: 'Rolling pin', formula: '1d6', virtue: 'resolve' },
    { id: 'peas', name: 'Pea shooter', formula: '1d4', virtue: 'grace' },
    { id: IMPROVISED, name: '', formula: IMPROVISED_FORMULA, virtue: 'resolve' },
    { id: UNARMED, name: '', formula: UNARMED_FORMULA, virtue: 'resolve' }
  ])
  expect(IMPROVISED_FORMULA).toBe('1d4')
  expect(UNARMED_FORMULA).toBe('1')
  // With no weapon, she still has the two.
  expect(attackChoices().map(c => c.id)).toEqual([IMPROVISED, UNARMED])
})

test('the window opens on the weapon asked for, else the last one used, else the first', () => {
  const choices = attackChoices([{ id: 'pin', name: 'Rolling pin', formula: '1d6' }, { id: 'ladle', name: 'Ladle', formula: '1d4' }])
  expect(openingWeapon(choices, { preselect: 'ladle', last: 'pin' })).toBe('ladle')
  expect(openingWeapon(choices, { preselect: 'gone', last: UNARMED })).toBe(UNARMED)
  expect(openingWeapon(choices, { last: 'gone' })).toBe('pin')
  expect(openingWeapon(attackChoices())).toBe(IMPROVISED)
  expect(openingWeapon([])).toBe(null)
})

test("Improvised rolls the die typed when it can be rolled, else a d4; Unarmed's 1 doubles on a critical", () => {
  const valid = f => /^\d*d\d+$|^\d+$/.test(f)
  expect(improvisedFormula(' 1d6 ', valid)).toBe('1d6')
  expect(improvisedFormula('a spoon', valid)).toBe('1d4')
  expect(improvisedFormula('', valid)).toBe('1d4')
  expect(improvisedFormula('1d8')).toBe('1d4')
  expect(critFormula(UNARMED_FORMULA)).toBe('(1) + (1)')
})

test('targets: Others then Princesses, each by name and once, her own left out, a linked actor ticked by any token', () => {
  const groups = attackTargetGroups([
    { value: 'Scene.s.Token.t2', name: 'Teapot 2', princess: false, token: 'Scene.s.Token.t2', targeted: false },
    { value: 'me', name: 'Clementine', princess: true, token: 'Scene.s.Token.me', targeted: true },
    { value: 'Scene.s.Token.t1', name: 'Teapot 1', princess: false, token: 'Scene.s.Token.t1', targeted: true },
    { value: 'jug', name: 'Jug', princess: false, token: 'Scene.s.Token.j1', targeted: false },
    { value: 'jug', name: 'Jug', princess: false, token: 'Scene.s.Token.j2', targeted: true },
    { value: 'friend', name: 'Apricot', princess: true, token: 'Scene.s.Token.f', targeted: false },
    { value: '', name: 'A pile', princess: false, token: 'Scene.s.Token.p', targeted: false }
  ], { own: 'me', lang: 'en' })
  expect(groups.map(g => g.key)).toEqual(['others', 'princesses'])
  expect(groups[0].rows.map(r => [r.name, r.targeted])).toEqual([['Jug', true], ['Teapot 1', true], ['Teapot 2', false]])
  expect(groups[0].rows.find(r => r.value === 'jug').token).toBe('Scene.s.Token.j1')
  expect(groups[1].rows).toEqual([{ value: 'friend', name: 'Apricot', token: 'Scene.s.Token.f', targeted: false }])
  expect(attackTargetGroups([{ value: 'me', name: 'Clementine', princess: true }], { own: 'me' })).toEqual([])
  expect(attackTargetGroups()).toEqual([])
})

test("the Target fold's head: nobody, one name, or the first name and how many more", () => {
  expect(targetHead([])).toBe(null)
  expect(targetHead()).toBe(null)
  expect(targetHead(['Teapot 1'])).toEqual({ name: 'Teapot 1', more: 0 })
  expect(targetHead(['Teapot 1', 'Jug', 'Apricot'])).toEqual({ name: 'Teapot 1', more: 2 })
})
