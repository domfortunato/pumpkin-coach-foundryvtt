/**
 * Heart Dice help (core page 29; the maintainer's ask and rulings, 2026-12-04), as pure rules with no
 * Foundry: after a Princess FAILS a Virtue test, a friend may spend one of her own Heart Dice (a d4)
 * and take its face off the d20; at or under the Virtue, the test now succeeds. **Each player adds at
 * most one die to a roll, and none to a roll of a Princess they own** (the maintainer's ruling,
 * 2026-12-04, by the book's printed page 29: each person gives one die a roll; it was one per
 * Princess, so a player with two could help twice, or help her own roll with her second). The GM
 * stands in for the players of the Princesses they run, so a GM may help once with each Princess but
 * the roller (the maintainer's ask, 2026-12-04: a GM had been one person, held to one die), and owns no
 * roll as a player does. Each Princess still helps a roll once; a
 * natural 20 stays failed, so it takes no help. An attack is a Virtue test too (the user's ask,
 * 2026-12-10: every failed Virtue test's card takes help, an attack's included, whatever the Self-Care
 * setting): a miss that was no natural 20 takes help the same way, and a help that makes it a hit has
 * its damage rolled then. The card and the click are heart-help-card.mjs.
 */

/** The cards a help may be added to: a Princess's Virtue test, and her attack (rolls.mjs weaponAttack). */
export const HELP_CARDS = new Set(['virtue-test', 'attack'])

/**
 * A card's facts when it is a test a help may be added to: a Virtue test or an attack that keeps its
 * total and its Princess (a test since 2026-12-04, an attack since 2026-12-10), never a SAVE; else null.
 * @param {{name?: string, data?: object}|null} card  the card's flag
 */
export const helpableTest = card => {
  const data = card?.data
  return HELP_CARDS.has(card?.name) && data && data.virtue !== 'save' && data.total != null && data.actorId ? data : null
}

/**
 * An attack card's facts with its helps: a hit once they lower the d20 to the Virtue, with the damage
 * the writer rolled for it (`damage`: its total and formula); a miss again, with no damage, when the
 * helps no longer make it one (a help taken off by the GM's Undo). A hit the d20 gave alone is never
 * helped, so it is kept as it is.
 * @param {object} data  the attack card's facts
 * @param {object[]} helps
 * @param {{total: number, formula: string}|null} [damage]
 */
export const helpedAttack = (data, helps, damage = null) => {
  const outcome = helpedOutcome({ ...data, helps })
  if (!outcome.success) return { ...data, helps, success: false, damage: null, damageFormula: null }
  if (!damage) return { ...data, helps, success: true }
  return { ...data, helps, success: true, damage: Number(damage.total), damageFormula: String(damage.formula ?? '') }
}

/** The faces taken off a roll by its helps. */
export const helpTotal = helps => (Array.isArray(helps) ? helps : []).reduce((n, h) => n + (Number(h?.face) || 0), 0)

/**
 * A Virtue test with its helps: `lowered` the d20 less every help's face; `success` as the test now
 * stands (a natural 1 always, a natural 20 never, else at or under the Virtue); `canHelp` while it
 * still fails and was no natural 20.
 */
export const helpedOutcome = ({ total, value, natural, helps }) => {
  const lowered = (Number(total) || 0) - helpTotal(helps)
  const nat = Number(natural) || null
  const success = nat === 1 || (nat !== 20 && lowered <= (Number(value) || 0))
  return { lowered, success, canHelp: !success && nat !== 20 }
}

/** Whether `userId` has already added a die to this roll (a help from before 2026-12-04 names no user). */
export const userHelped = (helps, userId) => Boolean(userId) && (Array.isArray(helps) ? helps : []).some(h => h?.userId === userId)

/**
 * The Princesses a user may help with: none when (not a GM) the user has helped this roll already or
 * owns the roller; else, of `princesses` (`{ id }` and whatever the caller keeps), the ones the
 * user owns (any, for a GM), less the roller and those that helped already, each with a Heart Die
 * left when dice are kept track of (`unspent` gives null when they are not: every one may).
 * @param {object[]} princesses
 * @param {{rollerId: string, helps?: object[], isGM?: boolean, userId?: string, ownsRoller?: boolean, owns: (p: object) => boolean, unspent: (p: object) => number|null}} rules
 */
export const helperCandidates = (princesses, { rollerId, helps = [], isGM = false, userId, ownsRoller = false, owns, unspent }) => {
  if (!isGM && (userHelped(helps, userId) || ownsRoller)) return []
  const helped = new Set((Array.isArray(helps) ? helps : []).map(h => h?.actorId))
  return (princesses ?? []).filter(p => p && p.id !== rollerId && !helped.has(p.id) && (isGM || owns(p)) && (unspent(p) ?? 1) > 0)
}

/**
 * Whether a help may be written onto a test card, judged on the writing client: the help card is the
 * asking user's own, for this test, from a Princess that user owns (any, for a GM) who is not the
 * roller and has not helped this roll, and (not a GM) the user has added no die to it yet and owns
 * not the roller, and the test still takes help. A refusal names its reason.
 * @param {{name?: string, data?: object}|null} card  the test card's flag
 * @param {{kind?: string, of?: string, actorId?: string}|null} help  the help card's roll flag
 * @param {{testId: string, helpAuthorIsUser: boolean, userIsGM: boolean, userOwnsHelper: boolean, helperExists: boolean, face: number, userId?: string, userOwnsRoller?: boolean}} facts
 */
export const judgeHelp = (card, help, facts) => {
  const data = helpableTest(card)
  if (!data) return { refusal: 'notTest' }
  if (!facts.helpAuthorIsUser || help?.kind !== 'heartHelp' || help.of !== facts.testId) return { refusal: 'notYours' }
  if (!facts.helperExists || !(facts.userIsGM || facts.userOwnsHelper)) return { refusal: 'notYours' }
  if (help.actorId === data.actorId || (!facts.userIsGM && facts.userOwnsRoller)) return { refusal: 'own' }
  const helps = Array.isArray(data.helps) ? data.helps : []
  if (helps.some(h => h?.actorId === help.actorId) || (!facts.userIsGM && userHelped(helps, facts.userId))) return { refusal: 'twice' }
  const face = Math.round(Number(facts.face) || 0)
  if (face < 1 || face > 4) return { refusal: 'notYours' }
  if (!helpedOutcome({ total: data.total, value: data.value, natural: data.natural, helps }).canHelp) return { refusal: 'settled' }
  return { ok: true, face }
}
