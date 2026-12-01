/* global foundry, game */
/**
 * The sheet of a thing (`item`) or a feature: its picture, name, what it is in words, and for a
 * thing its quantity, slots and cost; both may have a die. It wears the theme of the Princess who
 * carries it (sheet/theme.mjs), the first theme when no one does. A consumable's uses are set from
 * its row on her Purse (count-dialog.mjs), not here.
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { ITEM_TYPES, rollFormula } from '../system-fields.mjs'
import { rollItem } from './rolls.mjs'
import { dressElement } from './theme.mjs'

const { HandlebarsApplicationMixin } = foundry.applications.api
const { ItemSheetV2 } = foundry.applications.sheets

/** The dice a thing may roll, as `roll.diceSize` stores them; none is the empty string. */
export const DIE_SIZES = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20']

export class PumpkinItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ['pumpkin-coach', 'pc-item-sheet', 'pc-themed', 'themed', 'theme-light'],
    position: { width: 520, height: 520 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { rollItem: PumpkinItemSheet.#onRoll }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/item-sheet.hbs`, scrollable: [''] }
  }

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
      formula: rollFormula(system.roll),
      dice: [{ value: '', label: game.i18n.localize('PUMPKINCOACH.Item.NoDie') }, ...DIE_SIZES.map(d => ({ value: d, label: d }))]
        .map(d => ({ ...d, selected: d.value === String(system._source.roll?.diceSize ?? '').toLowerCase() })),
      description: {
        value: description,
        enriched: await foundry.applications.ux.TextEditor.implementation.enrichHTML(description, {
          secrets: item.isOwner, relativeTo: item, rollData: item.getRollData()
        })
      }
    }
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    dressElement(this.element, this.item.actor)
  }

  static #onRoll () {
    if (!this.item.isOwner) return undefined
    return rollItem(this.item)
  }
}
