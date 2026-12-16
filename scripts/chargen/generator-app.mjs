/* global foundry, game */
/**
 * The Create a Princess window: a title, a name (or none, to roll one), pronouns, the Gift (rolled,
 * or one of the Gifts table's rows, chosen in its select or in the Gift picker beside it), and whether
 * to open the sheet; then Roll and create. A Gift the GM switched off is on neither (gift-switch.mjs).
 * One another Princess of the party has is on both, greyed with who has it, and cannot be chosen
 * (party-taken.mjs; the user's answers, 2026-12-09: the new Princess goes into the Party folder; their
 * ask, 2026-12-10: the picker stays open). With every Gift or every godmother held there, the party is
 * full: the window is titled "Party is full!" and shows only why, what to do and Close (the user's pick
 * of four mock-ups, 2026-12-10), and makes no Princess. In One-Shot Character Mode a player gets no window:
 * Create a Princess asks once and rolls her whole (create.mjs createOneShot).
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { THEMED_WINDOW, UserThemed } from '../sheet/theme.mjs'
import { ImportApp } from '../rulebook/import-app.mjs'
import { canGenerate, createBlankPrincess, createOneShot, createPrincess, missingTables, oneShotFor } from './create.mjs'
import { worldServices } from '../rulebook/world-rows.mjs'
import { ALL_TABLES, TABLES, giftKeyFor } from './rules.mjs'
import { giftIsOff } from './gift-switch.mjs'
import { giftHolder } from './fields.mjs'
import { partyFull, partyTaken } from './party-taken.mjs'
import { promptGift } from '../sheet/gift-picker.mjs'
import { takenBadge } from '../sheet/taken-badge.mjs'

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api
const L = k => game.i18n.localize(k)

export const GENERATOR_ID = 'pumpkin-coach-generator'

/** A full party's frame: its title, the crown and a wider window for the larger text (docs/design.md, the generator). */
const FULL = { title: 'PUMPKINCOACH.Chargen.FullTitle', icon: 'fa-solid fa-crown', width: 520 }

export class GeneratorApp extends UserThemed(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = {
    id: GENERATOR_ID,
    tag: 'form',
    classes: ['pumpkin-coach', 'pc-chargen', ...THEMED_WINDOW],
    window: { title: 'PUMPKINCOACH.Chargen.Title', icon: 'fa-solid fa-wand-magic-sparkles' },
    position: { width: 480 },
    form: { handler: GeneratorApp.#onCreate, closeOnSubmit: true },
    actions: { openImport: GeneratorApp.#onOpenImport, createBlank: GeneratorApp.#onCreateBlank, pickGift: GeneratorApp.#onPickGift }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/chargen.hbs` }
  }

  /**
   * The one generator window, kept and reused as the dashboard is (Foundry review #9: core lists a
   * window only once its first render ends, so two quick opens made two), brought to the front; null
   * for a user who may not create. Opened anew, its form starts afresh (_prepareContext keeps it only
   * across a redraw). A player in One-Shot Character Mode gets no window (createOneShot).
   */
  static #instance = null

  static open () {
    if (!canGenerate()) return null
    if (oneShotFor()) return createOneShot()
    GeneratorApp.#instance ??= new GeneratorApp()
    return GeneratorApp.#instance.render({ force: true })
  }

  /** The party's holders and whether it is full, read once per render for the frame and the form alike. */
  #taken = null
  #full = null

  get title () {
    return this.#full ? L(FULL.title) : super.title
  }

  /**
   * The frame follows the party on every draw: core sets the title and icon from the options only on
   * the first, and a window reopened after a Princess left the Party folder must say Create a Princess
   * again. The width changes only when fullness does, so a redraw keeps any other size.
   */
  _configureRenderOptions (options) {
    const was = Boolean(this.#full)
    this.#taken = partyTaken()
    this.#full = partyFull(this.#taken)
    super._configureRenderOptions(options)
    options.window = { ...options.window, title: this.title, icon: this.#full ? FULL.icon : this.options.window.icon }
    if (options.isFirstRender || was !== Boolean(this.#full)) {
      options.position = { ...options.position, width: this.#full ? FULL.width : this.options.position.width }
    }
  }

  async _prepareContext () {
    // What was typed and picked, kept when the window is drawn again (opened again while open, to see
    // tables built since): a redraw would otherwise clear it (Foundry review #8).
    const kept = this.rendered ? new foundry.applications.ux.FormDataExtended(this.element).object : {}
    // The Gifts table's rows in the table's own order (not gift-view.mjs giftRows, which sorts by range).
    const taken = this.#taken
    const full = this.#full
    const giftRowsHere = worldServices().rows(TABLES.gift) ?? []
    const giftOptions = giftRowsHere
      .map(r => ({ row: r, gift: { key: giftKeyFor(r.name), n: r.range[0] } }))
      .filter(({ gift }) => !giftIsOff(gift))
      .map(({ row, gift }) => {
        const holder = giftHolder(taken?.gift, gift)
        const label = `${row.range[0]}. ${row.name}`
        return holder === null
          ? { value: row.range[0], label, selected: String(row.range[0]) === String(kept.gift ?? '') }
          : { value: row.range[0], label: `${label} (${takenBadge(holder)})`, disabled: true, selected: false }
      })
    const missing = missingTables()
    return {
      honorific: kept.honorific ?? L('PUMPKINCOACH.Chargen.Honorific'),
      name: kept.name ?? '',
      pronouns: kept.pronouns ?? '',
      sheet: kept.sheet ?? true,
      giftOptions,
      // The picker is off only while the Gifts table is not built: a Gift held is shown there greyed.
      noGifts: !giftRowsHere.length,
      // A full party's reason, the notice's first sentence (its second, what to do, is FullRoom).
      full: full ? (full === 'godmother' ? 'PUMPKINCOACH.Chargen.FullGodmother' : 'PUMPKINCOACH.Chargen.FullGift') : '',
      missing: missing.length ? game.i18n.getListFormatter({ type: 'conjunction' }).format(missing) : '',
      noTables: missing.length === ALL_TABLES.length,
      isGM: game.user.isGM
    }
  }

  static #onOpenImport () {
    ImportApp.open()
  }

  /**
   * The Gift picker: the Gift chosen goes into the select, Random sets it back to rolling. The select
   * is found again once the picker closes: an eye pressed there redraws this window, and the one read
   * before is gone (Foundry review #9). A Gift no longer offered (switched off meanwhile, or taken by
   * a Princess made meanwhile) is not set. The party's Gifts are greyed in the picker as in the select.
   */
  static async #onPickGift () {
    const before = this.element.querySelector('select[name="gift"]')
    if (!before) return
    const choice = await promptGift({ current: before.value ? Number(before.value) : null, from: this, taken: partyTaken()?.gift })
    if (!choice || !this.rendered) return
    const select = this.element.querySelector('select[name="gift"]')
    const value = choice.random ? '' : String(choice.n)
    if (select && [...select.options].some(o => o.value === value && !o.disabled)) select.value = value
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
