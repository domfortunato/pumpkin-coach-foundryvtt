/* global foundry, game, ui */
/**
 * The sheet of anyone who is not a Princess (`npc`): one page of the SAVE (tested as a Princess's
 * Virtues are; the core book gives monsters this one stat and no Virtues), Heart Points, armor,
 * level, the Ailments and the curses (curses.mjs), notes, and what they carry and can do. Its rolls and cards are the Princess
 * sheet's (rolls.mjs).
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { bySortThenName } from '../chargen/order.mjs'
import { AILMENTS, ITEM_TYPES, rollFormula } from '../system-fields.mjs'
import { formNumbers, submitRestoring } from './form-numbers.mjs'
import { dialogBesideOf, renderSheetFrom } from './host-window.mjs'
import { postItem, rollD20, rollItem, saveTest } from './rolls.mjs'
import { dialogClasses } from './theme.mjs'
import { bindCurseTicks, cursesView, rollCurse } from './curses.mjs'
import { applyTooltips } from './tooltips.mjs'
import { watchMore } from './more-below.mjs'
import { ImportApp } from '../rulebook/import-app.mjs'

const { HandlebarsApplicationMixin } = foundry.applications.api
const { ActorSheetV2 } = foundry.applications.sheets
const L = k => game.i18n.localize(k)

/**
 * The Item types the sheet shows, as its two lists: a thing and a feature. A dropped or added Item of
 * another type (a spell) would sit on the actor where no row shows it (review #6). An allow-list, so a
 * type added later is not taken unseen either.
 */
const NPC_TYPES = [ITEM_TYPES.gear, ITEM_TYPES.feature]

const editable = fn => function (event, target) {
  if (!this.isEditable) return undefined
  return fn.call(this, event, target)
}

export class NpcSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ['pumpkin-coach', 'pc-npc-sheet', 'pc-themed', 'pc-theme-default', 'themed', 'theme-light'],
    position: { width: 560, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      rollSave: editable(NpcSheet.#onRollSave),
      rollD20: editable(NpcSheet.#onRollD20),
      itemCreate: editable(NpcSheet.#onItemCreate),
      itemEdit: NpcSheet.#onItemEdit,
      itemDelete: editable(NpcSheet.#onItemDelete),
      itemPost: editable(NpcSheet.#onItemPost),
      itemRoll: editable(NpcSheet.#onItemRoll),
      curseRoll: editable(NpcSheet.#onCurseRoll),
      openImport: NpcSheet.#onOpenImport
    }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/npc-sheet.hbs`, scrollable: [''] }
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
    const source = actor.system._source
    const notes = String(source.notes ?? '')
    const rows = type => actor.items.filter(i => i.type === type).sort(bySortThenName(game.i18n.lang))
      .map(i => ({ id: i.id, name: i.name, img: i.img, quantity: Number(i.system.quantity) || 0, formula: rollFormula(i.system.roll) }))
    return {
      ...context,
      actor,
      source,
      editable: this.isEditable,
      limited: !actor.testUserPermission(game.user, 'OBSERVER'),
      ailments: AILMENTS.map(key => ({ key, label: L(`PUMPKINCOACH.Sheet.Ailment.${key}`), checked: Boolean(source.ailments[key]) })),
      curses: cursesView(actor, { editable: this.isEditable, npc: true }),
      lists: [
        { type: ITEM_TYPES.gear, counted: true, label: 'PUMPKINCOACH.Npc.Things', add: 'PUMPKINCOACH.Npc.AddThing', rows: rows(ITEM_TYPES.gear) },
        { type: ITEM_TYPES.feature, counted: false, label: 'PUMPKINCOACH.Npc.Features', add: 'PUMPKINCOACH.Sheet.Special.Add', rows: rows(ITEM_TYPES.feature) }
      ],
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
    // A viewer who cannot edit still opens an item's sheet, read-only; core disabled every button.
    if (!this.isEditable) for (const b of this.element.querySelectorAll('[data-action="itemEdit"]')) b.disabled = false
    // The curses' tips (the GM's words) and ticks, as on the Princess sheet.
    applyTooltips(this.element)
    bindCurseTicks(this)
    // The more-below cue over its one page (more-below.mjs), as the Princess sheet's.
    this.#more?.disconnect()
    this.#more = watchMore(this, { page: ':scope > .pc-doc', foot: null })
  }

  _onClose (options) {
    super._onClose(options)
    this.#more?.disconnect()
    this.#more = null
  }

  /**
   * A dropped Item, in core's order: only an owner's drop counts, and one of the actor's own Items is
   * sorted by core. Any other is taken only as a type the sheet shows (NPC_TYPES); else refused with a
   * warning, where core would embed it unseen.
   */
  async _onDropItem (event, item) {
    if (!this.actor.isOwner) return null
    if (this.actor.uuid === item.parent?.uuid) return super._onDropItem(event, item)
    if (!NPC_TYPES.includes(item.type)) {
      ui.notifications.warn('PUMPKINCOACH.Npc.DropRefused', { localize: true })
      return null
    }
    return super._onDropItem(event, item)
  }

  #itemOf (target) {
    return this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId)
  }

  static #onRollSave () {
    return saveTest(this.actor, { from: this })
  }

  static #onRollD20 () {
    return rollD20(this.actor, { from: this })
  }

  static async #onItemCreate (_event, target) {
    const type = NPC_TYPES.includes(target.dataset.type) ? target.dataset.type : ITEM_TYPES.gear
    const name = game.i18n.format('DOCUMENT.New', { type: L(`TYPES.Item.${type}`) })
    const [item] = await this.actor.createEmbeddedDocuments('Item', [{ name, type }])
    if (item) renderSheetFrom(item, this)
  }

  static #onItemEdit (_event, target) {
    const item = this.#itemOf(target)
    if (item) renderSheetFrom(item, this)
  }

  static #onItemDelete (_event, target) {
    return this.#itemOf(target)?.deleteDialog({ classes: dialogClasses(this.actor), ...dialogBesideOf(this) })
  }

  static #onItemPost (_event, target) {
    const item = this.#itemOf(target)
    if (item) return postItem(this.actor, item)
  }

  /** A random curse on the GM's Curses table, ticked and told (curses.mjs). */
  static #onCurseRoll () {
    return rollCurse(this.actor)
  }

  static #onOpenImport () {
    ImportApp.open({ from: this })
  }

  static #onItemRoll (_event, target) {
    const item = this.#itemOf(target)
    if (item) return rollItem(item)
  }
}
