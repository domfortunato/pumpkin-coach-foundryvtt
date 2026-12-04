/* global foundry, game */
/**
 * The sheet of a thing (`item`), a feature or a spell: its picture, name, what it is in words, and
 * for a thing its quantity, slots and cost; a thing or a feature may have a die. A thing's Magic
 * block (sheet/magic.mjs): a grimoire, its own Gift Dice (their ticks and its recharge), whether it
 * gives an extra Gift Die (Robes & Hats), and its pages, a spell dropped onto them written in. A
 * spell's range, save, and whether it is a scroll (one use). It wears the theme of the Princess who
 * carries it (sheet/theme.mjs), the first theme when no one does. A consumable's uses are set from
 * its row on her Purse (count-dialog.mjs), not here.
 */
import { FLAG_SCOPE, SYSTEM_PATH } from '../constants.mjs'
import { sectionOf, specByKey } from '../rulebook/catalogue.mjs'
import { showRulebookPage } from '../rulebook/world-journal.mjs'
import { EQUIP_TOGGLE, ITEM_TYPES, MAX_OWN_DICE, dieOptions, rollFormula } from '../system-fields.mjs'
import { formNumbers, submitRestoring } from './form-numbers.mjs'
import { removePage, writeIn } from './magic.mjs'
import { ownKeys, pagesOf } from './magic-rules.mjs'
import { rollItem } from './rolls.mjs'
import { dressElement } from './theme.mjs'
import { takeOffReplaced } from './equip.mjs'
import { watchMore } from './more-below.mjs'

const { HandlebarsApplicationMixin } = foundry.applications.api
const { ItemSheetV2 } = foundry.applications.sheets

export class PumpkinItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ['pumpkin-coach', 'pc-item-sheet', 'pc-themed', 'themed', 'theme-light'],
    position: { width: 520, height: 520 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { rollItem: PumpkinItemSheet.#onRoll, pageRemove: PumpkinItemSheet.#onPageRemove, showPage: PumpkinItemSheet.#onShowPage }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/item-sheet.hbs`, scrollable: [''] }
  }

  /** The more-below cue's watch (more-below.mjs). */
  #more = null

  async _prepareContext (options) {
    const context = await super._prepareContext(options)
    const item = this.item
    const system = item.system
    const description = String(system._source.description ?? '')
    return {
      ...context,
      item,
      source: system._source,
      editable: this.isEditable,
      gear: item.type === ITEM_TYPES.gear,
      // The Equipped tick, hidden while everything she carries counts as worn (EQUIP_TOGGLE).
      equipToggle: EQUIP_TOGGLE,
      spell: item.type === ITEM_TYPES.spell,
      // A spell has no die of its own: its dice are Gift Dice, cast from the Purse.
      rolls: item.type !== ITEM_TYPES.spell,
      magic: item.type === ITEM_TYPES.gear ? this.#magicView() : null,
      formula: rollFormula(system.roll),
      dice: dieOptions(system._source.roll?.diceSize, game.i18n.localize('PUMPKINCOACH.Item.NoDie')),
      description: {
        value: description,
        enriched: await foundry.applications.ux.TextEditor.implementation.enrichHTML(description, {
          secrets: item.isOwner, relativeTo: item, rollData: item.getRollData()
        })
      }
    }
  }

  /** A thing's Magic block: its own dice (0 to 4) and their ticks, and its pages. */
  #magicView () {
    const item = this.item
    const source = item.system._source
    return {
      dice: Array.from({ length: MAX_OWN_DICE + 1 }, (_, n) => ({ value: n, selected: n === (Number(source.magic?.dice) || 0) })),
      boxes: ownKeys(item).map((key, i) => ({ key, n: i + 1, checked: Boolean(source.relicDice?.[key]) })),
      pages: pagesOf(item).map(p => ({ key: p.key, name: p.name, range: p.range, save: p.save }))
    }
  }

  /**
   * An emptied number box keeps what it held (form-numbers.mjs). A scroll's Unused box is a plain
   * checkbox that is no field (core sends null for an unticked box that has a value, which a
   * number field may not hold): ticked, its one use; unticked, none.
   */
  _processFormData (event, form, formData) {
    const data = super._processFormData(event, form, formData)
    if ('scrollUnused' in data) {
      foundry.utils.setProperty(data, 'system.uses.value', data.scrollUnused ? 1 : 0)
      delete data.scrollUnused
    }
    return formNumbers(this, data)
  }

  /**
   * Put on by its Equipped tick: what it replaces comes off, as from the Purse row's hand (equip.mjs).
   * An emptied number box is drawn back when no update redraws the sheet (form-numbers.mjs).
   */
  async _processSubmitData (event, form, submitData, options) {
    const putOn = EQUIP_TOGGLE && foundry.utils.getProperty(submitData, 'system.equipped') === true && !this.item.system.equipped
    const result = await submitRestoring(this, () => super._processSubmitData(event, form, submitData, options))
    if (putOn) await takeOffReplaced(this.item)
    return result
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    dressElement(this.element, this.item.actor)
    // A spell dropped onto the pages is written in (magic.mjs writeIn), by one who may edit the thing.
    const DragDrop = foundry.applications.ux.DragDrop.implementation
    new DragDrop({
      dropSelector: '.pc-doc-pages',
      permissions: { drop: () => this.isEditable },
      callbacks: { drop: event => this.#onDropPage(event) }
    }).bind(this.element)
    // The more-below cue over its one page (more-below.mjs), as the Princess sheet's.
    this.#more?.disconnect()
    this.#more = watchMore(this, { page: ':scope > .pc-doc', foot: null })
  }

  _onClose (options) {
    super._onClose(options)
    this.#more?.disconnect()
    this.#more = null
  }

  async #onDropPage (event) {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event)
    if (data?.type !== 'Item' || this.item.type !== ITEM_TYPES.gear) return null
    const spell = await foundry.documents.Item.implementation.fromDropData(data)
    return writeIn(this.item, spell)
  }

  /** A page taken out of the thing. */
  static #onPageRemove (_event, target) {
    if (!this.isEditable) return undefined
    return removePage(this.item, target.closest('[data-page-key]')?.dataset.pageKey)
  }

  /**
   * A thing built from a book (rulebook/world-items.mjs) shows the GM a title bar button for its page
   * of the Rulebook compendium, shown to the players at the page it was read from.
   */
  _getFrameButtons (options) {
    const buttons = super._getFrameButtons(options)
    if (!game.user.isGM || !this.item.getFlag(FLAG_SCOPE, 'rulebook')?.source) return buttons
    return [...buttons, { action: 'showPage', icon: 'fa-solid fa-book-open-reader', label: 'PUMPKINCOACH.Rulebook.ShowItem' }]
  }

  static async #onShowPage () {
    const { source, page = null, table = null } = this.item.getFlag(FLAG_SCOPE, 'rulebook') ?? {}
    const spec = table ? specByKey(table) : null
    return showRulebookPage({ source, section: spec ? sectionOf(spec) : null, page })
  }

  static #onRoll () {
    if (!this.item.isOwner) return undefined
    return rollItem(this.item)
  }
}
