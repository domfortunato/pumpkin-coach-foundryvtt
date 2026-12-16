/* global CONST, Event, document, foundry, game, ui */
/**
 * The Configure Settings submenus: one small window per group of settings.mjs SETTING_GROUPS, Air
 * Bladder's settings-menus.js ported whole (the user's ask, 2026-12-08; docs/design.md, Settings in
 * submenus). Core has no grouping inside its settings list, and `game.settings.registerMenu` is its
 * own answer: a button in the list that opens an application laid out by the system, as core's Dice
 * Configuration and Default Sheets are.
 *
 * Every grouped setting is registered `config: false`, off the flat list, and is otherwise an
 * ordinary world setting: its scope, default, onChange and stored value all stay as they were, since
 * they ride `game.settings.set`, which knows nothing of the `config` flag.
 *
 * Rows and saving reuse core's machinery. `_prepareContext` builds a DataField per setting the way
 * `SettingsConfig._prepareCategoryData` does (client/applications/settings/config.mjs), file and
 * folder pickers included (the books' PDFs and the portrait folder, which Air Bladder's port has no
 * need of), and the template draws each with core's `formGroup` helper, so a row here is a row there:
 * label, control, hint beneath. Saving mirrors `SettingsConfig#onSubmit` and ends in its public
 * `reloadConfirm`, with one change kept from Air Bladder: values being switched on are written before
 * values being switched off, so an onChange that reads several switches never sees a state nobody
 * asked for. Each window has its own Reset Defaults, because core's skips `config: false` settings.
 *
 * `registerMenu` takes a class, so `makeSettingsGroupMenu` stamps one small subclass per group, the
 * group riding it as a static. The groups are declared in settings.mjs beside the registrations they
 * list; nothing here names a key. Each group keeps one window, opened through the import's launcher
 * (menu-launcher.mjs; Foundry review #10): core builds `new type()` on every click of the button, and
 * a second window with the same id would replace the open one and the rows changed in it.
 */
import { SYSTEM_PATH } from './constants.mjs'
import { THEMED_WINDOW, UserThemed } from './sheet/theme.mjs'
import { launcher } from './menu-launcher.mjs'

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api

/**
 * @typedef {object} SettingGroup
 * @property {string} id         the menu's key, `<namespace>.<id>`, and the window id's end
 * @property {string} title      i18n key: the button's row label and the window's title
 * @property {string} button     i18n key: the text on the button, naming what it opens
 * @property {string} hint       i18n key: the line under the button
 * @property {string} icon       Font Awesome classes for the button and the window
 * @property {string[]|(() => string[])} keys  setting keys, in the order the rows are drawn; a function
 *   is asked each time the window is drawn, for rows that come and go with another setting (groupKeys)
 * @property {{master: string, keys: string[]}|{master: string, keys: string[]}[]} [subOptions]
 *   rows that mean something only while a master switch is on: disabled and greyed while it is off,
 *   followed live when the master is in this window, read from the stored value when it is not
 */

/** A group's keys as they stand now: its list, or what its function answers (SettingGroup.keys). */
export const groupKeys = group => (typeof group.keys === 'function' ? group.keys() : group.keys)

/** Core's file categories for a setting's `filePicker` (config.mjs); a folder has none. */
const FILE_CATEGORIES = {
  audio: ['AUDIO'],
  folder: [],
  font: ['FONT'],
  graphics: ['GRAPHICS'],
  image: ['IMAGE'],
  imagevideo: ['IMAGE', 'VIDEO'],
  text: ['TEXT'],
  texture: ['TEXTURE'],
  video: ['VIDEO']
}

/**
 * The DataField core's settings window would build for a setting not registered with one, and
 * whether it is drawn as a folder picker (a folder path cannot be a FilePathField).
 * @returns {{field: DataField, folderPicker: boolean}}
 */
export const settingField = setting => {
  const fields = foundry.data.fields
  if (setting.type instanceof fields.DataField) return { field: setting.type, folderPicker: false }
  if (setting.type === Boolean) return { field: new fields.BooleanField({ initial: setting.default ?? false }), folderPicker: false }
  if (setting.type === Number) {
    const { min, max, step } = setting.range ?? {}
    return { field: new fields.NumberField({ required: true, choices: setting.choices, initial: setting.default, min, max, step }), folderPicker: false }
  }
  if (setting.filePicker) {
    const categories = FILE_CATEGORIES[setting.filePicker] ?? Object.keys(CONST.FILE_CATEGORIES).filter(c => c !== 'HTML')
    if (categories.length) return { field: new fields.FilePathField({ required: true, blank: true, categories }), folderPicker: false }
    return { field: new fields.StringField({ required: true }), folderPicker: true }
  }
  return { field: new fields.StringField({ required: true, choices: setting.choices }), folderPicker: false }
}

