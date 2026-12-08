// Who a hit may land on (damage-rules.mjs damageTargetGroups, targetValueOfToken): the Damage page's
// and a card's Apply picker's folds, built from stand-in actors, tokens and folders. Invented kitchen
// names throughout; no book text here.
import { describe, expect, test } from 'vitest'
import { IN_COMBAT, NO_FOLDER, damageTargetGroups, targetValueOfToken } from '../../scripts/sheet/damage-rules.mjs'

const folders = [
  { id: 'party', name: 'Party', parent: null },
  { id: 'others', name: 'Other Characters', parent: null },
  { id: 'scullery', name: 'Scullery Raid', parent: 'others' },
  { id: 'attic', name: 'Attic', parent: null },
  { id: 'empty', name: 'Cellar', parent: null }
]
const princesses = [
  { id: 'p-tansy', name: 'Princess Tansy', folder: 'party' },
  { id: 'p-fern', name: 'Princess Fern', folder: 'party' },
  { id: 'p-bench', name: 'Princess Clove', folder: null }
]
/** A token on the scene: `actor` its sidebar actor's id, `type` and `folder` that actor's. */
const token = (id, name, { actor = 'goblin', type = 'npc', folder = 'scullery', linked = false } = {}) =>
  ({ uuid: `Scene.oven.Token.${id}`, name, actorId: actor, linked, type, folder })
const build = (over = {}) => damageTargetGroups({ princesses, folders, party: 'party', lang: 'en', ...over })
const names = group => group.rows.map(r => r.name)

describe('damageTargetGroups', () => {
  test('the Party fold first, then by path, nested folders by their whole path, no folder last; names within', () => {
    const groups = build({
      tokens: [
        token('t1', 'Saucepan Goblin'),
        token('t2', 'Whisk Wraith', { actor: 'wraith', folder: 'attic' }),
        token('t3', 'Crumb Imp', { actor: 'imp', folder: null })
      ]
    })
    expect(groups.map(g => [g.key, g.path, g.party])).toEqual([
      ['party', 'Party', true],
      ['attic', 'Attic', false],
      ['scullery', 'Other Characters / Scullery Raid', false],
      [NO_FOLDER, null, false]
    ])
    expect(names(groups[0])).toEqual(['Princess Fern', 'Princess Tansy'])
    expect(names(groups[3])).toEqual(['Crumb Imp', 'Princess Clove'])
  })

  test('a folder with nobody in it, and one whose characters have no token on the scene, is left out', () => {
    const groups = build({ tokens: [] })
    expect(groups.map(g => g.key)).toEqual(['party', NO_FOLDER])
    expect(groups.some(g => g.key === 'empty' || g.key === 'scullery')).toBe(false)
  })

  test("a Princess's row is her actor; an unlinked token is itself, lit by its own uuid", () => {
    const [party, scullery] = build({ tokens: [token('t1', 'Saucepan Goblin')] })
    expect(party.rows[0]).toEqual({ value: 'p-fern', name: 'Princess Fern', token: null })
    expect(scullery.rows).toEqual([{ value: 'Scene.oven.Token.t1', name: 'Saucepan Goblin', token: 'Scene.oven.Token.t1' }])
  })

  test('copies of one name are numbered in their order on the scene; a renamed token keeps its own name', () => {
    const groups = build({
      tokens: [
        token('t1', 'Saucepan Goblin'),
        token('t2', 'Saucepan Goblin'),
        token('t3', 'Kettle Grump'),
        token('t4', 'Saucepan Goblin')
      ]
    })
    const scullery = groups.find(g => g.key === 'scullery')
    expect(scullery.rows.map(r => [r.value, r.name])).toEqual([
      ['Scene.oven.Token.t3', 'Kettle Grump'],
      ['Scene.oven.Token.t1', 'Saucepan Goblin 1'],
      ['Scene.oven.Token.t2', 'Saucepan Goblin 2'],
      ['Scene.oven.Token.t4', 'Saucepan Goblin 3']
    ])
  })

  test('the number is put by the language given, and ten sorts after two', () => {
    const tokens = Array.from({ length: 10 }, (_, i) => token(`t${i + 1}`, 'Ladle Bat'))
    const scullery = build({ tokens, numbered: (name, n) => `${name} #${n}` }).find(g => g.key === 'scullery')
    expect(scullery.rows.map(r => r.name).slice(0, 3)).toEqual(['Ladle Bat #1', 'Ladle Bat #2', 'Ladle Bat #3'])
    expect(scullery.rows.at(-1).name).toBe('Ladle Bat #10')
  })

  test("a linked token is its actor, listed once at its first token; a Princess's token and a pile's are no rows of their own", () => {
    const groups = build({
      tokens: [
        token('t1', 'Head Cook', { actor: 'cook', linked: true }),
        token('t2', 'Head Cook', { actor: 'cook', linked: true }),
        token('t3', 'Princess Tansy', { actor: 'p-tansy', type: 'character', folder: 'party', linked: true }),
        token('t4', 'Bread Bin', { actor: 'bin', type: 'pile' }),
        token('t5', 'Lost Spoon', { actor: 'gone', type: null })
      ]
    })
    const scullery = groups.find(g => g.key === 'scullery')
    expect(scullery.rows).toEqual([{ value: 'cook', name: 'Head Cook', token: 'Scene.oven.Token.t1' }])
    expect(groups.find(g => g.key === 'party').rows.map(r => r.value)).toEqual(['p-fern', 'p-tansy'])
    expect(groups.flatMap(g => g.rows).length).toBe(4)
  })

  test('no Party folder, or a folder that is gone: no fold is first, and its actors are in no folder', () => {
    const groups = damageTargetGroups({ princesses: [{ id: 'p', name: 'Princess Sorrel', folder: 'vanished' }], folders, party: null })
    expect(groups).toEqual([{ key: NO_FOLDER, path: null, party: false, rows: [{ value: 'p', name: 'Princess Sorrel', token: null }] }])
    expect(damageTargetGroups()).toEqual([])
  })
})

