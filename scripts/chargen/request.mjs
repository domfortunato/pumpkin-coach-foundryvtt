/**
 * A Princess asked of the active GM's client (create.mjs askGm, serveCreate; Air Bladder's and
 * Base Knavery's way, the user's pick, 2026-12-08). The request crosses a privilege boundary: whatever
 * the player's client sends is rebuilt here, known fields only, strings cut short, the kind one of two
 * and a Gift a whole number. Who asked is never read from it. Pure.
 */

/** The longest name, title and pronouns kept. */
export const REQUEST_LIMITS = { name: 80, honorific: 40, pronouns: 40 }

/** The refusals the GM's client answers with, each a language key the player's client shows. */
export const REFUSALS = {
  off: 'PUMPKINCOACH.Chargen.Off',
  notAllowed: 'PUMPKINCOACH.Chargen.NotAllowed',
  noTables: 'PUMPKINCOACH.Chargen.NoTables',
  /** The last Princess this player asked for is still being made (create.mjs serveCreate; Foundry review #10). */
  busy: 'PUMPKINCOACH.Chargen.Busy',
  /** One-Shot Character Mode: a player's Princess is rolled whole, never blank (create.mjs makeAsked). */
  oneShot: 'PUMPKINCOACH.Chargen.OneShotNoBlank',
  /** One-Shot Character Mode: the player has a Princess in the Party folder already. */
  oneShotHave: 'PUMPKINCOACH.Chargen.OneShotHave',
  /** Every Gift, or every godmother, is held in the Party folder (chargen/party-taken.mjs partyFull). */
  partyFullGift: 'PUMPKINCOACH.Chargen.PartyFullGift',
  partyFullGodmother: 'PUMPKINCOACH.Chargen.PartyFullGodmother',
  failed: 'PUMPKINCOACH.Chargen.Failed'
}

/**
 * The request as the GM's client keeps it: `kind` 'blank' or 'rolled', `name`, `honorific` (undefined
 * when none was sent, for the GM's default), `pronouns`, and `gift` only when it is a whole number above 0.
 * @param {object} [data]
 */
export const requestOf = (data = {}) => {
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined)
  const gift = typeof data?.gift === 'number' ? data.gift : NaN
  return {
    kind: data?.kind === 'blank' ? 'blank' : 'rolled',
    name: text(data?.name, REQUEST_LIMITS.name) ?? '',
    honorific: text(data?.honorific, REQUEST_LIMITS.honorific),
    pronouns: text(data?.pronouns, REQUEST_LIMITS.pronouns) ?? '',
    ...(Number.isInteger(gift) && gift > 0 ? { gift } : {})
  }
}

/** The refusal of a full party ('gift' or 'godmother'; party-taken.mjs partyFull). */
export const fullRefusal = full => (full === 'godmother' ? 'partyFullGodmother' : 'partyFullGift')

/** The language key a refusal shows: one of REFUSALS, never a key the answer names itself. */
export const refusalKey = refused => REFUSALS[Object.hasOwn(REFUSALS, refused) ? refused : 'failed']