/** Each group's one window, by its stamped class (SettingsGroupMenu.open). */
const windows = new WeakMap()

export class SettingsGroupMenu extends UserThemed(HandlebarsApplicationMixin(ApplicationV2)) {
  /** @type {SettingGroup} set by the subclass makeSettingsGroupMenu stamps */
  static GROUP = null
  /** @type {string} the namespace the group's keys live under */
  static NAMESPACE = null

  static DEFAULT_OPTIONS = {
    tag: 'form',
    classes: ['pumpkin-coach', 'pc-settings-menu', ...THEMED_WINDOW],
    window: { contentClasses: ['standard-form'], title: '', icon: 'fa-solid fa-gears' },
    position: { width: 600, height: 'auto' },
    form: { closeOnSubmit: true, handler: SettingsGroupMenu.#onSubmit },
    actions: { resetDefaults: SettingsGroupMenu.#onResetDefaults }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/settings/group-menu.hbs`, scrollable: ['.pc-settings-rows'] },
    footer: { template: 'templates/generic/form-footer.hbs' }
  }

  /**
   * The group's one window, kept and reused as the import's is (Foundry review #10). Open, it is
   * brought forward as it stands, the rows changed and not saved kept: a render would draw them
   * afresh from the stored values. Closed, it is drawn afresh.
   * @this {typeof SettingsGroupMenu} the group's stamped class
   */
  static open () {
    let app = windows.get(this)
    if (!app) windows.set(this, app = new this())
    if (!app.rendered) return app.render({ force: true })
    return app.maximize().then(() => app.bringToFront()).then(() => app)
  }

  async _prepareContext (_options) {
    const ns = this.constructor.NAMESPACE
    const entries = []
    for (const key of groupKeys(this.constructor.GROUP)) {
      const id = `${ns}.${key}`
      const setting = game.settings.settings.get(id)
      // A group naming a key that is not registered: dev:settings fails on it.
      if (!setting) continue
      const { field, folderPicker } = settingField(setting)
      field.name = id
      field.label ||= game.i18n.localize(setting.name ?? '')
      field.hint ||= game.i18n.localize(setting.hint ?? '')
      entries.push({ key, field, folderPicker, input: setting.input, value: game.settings.get(ns, key) })
    }
    return {
      entries,
      rootId: this.id,
      // Core's labels and its toast, so the two Reset buttons read alike.
      buttons: [
        { type: 'button', action: 'resetDefaults', icon: 'fa-solid fa-arrow-rotate-left', label: 'SETTINGS.Reset' },
        { type: 'submit', icon: 'fa-solid fa-floppy-disk', label: 'SETTINGS.Save' }
      ]
    }
  }

  /**
   * Every row of the group back to its registered default, in the form only, as core's Reset
   * Defaults does: nothing is written until Save, and the toast says so. A disabled row is skipped,
   * because a disabled control is left out of the form's data and Save would quietly keep the stored
   * value the form no longer shows (Air Bladder's review #22).
   * @this {SettingsGroupMenu}
   */
  static async #onResetDefaults () {
    const ns = this.constructor.NAMESPACE
    for (const key of groupKeys(this.constructor.GROUP)) {
      const id = `${ns}.${key}`
      const setting = game.settings.settings.get(id)
      const input = this.form.elements[id]
      if (!setting || !input || input.disabled) continue
      if (input.type === 'checkbox') input.checked = setting.default
      else input.value = setting.default
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
    ui.notifications.info('SETTINGS.ResetInfo', { localize: true })
  }

  _onRender (context, options) {
    super._onRender(context, options)
    const ns = this.constructor.NAMESPACE
    const root = this.element
    const control = key => root.querySelector(`[name="${ns}.${key}"]`)
    // A sub-option greyed and disabled while its master is off: followed as the master is ticked,
    // before anything is saved, when the master is in this window; else its stored value decides.
    for (const spec of [this.constructor.GROUP.subOptions].flat().filter(Boolean)) {
      const master = control(spec.master)
      const masterOn = () => (master ? Boolean(master.checked) : Boolean(game.settings.get(ns, spec.master)))
      const sync = () => {
        const on = masterOn()
        for (const key of spec.keys) {
          const input = control(key)
          if (!input) continue
          input.disabled = !on
          input.closest('.form-group')?.classList.toggle('pc-setting-disabled', !on)
        }
      }
      master?.addEventListener('change', sync)
      sync()
    }
  }

  /**
   * Save every changed row, then ask for the reload any of them needs: SettingsConfig#onSubmit's
   * way (each `set` with its error shown, a change judged against the stored value before, the
   * reload need gathered by scope, one reloadConfirm at the end), with values switched on written
   * first. A stable split, so the other rows keep the form's order.
   * @this {SettingsGroupMenu}
   */
  static async #onSubmit (_event, _form, formData) {
    let requiresClientReload = false
    let requiresWorldReload = false
    const entries = Object.entries(formData.object)
    const ordered = [...entries.filter(([, v]) => v === true), ...entries.filter(([, v]) => v !== true)]
    for (const [id, value] of ordered) {
      const setting = game.settings.settings.get(id)
      if (!setting) continue
      const priorValue = game.settings.get(setting.namespace, setting.key, { document: true })?._source.value
      let newSetting
      try {
        newSetting = await game.settings.set(setting.namespace, setting.key, value, { document: true })
      } catch (error) {
        ui.notifications.error(error)
      }
      if (priorValue === newSetting?._source.value) continue
      requiresClientReload ||= (setting.scope !== CONST.SETTING_SCOPES.WORLD) && setting.requiresReload
      requiresWorldReload ||= (setting.scope === CONST.SETTING_SCOPES.WORLD) && setting.requiresReload
    }
    if (requiresClientReload || requiresWorldReload) {
      await foundry.applications.settings.SettingsConfig.reloadConfirm({ world: requiresWorldReload })
    }
  }
}

/**
 * One subclass per group, because `registerMenu` wants a class: it carries its group, its namespace
 * and the window's id, title and icon; the rest is inherited.
 * @param {string} namespace
 * @param {SettingGroup} group
 * @returns {typeof SettingsGroupMenu}
 */
export const makeSettingsGroupMenu = (namespace, group) => class extends SettingsGroupMenu {
  static GROUP = group
  static NAMESPACE = namespace
  static DEFAULT_OPTIONS = {
    id: `pc-settings-${group.id}`,
    window: { title: group.title, icon: group.icon }
  }
}

/**
 * Register one submenu per group, in the order given, which is the order of the buttons in the
 * settings window. Restricted, because every grouped setting is the world's: core's list never
 * showed them to a player either.
 * @param {string} namespace
 * @param {SettingGroup[]} groups
 */
export const registerSettingMenus = (namespace, groups) => {
  for (const group of groups) {
    game.settings.registerMenu(namespace, group.id, {
      name: group.title,
      // The button names what it opens (Air Bladder's ruling): dev:settings checks each button's text.
      label: group.button,
      hint: group.hint,
      icon: group.icon,
      // A launcher, never drawn, that opens the group's one window (SettingsGroupMenu.open).
      type: launcher(makeSettingsGroupMenu(namespace, group)),
      restricted: true
    })
  }
}

/**
 * Core's settings search reads a row's label and hint and any `[data-searchable]` text in it. A
 * submenu's button knows only its own name, so its row gets a hidden index of the labels and hints
 * of the settings behind it: typing a setting's name still finds the button that holds it (Air
 * Bladder's renderSettingsConfig hook). Called from that hook in settings.mjs.
 * @param {HTMLElement} root     the settings window's element
 * @param {string} namespace
 * @param {SettingGroup[]} groups
 */
export const indexSettingMenus = (root, namespace, groups) => {
  if (!root) return
  for (const group of groups) {
    const row = root.querySelector(`button[data-action="openSubmenu"][data-key="${namespace}.${group.id}"]`)?.closest('.form-group')
    if (!row || row.querySelector('[data-searchable]')) continue
    const words = groupKeys(group).flatMap(key => {
      const setting = game.settings.settings.get(`${namespace}.${key}`)
      return setting ? [setting.name, setting.hint].filter(Boolean).map(k => game.i18n.localize(k)) : []
    })
    const index = document.createElement('span')
    index.dataset.searchable = ''
    index.hidden = true
    index.textContent = words.join(' ')
    row.append(index)
  }
}