describe('the In combat fold', () => {
  const tokens = [
    token('t1', 'Saucepan Goblin'),
    token('t2', 'Saucepan Goblin'),
    token('t3', 'Head Cook', { actor: 'cook', linked: true }),
    token('t4', 'Head Cook', { actor: 'cook', linked: true }),
    token('t5', 'Bread Bin', { actor: 'bin', type: 'pile' })
  ]
  const tansy = token('t9', 'Princess Tansy', { actor: 'p-tansy', type: 'character', folder: 'party', linked: true })

  test("first and in the tracker's order, each row the same as in its folder's fold, a linked actor once", () => {
    const groups = build({ tokens, combatants: [tokens[1], tokens[3], tansy, tokens[2], tokens[4]] })
    const [combat, party] = groups
    expect([combat.key, combat.path, combat.party, combat.combat]).toEqual([IN_COMBAT, null, false, true])
    expect(combat.rows).toEqual([
      { value: 'Scene.oven.Token.t2', name: 'Saucepan Goblin 2', token: 'Scene.oven.Token.t2' },
      { value: 'cook', name: 'Head Cook', token: 'Scene.oven.Token.t3' },
      { value: 'p-tansy', name: 'Princess Tansy', token: null }
    ])
    expect(party.key).toBe('party')
    const folders = groups.slice(1).flatMap(g => g.rows)
    for (const row of combat.rows) expect(folders).toContainEqual(row)
    // The fold's rows are copies: the folder's fold keeps its own.
    expect(combat.rows[2]).not.toBe(party.rows.find(r => r.value === 'p-tansy'))
  })

  test('a token on another scene is left out, a Princess is not; nobody listed in combat, no fold', () => {
    const elsewhere = { ...token('x1', 'Saucepan Goblin'), uuid: 'Scene.larder.Token.x1' }
    const groups = build({ tokens, combatants: [elsewhere, { ...tansy, uuid: 'Scene.larder.Token.x2' }] })
    expect(groups[0].key).toBe(IN_COMBAT)
    expect(groups[0].rows.map(r => r.value)).toEqual(['p-tansy'])
    expect(build({ tokens, combatants: [elsewhere] }).some(g => g.key === IN_COMBAT)).toBe(false)
    expect(build({ tokens }).some(g => g.key === IN_COMBAT)).toBe(false)
  })

  test("a combatant with no token is its actor's row, when that actor is listed", () => {
    const actorOnly = { uuid: null, name: 'Head Cook', actorId: 'cook', linked: true, type: 'npc' }
    const groups = build({ tokens, combatants: [actorOnly, { ...actorOnly, actorId: 'p-fern', type: 'character' }] })
    expect(groups[0].rows.map(r => r.value)).toEqual(['cook', 'p-fern'])
  })
})

describe('targetValueOfToken', () => {
  test("a Princess's token ticks her row, a linked character's its actor's, an unlinked token its own; a pile none", () => {
    expect(targetValueOfToken(token('t1', 'Princess Tansy', { actor: 'p-tansy', type: 'character', linked: true }))).toBe('p-tansy')
    expect(targetValueOfToken(token('t2', 'Head Cook', { actor: 'cook', linked: true }))).toBe('cook')
    expect(targetValueOfToken(token('t3', 'Saucepan Goblin'))).toBe('Scene.oven.Token.t3')
    expect(targetValueOfToken(token('t4', 'Bread Bin', { type: 'pile' }))).toBeNull()
    expect(targetValueOfToken(null)).toBeNull()
  })
})
