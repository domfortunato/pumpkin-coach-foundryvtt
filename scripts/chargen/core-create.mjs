/* global Hooks, foundry, game */
/**
 * A Princess made with core's Create Actor (the Actors sidebar's button, type Princess) is asked how
 * to be made (the maintainer's ask, 2026-12-02: "why wasn't I prompted to randomly gen a princess or
 * create one manually"): rolled up by the rulebook's tables, built by hand in creation mode, or left
 * as she is. Only the client that made her asks, and only for a Princess with no creation record of
 * her own (the generator's, a blank Princess, a copy, an import and the probes all carry one, or are
 * made by another path), while the creation feature is on and the user may use it.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { canUseMode, recordOf, rollRest, setMode } from '../sheet/chargen-mode.mjs'
import { dialogClasses } from '../sheet/theme.mjs'

const L = k => game.i18n.localize(k)

/** Whether this creation is one to ask about. */
export const asksHowToMake = (actor, options, userId) => userId === game.user.id &&
  actor?.type === 'character' && !actor.pack && !options?.pcSilent &&
  !actor.getFlag(FLAG_SCOPE, 'chargen') && canUseMode(actor)

/** Ask how to make her, and do it: 'roll', 'hand', or nothing. */
export const howToMake = async actor => {
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: L('PUMPKINCOACH.Chargen.HowTitle'), icon: 'fa-solid fa-crown' },
    classes: dialogClasses(actor),
    content: `<p>${foundry.utils.escapeHTML(L('PUMPKINCOACH.Chargen.HowAsk'))}</p>`,
    rejectClose: false,
    buttons: [
      { action: 'roll', label: 'PUMPKINCOACH.Chargen.HowRoll', icon: 'fa-solid fa-dice', default: true },
      { action: 'hand', label: 'PUMPKINCOACH.Chargen.HowHand', icon: 'fa-solid fa-wand-magic-sparkles' },
      { action: 'leave', label: 'PUMPKINCOACH.Chargen.HowLeave', icon: 'fa-solid fa-xmark' }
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
  return null
}

/** The hook, registered at init. */
export const registerCoreCreate = () => {
  Hooks.on('createActor', (actor, options, userId) => {
    if (asksHowToMake(actor, options, userId)) howToMake(actor).catch(err => console.error('Pumpkin Coach | making a Princess failed', err))
  })
}
