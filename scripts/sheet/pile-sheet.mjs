/* global foundry, game */
/**
 * An Item Pile's sheet (piles/pile.mjs; Air Bladder's container sheet, ported at the maintainer's ask,
 * 2026-12-04): one page, themed like the NPC sheet, with no stats: the picture and name, the things in
 * it (name, quantity; Edit, Delete and Give for an owner) and the notes. On the Dropped Item Pile a
 * thing's "where" note shows after its name, and only there. An Observer reads it and cannot take
 * from it; a Limited viewer sees the head.
 */
import { FLAG_SCOPE, SYSTEM_PATH } from '../constants.mjs'
import { bySortThenName } from '../chargen/order.mjs'
import { ITEM_TYPES } from '../system-fields.mjs'
import { canGive, giveEnabled, offerFromDrop, offerItem } from '../give/offer.mjs'
import { DROP_NOTE_FLAG, PILE_TYPES } from '../piles/pile-rules.mjs'
import { isDroppedPile, moveOntoPile, refuseNoSource } from '../piles/pile.mjs'
import { formNumbers, submitRestoring } from './form-numbers.mjs'
import { dialogBesideOf, renderSheetFrom } from './host-window.mjs'
import { dialogClasses } from './theme.mjs'
import { watchMore } from './more-below.mjs'

const { HandlebarsApplicationMixin } = foundry.applications.api
const { ActorSheetV2 } = foundry.applications.sheets

const editable = fn => function (event, target) {
  if (!this.isEditable) return undefined
  return fn.call(this, event, target)
}

export class PileSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ['pumpkin-coach', 'pc-pile-sheet', 'pc-themed', 'pc-theme-default', 'themed', 'theme-light'],
    position: { width: 480, height: 560 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      itemCreate: editable(PileSheet.#onItemCreate),
      itemEdit: PileSheet.#onItemEdit,
      itemDelete: editable(PileSheet.#onItemDelete),
      itemGive: editable(PileSheet.#onItemGive)
    }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/pile-sheet.hbs`, scrollable: [''] }
  }

  /** The more-below cue's watch (more-below.mjs). */
  #more = null

  /** An emptied number box keeps what it held (form-numbers.mjs). */
  _processFormData (event, form, formData) {
    return formNumbers(this, super._processFormData(event, form, formData))
  }

  /** An emptied number box is drawn back when no update redraws the sheet (form-numbers.mjs). */
  _processSubmitData (event, form, submitData, options) {
    return submitRestoring(this, () => super._processSubmitData(event, form, submitData, options))
  }

  async _prepareContext (options) {
    const context = await super._prepareContext(options)
    const actor = this.actor
    const notes = String(actor.system._source.notes ?? '')
    const dropped = isDroppedPile(actor)
    const rows = actor.items.filter(i => PILE_TYPES.includes(i.type)).sort(bySortThenName(game.i18n.lang)).map(i => ({
      id: i.id,
      name: i.name,
      quantity: i.type === ITEM_TYPES.gear ? Number(i.system.quantity) || 0 : null,
      // The "where" note: on the Dropped Item Pile only (escaped by the template), Air Bladder's.
      where: dropped ? String(i.getFlag(FLAG_SCOPE, DROP_NOTE_FLAG) ?? '') : '',
      give: canGive(i)
    }))
    return {
      ...context,
      actor,
      editable: this.isEditable,
      limited: !actor.testUserPermission(game.user, 'OBSERVER'),
      rows,
      notes: {
        value: notes,
        enriched: await foundry.applications.ux.TextEditor.implementation.enrichHTML(notes, {
          secrets: actor.isOwner, relativeTo: actor, rollData: actor.getRollData()
        })
      }
    }
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    // A viewer who cannot edit still opens a thing's sheet, read-only; core disabled every button.
    if (!this.isEditable) for (const b of this.element.querySelectorAll('[data-action="itemEdit"]')) b.disabled = false
    this.#more?.disconnect()
    this.#more = watchMore(this, { page: ':scope > .pc-doc', foot: null })
  }

  _onClose (options) {
    super._onClose(options)
    this.#more?.disconnect()
    this.#more = null
  }

  /* -------------------------------------------- */
  /*  Drag and drop                               */
  /* -------------------------------------------- */

  /** Only an owner takes from the pile: an Observer reads it (Air Bladder's). */
  _canDragStart () {
    return this.isEditable
  }

  /** A pile the user does not own still takes a drop: the thing is offered to its owner. */
  _canDragDrop () {
    return this.isEditable || giveEnabled()
  }

  /**
   * A thing dropped on the pile (Air Bladder's _onDropItem rules): from a sheet the user may not change,
   * refused; from the pile itself, sorted; onto a pile the user owns, moved; else offered to its owner.
   */
  async _onDropItem (event, item) {
    const from = item.actor
    if (from && from.uuid === this.actor.uuid) return this.isEditable ? super._onDropItem(event, item) : null
    if (from && !from.pack && !from.isOwner) return refuseNoSource()
    if (!PILE_TYPES.includes(item.type)) return null
    // A thing on a compendium actor is copied, never moved out of the pack.
    if (this.actor.isOwner) return moveOntoPile(item, this.actor, { copy: Boolean(from?.pack) })
    return canGive(item) ? offerFromDrop(this.actor, item, { from: this }) : null
  }

  #itemOf (target) {
    return this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId)
  }

  static async #onItemCreate () {
    const name = game.i18n.format('DOCUMENT.New', { type: game.i18n.localize(`TYPES.Item.${ITEM_TYPES.gear}`) })
    const [item] = await this.actor.createEmbeddedDocuments('Item', [{ name, type: ITEM_TYPES.gear }])
    if (item) renderSheetFrom(item, this)
  }

  static #onItemEdit (_event, target) {
    const item = this.#itemOf(target)
    if (item) renderSheetFrom(item, this)
  }

  static #onItemDelete (_event, target) {
    return this.#itemOf(target)?.deleteDialog({ classes: dialogClasses(this.actor), ...dialogBesideOf(this) })
  }

  /** Give: the GM hands a thing back to a Princess (give/offer.mjs). */
  static #onItemGive (_event, target) {
    const item = this.#itemOf(target)
    if (item) return offerItem(item, { from: this })
  }
}
