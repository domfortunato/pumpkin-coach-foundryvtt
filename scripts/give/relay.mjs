/* global CONFIG, foundry, game */
/**
 * Asking another user's client to do some work, over Foundry's user queries (CONFIG.queries and
 * User#query). The server hands a query to every tab that user has open and relays only the first
 * answer, so the work is preceded by a claim: every tab answers with its own id, the first answer
 * wins, and the work query carries that id. A tab that was not elected must say nothing at all,
 * because an answer of "not me" would arrive first and win. Who asked is whoever the server says
 * asked (the query context's `user`); nothing in a payload names anyone.
 */

/** The queries, registered under the system's prefix as core asks. */
export const QUERIES = {
  claim: 'pumpkin-coach.claim',
  accept: 'pumpkin-coach.offerAccept',
  decline: 'pumpkin-coach.offerDecline',
  done: 'pumpkin-coach.offerDone',
  /** A Heart Die's help written onto a Virtue test's card (sheet/heart-help-card.mjs). */
  heartHelp: 'pumpkin-coach.heartHelp',
  /** A thing dropped into the Dropped Item Pile by the active GM's client (piles/pile.mjs). */
  pileDrop: 'pumpkin-coach.pileDrop',
  /** A player's Princess made by the active GM's client (chargen/create.mjs serveCreate). */
  createPrincess: 'pumpkin-coach.createPrincess',
  /** A player's Pluck spent to take a d20 roll back, by the active GM's client (chat/pluck-undo.mjs). */
  pluckUndo: 'pumpkin-coach.pluckUndo'
}

/** This tab's identity for the election. */
export const TAB_ID = foundry.utils.randomID()

/** A promise that never settles: the answer of a tab that must stay silent. */
export const stayQuiet = () => new Promise(() => {})

/** Whether this tab can do the work named: a tab loaded before the query existed must not win the election. */
export const canServe = work => !work || typeof CONFIG.queries[work] === 'function'

export const withTimeout = (promise, ms) => Promise.race([
  promise,
  new Promise((resolve, reject) => setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms))
])

/**
 * Ask one of a user's tabs to do some work: claim first, then send the work to the elected tab.
 * Throws when no tab answers in time, or when this user may not query users.
 * @param {User} user
 * @param {string} work      the registered work query
 * @param {object} [data]    the work payload (JSON only)
 * @param {{timeout?: number}} [options]   milliseconds allowed for the work
 * @returns {Promise<object>}  the elected tab's answer
 */
export const queryUser = async (user, work, data = {}, { timeout = 15000 } = {}) => {
  const claim = await withTimeout(user.query(QUERIES.claim, { work }, { timeout: 5000 }), 6000)
  return withTimeout(user.query(work, { tab: claim?.tab, ...data }, { timeout }), timeout + 1000)
}

/** The claim: this tab offers itself when it is ready and has the work; otherwise it stays silent. */
const claim = ({ work } = {}) => (game.ready && canServe(work) ? { tab: TAB_ID } : stayQuiet())

/** A work handler that answers only in the elected tab. */
export const serve = handler => (data = {}, context = {}) => {
  if (data.tab !== TAB_ID || !game.ready) return stayQuiet()
  return handler(data, context)
}

/** Register the claim and the work queries; called once, at init. */
export const registerQueries = handlers => {
  CONFIG.queries[QUERIES.claim] = claim
  for (const [name, handler] of Object.entries(handlers)) CONFIG.queries[name] = serve(handler)
}
