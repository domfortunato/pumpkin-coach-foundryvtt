/**
 * Initiative (core page 50), pure: no Foundry here, so it is tested in Node. Air Bladder's turn order,
 * ported whole (docs/design.md, The combat tracker): there is no queue. When a fight breaks out each
 * Princess makes a WITS test: a success puts her ahead of the enemies, a failure behind them, an order
 * kept round after round; the Princesses on one side choose their own order among themselves, which the GM sets
 * by dragging.
 * A natural 1 is a critical success: two Actions on her first turn. The enemies roll nothing.
 *
 * The three sides are stored as the combatant's initiative, 1 (acts first), 0 (the enemies) and -1
 * (acts last): core's sort is descending, so the sides order themselves. A combatant not yet rolled
 * keeps null, which sorts last, under the roll button.
 */

/** The initiative each side is stored as. */
export const SIDE_VALUE = Object.freeze({ first: 1, enemies: 0, last: -1 })

/** The flag a natural 1 sets on the combatant (`flags.pumpkin-coach.twoActions`). */
export const TWO_ACTIONS = 'twoActions'

/** The flag that orders the combatants of one side (`flags.pumpkin-coach.combatSort`), set by the GM's drag. */
export const COMBAT_SORT = 'combatSort'

/**
 * The side a stored initiative means: any number above 0 acts first and any below acts last, so a
 * number typed by hand still reads as a side; null (never rolled) is no side, and its row shows the
 * roll button.
 * @returns {'first'|'enemies'|'last'|null}
 */
export const initiativeSide = initiative => {
  if (!Number.isFinite(initiative)) return null
  if (initiative > 0) return 'first'
  if (initiative < 0) return 'last'
  return 'enemies'
}

/**
 * Who tests for initiative, and so acts with the Princesses (Air Bladder's rule, the user's pick,
 * 2026-12-07): every Princess, whatever her token's disposition (a disguised Princess is still one),
 * and anyone on a friendly token (a companion or a hireling). Everyone else is an enemy. One rule, for
 * the roll and the tracker alike.
 * @param {{ type?: string, disposition?: number }} who  the actor's type and the token's disposition
 * @param {number} friendly  core's friendly disposition
 */
export const testsInitiative = ({ type, disposition } = {}, friendly = 1) => type === 'character' || (disposition ?? 0) === friendly

/**
 * The combatants this client asks to roll initiative as they join a combat (the user's ask and answers,
 * 2026-12-08; combat/initiative-prompt.mjs): a Princess not yet rolled and not hidden from the players.
 * Her players who are on are asked, each on their own client; when none is on, the active GM is. A
 * companion on a friendly token tests the SAVE, which is the GM's to roll from the tracker, so it asks
 * nobody.
 * @param {{ id: string, type?: string, initiative?: ?number, hidden?: boolean, owners?: string[] }[]} combatants
 *   `owners`: the ids of the active users, not GMs, who own her actor
 * @param {{ user: string, isGM?: boolean, activeGM?: boolean }} me  this client's user
 * @returns {string[]}  the ids asked about here
 */
export const initiativeAsks = (combatants = [], { user, isGM = false, activeGM = false } = {}) => combatants
  .filter(c => c?.type === 'character' && !Number.isFinite(c.initiative) && !c.hidden)
  .filter(c => (c.owners?.length ? !isGM && c.owners.includes(user) : isGM && activeGM))
  .map(c => c.id)

/**
 * Of the ids a prompt asks about, those still owed a roll: still in the combat and not yet rolled. The
 * prompt closes when none is left (rolled from the tracker, by Roll All or by another of her players).
 * @param {string[]} ids
 * @param {{ id: string, initiative?: ?number }[]} combatants  the combat's combatants as they stand
 */
export const owedInitiative = (ids = [], combatants = []) => {
  const now = new Map(combatants.map(c => [c.id, c]))
  return ids.filter(id => now.has(id) && !Number.isFinite(now.get(id).initiative))
}

/**
 * What an initiative test decides: `side` and its stored `initiative`, and `twoActions` on a natural 1.
 * `outcome` is the d20's (attack.mjs d20Outcome: a 1 always succeeds, a 20 always fails). With `curse`
 * she has the curse that puts her first, so no roll is made and she acts first (the user's pick,
 * 2026-12-07; core page 79).
 * @param {{ success?: boolean, natural?: number|null }} outcome
 * @param {{ curse?: boolean }} [opts]
 * @returns {{ side: 'first'|'last', initiative: number, twoActions: boolean }}
 */
