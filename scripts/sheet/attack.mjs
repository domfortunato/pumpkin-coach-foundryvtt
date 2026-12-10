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

/* -------------------------------------------- */
/*  The Attack window's rules (attack-window.mjs) */
/* -------------------------------------------- */

/**
 * The window's two attacks that are no thing of hers: Improvised, a d4 by the table's ruling (the book
 * has no rule for it, and its everyday weapons are d4s), its die hers to change; and Unarmed, 1 damage
 * by the core book's Fighting page. Both are at hand.
 */
export const IMPROVISED = 'improvised'
export const UNARMED = 'unarmed'
export const IMPROVISED_FORMULA = '1d4'
export const UNARMED_FORMULA = '1'

/**
 * The window's weapons: hers ({ id, name, formula, description }, in the sheet's order as given), each
 * with the Virtue its way tests (attackVirtue), then Improvised and Unarmed, at hand. Their names are
 * the reader's words, given by the window.
 * @returns {{id: string, name: string, formula: string, virtue: string}[]}
 */
export const attackChoices = (weapons = []) => [
  ...weapons.map(w => ({ id: String(w?.id ?? ''), name: String(w?.name ?? ''), formula: String(w?.formula ?? ''), virtue: attackVirtue(w) })),
  { id: IMPROVISED, name: '', formula: IMPROVISED_FORMULA, virtue: 'resolve' },
  { id: UNARMED, name: '', formula: UNARMED_FORMULA, virtue: 'resolve' }
]

/** The weapon the window opens on: the one asked for when it is offered, else the one last attacked with, else the first. */
export const openingWeapon = (choices = [], { preselect, last } = {}) => {
  const offered = id => Boolean(id) && choices.some(c => c.id === id)
  return offered(preselect) ? preselect : offered(last) ? last : choices[0]?.id ?? null
}

/**
 * Improvised's damage: the die typed, when `valid` says Foundry can roll it, else the d4.
 * @param {string} typed
 * @param {(formula: string) => boolean} valid  Roll.validate
 */
export const improvisedFormula = (typed, valid = () => false) => {
  const f = String(typed ?? '').trim()
  return f && valid(f) ? f : IMPROVISED_FORMULA
}

/**
 * The window's targets in two groups: Others (characters who are no Princess), then Princesses, each by
 * name. Each is listed once (a linked token's actor at its first token, ticked if any of its tokens is
 * her target); `own`, the attacker, is left out.
 * @param {{value: string, name: string, princess: boolean, token: string|null, targeted: boolean}[]} rows
 *   the tokens she may be told about, `value` as damage-rules.mjs targetValueOfToken gives it
 * @returns {{key: 'others'|'princesses', rows: {value: string, name: string, token: string|null, targeted: boolean}[]}[]}
 */
export const attackTargetGroups = (rows = [], { own = null, lang } = {}) => {
  const byValue = new Map()
  for (const r of rows) {
    const value = String(r?.value ?? '')
    if (!value || value === own) continue
    const had = byValue.get(value)
    if (had) {
      had.targeted ||= Boolean(r.targeted)
      continue
    }
    byValue.set(value, { value, name: String(r.name ?? ''), token: r.token ?? null, targeted: Boolean(r.targeted), princess: Boolean(r.princess) })
  }
  const byName = (a, b) => a.name.localeCompare(b.name, lang, { numeric: true })
  const all = [...byValue.values()]
  const strip = ({ princess, ...row }) => row
  return [
    { key: 'others', rows: all.filter(r => !r.princess).sort(byName).map(strip) },
    { key: 'princesses', rows: all.filter(r => r.princess).sort(byName).map(strip) }
  ].filter(g => g.rows.length)
}

/** The Target fold's head: null for nobody, else the first name ticked and how many more. */
export const targetHead = (names = []) => names.length ? { name: String(names[0]), more: names.length - 1 } : null

/** The three ways to roll the d20: with advantage, plain, with disadvantage. */
export const D20 = { advantage: '2d20kl', normal: '1d20', disadvantage: '2d20kh' }
export const D20_MODES = Object.keys(D20)

/** The class of the way an Ailment made a d20 dialog's default (modeButtons). */
export const AILING_DEFAULT = 'pc-ailing-default'

/** The class of a d20 dialog's default way when no Ailment set it, filled with the accent (modeButtons). */
export const D20_DEFAULT = 'pc-d20-default'

/**
 * A dialog button for each way, in that order. Only the plain roll submits the form: Enter in a
 * dialog's field submits with its first submit button, which would otherwise be advantage. The
 * other two are plain buttons, which DialogV2 still answers by their action on a click. `preset`
 * is the way Enter takes; with a `callback`, each button answers `callback(mode, event, button)`.
 * The preset's button wears `pc-d20-default`, filled with the accent so the default is plain to see
 * (the user's pick, 2026-12-10); `ailing`: an Ailment made the preset, so its button wears
 * `pc-ailing-default` in its place, which glows, the louder of the two (the user's pick of a live
 * trial, 2026-12-06; damage.mjs ailmentHint).
 */
export const modeButtons = (callback = null, preset = 'normal', { ailing = false } = {}) => D20_MODES.map(mode => ({
  action: mode,
  label: `PUMPKINCOACH.Sheet.Roll.${mode}`,
  default: mode === preset,
  type: mode === preset ? 'submit' : 'button',
  ...(mode === preset ? { class: ailing ? AILING_DEFAULT : D20_DEFAULT } : {}),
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
