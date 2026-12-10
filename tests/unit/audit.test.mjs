// The change log's pure half: what is tracked, the entries a change makes, their lines and the fields' names.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { TRACKED, actorEntries, escapeHTML, itemAdded, itemEntries, labelOf, lineOf, stashActor, stashItem } from '../../scripts/changelog/audit.mjs'

const princess = (over = {}) => ({
  system: {
    hp: { value: 6, max: 7 },
    virtues: { resolve: { value: 9 }, grace: { value: 11 }, wits: { value: 8 } },
    armor: { value: 1 },
    level: { value: '1' },
    ailments: { weary: false, woozy: false, befuddled: false },
    trauma: { box1: false, box2: false, box3: false },
    heartDice: { heart1: false, heart2: false, heart3: false, heart4: false, extraHeart: false },
    giftDice: { gift1: false, gift2: false, gift3: false, gift4: false, extraGift: false },
    appearance: '<p>An apron.</p>',
    ...over
  }
})

const fmt = (key, data) => `${key.split('.').pop()}|${Object.entries(data).map(([k, v]) => `${k}=${v}`).join(',')}`
const label = id => `<${id}>`

test('the tracked fields are numbers and ticks, never prose', () => {
  const paths = TRACKED.map(t => t.path)
  expect(paths).toContain('system.hp.value')
  expect(paths).toContain('system.virtues.grace.value')
  expect(paths).toContain('system.giftDice.extraGift')
  expect(TRACKED.find(t => t.path === 'system.sapped')).toEqual({ path: 'system.sapped', id: 'sapped', tick: true })
  expect(paths.some(p => /appearance|personality|fairyGodmother|otherTalents/.test(p))).toBe(false)
})

test('a sheet submit sends every field; only real changes make entries', () => {
  const before = princess()
  // The whole form, as a submit sends it: most values the same, HP down, a tick, level as a number.
  const changed = { 'system.hp.value': 4, 'system.hp.max': 7, 'system.level.value': 1, 'system.ailments.woozy': true, 'system.appearance': '<p>A coat.</p>' }
  const stash = stashActor(before, changed)
  expect(Object.keys(stash)).toEqual(['system.hp.value', 'system.hp.max', 'system.level.value', 'system.ailments.woozy'])
  const after = princess({ hp: { value: 4, max: 7 }, level: { value: 1 }, ailments: { weary: false, woozy: true, befuddled: false }, appearance: '<p>A coat.</p>' })
  expect(actorEntries(stash, after)).toEqual([
    { k: 'field', id: 'hp', from: 6, to: 4 },
    { k: 'tick', id: 'ailment.woozy', on: true }
  ])
  expect(actorEntries(undefined, after)).toEqual([])
})

// Pluck Points (sheet/pluck.mjs): her Pluck is logged as a number; its ceiling, which follows it, is not.
test('a change of her Pluck is one entry, its ceiling none', () => {
  const before = princess({ pluck: { value: 2, max: 3 } })
  const stash = stashActor(before, { 'system.pluck.value': 1, 'system.pluck.max': 3 })
  expect(stash).toEqual({ 'system.pluck.value': 2 })
  expect(actorEntries(stash, princess({ pluck: { value: 1, max: 3 } }))).toEqual([{ k: 'field', id: 'pluck', from: 2, to: 1 }])
})

test('a curse ticked or unticked is one entry each, named by the GM table', () => {
  const before = princess({ curses: [2, 5] })
  const stash = stashActor(before, { 'system.curses': [5, 9] })
  expect(stash).toEqual({ 'system.curses': [2, 5] })
  const names = { 2: 'LOST SPOON', 9: 'BURNT KETTLE' }
  expect(actorEntries(stash, princess({ curses: [5, 9] }), { curseName: r => names[r] ?? '' })).toEqual([
    { k: 'curse', row: 9, name: 'BURNT KETTLE', on: true },
    { k: 'curse', row: 2, name: 'LOST SPOON', on: false }
  ])
  expect(actorEntries(stashActor(before, { 'system.curses': [5, 2] }), princess({ curses: [5, 2] }))).toEqual([])
  const opts = { format: fmt, label }
  expect(lineOf({ k: 'curse', row: 9, name: 'BURNT KETTLE', on: true }, opts)).toBe('CurseOn|name=BURNT KETTLE')
  expect(lineOf({ k: 'curse', row: 4, name: '', on: false }, opts)).toBe('CurseOff|name=CurseN|n=4')
})

test('an item: quantity and name, never its order or description', () => {
  const src = { name: 'Tin cup', sort: 100, system: { quantity: 2, description: '' } }
  expect(stashItem(src, { sort: 200, 'system.description': '<p>x</p>' })).toEqual({})
  const stash = stashItem(src, { 'system.quantity': 3, name: 'Copper cup' })
  expect(itemEntries(stash, { name: 'Copper cup', system: { quantity: 3 } })).toEqual([
    { k: 'qty', name: 'Copper cup', from: 2, to: 3 },
    { k: 'rename', from: 'Tin cup', to: 'Copper cup' }
  ])
})