export const initiativeResult = ({ success, natural } = {}, { curse = false } = {}) => {
  if (curse) return { side: 'first', initiative: SIDE_VALUE.first, twoActions: false }
  const side = success ? 'first' : 'last'
  return { side, initiative: SIDE_VALUE[side], twoActions: Number(natural) === 1 }
}

/** Each side's place in the tracker (initiativeSide); not rolled comes after them all. */
const SIDE_RANK = Object.freeze({ first: 0, enemies: 1, last: 2 })
const sideRank = initiative => SIDE_RANK[initiativeSide(initiative)] ?? 3

/**
 * The tracker's order (Combat#_sortCombatants): by side first (first, the enemies, last, then not
 * rolled: the system's own 1, 0 and -1 in core's descending order, kept), then the GM's drag order
 * (`combatSort`, rising; none reads 0), then by id as core breaks ties. The side, not the number: a
 * number typed by hand reads as its side, so a 5 and a 1 typed on one side are ordered by the drag as
 * that side's rows, which the drag groups by side too (Foundry review #9: they sorted by number, and a
 * drag between them changed nothing). Two combatants of different sides never swap on a drag.
 * @param {{ id: string, initiative: ?number, sort?: number }} a
 * @param {{ id: string, initiative: ?number, sort?: number }} b
 */
export const compareCombatants = (a, b) => {
  const side = sideRank(a.initiative) - sideRank(b.initiative)
  if (side) return side
  return ((a.sort ?? 0) - (b.sort ?? 0)) || (a.id > b.id ? 1 : -1)
}

/**
 * Whether her row says she takes two Actions (the user's ask, 2026-12-07: on the card and in the
 * tracker): she rolled a natural 1, she is on the side that acts first, and her first turn has not
 * passed: before the fight starts, or in round 1 until the turn moves past her.
 * @param {{ twoActions?: boolean, side: ?string, started: boolean, round: number, turn: ?number, index: number }} at
 */
export const showsTwoActions = ({ twoActions, side, started, round, turn, index }) => {
  if (!twoActions || side !== 'first') return false
  if (!started) return true
  return Number(round) === 1 && index >= (Number(turn) || 0)
}

/**
 * Where a dragged row lands among its side (the GM's drag, Air Bladder's #onDropReorder): the side's
 * ids in order without the dragged one, it put before or `after` the target, each given a sort of 10,
 * 20, 30... so one write orders the whole side. Null when the drop crosses sides or lands on a row not
 * rolled: changing sides is a new roll, not a drag.
 * @param {{ id: string, side: ?string }[]} turns  the combat's turns, in order, with their sides
 * @returns {?{ id: string, sort: number }[]}
 */
export const dropOrder = (turns, sourceId, targetId, after) => {
  const source = turns.find(t => t.id === sourceId)
  const target = turns.find(t => t.id === targetId)
  if (!source || !target || source === target || !source.side || source.side !== target.side) return null
  const members = turns.filter(t => t.side === source.side && t.id !== sourceId)
  members.splice(members.findIndex(t => t.id === targetId) + (after ? 1 : 0), 0, source)
  return members.map((t, i) => ({ id: t.id, sort: (i + 1) * 10 }))
}

/**
 * The drag sorts a set of rolls writes (Foundry review #8: an arrival read as sort 0 and landed
 * anywhere on a dragged side, often at its top). A combatant a roll puts on a side it was not on (its
 * first roll, or a change of side) goes last there when the GM has ordered that side by drag: one
 * step (10) past the side's highest sort. On a side nobody has dragged it takes 0, which clears a
 * number kept from the side it left, so core's order by id holds there. One that stays on its side
 * keeps its place. The rolls are placed in the order given, each counting those placed before it.
 * @param {{ id: string, side: ?string, sort?: number }[]} combatants  the combat's combatants as they stand
 * @param {{ id: string, side: string }[]} rolls  the side each roll gives, in the order rolled
 * @returns {Map<string, number>}  the sort to write, for each arrival whose stored sort differs (none reads 0)
 */
export const arrivalSorts = (combatants, rolls) => {
  const now = new Map(combatants.map(c => [c.id, { side: c.side ?? null, sort: c.sort }]))
  const writes = new Map()
  for (const { id, side } of rolls) {
    const was = now.get(id)
    if (!was || was.side === side) continue
    const dragged = [...now.values()].filter(c => c.side === side && Number.isFinite(c.sort) && c.sort !== 0).map(c => c.sort)
    const sort = dragged.length ? Math.max(...dragged) + 10 : 0
    now.set(id, { side, sort })
    if ((was.sort ?? 0) !== sort) writes.set(id, sort)
  }
  return writes
}
