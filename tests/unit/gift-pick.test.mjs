// The Gift picker's rules (chargen/gift-pick.mjs; Air Bladder's background picker, ported) and the roll
// that skips a Gift the GM switched off (fields.mjs ctx.take). Invented Gifts only; no book text here.
import { expect, test } from 'vitest'
import { RANDOM_GIFT, bookOfGift, giftPickGroups, giftSwitchId, isGiftOff, pickedGift, tagline, toggledOff } from '../../scripts/chargen/gift-pick.mjs'
import { SKIP_TRIES, blankRecord, context, FIELDS } from '../../scripts/chargen/fields.mjs'
import { TABLES } from '../../scripts/chargen/rules.mjs'
import { chargenFakes, chargenWorld, rows } from './stand-ins.mjs'

const GIFTS = [
  { n: 2, key: 'goldcup', name: 'Gold Cup', intro: 'You have a gold cup. It shines at night!' },
  { n: 1, key: 'silspoon', name: 'Silver Spoon', intro: 'You have a silver spoon. It stirs.' },
  { n: 9, key: 'copkettle', name: 'Copper Kettle', intro: 'A kettle that sings' },
  { n: 11, key: null, name: 'Tin Whistle', intro: '' }
]

test('a tagline is the first sentence of the introduction, or the whole when it has no full stop', () => {
  expect(tagline('You have a gold cup. It shines at night!')).toBe('You have a gold cup.')
  expect(tagline('Does it whistle?  It does.')).toBe('Does it whistle?')
  expect(tagline('  A kettle\nthat sings  ')).toBe('A kettle that sings')
  expect(tagline('')).toBe('')
  expect(tagline(null)).toBe('')
})

test('each Gift is grouped under its book, the core book first, each group by number', () => {
  expect([1, 8, 9, 10, 11, 99].map(bookOfGift)).toEqual(['core', 'core', 'dragon', 'dragon', 'bog', 'core'])
  const groups = giftPickGroups(GIFTS)
  expect(groups.map(g => g.book)).toEqual(['core', 'dragon', 'bog'])
  expect(groups[0].gifts.map(g => g.name)).toEqual(['Silver Spoon', 'Gold Cup'])
  expect(groups[0].gifts[1]).toEqual({ n: 2, key: 'goldcup', name: 'Gold Cup', intro: 'You have a gold cup. It shines at night!', tagline: 'You have a gold cup.', off: false, taken: null })
  // A book with no Gift built has no group.
  expect(giftPickGroups(GIFTS.slice(0, 2)).map(g => g.book)).toEqual(['core'])
})

test('a Gift switched off is left out, but the GM sees it marked off', () => {
  const off = new Set(['goldcup', '#11'])
  expect(giftPickGroups(GIFTS, { off }).flatMap(g => g.gifts).map(g => g.n)).toEqual([1, 9])
  const seen = giftPickGroups(GIFTS, { off, showOff: true }).flatMap(g => g.gifts)
  expect(seen.map(g => [g.n, g.off])).toEqual([[1, false], [2, true], [9, false], [11, true]])
})

test('a Gift is switched off by its key, or by its number when it has none', () => {
  expect(giftSwitchId({ key: 'goldcup', n: 2 })).toBe('goldcup')
  expect(giftSwitchId({ key: null, n: 11 })).toBe('#11')
  expect(giftSwitchId({})).toBe(null)
  expect(isGiftOff(new Set(['goldcup']), { key: 'goldcup', n: 2 })).toBe(true)
  expect(isGiftOff(new Set(['#2']), { key: 'goldcup', n: 2 })).toBe(true)
  expect(isGiftOff(new Set(['goldcup']), { key: 'silspoon', n: 1 })).toBe(false)
  expect(isGiftOff(undefined, { key: 'goldcup', n: 2 })).toBe(false)
})

