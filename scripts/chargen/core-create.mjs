/* global Hooks, foundry, game */
/**
 * A Princess made with core's Create Actor (the Actors sidebar's button, type Princess) is asked how
 * to be made (the maintainer's ask, 2026-12-02: "why wasn't I prompted to randomly gen a princess or
 * create one manually"): randomly generated from the rulebook's tables, or her results chosen by hand
 * in creation mode. Only the very tab that made her asks (a mark in the creation's options, kept by that tab
 * alone: another tab of the same user receives the same options), and only for a new Princess with
 * no creation record of her own (the generator's and a blank Princess carry one, the probes are made
 * by another path, and one whose dialog was closed carries `chargen.left`) who is no copy (core's
 * Duplicate and an import from a compendium stamp their source), while the creation feature is on and
 * the user may use it. Randomly Generate is the default: she is brand new, so nothing is lost; closing
 * the dialog leaves her blank and marked (the maintainer's ask, 2026-12-04). The dialog waits for her
 * sheet, which core draws only after the creation, so that it opens in front of it, and in the sheet's
 * own browser window when that is detached.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { canUseMode, recordOf, rollRest, setMode } from '../sheet/chargen-mode.mjs'
import { dialogBesideOf } from '../sheet/host-window.mjs'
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

/** How long to wait for her sheet: core draws it after the creation, and a probe's creation draws none. */
const SHEET_WAIT = 3000

/** Resolves once her sheet has been drawn, or after SHEET_WAIT when none is. */
const sheetDrawn = actor => new Promise(resolve => {
  if (actor.sheet?.rendered) return resolve()
  let timer = null
  const id = Hooks.on('renderActorSheetV2', app => {
    if (app.document !== actor) return
    Hooks.off('renderActorSheetV2', id)
    clearTimeout(timer)
    resolve()
  })
  timer = setTimeout(() => { Hooks.off('renderActorSheetV2', id); resolve() }, SHEET_WAIT)
})

/** Ask how to make her, and do it: 'roll', 'hand', or nothing (the dialog closed). */
export const howToMake = async actor => {
  await sheetDrawn(actor)
  const sheet = actor.sheet?.rendered ? actor.sheet : null
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: L('PUMPKINCOACH.Chargen.HowTitle'), icon: 'fa-solid fa-crown' },
    classes: dialogClasses(actor),
    content: `<p>${foundry.utils.escapeHTML(L('PUMPKINCOACH.Chargen.HowAsk'))}</p>`,
    rejectClose: false,
    ...dialogBesideOf(sheet),
    render: (_event, dialog) => dialog.bringToFront?.(),
    buttons: [
      { action: 'roll', label: 'PUMPKINCOACH.Chargen.HowRoll', icon: 'fa-solid fa-dice', default: true },
      { action: 'hand', label: 'PUMPKINCOACH.Chargen.HowHand', icon: 'fa-solid fa-wand-magic-sparkles' }
    ]
  })
  if (choice === 'roll') {
    // Every step in the book's order, her name included: a default name is no name (chargen-mode.mjs).
    await rollRest(actor)
    return 'roll'
  }
  if (choice === 'hand') {
    // Her record, and the hand-built mark where the generator's blank Princess keeps it (`chargen.handBuilt`,
    // chargen/fields.mjs actorData), not inside the record (review #5).
    await actor.update({ [`flags.${FLAG_SCOPE}.chargen.record`]: recordOf(actor), [`flags.${FLAG_SCOPE}.chargen.handBuilt`]: true })
    await setMode(actor, true)
    return 'hand'
  }
  // Closed (the title bar's close or Escape): left blank and marked, so a copy of her made later is not
  // asked about either. She may have been deleted while the dialog was open.
  if (game.actors.get(actor.id)) await actor.setFlag(FLAG_SCOPE, 'chargen.left', true)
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