test('lines come from the language and the labels; an unknown entry gives nothing', () => {
  const opts = { format: fmt, label }
  expect(lineOf({ k: 'field', id: 'hp', from: 6, to: 4 }, opts)).toBe('Field|label=<hp>,from=6,to=4')
  expect(lineOf({ k: 'field', id: 'armor', from: null, to: 2 }, opts)).toBe('Field|label=<armor>,from=—,to=2')
  expect(lineOf({ k: 'tick', id: 'trauma.box2', on: false }, opts)).toBe('Cleared|label=<trauma.box2>')
  expect(lineOf(itemAdded('Ladle', true), opts)).toBe('ItemAdded|name=Ladle')
  expect(lineOf(itemAdded('Ladle', false), opts)).toBe('ItemRemoved|name=Ladle')
  expect(lineOf({ k: 'script', html: '<b>' }, opts)).toBeNull()
  expect(escapeHTML('<b>"a" & \'b\'</b>')).toBe('&lt;b&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/b&gt;')
})

test("every tracked field's name is a language string, never the raw key (old cards' extra ticks too)", () => {
  const lang = JSON.parse(readFileSync(new URL('../../lang/en.json', import.meta.url), 'utf8'))
  const lookup = key => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), lang)
  const named = id => {
    const keys = []
    const ns = []
    const localize = k => { keys.push(k); return `L(${k})` }
    const format = (k, d) => { keys.push(k); ns.push(d?.n); return `F(${k}|${d?.n})` }
    return { text: labelOf(id, { localize, format }), keys, ns }
  }
  // Curses (rows) are named by the GM's table, never through a label.
  const ids = TRACKED.filter(t => !t.rows).map(t => t.id)
  expect(ids).toEqual(expect.arrayContaining(['heart.bonusHeart', 'heart.extraHeart', 'pluck', 'trauma.box2', 'gift.extraGift']))
  expect(ids).not.toContain('selfCare')
  // An older card's entries keep their names: the Self-Care dice and their count, no longer tracked.
  for (const id of [...ids, 'extra.heart', 'extra.gift', 'heart.care1', 'selfCare']) {
    const { text, keys, ns } = named(id)
    const sub = id.split('.')[1]
    expect(text, id).not.toBe(id)
    expect(keys.length, id).toBeGreaterThan(0)
    for (const key of keys) expect(typeof lookup(key), `${key} for ${id}`).toBe('string')
    for (const n of ns) {
      expect(n, id).toBeDefined()
      if (sub) expect(n, id).not.toBe(sub)
    }
  }
  expect(named('extra.heart').keys).toEqual(['PUMPKINCOACH.ChangeLog.ExtraHeart'])
  expect(named('extra.gift').keys).toEqual(['PUMPKINCOACH.ChangeLog.ExtraGift'])
  expect(named('heart.heart3').ns).toEqual(['III'])
  expect(named('heart.care4').ns).toEqual(['4'])
  expect(named('trauma.box1').ns).toEqual(['I'])
  // An id of no group it knows shows as itself.
  expect(labelOf('teapot.spout', { localize: k => k, format: k => k })).toBe('teapot.spout')
})

test("a consumable's uses spent: from the stored value, or from all of them when none was stored", () => {
  const key = 'flags.pumpkin-coach.uses.value'
  const fresh = stashItem({ name: '3 torches', flags: {} }, { [key]: 2, 'flags.pumpkin-coach.uses.max': 3 })
  expect(itemEntries(fresh, { name: '3 torches', flags: { 'pumpkin-coach': { uses: { value: 2, max: 3 } } } })).toEqual([{ k: 'uses', name: '3 torches', from: 3, to: 2 }])
  const spent = stashItem({ name: '3 torches', flags: { 'pumpkin-coach': { uses: { value: 2, max: 3 } } } }, { [key]: 1 })
  expect(itemEntries(spent, { name: '3 torches', flags: { 'pumpkin-coach': { uses: { value: 1, max: 3 } } } })).toEqual([{ k: 'uses', name: '3 torches', from: 2, to: 1 }])
  // A plural string on the uses left (Foundry review #10): the count given is `to`.
  const opts = { format: () => 'not plural', label: x => x, plural: (k, n, d) => `${k.split('.').pop()}#${n}|${Object.entries(d).map(([a, b]) => `${a}=${b}`).join(',')}` }
  expect(lineOf({ k: 'uses', name: '3 torches', from: 2, to: 1 }, opts)).toBe('Uses#1|name=3 torches,from=2,to=1')
  expect(lineOf({ k: 'uses', name: '3 torches', from: 3, to: 2 }, opts)).toBe('Uses#2|name=3 torches,from=3,to=2')
})
