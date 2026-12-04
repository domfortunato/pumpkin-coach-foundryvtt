// What a Mishap asks that the system can do, read from the specs. No book text here.
import { expect, test } from 'vitest'
import { FOLLOW_KINDS, followUps, rollFollowUps } from '../../scripts/sheet/mishap-rules.mjs'
import { GIFT_SPREADS } from '../../scripts/rulebook/gifts.mjs'
import { BOOK_TABLES } from '../../scripts/rulebook/catalogue.mjs'
import { AILMENTS, VIRTUES } from '../../scripts/system-fields.mjs'

test('a face spec becomes its follow-ups', () => {
  expect(followUps({ damage: 'd4' })).toEqual([{ kind: 'damage', formula: '1d4' }])
  expect(followUps({ damage: 'd4', nearby: true })).toEqual([{ kind: 'damage', formula: '1d4', nearby: true }])
  expect(followUps({ damage: 'sum', nearby: true, test: 'grace' }, { sum: 9 })).toEqual([{ kind: 'damage', formula: '9', nearby: true, test: 'grace' }])
  expect(followUps({ heal: 'd6' })).toEqual([{ kind: 'heal', formula: '1d6' }])
  expect(followUps({ ailment: 'woozy' })).toEqual([{ kind: 'ailment', ailment: 'woozy' }])
  expect(followUps({ curse: 'random' })).toEqual([{ kind: 'curse' }])
  expect(followUps({ curse: 4 })).toEqual([{ kind: 'curse', row: 4 }])
  expect(followUps({ wounded: true })).toEqual([{ kind: 'wounded' }])
  expect(followUps({ spell: true }, { sum: 7, dice: 2 })).toEqual([{ kind: 'spell', sum: 7, dice: 2 }])
  expect(followUps(undefined)).toEqual([])
  expect(followUps({ damage: 'lots' })).toEqual([])
})

test('a roll keeps the follow-ups of each doubled face, named after its Mishap', () => {
  const spec = { 2: { damage: 'd4' }, 4: { ailment: 'weary' } }
  const doubled = [{ face: 2, mishap: { name: 'Burnt toast' } }, { face: 3, mishap: null }, { face: 4, mishap: null }]
  expect(rollFollowUps(spec, doubled, { sum: 8 })).toEqual([
    { face: 2, name: 'Burnt toast', kind: 'damage', formula: '1d4' },
    { face: 4, name: '', kind: 'ailment', ailment: 'weary' }
  ])
  expect(rollFollowUps(null, doubled)).toEqual([])
  expect(rollFollowUps(spec, null)).toEqual([])
})

test('every spec in the catalogue is one the rules read: faces 1 to 6, known keys, never the sapping face', () => {
  const specs = [...GIFT_SPREADS.map(s => [`gift ${s.n}`, s.mishaps, s.saps]), ['magic', BOOK_TABLES.find(t => t.name === 'Magic Mishaps').mishaps, BOOK_TABLES.find(t => t.name === 'Magic Mishaps').saps]]
  expect(specs.length).toBe(GIFT_SPREADS.length + 1)
  for (const [who, mishaps, saps] of specs) {
    expect(mishaps, who).toBeTruthy()
    for (const [face, spec] of Object.entries(mishaps)) {
      expect(Number(face) >= 1 && Number(face) <= 6, `${who} ${face}`).toBe(true)
      expect(Number(face), `${who} ${face}`).not.toBe(saps.face)
      const ups = followUps(spec, { sum: 5, dice: 2 })
      expect(ups.length, `${who} ${face}`).toBeGreaterThan(0)
      for (const f of ups) {
        expect(FOLLOW_KINDS.includes(f.kind), `${who} ${face}`).toBe(true)
        if (f.ailment) expect(AILMENTS.includes(f.ailment), `${who} ${face}`).toBe(true)
        if (f.test) expect(VIRTUES.includes(f.test), `${who} ${face}`).toBe(true)
        if (f.row) expect(f.row >= 1 && f.row <= 12, `${who} ${face}`).toBe(true)
      }
    }
    // Double 2s hurt, on every Gift and in magic.
    expect(followUps(mishaps[2])[0]?.kind, who).toBe('damage')
  }
})
