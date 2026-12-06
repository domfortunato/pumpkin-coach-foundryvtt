/**
 * A weapon's attack (the user's ask, 2026-12-01), by the book's rule: a test of RESOLVE for an attack
 * at hand, of GRACE for a ranged one; a success rolls the weapon's damage, a roll of 1 is a
 * critical hit, two damage dice added, and a 20 always misses. Pure: rolls.mjs rolls the dice.
 *
 * It also holds the d20's rules shared by every d20 dialog (a Virtue test, a SAVE, a plain d20, an
 * attack, first aid): its three ways, their dialog buttons and the test's outcome.
 */
import { flatText } from './print-layout.mjs'

/** The plain words that mark a ranged weapon: the book's own range note, or a weapon that shoots or is thrown. */
const RANGED_RE = /\b(range|ranged|bows?|crossbows?|slings?|thrown|throwing)\b/i

/** Whether a weapon is ranged, read from its name and description (HTML or text). */
export const isRanged = ({ name, description } = {}) => RANGED_RE.test(`${name ?? ''} ${flatText(description)}`)

/** The Virtue a weapon tests by default: GRACE when ranged, else RESOLVE. */
export const attackVirtue = weapon => (isRanged(weapon) ? 'grace' : 'resolve')

/** The three ways to roll the d20: with advantage, plain, with disadvantage. */
export const D20 = { advantage: '2d20kl', normal: '1d20', disadvantage: '2d20kh' }
export const D20_MODES = Object.keys(D20)

/** The class of the way an Ailment made a d20 dialog's default (modeButtons). */
export const AILING_DEFAULT = 'pc-ailing-default'

/**
 * A dialog button for each way, in that order. Only the plain roll submits the form: Enter in a
 * dialog's field submits with its first submit button, which would otherwise be advantage. The
 * other two are plain buttons, which DialogV2 still answers by their action on a click. `preset`
 * is the way Enter takes; with a `callback`, each button answers `callback(mode, event, button)`.
 * `ailing`: an Ailment made the preset, so its button wears `pc-ailing-default`, which glows (the
 * user's pick of a live trial, 2026-12-06; damage.mjs ailmentHint).
 */
export const modeButtons = (callback = null, preset = 'normal', { ailing = false } = {}) => D20_MODES.map(mode => ({
  action: mode,
  label: `PUMPKINCOACH.Sheet.Roll.${mode}`,
  default: mode === preset,
  type: mode === preset ? 'submit' : 'button',
  ...(ailing && mode === preset ? { class: AILING_DEFAULT } : {}),
  ...(callback ? { callback: (event, button) => callback(mode, event, button) } : {})
}))

/**
 * A d20 test's outcome by the book's rule (core quick start and pages 50-51): a natural 1 always
 * succeeds and a natural 20 always fails; otherwise at or under the value succeeds. `total` is the
 * die kept, so advantage and disadvantage need nothing more. The maintainer's ruling (2026-12-02):
 * a SAVE is tested the same way.
 */
export const d20Outcome = (total, value) => {
  const t = Number(total)
  const natural = t === 1 ? 1 : t === 20 ? 20 : null
  return { natural, success: natural === 1 || (natural !== 20 && t <= Number(value)) }
}

/** An attack's outcome: a 1 is a critical hit and always hits, a 20 always misses; otherwise at or under the Virtue hits. */
export const attackOutcome = (total, value) => {
  const { natural, success } = d20Outcome(total, value)
  return { critical: natural === 1, fumble: natural === 20, success }
}

/** A critical hit's damage: two of the weapon's dice ("d6" -> "2d6"), or the formula twice, added. */
export const critFormula = formula => {
  const f = String(formula ?? '').replace(/\s+/g, '')
  const m = /^(\d*)d(\d+)$/i.exec(f)
  if (m) return `${(Number(m[1]) || 1) * 2}d${m[2]}`
  return f ? `(${f}) + (${f})` : ''
}

/**
 * A weapon's picture for its hotbar macro (the user's ask, 2026-12-01): its own picture when someone
 * chose one, else one of Foundry's own weapon pictures (core art under icons/), picked by plain words
 * in its name, a short sword when none match.
 */
const ICONS = [
  [/\bcrossbows?\b/i, 'icons/weapons/crossbows/crossbow-heavy.webp'],
  [/\bbows?\b/i, 'icons/weapons/bows/bow-recurve-black.webp'],
  [/\bslings?\b/i, 'icons/weapons/slings/sling-leather.webp'],
  [/\b(darts?|thrown|throwing)\b/i, 'icons/weapons/thrown/dart-feathered.webp'],
  [/\bknife|knives\b/i, 'icons/tools/cooking/knife-chef-steel-brown.webp'],
  [/\b(daggers?|dirks?|stiletto)\b/i, 'icons/weapons/daggers/dagger-simple-black.webp'],
  [/\b(axes?|hatchets?)\b/i, 'icons/weapons/axes/axe-battle-simple.webp'],
  [/\bhammers?\b/i, 'icons/weapons/hammers/hammer-double-bronze.webp'],
  [/\bflails?\b/i, 'icons/weapons/maces/flail-ball-grey.webp'],
  [/\bmaces?\b/i, 'icons/weapons/maces/mace-flanged-steel.webp'],
  [/\b(clubs?|cudgels?|bats?|rolling pin)\b/i, 'icons/weapons/clubs/club-banded-brown.webp'],
  [/\b(staff|staves|sticks?|canes?)\b/i, 'icons/weapons/staves/staff-forked-wood.webp'],
  [/\b(spears?|pikes?|polearms?|halberds?|lances?)\b/i, 'icons/weapons/polearms/pike-flared-brown.webp'],
  [/\b(pans?|skillets?|pots?)\b/i, 'icons/tools/cooking/pot-camping-iron-black.webp']
]
const SWORD = 'icons/weapons/swords/shortsword-broad.webp'

export const weaponIcon = ({ name, img } = {}) => {
  if (img && !String(img).startsWith('icons/svg/')) return img
  return ICONS.find(([re]) => re.test(String(name ?? '')))?.[1] ?? SWORD
}
