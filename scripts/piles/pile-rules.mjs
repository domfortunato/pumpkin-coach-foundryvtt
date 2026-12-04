/**
 * The pure rules of Item Piles and Drop (Air Bladder's party-pile.js, ported at the maintainer's ask,
 * 2026-12-04; docs/design.md, Item piles and Drop): the "where" note, the drop's claim, what the
 * Dropped Item Pile is and what may be dropped. No Foundry here: tested in Node.
 */

/** The flag that marks the party's Dropped Item Pile (on a `pile` actor). */
export const PILE_FLAG = 'droppedItemPile'

/** The flag of a dropped thing's "where" note, shown on the Dropped Item Pile's sheet only. */
export const DROP_NOTE_FLAG = 'droppedAt'

/** The most a "where" note may hold: a few words ("under the bridge"), never a paragraph. */
export const DROP_NOTE_MAX = 25

/** A "where" note as it is kept: trimmed and clamped; a blank one is none. */
export const cleanDropNote = raw => String(raw ?? '').trim().slice(0, DROP_NOTE_MAX)

/**
 * The id the dropped thing is created under, so its creation is the claim (the first create wins and
 * a second is refused by the id taken): the asker's, when it is a Foundry id, else a fresh one, never
 * the thing's own id (that would collide with a copy already in the pile).
 */
export const claimIdOf = (raw, fresh) => (/^[A-Za-z0-9]{16}$/.test(String(raw ?? '')) ? String(raw) : fresh)

/**
 * Whether an actor is the party's Dropped Item Pile: a `pile` carrying the flag, owned by no player
 * and last written by a Game Master (a player who planted the flag on an actor of their own makes
 * no pile; Air Bladder's `isDroppedPile`).
 * @param {{type?: string, flagged?: boolean, playerOwned?: boolean, gmWrote?: boolean}} a
 */
export const isDroppedPileShape = a => a?.type === 'pile' && Boolean(a.flagged) && !a.playerOwned && Boolean(a.gmWrote)

/**
 * Whether a thing may be dropped from where it is: the feature on, a thing (not a spell or a feature)
 * of an actor the user owns, in the world, not the pile itself, never her coins, and one at least.
 * Judged on the asker's client (the Purse's Drop) and again on the GM's, which does the move.
 * @param {{enabled: boolean, type: string, owner: boolean, coins: boolean, quantity: number, inPack: boolean, onPile: boolean}} t
 */
export const dropAllowed = t => Boolean(t?.enabled) && t.type === 'item' && Boolean(t.owner) && !t.coins &&
  (Number(t.quantity) || 0) >= 1 && !t.inPack && !t.onPile

/** The kinds of thing a pile holds: things and spells (a scroll, a loose page), never a feature. */
export const PILE_TYPES = ['item', 'spell']