test('a toggle switches a Gift off or on again, and never the last one off', () => {
  const all = GIFTS.map(g => ({ key: g.key, n: g.n }))
  const off = toggledOff(new Set(), { key: 'goldcup', n: 2 }, all)
  expect([...off]).toEqual(['goldcup'])
  // On again: by its key and its number both.
  expect([...toggledOff(new Set(['goldcup', '#2']), { key: 'goldcup', n: 2 }, all)]).toEqual([])
  expect([...toggledOff(new Set(), { key: null, n: 11 }, all)]).toEqual(['#11'])
  // Three off; the fourth, the last on, is refused.
  const three = new Set(['goldcup', 'silspoon', '#11'])
  expect(toggledOff(three, { key: 'copkettle', n: 9 }, all)).toBe(null)
  // The set given is never changed.
  expect([...three]).toEqual(['goldcup', 'silspoon', '#11'])
})

test('the answer is read from the Gifts the picker was built from', () => {
  const groups = giftPickGroups(GIFTS)
  expect(pickedGift(RANDOM_GIFT, groups)).toEqual({ random: true })
  expect(pickedGift('2', groups)).toEqual({ n: 2, key: 'goldcup' })
  expect(pickedGift('11', groups)).toEqual({ n: 11, key: null })
  // A value on no row, or a Gift switched off while the picker was open, chooses nothing.
  expect(pickedGift('7', groups)).toBe(false)
  expect(pickedGift('2', groups, new Set(['goldcup']))).toBe(false)
  expect(pickedGift('', groups)).toBe(false)
  expect(pickedGift(undefined, groups)).toBe(false)
})

test('the Gift step rolls again when it lands on a Gift switched off, and takes a chosen one whatever', async () => {
  const world = { ...chargenWorld(), [TABLES.gift]: rows(['1 Silver Spoon|You have a SILVER SPOON. It stirs.', '2 Gold Cup|You have a GOLD CUP. It shines.', '3 Pewter Thimble|You have a PEWTER THIMBLE. It taps.']) }
  const giftOff = ({ n }) => n === 1 || n === 2
  const record = blankRecord({ honorific: 'Princess' })
  const ctx = context({ ...chargenFakes(world), giftOff }, record)
  await FIELDS.gift.roll(ctx)
  expect(record.gift.n).toBe(3)
  expect(ctx.steps.find(s => s.key === 'gift')).toMatchObject({ roll: 3, text: 'Pewter Thimble' })
  // A row taken by number is never refused: the GM, or a step picked by hand, chose it.
  const picked = blankRecord({ honorific: 'Princess' })
  await FIELDS.gift.roll(context({ ...chargenFakes(world), giftOff }, picked), { value: 1 })
  expect(picked.gift.n).toBe(1)
})

test('past the tries, a Gift still on is taken at random and the step shows no roll', async () => {
  const world = { ...chargenWorld(), [TABLES.gift]: rows(['1 Silver Spoon|You have a SILVER SPOON. It stirs.', '2 Gold Cup|You have a GOLD CUP. It shines.']) }
  // A draw that always lands on Gift 1, which is off.
  const fakes = chargenFakes(world)
  let draws = 0
  const draw = async (table, opts = {}) => {
    if (table === TABLES.gift && !Number.isInteger(opts.value)) {
      draws++
      return { ...world[table][0], total: 1 }
    }
    return fakes.draw(table, opts)
  }
  const record = blankRecord({ honorific: 'Princess' })
  const ctx = context({ ...fakes, draw, giftOff: ({ n }) => n === 1 }, record)
  await FIELDS.gift.roll(ctx)
  expect(draws).toBe(SKIP_TRIES + 1)
  expect(record.gift.n).toBe(2)
  expect(ctx.steps.find(s => s.key === 'gift')).toMatchObject({ roll: null, text: 'Gold Cup' })
})

test('with no Gift switched off, the context rolls as before', async () => {
  const record = blankRecord({ honorific: 'Princess' })
  const ctx = context(chargenFakes(chargenWorld()), record)
  expect(ctx.giftOff({ key: 'silspoon', n: 1 })).toBe(false)
  await FIELDS.gift.roll(ctx)
  expect(record.gift.n).toBe(1)
})
