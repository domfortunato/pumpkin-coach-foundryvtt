/* global foundry, game */
/**
 * The Create a Princess window: a title, a name (or none, to roll one), pronouns, the Gift (rolled,
 * or one of the Gifts table's rows, chosen in its select or in the Gift picker beside it), and whether
 * to open the sheet; then Roll and create. A Gift the GM switched off is on neither (gift-switch.mjs).
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { ImportApp } from '../rulebook/import-app.mjs'
import { canGenerate, createBlankPrincess, createPrincess, missingTables } from './create.mjs'
import { worldServices } from '../rulebook/world-rows.mjs'
import { ALL_TABLES, TABLES, giftKeyFor } from './rules.mjs'
import { giftIsOff } from './gift-switch.mjs'
import { promptGift } from '../sheet/gift-picker.mjs'

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api
const L = k => game.i18n.localize(k)

export const GENERATOR_ID = 'pumpkin-coach-generator'

export class GeneratorApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: GENERATOR_ID,
    tag: 'form',
    classes: ['pumpkin-coach', 'pc-chargen'],
    window: { title: 'PUMPKINCOACH.Chargen.Title', icon: 'fa-solid fa-wand-magic-sparkles' },
    position: { width: 480 },
    form: { handler: GeneratorApp.#onCreate, closeOnSubmit: true },
    actions: { openImport: GeneratorApp.#onOpenImport, createBlank: GeneratorApp.#onCreateBlank, pickGift: GeneratorApp.#onPickGift }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/chargen.hbs` }
  }

  /** The one generator window, brought to the front; null for a user who may not create. */
  static open () {
    if (!canGenerate()) return null
    const open = foundry.applications.instances.get(GENERATOR_ID)
    if (open) return open.render({ force: true })
    return new GeneratorApp().render({ force: true })
  }

  async _prepareContext () {
    // What was typed and picked, kept when the window is drawn again (opened again while open, to see
    // tables built since): a redraw would otherwise clear it (Foundry review #8).
    const kept = this.rendered ? new foundry.applications.ux.FormDataExtended(this.element).object : {}
    // The Gifts table's rows in the table's own order (not gift-view.mjs giftRows, which sorts by range).
    const giftOptions = (worldServices().rows(TABLES.gift) ?? [])
      .filter(r => !giftIsOff({ key: giftKeyFor(r.name), n: r.range[0] }))
      .map(r => ({ value: r.range[0], label: `${r.range[0]}. ${r.name}`, selected: String(r.range[0]) === String(kept.gift ?? '') }))
    const missing = missingTables()
    return {
      honorific: kept.honorific ?? L('PUMPKINCOACH.Chargen.Honorific'),
      name: kept.name ?? '',
      pronouns: kept.pronouns ?? '',
      sheet: kept.sheet ?? true,
      giftOptions,
      noGifts: !giftOptions.length,
      missing: missing.length ? game.i18n.getListFormatter({ type: 'conjunction' }).format(missing) : '',
      noTables: missing.length === ALL_TABLES.length,
      isGM: game.user.isGM
    }
  }

  static #onOpenImport () {
    ImportApp.open()
  }

  /** The Gift picker: the Gift chosen goes into the select, Random sets it back to rolling. */
  static async #onPickGift () {
    const select = this.element.querySelector('select[name="gift"]')
    if (!select) return
    const choice = await promptGift({ current: select.value ? Number(select.value) : null, from: this })
    if (!choice) return
    select.value = choice.random ? '' : String(choice.n)
  }

  /** The window's fields as the generator's options. */
  static #options (data) {
    const text = k => String(data[k] ?? '').trim()
    return {
      honorific: text('honorific'),
      name: text('name') || undefined,
      pronouns: text('pronouns') || undefined,
      gift: data.gift ? Number(data.gift) : undefined,
      sheet: Boolean(data.sheet)
    }
  }

  /** One Princess per click: a second submit while the first is still rolling is ignored. */
  #busy = false

  static async #onCreate (_event, _form, formData) {
    if (this.#busy) return
    this.#busy = true
    try {
      await createPrincess(GeneratorApp.#options(formData.object))
    } finally {
      this.#busy = false
    }
  }

  /** A blank Princess (create.mjs): the title, name and pronouns typed, nothing rolled, the sheet in creation mode. */
  static async #onCreateBlank () {
    if (this.#busy) return
    this.#busy = true
    const data = new foundry.applications.ux.FormDataExtended(this.element).object
    try {
      await this.close()
      await createBlankPrincess(GeneratorApp.#options(data))
    } finally {
      this.#busy = false
    }
  }
}
