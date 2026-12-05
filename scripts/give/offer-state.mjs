/**
 * The state of an offer, and who may do what to it: pure, tested in Node. An offer is a chat card's
 * flag, written only by the card's author (the giver's user) or the Game Master:
 *
 *   open ─┬─> accepted ─┬─> settled      the item was handed over
 *         │             └─> open         it could not be, so the offer stands again
 *         ├─> declined
 *         ├─> cancelled                  the giver took it back
 *         └─> lapsed                     the giver no longer had the item
 *
 * The card's author must own the actor the card says is giving: the flag is player-writable, so
 * a card naming someone else's item as the gift would otherwise have the GM's Accept move it with
 * the GM's rights. No Accept is drawn for such a card, and every path refuses it.
 */
import { usesOf } from '../sheet/uses-rules.mjs'
import { isGoodie } from '../sheet/goodie-rules.mjs'

export const STATES = ['open', 'accepted', 'settled', 'declined', 'cancelled', 'lapsed']

/** Why an answer was refused, as the language file names it (Offer.Refused.*). */
export const REFUSALS = ['answered', 'busy', 'notYours', 'targetGone', 'lapsed', 'off']

/** A new offer: the giver, the target, the item (by id, and by name and picture for the card). */
export const newOffer = ({ giverUuid, targetUuid, itemId, item = {} }) => ({
  state: 'open',
  giverUuid,
  targetUuid,
  itemId,
  item: { name: item.name ?? '', img: item.img ?? null, slots: Number(item.slots) || 0 },
  acceptorId: null
})

export const accepted = (offer, userId) => ({ ...offer, state: 'accepted', acceptorId: userId })
export const settled = offer => ({ ...offer, state: 'settled' })
export const reopened = offer => ({ ...offer, state: 'open', acceptorId: null })
export const declined = offer => ({ ...offer, state: 'declined' })
export const cancelled = offer => ({ ...offer, state: 'cancelled' })
export const lapsed = offer => ({ ...offer, state: 'lapsed' })

/**
 * What a viewer may press on a card: Accept and Decline for the target's owners and the GM, on an
 * open offer whose author owns the giver, while giving is on; Cancel for the author and the GM, on
 * an open offer or one stuck in "accepted" (a hand-over whose last word never came).
 */
export const offerButtons = (offer, { isGM = false, isAuthor = false, ownsTarget = false, authorOwnsGiver = false, enabled = true } = {}) => {
  const open = offer?.state === 'open'
  const answer = enabled && open && authorOwnsGiver && (isGM || ownsTarget)
  const cancel = (open || offer?.state === 'accepted') && (isGM || isAuthor)
  return { accept: answer, decline: answer, cancel }
}

/**
 * The giver's side of an answer (an accept or a decline from `senderId`): whether it may act on
 * the offer now, else why not.
 * @param {object} ctx  authorOwnsGiver, targetExists, senderIsGM, senderOwnsTarget, inFlightBy
 *                      (the user whose answer is being handled, or null), itemExists
 * @returns {{ok: true}|{refusal: string}}
 */
export const judgeAnswer = (offer, senderId, ctx = {}) => {
  if (!offer || !ctx.authorOwnsGiver) return { refusal: 'notYours' }
  if (offer.state !== 'open') return { refusal: 'answered' }
  if (ctx.inFlightBy && ctx.inFlightBy !== senderId) return { refusal: 'busy' }
  if (!ctx.targetExists) return { refusal: 'targetGone' }
  if (!(ctx.senderIsGM || ctx.senderOwnsTarget)) return { refusal: 'notYours' }
  if (!ctx.itemExists) return { refusal: 'lapsed' }
  return { ok: true }
}

/** The giver's side of "done": only the user whose acceptance is in hand may settle it. */
export const judgeDone = (offer, senderId) => {
  if (!offer || offer.state !== 'accepted') return { refusal: 'answered' }
  if (offer.acceptorId !== senderId) return { refusal: 'notYours' }
  return { ok: true }
}

/** Where an offer can go: the characters with a player first, then the rest, each by name. */
export const orderTargets = targets => [...(targets ?? [])].sort((a, b) =>
  Number(Boolean(b.hasPlayerOwner)) - Number(Boolean(a.hasPlayerOwner)) || String(a.name).localeCompare(String(b.name)))

/**
 * Whether an item with this `source` flag may take one more of the same thing: one bought, given
 * or made by hand may; a creation step's may not, since a re-roll of the step takes its items away.
 */
export const stackableSource = source => !source || source === 'market' || source === 'given'

/**
 * The thing among `items` (Item documents or plain item data) that `data` arriving takes one more
 * of, else null (docs/design.md, Stacking and creation's sources): the same kind, name (case and
 * outer spaces aside) and picture, never the coins, never a creation step's (stackableSource).
 * A consumable (uses, not a quantity) arrives as a thing of its own, its uses with it, so neither
 * side may have uses. Nor does a goodie stack: each keeps the roll that baked it (sheet/goodie-rules.mjs).
 * Giving and the piles stack by it.
 */
export const stackOnto = (items, data, { scope }) => {
  if (!data || usesOf(data) || isGoodie(data)) return null
  const name = String(data.name ?? '').trim().toLowerCase()
  return items?.find(i => i.type === data.type && String(i.name ?? '').trim().toLowerCase() === name && i.img === data.img &&
    !i.flags?.[scope]?.coins && stackableSource(i.flags?.[scope]?.source) && !usesOf(i)) ?? null
}

/**
 * An item's data as it lands on a Princess from elsewhere (given, moved, or bought from a linked
 * Item, `source` 'market'): a copy with no id, no place in a list, flagged with `source` (no
 * creation step's), never the coins flag. Its equipped tick is left as it is: all items are always
 * equipped (EQUIP_TOGGLE in system-fields.mjs). The input is untouched.
 */
export const landingData = (data, { scope, source = 'given' }) => {
  const out = JSON.parse(JSON.stringify(data))
  delete out._id
  out.sort = 0
  const own = { ...(out.flags?.[scope] ?? {}), source }
  delete own.coins
  // The Dropped Item Pile's "where" note stays behind (piles/pile-rules.mjs DROP_NOTE_FLAG).
  delete own.droppedAt
  out.flags = { ...(out.flags ?? {}), [scope]: own }
  return out
}

/**
 * An item as it arrives whole on another Princess (moved, or copied by a drop): no id, no place in
 * a list, flagged as given (no creation step's), never the coins flag. Null for coins themselves.
 */
export const arrivalData = (data, { scope }) =>
  (!data || typeof data !== 'object' || data.flags?.[scope]?.coins) ? null : landingData(data, { scope })

/** The item as it is handed over: one of it, no id, no place in a list, flagged as given, never the coins. */
export const giftData = (data, { scope, type }) => {
  if (!data || typeof data !== 'object' || data.type !== type) return null
  const landed = landingData(data, { scope })
  return { ...landed, system: { ...(landed.system ?? {}), quantity: 1 } }
}
