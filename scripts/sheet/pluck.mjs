/**
 * Pluck Points (the user's ask, 2026-12-10; docs/design.md, Pluck Points): a Princess's Pluck, 0 to 5,
 * which the system counts and never spends, so the table decides what it does. While the GM has Pluck
 * Points unlocked (the dashboard's Party page), anyone who may edit her sets it with the sheet's steps,
 * and what is set is her ceiling too (`pluck.max`). While locked, the steps still work, a player's
 * included, but it never goes above that ceiling, nor below 0. The ceiling holds the GM too: to go
 * higher, the GM unlocks (the user's pick, 2026-12-10). Unlocking sets every Princess back to 0
 * (dashboard/party.mjs togglePluck), the one write the lock lets through (`reset`).
 *
 * The rule is pluckPlan, pure, applied in the Princess model's _preUpdate (data/models.mjs), so it holds
 * whatever writes: the steps, a macro or a crafted update. The setting readers are on Foundry's game,
 * guarded so Node's tests can load the file.
 */
import { SETTINGS, SYSTEM_ID } from '../constants.mjs'

/** The most Pluck a Princess has. */
export const MAX_PLUCK = 5

const held = (n, most = MAX_PLUCK) => Math.max(0, Math.min(most, Math.round(Number(n) || 0)))

/** Her Pluck and her ceiling, each 0 to 5, read off her system data. */
export const pluckOf = system => ({ value: held(system?.pluck?.value), max: held(system?.pluck?.max) })

/**
 * Whether the world plays with Pluck Points (the `self-care` setting, which keeps the key of the
 * Self-Care Dice it replaced; off at first). Off, no sheet shows Pluck and the Party page has neither
 * the lock nor the Pluck column. Read where Foundry runs; off in Node's tests, which have no game.
 */
export const pluckOn = () => globalThis.game?.settings?.get?.(SYSTEM_ID, SETTINGS.pluck) === true

/**
 * Whether the GM has Pluck Points unlocked (the `self-care-award` setting, keeping its first key):
 * unlocked while the world plays with them and the lock is open.
 */
export const pluckOpen = () => pluckOn() && globalThis.game?.settings?.get?.(SYSTEM_ID, SETTINGS.pluckLock) === true

/**
 * What a change of her Pluck writes: null when the change touches neither number or writes nothing
 * new, else both numbers. Unlocked (`open`), the value sent, held to 0 to 5, is written as her Pluck
 * and her ceiling alike. Locked, only her Pluck moves, held to 0 to her ceiling, and a ceiling sent is
 * dropped. `reset`, the GM's unlock, writes what is sent, each held to 0 to 5.
 * @param {{ stored: { value: number, max: number }, sent: { value?: *, max?: * }, open: boolean, reset?: boolean }} change
 * @returns {?{ value: number, max: number }}
 */
export const pluckPlan = ({ stored, sent, open, reset = false }) => {
  const was = { value: held(stored?.value), max: held(stored?.max) }
  const hasValue = sent?.value !== undefined
  const hasMax = sent?.max !== undefined
  if (!hasValue && !hasMax) return null
  let next
  if (reset) next = { value: hasValue ? held(sent.value) : was.value, max: hasMax ? held(sent.max) : was.max }
  else if (open) {
    const value = hasValue ? held(sent.value) : was.value
    next = { value, max: value }
  } else next = { value: hasValue ? held(sent.value, was.max) : was.value, max: was.max }
  return next
}

/**
 * Where the sheet's steps stop: − at 0; + at 5, or at her ceiling while locked.
 * @param {{ value: number, max: number }} pluck
 * @param {boolean} open
 */
export const pluckSteps = (pluck, open) => ({
  down: held(pluck?.value) > 0,
  up: held(pluck?.value) < (open ? MAX_PLUCK : held(pluck?.max))
})
