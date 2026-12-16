/**
 * The rules of spending Pluck to take a d20 roll back (docs/design.md, Spend Pluck), kept free of Foundry so
 * they can be tested; chat/pluck-undo.mjs asks them. The user's house rule (2026-12-15): a player spends 1
 * Pluck to pretend a d20 roll never happened, anyone's roll, a monster's SAVE too; the card is taken away,
 * with what it changed, and whoever rolled it rolls again by hand.
 */

/**
 * The cards a d20 test is on, by the card's name: a Virtue test (a SAVE and a defend are ones too), the plain
 * d20, an attack, first aid and initiative. A table rolled on a d20 is no test, and no card here.
 */
export const D20_CARDS = new Set(['virtue-test', 'd20', 'attack', 'first-aid', 'initiative'])

/**
 * Whether a card is one Pluck may take back: a d20 card that holds its roll, `d20` whether a d20 is the first
 * die it rolled (the card's name is its author's word: another roll's card renamed is refused). First aid with
 * a kit and an initiative a curse settled roll nothing; an initiative card must also name its combatant, so its
 * number can be cleared (one posted before it did names none).
 * @param {{ name?: string, d20?: boolean, combatant?: ?string }} card
 */
export const pluckCard = ({ name, d20 = false, combatant = null } = {}) =>
  D20_CARDS.has(name) && d20 && (name !== 'initiative' || Boolean(combatant))

/**
 * The Heart helps a test card names that are truly its own (Foundry review #13: the list is the card's
 * author's word, and one naming any message had the Game Master's client delete it): a message that is a help's
 * card, by who the list says asked it, and that no other card names as its own.
 * @param {string} id  the test card's id
 * @param {{ id: string, helps?: { messageId?: string, userId?: string }[], help?: boolean, author?: ?string }[]} messages
 *   every message: the helps its card names, whether it is a help's own card, and its author's id
 * @returns {string[]}
 */
export const ownHelps = (id, messages) => {
  const list = messages ?? []
  const byId = new Map(list.map(m => [m.id, m]))
  return (byId.get(id)?.helps ?? []).filter(h => {
    const card = byId.get(h?.messageId)
    return Boolean(card?.help) && card.author === h.userId && !list.some(m => m.id !== id && (m.helps ?? []).some(x => x?.messageId === h.messageId))
  }).map(h => h.messageId)
}

/** Who the card a spend leaves is whispered to: those the card taken was, with the player who paid; nobody when it was public. */
export const spentTo = (whisper, userId) => whisper?.length ? [...new Set([...whisper, userId])] : []

/**
 * Which of a player's Princesses pays: the one assigned to them (User Configuration's character) when they
 * own her; else the one Princess they own; owning several and none assigned, they pick (`pick`, the ids to
 * pick from); owning none, nobody (null).
 * @param {{ assigned?: ?string, owned: string[] }} who
 * @returns {?{ id: ?string, pick: string[] }}
 */
export const pluckPayer = ({ assigned = null, owned = [] } = {}) => {
  if (assigned && owned.includes(assigned)) return { id: assigned, pick: [] }
  if (owned.length === 1) return { id: owned[0], pick: [] }
  if (owned.length > 1) return { id: null, pick: [...owned] }
  return null
}

/**
 * Whether a user can read a card: its author, unless it is blind; anyone else, when it is whispered to nobody
 * or to them (core's ChatMessage#isContentVisible, for a user other than this client's).
 * @param {{ author: ?string, whisper?: string[], blind?: boolean }} card
 * @param {string} userId
 */
export const seenBy = ({ author = null, whisper = [], blind = false } = {}, userId) =>
  author === userId ? !blind : (!whisper.length || whisper.includes(userId))

/**
 * The later cards that changed this one, put back before it, newest first: a card whose Undo record writes
 * to it (an applied hit's damage cards: their record sets its applied flag), and a Heart Die's help given to
 * it (`helps`, by ownHelps). Pretending the roll never happened takes them too. A card with no record changed
 * nothing that could be put back, so it is never one (Foundry review #13).
 * @param {{ id: string, uuid: string, helps?: string[] }} card
 * @param {{ id: string, timestamp?: number, record?: ?{ ops?: object[] } }[]} messages
 * @returns {string[]}  the cards' ids
 */
export const linkedCards = (card, messages) => {
  const helps = new Set(card?.helps ?? [])
  return (messages ?? [])
    .filter(m => m.id !== card.id && m.record && (helps.has(m.id) || (m.record.ops ?? []).some(op => op?.type === 'update' && op.uuid === card.uuid)))
    .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
    .map(m => m.id)
}
