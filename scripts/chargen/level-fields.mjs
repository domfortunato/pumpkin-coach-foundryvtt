/**
 * Levelling up (core page 45), pure: no Foundry here, so it is tested in Node. Only a Game Master
 * changes a Princess's level; a raise leaves her the levels gained as pending, and each pending level
 * is worked through on her sheet's Level up page, lowest first (sheet/level-up.mjs):
 *   hp       roll d4 and add it to her most Heart Points (the most only, as the book says)
 *   virtues  roll d20 for each Virtue in the book's order; a roll over the Virtue raises it by one
 *   ability  the next Special Ability of her Gift; under the GM's Abundant Gifts option, or the next
 *            of another Gift, which starts at its first (her Innate Abilities stay her own Gift's)
 *   dice     one more Gift Die and Heart Die: they follow her level already (system-fields.mjs)
 *
 * The state is `flags.pumpkin-coach.levelUp`: { pending: [levels], steps: { [level]: { hp, virtues,
 * ability } }, done: [levels] }. A step keeps what it added, so a Game Master's clear takes exactly that away. The
 * abilities taken are `flags.pumpkin-coach.abilities`: { [level]: { key, row, n } }, `key` the
 * Gift's system key (or null), `row` its number in the Gifts table, `n` the ability's number; a level
 * with none is her own Gift's ability of that number. `done` holds the levels she has worked through
 * (the maintainer's ruling, 2026-12-03): a Game Master who lowers her and raises her again does not
 * open them again, so their Heart Points and Virtue rolls are not gained twice.
 */
import { VIRTUES } from './rules.mjs'

/** The highest level the sheet sets (the maintainer's ruling, 2026-12-02); past it the book gives magic and training instead. */
export const MAX_LEVEL = 4
/** The dice of the two rolled steps. */
export const LEVEL_DICE = { hp: '1d4', virtue: '1d20' }
/** The steps in the book's order; `dice` is done by the level itself. */
export const LEVEL_STEPS = ['hp', 'virtues', 'ability', 'dice']

const whole = n => Math.floor(Number(n) || 0)
const sorted = list => [...new Set(list.map(whole).filter(n => n > 1))].sort((a, b) => a - b)

/**
 * What a change of level from `from` to `to` does, as the writing client works it out: whether it is
 * allowed (a Game Master's only), the level written (a raise goes no higher than MAX_LEVEL, and never
 * lowers a Princess who already stands above it), and her pending levels after it: a raise adds the
 * levels gained that she has not worked through already (`done`), a lowering drops those above the
 * new level. Nothing rolled is undone. `gained` is the levels the raise opened.
 * @returns {{allowed:boolean, value?:number, pending?:number[], gained?:number[]}}
 */
export const levelChange = ({ from, to, isGM, pending = [], done = [] }) => {
  if (!isGM) return { allowed: false }
  const was = Math.max(1, whole(from))
  let value = Math.max(1, whole(to))
  if (value > was) value = Math.max(was, Math.min(value, MAX_LEVEL))
  const kept = sorted(pending ?? [])
  if (value > was) {
    const worked = new Set(sorted(done ?? []))
    const gained = []
    for (let l = was + 1; l <= value; l++) if (!worked.has(l) && !kept.includes(l)) gained.push(l)
    return { allowed: true, value, pending: sorted([...kept, ...gained]), gained }
  }
  return { allowed: true, value, pending: kept.filter(l => l <= value), gained: [] }
}

/** The level worked on: the lowest pending, or null. */
export const currentLevel = state => sorted(state?.pending ?? [])[0] ?? null

/** One level's steps as stored, filled out. */
export const stepsOf = (state, level) => ({ hp: null, virtues: null, ability: null, ...(state?.steps?.[level] ?? {}) })

/** Whether a step has its result: the dice step always has. */
export const hasStep = (steps, key) => key === 'dice' || steps?.[key] != null

/** Whether every step of the level has its result, so it can be done. */
export const levelReady = steps => LEVEL_STEPS.every(k => hasStep(steps, k))

