// Review #6: a Mishap follow-up's cards keep the system's words out of their flag (a key, worded by each
// reader), and an Ailment or a named curse ticked by a follow-up gets a card of its own.
import { describe, expect, test } from 'vitest'
import { CARD_NAMES, cardView, fromWords } from '../../scripts/sheet/roll-cards.mjs'
import { absentTop, conflictsOf, inverseOf } from '../../scripts/chat/undo-rules.mjs'

// A stand-in language: every key comes back marked, so a test sees which key was asked for.
const i18n = {
  L: k => `«${k.split('.').pop()}»`,
  F: (k, d) => `«${k.split('.').pop()}»${JSON.stringify(d)}`,
  P: (k, n) => `${n} «${k.split('.').pop()}»`,
  has: () => false,
  list: ns => ns.join(' & ')
}

describe('what a card is from', () => {
  test("the words kept win; with none, a 'mishap' key is worded by the reader; else nothing", () => {
    expect(fromWords('Soup Spill', 'mishap', i18n)).toBe('Soup Spill')
    expect(fromWords('', 'mishap', i18n)).toBe('«Source»')
    expect(fromWords(undefined, 'mishap', i18n)).toBe('«Source»')
    expect(fromWords('', '', i18n)).toBe('')
    expect(fromWords('', 'teapot', i18n)).toBe('')
  })

  test("a Mishap's damage card with no row name is titled in the reader's words", () => {
    expect(cardView('damage', { source: '', sourceKey: 'mishap' }, i18n).title).toBe('«CardTitleFrom»{"source":"«Source»"}')
    expect(cardView('damage', { source: 'A falling pan' }, i18n).title).toBe('«CardTitleFrom»{"source":"A falling pan"}')
    expect(cardView('damage', { source: '' }, i18n).title).toBe('«CardTitle»')
  })

  test('the hit and the healing it brings say what they are from, worded by the reader', () => {
    const hit = cardView('damage-taken', { name: 'Clementine', source: '', sourceKey: 'mishap', taken: 2, hp: 3, max: 5 }, i18n)
    expect(hit.lines[0]).toBe('«From»{"source":"«Source»"}')
    const healed = cardView('healed', { name: 'Clementine', source: '', sourceKey: 'mishap', healed: 2, hp: 5, max: 5 }, i18n)
    expect(healed.lines[0]).toBe('«From»{"source":"«Source»"}')
    // A card from before keeps the words it stored; one from nothing has no line.
    expect(cardView('healed', { name: 'Clementine', source: 'Her Ladle', healed: 1, hp: 4, max: 5 }, i18n).lines[0]).toBe('«From»{"source":"Her Ladle"}')
    expect(cardView('damage-taken', { name: 'Clementine', source: '', taken: 1, hp: 4, max: 5 }, i18n).lines).toHaveLength(2)
  })

  test("a Mishap's healing roll is named by its row, else by the reader's words; a thing's die by the thing", () => {
    expect(cardView('item-roll', { name: '', sourceKey: 'mishap' }, i18n).name).toBe('«Source»')
    expect(cardView('item-roll', { name: 'Spoon of Broth', sourceKey: 'mishap' }, i18n).name).toBe('Spoon of Broth')
    expect(cardView('item-roll', { name: 'Pepper Mill' }, i18n).name).toBe('Pepper Mill')
  })
})

describe("a Mishap follow-up's own card", () => {
  test('is one of the cards drawn again', () => {
    expect(CARD_NAMES).toContain('mishap-mark')
  })

  test('an Ailment is named by its key, ticked or already on her', () => {
    expect(cardView('mishap-mark', { name: 'Clementine', ailment: 'weary', had: false }, i18n)).toEqual({
      icon: 'fa-solid fa-face-dizzy',
      title: '«AilmentTitle»{"name":"Clementine","ailment":"«weary»"}',
      curse: '',
      text: '',
      line: '«AilmentTicked»'
    })
    expect(cardView('mishap-mark', { name: 'Clementine', ailment: 'woozy', had: true }, i18n).line).toBe('«AilmentHad»')
  })

  test("a curse keeps the GM's row name and words, else is numbered in the reader's words", () => {
    expect(cardView('mishap-mark', { name: 'Clementine', row: 3, curse: 'CRUMBLY CRUST', text: 'Every pie falls apart.', had: false }, i18n)).toEqual({
      icon: 'fa-solid fa-skull-crossbones',
      title: '«CardTitle»{"name":"Clementine"}',
      curse: 'CRUMBLY CRUST',
      text: 'Every pie falls apart.',
      line: '«Ticked»'
    })
    expect(cardView('mishap-mark', { name: 'Clementine', row: 3, curse: '', text: '', had: true }, i18n)).toMatchObject({ curse: '«CurseN»{"n":3}', line: '«Had»' })
  })
})

describe("two follow-ups used on one roll's card, the first undone", () => {
  // A roll's card as the recorder reads it: a path is recorded at its highest part with no value (absentTop).
  const card = { uuid: 'ChatMessage.roll', flags: { 'pumpkin-coach': { card: { name: 'gift-dice' } } } }
  const get = (doc, path) => path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), doc)
  // A mark written as true where the card had nothing.
  const recordOf = (doc, leaf) => {
    const path = absentTop(leaf, p => get(doc, p) !== undefined) ?? leaf
    return { ops: [{ type: 'update', uuid: card.uuid, changes: [{ path, before: null, after: true, absent: true }] }] }
  }
  const nowOf = doc => op => Object.fromEntries(op.changes.map(({ path }) => [path, get(doc, path) ?? null]))

  test('each mark a flag of its own: the first is recorded alone, judged unchanged, and dropped alone', () => {
    const first = recordOf(card, 'flags.pumpkin-coach.followDone0')
    expect(first.ops[0].changes[0].path).toBe('flags.pumpkin-coach.followDone0')
    // The second one used since.
    const now = { ...card, flags: { 'pumpkin-coach': { ...card.flags['pumpkin-coach'], followDone0: true, followDone1: true } } }
    expect(conflictsOf(first, nowOf(now))).toEqual([])
    expect(inverseOf(first)).toEqual([{ type: 'update', uuid: card.uuid, patch: {}, drop: ['flags.pumpkin-coach.followDone0'] }])
  })

  test('under one object (the old shape) the first was recorded whole and read as written over', () => {
    const first = { ops: [{ type: 'update', uuid: card.uuid, changes: [{ path: absentTop('flags.pumpkin-coach.followDone.0', p => get(card, p) !== undefined), before: null, after: { 0: true }, absent: true }] }] }
    expect(first.ops[0].changes[0].path).toBe('flags.pumpkin-coach.followDone')
    const now = { ...card, flags: { 'pumpkin-coach': { ...card.flags['pumpkin-coach'], followDone: { 0: true, 1: true } } } }
    expect(conflictsOf(first, nowOf(now))).toHaveLength(1)
  })
})
