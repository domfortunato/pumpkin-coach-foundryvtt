/* global game, ui, foundry */
/**
 * A weapon dragged from the Purse onto the hotbar becomes a macro that makes its attack, as the d20
 * on its row does (the user's ask, 2026-12-01): a script macro with the weapon's picture
 * (attack.mjs weaponIcon) that calls `api.attack(uuid, { virtue })`. The drop asks whether the macro
 * is for attacks at hand (RESOLVE) or ranged (GRACE), the weapon's own way first, so a dagger can have
 * a macro for throwing it (the user's ask, the same day). The `hotbarDrop` hook (main.mjs) answers
 * only a weapon of an actor's, so any other drop is core's. A user's own macro for the same weapon
 * and way is used again rather than made twice. Players may make and run script macros by core's
 * default (MACRO_SCRIPT); a user whose role may not is told so at the drop, rather than nothing happening.
 */
import { SYSTEM_ID } from '../constants.mjs'
import { itemKind } from '../chargen/order.mjs'
import { ITEM_TYPES, rollFormula } from '../system-fields.mjs'
import { attackVirtue, weaponIcon } from './attack.mjs'
import { weaponAttack } from './rolls.mjs'
import { DIALOG_WIDTH, dialogClasses, dialogLead } from './theme.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const VIRTUES = ['resolve', 'grace']

/** A weapon of the system's gear type, with a damage die. */
const isWeapon = item => item?.type === ITEM_TYPES.gear && itemKind(item) === 'weapon' && Boolean(rollFormula(item.system?.roll))

/** The macro's command: the system's attack on that weapon, testing that Virtue. */
export const macroCommand = (uuid, virtue) => `game.pumpkinCoach?.attack(${JSON.stringify(uuid)}, { virtue: ${JSON.stringify(virtue)} })`

/** Asks whether the macro is for attacks at hand or ranged, the weapon's own way the default; null when dismissed. */
const askWay = item => {
  const own = attackVirtue({ name: item.name, description: item.system.description })
  return foundry.applications.api.DialogV2.wait({
    window: { title: F('PUMPKINCOACH.Macro.AskTitle', { weapon: item.name }) },
    classes: dialogClasses(item.actor),
    position: { width: DIALOG_WIDTH },
    content: dialogLead(L('PUMPKINCOACH.Macro.Ask'), 'fa-solid fa-dice-d20'),
    rejectClose: false,
    buttons: VIRTUES.map(v => ({ action: v, label: v === 'grace' ? 'PUMPKINCOACH.Macro.Ranged' : 'PUMPKINCOACH.Macro.AtHand', default: v === own }))
  })
}

/** The weapon's macro for the way asked: this user's own if one exists, else a new one; then into the slot. */
const assign = async (item, slot) => {
  const virtue = await askWay(item)
  if (!VIRTUES.includes(virtue)) return
  const command = macroCommand(item.uuid, virtue)
  const Macro = foundry.utils.getDocumentClass('Macro')
  const macro = game.macros.find(m => m.command === command && m.isAuthor) ?? await Macro.create({
    name: F('PUMPKINCOACH.Macro.Attack', { weapon: item.name, way: L(virtue === 'grace' ? 'PUMPKINCOACH.Macro.WayRanged' : 'PUMPKINCOACH.Macro.WayAtHand'), princess: item.actor.name }),
    type: 'script',
    img: weaponIcon(item),
    command,
    flags: { [SYSTEM_ID]: { attack: item.uuid, virtue } }
  })
  if (macro) await game.user.assignHotbarMacro(macro, slot)
}

/**
 * The `hotbarDrop` hook: a weapon of a Princess's is the system's (false stops core's own); anything
 * else is core's. A monster's weapon is core's too: monsters do not roll to attack (the book has the
 * Princess test GRACE instead), and they have no Virtue to test.
 */
export const onHotbarDrop = (_bar, data, slot) => {
  if (data?.type !== 'Item' || !data.uuid) return
  const item = foundry.utils.fromUuidSync(data.uuid, { strict: false })
  if (!isWeapon(item) || item.actor?.type !== 'character') return
  if (!game.user.can('MACRO_SCRIPT')) {
    ui.notifications.warn('PUMPKINCOACH.Macro.NoScript', { format: { permission: L('PERMISSION.MacroScript') } })
    return false
  }
  assign(item, slot).catch(err => console.error(err))
  return false
}

/** The macro's call: her Attack window on the weapon, the macro's Virtue picked (still changeable there), for one who owns its Princess. */
export const attackFromMacro = async (uuid, { virtue } = {}) => {
  const item = await foundry.utils.fromUuid(uuid)
  if (!isWeapon(item) || item.actor?.type !== 'character') return ui.notifications.warn('PUMPKINCOACH.Macro.Gone', { localize: true })
  if (!item.actor.isOwner) return ui.notifications.warn('PUMPKINCOACH.Macro.NotYours', { localize: true })
  return weaponAttack(item.actor, item, { virtue: VIRTUES.includes(virtue) ? virtue : undefined })
}