/**
 * The Heart Points step: d4 added to her most. `roll(formula)` gives { total, dice }.
 * @returns {Promise<{roll:number, dice:number[], gain:number}>}
 */
export const rollHp = async roll => {
  const r = await roll(LEVEL_DICE.hp)
  return { roll: r.total, dice: r.dice ?? [r.total], gain: r.total }
}

/**
 * The Virtue Deepens step: d20 for each Virtue in the book's order; one over the Virtue raises it by
 * one, the next Virtue's roll against her Virtue as it then stands.
 * @param {(formula:string) => Promise<{total:number}>} roll
 * @param {Record<string, number>} virtues  her Virtues now
 * @returns {Promise<Record<string, {roll:number, before:number, gain:number}>>}
 */
export const rollVirtues = async (roll, virtues) => {
  const out = {}
  for (const v of VIRTUES) {
    const before = whole(virtues?.[v])
    const r = await roll(LEVEL_DICE.virtue)
    out[v] = { roll: r.total, before, gain: r.total > before ? 1 : 0 }
  }
  return out
}

/** What a step writes on her system data, `sign` 1 to add it, -1 to take it away again. */
export const stepPatch = (key, result, system, sign = 1) => {
  if (!result) return {}
  if (key === 'hp') return { 'system.hp.max': Math.max(0, whole(system?.hp?.max) + sign * whole(result.gain)) }
  if (key === 'virtues') {
    const patch = {}
    for (const v of VIRTUES) {
      const gain = whole(result[v]?.gain)
      if (gain) patch[`system.virtues.${v}.value`] = Math.max(0, whole(system?.virtues?.[v]?.value) + sign * gain)
    }
    return patch
  }
  return {}
}

/**
 * The abilities a Princess holds below `level`: for each level from 1, the stored one, else her own
 * Gift's of that number. `own` is her Gift as { key, row }.
 */
export const abilitiesBelow = (abilities, own, level) => {
  const out = []
  for (let l = 1; l < level; l++) out.push(abilities?.[l] ?? { key: own?.key ?? null, row: own?.row ?? null, n: l })
  return out
}

/** Whether an ability is of this Gift: by system key when both have one, else by Gifts row. */
export const sameGift = (a, b) => (a?.key && b?.key ? a.key === b.key : a?.row != null && a.row === b?.row)

/** The next ability of a Gift for a Princess: one past those of it she holds below `level`, or null past the fourth. */
export const nextAbility = (abilities, own, gift, level) => {
  const n = abilitiesBelow(abilities, own, level).filter(a => sameGift(a, gift)).length + 1
  return n <= MAX_LEVEL ? { key: gift?.key ?? null, row: gift?.row ?? null, n } : null
}

/**
 * The abilities she may take at `level`: her own Gift's next and, under Abundant Gifts, the next of
 * every other Gift in the GM's Gifts table (`gifts`: [{ key, row, name }]). Her own first.
 */
export const abilityChoices = ({ abilities, own, gifts = [], level, abundant }) => {
  const mine = nextAbility(abilities, own, own, level)
  const out = mine ? [{ ...mine, own: true }] : []
  if (!abundant) return out
  for (const g of gifts) {
    if (sameGift(g, own)) continue
    const next = nextAbility(abilities, own, { key: g.key ?? null, row: g.row ?? null }, level)
    if (next) out.push({ ...next, own: false, name: g.name ?? '' })
  }
  return out
}

/** Her pending levels once `level` is done. */
export const withoutLevel = (pending, level) => sorted(pending ?? []).filter(l => l !== whole(level))

/**
 * The raises this client wrote: the writing client puts a mark in the update's options
 * (data/models.mjs) and posts the raise's card only for a mark of its own, so another tab of the same
 * user, which receives the same options, posts nothing. `takeRaise` is true once per mark.
 */
const ownRaises = new Set()
export const markRaise = () => {
  const mark = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  ownRaises.add(mark)
  return mark
}
export const takeRaise = mark => ownRaises.delete(mark)

/** The levels she has worked through once `level` is done. */
export const withDone = (done, level) => sorted([...(done ?? []), level])
