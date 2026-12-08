// The Damage page's attacker picker (sheet/attacker-rules.mjs): who may be picked, in groups, and each one's
// attacks. Invented names only.
import { expect, test } from 'vitest'
import { IN_NO_FOLDER, ON_SCENE, attackerGroups, attacksOf } from '../../scripts/sheet/attacker-rules.mjs'

const folders = [{ id: 'pantry', name: 'Pantry', parent: null }, { id: 'shelf', name: 'Top shelf', parent: 'pantry' }, { id: 'cellar', name: 'Cellar', parent: null }]

test('the tokens on the scene come first, by name, then the sidebar by folder path, those in no folder last', () => {
  const groups = attackerGroups({
    scene: [{ value: 'Scene.a.Token.t2', name: 'Teapot 2' }, { value: 'Scene.a.Token.t1', name: 'Teapot 1' }, { value: 'mug', name: 'Mug' }],
    npcs: [
      { id: 'jug', name: 'Jug', folder: 'shelf' },
      { id: 'urn', name: 'Urn', folder: null },
      { id: 'cask', name: 'Cask', folder: 'cellar' },
      { id: 'beaker', name: 'Beaker', folder: 'shelf' },
      { id: 'gone', name: 'Flask', folder: 'deleted-folder' }
    ],
    folders,
    lang: 'en'
  })
  expect(groups.map(g => g.key)).toEqual([ON_SCENE, 'cellar', 'shelf', IN_NO_FOLDER])
  expect(groups[0]).toMatchObject({ scene: true, path: null })
  expect(groups[0].rows.map(r => r.name)).toEqual(['Mug', 'Teapot 1', 'Teapot 2'])
  expect(groups.find(g => g.key === 'shelf')).toMatchObject({ path: 'Pantry / Top shelf' })
  expect(groups.find(g => g.key === 'shelf').rows.map(r => r.value)).toEqual(['beaker', 'jug'])
  // A folder the world no longer has counts as none.
  expect(groups.at(-1).rows.map(r => r.name)).toEqual(['Flask', 'Urn'])
})

test("a linked token's actor is listed once, on the scene; nobody, no groups", () => {
  const groups = attackerGroups({ scene: [{ value: 'mug', name: 'Mug' }, { value: 'mug', name: 'Mug' }], npcs: [{ id: 'mug', name: 'Mug', folder: 'pantry' }], folders, lang: 'en' })
  expect(groups).toEqual([{ key: ON_SCENE, scene: true, path: null, rows: [{ value: 'mug', name: 'Mug' }] }])
  expect(attackerGroups()).toEqual([])
})

test('an attack is a thing or feature with a damage die, no thing of uses, in the sheet order', () => {
  const die = (size, n = 1, bonus = '') => ({ diceNum: n, diceSize: size, diceBonus: bonus })
  const items = [
    { id: 'b', name: 'Rolling pin', type: 'item', sort: 200, system: { roll: die('d6') } },
    { id: 'a', name: 'Sharp whisk', type: 'feature', sort: 100, system: { roll: die('d4', 2, '1') } },
    { id: 'c', name: 'Tonic', type: 'item', sort: 50, system: { roll: die('d4') }, flags: { 'pumpkin-coach': { uses: { max: 3 } } } },
    { id: 'd', name: 'Apron', type: 'item', sort: 10, system: { roll: die('') } },
    { id: 'e', name: 'Steam', type: 'spell', sort: 5, system: {} },
    { id: 'f', name: 'Butter knife', type: 'item', sort: 200, system: { roll: die('d8') } }
  ]
  expect(attacksOf(items)).toEqual([
    { id: 'a', name: 'Sharp whisk', formula: '2d4 + 1' },
    { id: 'f', name: 'Butter knife', formula: '1d8' },
    { id: 'b', name: 'Rolling pin', formula: '1d6' }
  ])
  expect(attacksOf()).toEqual([])
})
