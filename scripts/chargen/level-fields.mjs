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
 * A new Princess starts at the Game Master's starting level, the levels above 1 pending (startLevelData).
 * One made at random has them all rolled at once, her Heart Points full (rollLevels).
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

/**
 * The levels a Game Master may set on her sheet, as its select takes them ({ n: 'n' }): 1 to
 * MAX_LEVEL, and the level she stands at when it is above that.
 */
export const levelChoices = level => Object.fromEntries([...Array(Math.max(MAX_LEVEL, level)).keys()].map(i => i + 1).filter(n => n <= MAX_LEVEL || n === level).map(n => [n, String(n)]))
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

/**
 * The level a new Princess is made at, under the Game Master's starting level (`start`, the world
 * setting; the user's ask, 2026-12-06). A player's always takes the start, whatever level her data
 * names (`sent`, undefined for none): the one gap in the level's lock, which levelChange keeps for
 * every later change. A Game Master's takes it unless her data names a level above 1; one who is a copy or
 * an import (`copy`) keeps the level and the pending levels she has, level 1 too, as the setting says
 * (Foundry review #13: a level 1 Princess copied came back raised). Above 1 she is level 1 raised to the start, by
 * levelChange, so the levels gained are pending as a Game Master's raise leaves them (`done`, levels
 * a copy has worked through already, are not opened again).
 * @returns {{value:number, pending:number[]}}
 */
export const startLevelData = ({ start, sent, isGM, copy = false, pending = [], done = [] }) => {
  if (isGM && (copy || whole(sent) > 1)) return { value: Math.max(1, whole(sent)), pending: sorted(pending ?? []) }
  const { value, pending: opened } = levelChange({ from: 1, to: Math.min(MAX_LEVEL, Math.max(1, whole(start))), isGM: true, done })
  return { value, pending: opened }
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

/** The levels she has worked through once `level` is done. */
export const withDone = (done, level) => sorted([...(done ?? []), level])

/**
 * Every pending level rolled at once, lowest first, for a Princess made at random above level 1 (the
 * user's ruling, 2026-12-07: everything rolled at once, her Heart Points at their most). Each level:
 * the d4 onto her most Heart Points, the d20 for each Virtue against the Virtue as it then stands, and
 * her own Gift's next ability, Abundant Gifts or not (the user's pick; null when her Gift is not
 * known, or past the fourth). Then her Heart Points are filled to the new most: she is new, and
 * unhurt. A level-up in play raises the most only, as the book says (stepPatch). A level she has
 * worked through already (`done`) is not rolled again.
 * @param {object} args
 * @param {(formula:string) => Promise<{total:number, dice?:number[]}>} args.roll
 * @param {object} args.system  her system data as stored
 * @param {number[]} [args.pending]  her pending levels
 * @param {number[]} [args.done]  the levels she has worked through
 * @param {Record<number, {key, row, n}>} [args.abilities]  the abilities taken by level
 * @param {{key: string|null, row: number|null}} [args.own]  her Gift
 * @returns {Promise<{system: Record<string, number>, pending: number[], done: number[],
 *   levels: Array<{level:number, hp:object, virtues:object, ability:object|null, max:number, thrown:object[]}>}>}
 *   `system` the patch on her system data, as update paths; `levels` each level's results, her most
 *   Heart Points after it and the Rolls its card throws (none from a service that gives no `roll`).
 */
export const rollLevels = async ({ roll, system, pending = [], done = [], abilities = {}, own = {} }) => {
  const worked = new Set(sorted(done ?? []))
  const levels = sorted(pending ?? []).filter(l => !worked.has(l))
  const was = Object.fromEntries(VIRTUES.map(v => [v, whole(system?.virtues?.[v]?.value)]))
  const virtues = { ...was }
  const taken = { ...(abilities ?? {}) }
  const known = own?.key != null || own?.row != null
  let max = whole(system?.hp?.max)
  const out = []
  for (const level of levels) {
    // The level's Rolls, when Foundry's dice made them (`roll` on what the service gives), for its card's dice.
    const thrown = []
    const take = async formula => {
      const r = await roll(formula)
      if (r?.roll) thrown.push(r.roll)
      return r
    }
    const hp = await rollHp(take)
    max += whole(hp.gain)
    const rolled = await rollVirtues(take, virtues)
    for (const v of VIRTUES) virtues[v] += whole(rolled[v]?.gain)
    const next = known ? nextAbility(taken, own, own, level) : null
    const ability = next ? { key: next.key, row: next.row, n: next.n } : null
    if (ability) taken[level] = ability
    out.push({ level, hp, virtues: rolled, ability, max, thrown })
  }
  if (!out.length) return { system: {}, pending: sorted(pending ?? []), done: sorted(done ?? []), levels: [] }
  const patch = { 'system.hp.max': max, 'system.hp.value': max }
  for (const v of VIRTUES) if (virtues[v] !== was[v]) patch[`system.virtues.${v}.value`] = virtues[v]
  return {
    system: patch,
    pending: sorted(pending ?? []).filter(l => !out.some(o => o.level === l)),
    done: out.reduce((list, o) => withDone(list, o.level), sorted(done ?? [])),
    levels: out
  }
}
