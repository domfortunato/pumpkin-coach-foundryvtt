/**
 * The Gift picker's rules, pure, so they are tested in Node (sheet/gift-picker.mjs draws it; the user's
 * ask, 2026-12-08: see each Gift's description while choosing it). It is Air Bladder's background
 * picker ported (`promptBackground`, `backgroundTagline`): a Random row, then the Gifts grouped under
 * the book each comes from, as Air Bladder groups backgrounds under their archetype, each row its name
 * and a tagline, the first sentence of its introduction. The Gifts and their words are the GM's tables'
 * (sheet/gift-view.mjs giftRows); nothing of a Gift lives here (CLAUDE.md, Content policy).
 *
 * The GM may switch a Gift off (Air Bladder's Warden eye, the user's "yes" the same day): the ids of the
 * Gifts switched off are kept in a world setting (chargen/gift-switch.mjs), each a Gift's system key, or
 * "#n" by its number in the Gifts table for a Gift whose name matches no key.
 */
import { GIFT_SPREADS } from '../rulebook/gifts.mjs'
import { giftHolder } from './fields.mjs'

/** The value of the picker's Random row. */
export const RANDOM_GIFT = 'random'

/** The books a Gift may come from, in the order the picker groups them: the core book, then the supplements. */
export const GIFT_BOOKS = ['core', 'dragon', 'bog']

/**
 * A Gift's tagline: the first sentence of its introduction (Air Bladder's backgroundTagline), or the
 * whole when it has no full stop; '' when it has none.
 */
export const tagline = intro => {
  const text = String(intro ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return (text.match(/^.*?[.!?](\s|$)/)?.[0] ?? text).trim()
}

/** The book a Gift of the Gifts table comes from, by its number (rulebook/gifts.mjs GIFT_SPREADS); the core book when unknown. */
export const bookOfGift = n => GIFT_SPREADS.find(s => s.n === n)?.source ?? 'core'

/** The id a Gift is switched off by: its system key, else "#n" by its number; null for neither. */
export const giftSwitchId = ({ key = null, n = null } = {}) => key || (n != null ? `#${n}` : null)

/** Whether a Gift ({ key, n }) is switched off, `off` holding the ids switched off: by its key, or by its number. */
export const isGiftOff = (off, { key = null, n = null } = {}) => Boolean(off && ((key && off.has(key)) || (n != null && off.has(`#${n}`))))

const sameGift = (a, b) => Boolean((a.key && a.key === b.key) || (a.n != null && a.n === b.n))

/**
 * The ids switched off once a Gift is toggled: on again when it was off (by its key and its number
 * both), else off. Null when switching it off would leave no Gift on (Air Bladder's "can never do
 * nothing": the Gift roll needs one). `gifts` is every Gift of the GM's table, [{ key, n }].
 * @returns {Set<string>|null}
 */
export const toggledOff = (off, gift, gifts) => {
  const next = new Set(off ?? [])
  if (isGiftOff(next, gift)) {
    if (gift.key) next.delete(gift.key)
    if (gift.n != null) next.delete(`#${gift.n}`)
    return next
  }
  if (!(gifts ?? []).some(g => !sameGift(g, gift) && !isGiftOff(next, g))) return null
  const id = giftSwitchId(gift)
  if (id) next.add(id)
  return next
}

/**
 * The picker's groups: the GM's Gifts (`rows`, giftRows: [{ n, name, intro, key }]) under their books
 * in GIFT_BOOKS' order, each group's Gifts by number, each with its tagline and whether it is off. A
 * Gift switched off is left out unless `showOff` (the GM, who sees it greyed, to turn it on again);
 * a Gift another Princess of the party has (`taken`, its ids to who has it: chargen/party-taken.mjs)
 * is listed for everyone, `taken` naming who has it ('' when no one is named), greyed and not to be
 * chosen (the user's ask, 2026-12-10); `taken` is null for one free. An empty book has no group.
 * @returns {{book: string, gifts: {n:number, key:string|null, name:string, intro:string, tagline:string, off:boolean, taken:string|null}[]}[]}
 */
export const giftPickGroups = (rows, { off = new Set(), showOff = false, taken = null } = {}) => {
  const gifts = (rows ?? [])
    .map(r => ({ n: r.n, key: r.key ?? null, name: r.name ?? '', intro: r.intro ?? '', tagline: tagline(r.intro), off: isGiftOff(off, r), taken: giftHolder(taken, r) }))
    .filter(g => showOff || !g.off)
    .sort((a, b) => a.n - b.n)
  const rank = book => (GIFT_BOOKS.includes(book) ? GIFT_BOOKS.indexOf(book) : GIFT_BOOKS.length)
  const books = [...new Set(gifts.map(g => bookOfGift(g.n)))].sort((a, b) => rank(a) - rank(b))
  return books.map(book => ({ book, gifts: gifts.filter(g => bookOfGift(g.n) === book) }))
}

/**
 * What the picker answered, read from the Gifts it was built from (Air Bladder's rule, its review #36):
 * Random; or a Gift on the list, held by no one else in the party, and on now (`off` read again, since
 * an eye may have been pressed while it was open); anything else chooses nothing (false).
 * @returns {{random: true}|{n: number, key: string|null}|false}
 */
export const pickedGift = (value, groups, off = new Set()) => {
  if (!value) return false
  if (value === RANDOM_GIFT) return { random: true }
  const n = Number(value)
  const gift = (groups ?? []).flatMap(g => g.gifts).find(g => g.n === n)
  if (!gift || gift.taken != null || isGiftOff(off, gift)) return false
  return { n: gift.n, key: gift.key }
}
