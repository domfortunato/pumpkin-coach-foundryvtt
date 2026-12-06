/* global CONFIG, game */
/**
 * The actions the Princess, NPC and pile sheets share: the guard that needs the sheet editable, a
 * row's item, and the handlers each sheet's `DEFAULT_OPTIONS.actions` names with its own guards
 * (docs/design.md, Magic for anyone who is no Princess; Item piles and Drop). ApplicationV2 calls an
 * action as `handler.call(sheet, event, target)`, so these plain functions get the sheet as `this`,
 * as the classes' private statics did. The work itself stays where it was (rolls.mjs, magic.mjs,
 * curses.mjs, give/offer.mjs); this is the wiring. It imports no sheet module: a sheet reads these
 * names as its class is defined, so an import cycle would throw as the system loads.
 */
import { ITEM_TYPES } from '../system-fields.mjs'
import { offerItem } from '../give/offer.mjs'
import { ImportApp } from '../rulebook/import-app.mjs'
import { dialogBesideOf, renderSheetFrom } from './host-window.mjs'
import { postItem, rollD20 as plainD20, rollItem } from './rolls.mjs'
import { dialogClasses } from './theme.mjs'
import { postCurse, rollCurse } from './curses.mjs'
import { castFrom, intoGrimoire, recharge } from './magic.mjs'

/** A guard: the action needs the sheet to be editable by this user. */
export const editable = fn => function (event, target) {
  if (!this.isEditable) return undefined
  return fn.call(this, event, target)
}

/**
 * The item of a row, or of one of its pages (a page fold names its thing by `data-page-of`, not
 * `data-item-id`, so core's sorting counts each thing once), or null. The pile's rows have no pages.
 */
export const rowItem = (actor, target) => {
  const el = target?.closest?.('[data-item-id], [data-page-of]')
  const id = el?.dataset.itemId ?? el?.dataset.pageOf
  return id ? actor.items.get(id) ?? null : null
}

/** An action on a row's item: `fn(item, sheet)`, and nothing done when the row names none of the actor's. */
export const onItem = fn => function (_event, target) {
  const item = rowItem(this.actor, target)
  if (item) return fn(item, this)
}

/**
 * Create, for each sheet's own list of types (`allowed`): the type the button names when the list
 * has it, else a thing, named as core's Create names it (`DOCUMENT.New` with the type's label, which
 * core fills as `TYPES.Item.<type>` for the system's types), its sheet opened beside the window.
 */
export const itemCreateOf = allowed => async function (_event, target) {
  const type = allowed.includes(target.dataset.type) ? target.dataset.type : ITEM_TYPES.gear
  const name = game.i18n.format('DOCUMENT.New', { type: game.i18n.localize(CONFIG.Item.typeLabels?.[type] ?? type) })
  const [item] = await this.actor.createEmbeddedDocuments('Item', [{ name, type }])
  if (item) renderSheetFrom(item, this)
}

/** Edit: the thing's own sheet, read-only for a viewer who cannot change it (each sheet leaves the button live). */
export const itemEdit = onItem((item, sheet) => { renderSheetFrom(item, sheet) })

/** Delete, after core's question, in the sheet's theme and beside its window. */
export const itemDelete = onItem((item, sheet) => item.deleteDialog({ classes: dialogClasses(sheet.actor), ...dialogBesideOf(sheet) }))

/** The thing's card in the chat (rolls.mjs). */
export const itemPost = onItem((item, sheet) => postItem(sheet.actor, item))

/** The thing's own die (rolls.mjs). */
export const itemRoll = onItem(item => rollItem(item))

/** Cast from a thing: a grimoire's page, a scroll, a spell known, a thing's own power (magic.mjs). */
export const itemCast = onItem((item, sheet) => castFrom(sheet.actor, item, { from: sheet }))

/** A thing's own Gift Dice back, by its own recharge (core page 59), never a Rest. */
export const itemRecharge = onItem(item => recharge(item))

/** A spell written into the grimoire carried (Air Bladder's Transmute; asks which when there are more). */
export const itemInto = onItem((item, sheet) => intoGrimoire(sheet.actor, item, { from: sheet }))

/** Give: the thing offered to a Princess, from her Purse or by the GM from a pile (give/offer.mjs). */
export const itemGive = onItem((item, sheet) => offerItem(item, { from: sheet }))

/** A plain d20 (rolls.mjs). */
export function rollD20 () {
  return plainD20(this.actor, { from: this })
}

/** A random curse on the GM's Curses table, ticked and told (curses.mjs). */
export function curseRoll () {
  return rollCurse(this.actor)
}

/** A ticked curse shown in the chat, its whole text (curses.mjs). */
export function curseShare (_event, target) {
  return postCurse(this.actor, Number(target.dataset.row))
}

/** The import window (rulebook/import-app.mjs), beside the sheet. */
export function openImport () {
  ImportApp.open({ from: this })
}
