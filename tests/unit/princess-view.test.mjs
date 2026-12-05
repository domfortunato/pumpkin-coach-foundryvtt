// The Princess sheet's pure rules (sheet/princess-view.mjs), over invented kitchen values.
import { describe, expect, test } from 'vitest'
import { EXTRA_HEART_GIFTS } from '../../scripts/system-fields.mjs'
import { extraRows, giftSelect, giftTitle, loadNote, talentsLine } from '../../scripts/sheet/princess-view.mjs'

/** Core's HTML escaping (foundry.utils.escapeHTML): the same five characters, the same entities. */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' }
const esc = s => String(s).replace(/[&<>"']/g, c => ESC[c])

/** A language of invented sentences, formatted as core's localize fills {names}. */
const formatter = words => (key, data) => words[key].replace(/{[^}]+}/g, m => data[m.slice(1, -1)])

describe('the extra die of each row', () => {
  const heartGift = { giftChoice: { value: EXTRA_HEART_GIFTS[0] } }

  test("the Heart row's is her Gift's alone, locked, and never offered", () => {
    expect(extraRows(heartGift, heartGift).heart).toEqual({ has: true, fromGift: true, fromItem: false, give: false })
    const plain = { giftChoice: { value: 'teapot' }, extraDice: { heart: true } }
    // The GM's Bonus Die (extraDice.heart) is no extra Level die.
    expect(extraRows(plain, plain).heart).toEqual({ has: false, fromGift: false, fromItem: false, give: false })
  })

  test("the Gift row's is offered until something gives it", () => {
    expect(extraRows({}, {}).gift).toEqual({ has: false, fromGift: false, fromItem: false, give: true })
  })

  test('a grant shows its toggle; the thing she wears locks it only with no grant', () => {
    const granted = { extraDice: { gift: true } }
    expect(extraRows(granted, granted).gift).toEqual({ has: true, fromGift: false, fromItem: false, give: false })
    // The worn thing is the prepared data's alone (extraDice.fromItem), never stored.
    expect(extraRows({}, { extraDice: { fromItem: true } }).gift).toEqual({ has: true, fromGift: false, fromItem: true, give: false })
    expect(extraRows(granted, { extraDice: { gift: true, fromItem: true } }).gift).toEqual({ has: true, fromGift: false, fromItem: false, give: false })
    // Her Gift's lock is the Heart row's: the Gift row still takes the worn thing's.
    expect(extraRows(heartGift, { ...heartGift, extraDice: { fromItem: true } }).gift.fromItem).toBe(true)
  })
})

describe('the Gift select', () => {
  const rows = [
    { key: 'ladle', n: 1, name: 'Ladle Lore' },
    { key: null, n: 2, name: 'Keyless Kettle' },
    { key: 'whisk', n: 3, name: 'Whisk Wisdom' }
  ]

  test('no Gift first, then the rows with a system key, under their names', () => {
    expect(giftSelect(rows, '', 'No Gift')).toEqual([
      { value: '', label: 'No Gift' },
      { value: 'ladle', label: 'Ladle Lore' },
      { value: 'whisk', label: 'Whisk Wisdom' }
    ])
    expect(giftSelect(rows, 'whisk', 'No Gift')).toHaveLength(3)
  })

  test('a stored key not among them is offered as itself', () => {
    expect(giftSelect(rows, 'teapot', 'No Gift').at(-1)).toEqual({ value: 'teapot', label: 'teapot' })
    expect(giftSelect([], 'teapot', 'None')).toEqual([{ value: '', label: 'None' }, { value: 'teapot', label: 'teapot' }])
  })
})

describe("her Gift's title and talents", () => {
  const list = items => items.join(' + ')

  test("the GM's name, else the key, else nothing", () => {
    expect(giftTitle({ name: 'Ladle Lore', key: 'ladle' })).toBe('Ladle Lore')
    expect(giftTitle({ name: null, key: 'ladle' })).toBe('ladle')
    expect(giftTitle({})).toBe('')
    expect(giftTitle(null)).toBe('')
  })

  test('the talents joined by the language, and nothing when there are none', () => {
    expect(talentsLine({ talents: ['stirring', 'tasting'] }, list)).toBe('stirring + tasting')
    expect(talentsLine({ talents: [] }, () => { throw new Error('asked for no talents') })).toBe('')
    expect(talentsLine({}, list)).toBe('')
    expect(talentsLine(null, list)).toBe('')
  })
})

describe("the Purse's encumbrance note", () => {
  test('the sentence escaped, with one bold RESOLVE set in its place', () => {
    const format = formatter({
      'PUMPKINCOACH.Load.Resolve': '<b>PANTRY</b> ({limit})',
      'PUMPKINCOACH.Load.Note': 'Her {resolve} holds <i>"jam"</i> & up to {max}.'
    })
    const html = loadNote({ limit: '<5>', max: "'10'" }, { format, esc })
    expect(html).toBe('Her <strong>&lt;b&gt;PANTRY&lt;/b&gt; (&lt;5&gt;)</strong> holds &lt;i&gt;&quot;jam&quot;&lt;/i&gt; &amp; up to &#x27;10&#x27;.')
    expect(html.match(/<\/?[a-z]+/g)).toEqual(['<strong', '</strong'])
  })

  test('a sentence with no place for it is the sentence alone, escaped', () => {
    const format = formatter({ 'PUMPKINCOACH.Load.Resolve': 'PANTRY', 'PUMPKINCOACH.Load.Note': 'Carry <{max}> at most.' })
    expect(loadNote({ limit: 5, max: 10 }, { format, esc })).toBe('Carry &lt;10&gt; at most.')
  })
})
