// Whether a built character already holds what a Build would write (world-actors.mjs sameCharacter;
// Foundry review #9): her notes and her things' descriptions read as the server stores them.
import { expect, test } from 'vitest'
import { sameCharacter } from '../../scripts/rulebook/world-actors.mjs'

const stored = {
  name: 'Mug',
  type: 'npc',
  img: 'x.svg',
  system: { hp: { value: 1, max: 1 }, notes: '<p><strong>Attack:</strong> Slosh</p><p>Hums "tea time" when full.</p>' },
  items: [{ name: 'Slosh', type: 'item', system: { description: '<p>Spills "hot" tea.</p>' } }]
}
const fresh = {
  ...stored,
  system: { ...stored.system, notes: '<p><strong>Attack:</strong> Slosh</p><p>Hums &quot;tea time&quot; when full.</p>' },
  items: [{ ...stored.items[0], system: { description: '<p>Spills &quot;hot&quot; tea.</p>' } }]
}

test('a quote built as an entity, stored as the character, is no change', () => {
  expect(sameCharacter(stored, fresh)).toBe(true)
})

test('a change in her notes or a thing of hers still shows', () => {
  expect(sameCharacter(stored, { ...fresh, system: { ...fresh.system, notes: '<p>Hums &quot;coffee&quot;.</p>' } })).toBe(false)
  expect(sameCharacter(stored, { ...fresh, items: [{ ...fresh.items[0], system: { description: '<p>Spills &quot;cold&quot; tea.</p>' } }] })).toBe(false)
  expect(sameCharacter(stored, { ...fresh, items: [] })).toBe(false)
})
