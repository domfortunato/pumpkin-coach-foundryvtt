/**
 * Damage, Wounds and first aid as the core book has them (its Fighting and Wounds pages), as pure
 * functions tested in Node (docs/design.md, Damage and Wounds). No words of the book here: the
 * Wounded table's rows are the GM's, and what a row does to her is told by its number.
 */

const whole = n => Math.max(0, Math.round(Number(n) || 0))

/**
 * What a hit takes off her Heart Points: her Armor comes off damage from a physical source, unless
 * the hit ignores it (a natural 20 on her defence).
 * @param {{amount: number, armor?: number, physical?: boolean, ignoreArmor?: boolean}} hit
 * @returns {{raw: number, armor: number, taken: number}}  the damage dealt, the Armor that counted, the damage taken
 */
export const damageTaken = ({ amount, armor = 0, physical = true, ignoreArmor = false }) => {
  const raw = whole(amount)
  const armored = physical && !ignoreArmor ? Math.min(raw, whole(armor)) : 0
  return { raw, armor: armored, taken: raw - armored }
}

/**
 * Her Heart Points after damage taken, and what follows: `wounded`, she fell to 0 from above it;
 * `trauma`, the damage taken was at least double her maximum, which marks a Trauma in place of the
 * Wounded roll (docs/design.md, Damage and Wounds: the maintainer's ruling on a hit of exactly double).
 * @param {{hp: number, max: number, taken: number}} state
 * @returns {{hp: number, wounded: boolean, trauma: boolean}}
 */
export const afterDamage = ({ hp, max, taken }) => {
  const before = whole(hp)
  const lost = whole(taken)
  const now = Math.max(0, before - lost)
  const top = whole(max)
  return { hp: now, wounded: lost > 0 && before > 0 && now === 0, trauma: lost > 0 && top > 0 && lost >= top * 2 }
}

/** The Ailment that weighs on each Virtue's tests. */
export const AILMENT_OF = { resolve: 'weary', grace: 'woozy', wits: 'befuddled' }

/** The first Trauma box not yet marked, or null when all are. */
export const nextTrauma = (trauma, keys) => keys.find(k => !trauma?.[k]) ?? null

/** The Wounded table, by the catalogue's name. */
export const WOUNDED_TABLE = 'Wounded'

/**
 * What a row of the Wounded table does that the sheet can mark (rulebook/catalogue.mjs gives the
 * rows' numbers): the Ailments it brings and whether it marks a Trauma. A row not listed changes
 * nothing the sheet keeps; its words say the rest.
 * @param {Record<number, {ailments?: string[], trauma?: boolean}>} effects
 * @param {number} row
 */
export const woundEffects = (effects, row) => {
  const e = effects?.[row] ?? {}
  return { ailments: [...(e.ailments ?? [])], trauma: Boolean(e.trauma) }
}

/** Whether first aid may be tried on her: she is at 0 Heart Points and has a maximum to come back to. */
export const canFirstAid = ({ hp, max }) => whole(max) > 0 && whole(hp) === 0

/**
 * The Ailment that gives a Virtue's tests disadvantage, if she has it: each Ailment weighs on one Virtue.
 * @param {Record<string, string>} byVirtue  the Ailment of each Virtue
 * @param {Record<string, boolean>} ailments  hers, as stored
 * @param {string} virtue
 * @returns {string|null}
 */
export const ailmentFor = (byVirtue, ailments, virtue) => {
  const key = byVirtue?.[virtue]
  return key && ailments?.[key] ? key : null
}
