/* global Hooks, foundry, game */
/**
 * A Princess made with core's Create Actor (the Actors sidebar's button, type Princess) is asked how
 * to be made (the maintainer's ask, 2026-12-02: "why wasn't I prompted to randomly gen a princess or
 * create one manually"): rolled up by the rulebook's tables, built by hand in creation mode, or left
 * as she is. Only the very tab that made her asks (a mark in the creation's options, kept by that tab
 * alone: another tab of the same user receives the same options), and only for a new Princess with
 * no creation record of her own (the generator's and a blank Princess carry one, the probes are made
 * by another path, and one left as she was carries `chargen.left`) who is no copy (core's Duplicate
 * and an import from a compendium stamp their source), while the creation feature is on and the user
 * may use it. Leave her as she is is the default: Enter never rolls over a Princess.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { canUseMode, recordOf, rollRest, setMode } from '../sheet/chargen-mode.mjs'
import { dialogClasses } from '../sheet/theme.mjs'

const L = k => game.i18n.localize(k)

/** The creations this tab made (preCreateActor runs on the creating client only). */
const ownCreations = new Set()
const markCreation = options => {
  if (options.pcCreateMark) return
  options.pcCreateMark = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  ownCreations.add(options.pcCreateMark)
}

/** Whether this creation is one to ask about. */
export const asksHowToMake = (actor, options, userId) => userId === game.user.id &&
  ownCreations.has(options?.pcCreateMark) &&
  actor?.type === 'character' && !actor.pack && !options?.pcSilent &&
  !actor._stats?.duplicateSource && !actor._stats?.compendiumSource &&
  !actor.getFlag(FLAG_SCOPE, 'chargen') && canUseMode(actor)

/** Ask how to make her, and do it: 'roll', 'hand', or nothing. */
export const howToMake = async actor => {
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: L('PUMPKINCOACH.Chargen.HowTitle'), icon: 'fa-solid fa-crown' },
    classes: dialogClasses(actor),
    content: `<p>${foundry.utils.escapeHTML(L('PUMPKINCOACH.Chargen.HowAsk'))}</p>`,
    rejectClose: false,
    buttons: [
      { action: 'roll', label: 'PUMPKINCOACH.Chargen.HowRoll', icon: 'fa-solid fa-dice' },
      { action: 'hand', label: 'PUMPKINCOACH.Chargen.HowHand', icon: 'fa-solid fa-wand-magic-sparkles' },
      { action: 'leave', label: 'PUMPKINCOACH.Chargen.HowLeave', icon: 'fa-solid fa-xmark', default: true }
    ]
  })
  if (choice === 'roll') {
    // Every step in the book's order, her name included: a default name is no name (chargen-mode.mjs).
    await rollRest(actor)
    return 'roll'
  }
  if (choice === 'hand') {
    await actor.setFlag(FLAG_SCOPE, 'chargen.record', { ...recordOf(actor), handBuilt: true })
    await setMode(actor, true)
    return 'hand'
  }
  // Left as she is: marked, so a copy of her made later is not asked about either.
  if (choice === 'leave') await actor.setFlag(FLAG_SCOPE, 'chargen.left', true)
  return null
}

/** The hook, registered at init. */
export const registerCoreCreate = () => {
  Hooks.on('preCreateActor', (actor, _data, options) => {
    if (actor?.type === 'character') markCreation(options)
  })
  Hooks.on('createActor', (actor, options, userId) => {
    if (asksHowToMake(actor, options, userId)) howToMake(actor).catch(err => console.error('Pumpkin Coach | making a Princess failed', err))
  })
}
