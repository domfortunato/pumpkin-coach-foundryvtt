/* global foundry, game, Hooks */
/**
 * The welcome: a window the Game Master sees at each login, on ready, while the box in its foot
 * ("Show each time a Game Master loads the world", `welcome-on-start`, on by default; Air Bladder's
 * way) stays ticked, and anyone opens from the coach in the sheet's foot. The system's logo and, beside
 * it, the publisher's Perils & Princesses Compatible logo head it, over the system's notice; then that the books must be the user's own, bought,
 * with where to buy them; what Pumpkin Coach does, and the
 * three things to do first, each with where it stands in this world; it opens the guide and the
 * import. Closing it writes nothing. The probes ask `welcomeDue()` and close it, so a window nobody
 * asked for never sits over what a probe clicks.
 */
import { ART_URL } from '../portraits/gallery.mjs'
import { LOGO, SYSTEM_ID, SYSTEM_PATH, SETTINGS, mayWriteWorld } from '../constants.mjs'
import { UserThemed } from '../sheet/theme.mjs'
import { TABLES } from '../chargen/rules.mjs'
import { SOURCES } from '../rulebook/catalogue.mjs'
import { ImportApp } from '../rulebook/import-app.mjs'
import { worldTable } from '../rulebook/world-tables.mjs'
import { GuideApp } from './guide-app.mjs'
import { openFrom } from '../sheet/host-window.mjs'

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api

export const WELCOME_ID = 'pumpkin-coach-welcome'

/**
 * The books the Game Master buys, in the order the welcome lists them, each with where it is sold.
 * Nothing of the books is here. A book the system learns to read is one more entry (and its two
 * strings); the welcome scrolls when the list outgrows it.
 */
export const BOOKS = [
  { id: 'core', required: true, need: 'PUMPKINCOACH.Welcome.NeedCore', buy: 'PUMPKINCOACH.Welcome.BuyCore', url: 'https://outrider-creative.itch.io/perils-and-princesses' },
  // The maintainer's links, 2026-12-01; the Bog Wisdom Gift comes with the Night Market adventure.
  { id: 'dragon', need: 'PUMPKINCOACH.Welcome.NeedDragon', buy: 'PUMPKINCOACH.Welcome.BuyDragon', url: 'https://outrider-creative.itch.io/the-princess-the-dragon' },
  { id: 'bog', need: 'PUMPKINCOACH.Welcome.NeedBog', buy: 'PUMPKINCOACH.Welcome.BuyBog', url: 'https://outrider-creative.itch.io/the-secret-of-the-night-market' }
]

const version = () => game.system?.version ?? ''

/**
 * Whether this login opens the welcome by itself (the probes ask too): only for a GM who may write
 * world settings, since only such a GM could untick the box.
 */
export const welcomeDue = () => mayWriteWorld() && game.settings.get(SYSTEM_ID, SETTINGS.welcomeOnStart) === true

export class WelcomeApp extends UserThemed(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = {
    id: WELCOME_ID,
    // Always light: the publisher's logo is the file for light grounds, and the system's has black lettering.
    classes: ['pumpkin-coach', 'pc-welcome', 'themed', 'theme-light'],
    window: { title: 'PUMPKINCOACH.Welcome.Title', icon: 'fa-solid fa-wand-magic-sparkles', resizable: true },
    position: { width: 560 },
    actions: {
      openGuide: WelcomeApp.#onOpenGuide,
      openImport: WelcomeApp.#onOpenImport,
      dismiss: WelcomeApp.#onDismiss
    }
  }

  static PARTS = {
    // The body scrolls inside a window no taller than most of the screen (pumpkin-coach.css).
    body: { template: `${SYSTEM_PATH}/templates/welcome.hbs`, scrollable: [''] }
  }

  /**
   * The one welcome window, kept and reused as the dashboard is (Foundry review #9: core lists a window
   * only once its first render ends, so two quick opens made two), brought to the front; a child of
   * `from`, the sheet it is opened from (host-window.mjs).
   */
  static #instance = null

  static open ({ from = null } = {}) {
    WelcomeApp.#instance ??= new WelcomeApp()
    return openFrom(WelcomeApp.#instance, from)
  }

  /** On ready: at each Game Master's login, unless the box was unticked. */
  static openIfDue () {
    if (!welcomeDue()) return null
    return WelcomeApp.open()
  }

  async _prepareContext () {
    const corePath = String(game.settings.get(SYSTEM_ID, SOURCES.core.settings.pdf) ?? '').trim()
    return {
      version: version(),
      books: BOOKS.map(b => ({ ...b, need: game.i18n.localize(b.need), buy: game.i18n.localize(b.buy) })),
      logo: LOGO.full,
      compatible: `${SYSTEM_PATH}/assets/compatible/pp-compatible-full-light.svg`,
      artUrl: ART_URL,
      isGM: game.user.isGM,
      // The box writes a world setting, so only a GM who may write one sees it.
      canSetOnStart: mayWriteWorld(),
      showOnStart: game.settings.get(SYSTEM_ID, SETTINGS.welcomeOnStart),
      pdfSet: Boolean(corePath),
      tablesBuilt: Boolean(worldTable(TABLES.gift))
    }
  }

  _onRender (context, options) {
    super._onRender(context, options)
    this.element.querySelector('input[name="welcome-on-start"]')?.addEventListener('change', event => {
      if (!mayWriteWorld()) return
      game.settings.set(SYSTEM_ID, SETTINGS.welcomeOnStart, event.currentTarget.checked)
        .catch(err => console.warn('Pumpkin Coach | the welcome could not keep the box', err))
    })
  }

  static #onOpenGuide () {
    GuideApp.open()
  }

  static #onOpenImport () {
    ImportApp.open()
  }

  static #onDismiss () {
    return this.close()
  }
}

/**
 * The hooks that keep an open welcome's two status marks current: the core book's path set or
 * cleared (a world setting, so its document's hooks fire on every client), and the world's tables
 * built, renamed or deleted. They cost a lookup where no welcome is open; a burst (a build makes
 * dozens of tables) draws once.
 */
export const registerWelcome = () => {
  const redraw = foundry.utils.debounce(() => {
    const app = foundry.applications.instances.get(WELCOME_ID)
    if (app?.rendered) app.render()
  }, 100)
  const world = doc => !doc?.pack
  Hooks.on('createRollTable', doc => { if (world(doc)) redraw() })
  Hooks.on('deleteRollTable', doc => { if (world(doc)) redraw() })
  Hooks.on('updateRollTable', (doc, changes) => { if (world(doc) && ('name' in (changes ?? {}) || 'flags' in (changes ?? {}))) redraw() })
  const key = `${SYSTEM_ID}.${SOURCES.core.settings.pdf}`
  for (const hook of ['createSetting', 'updateSetting']) Hooks.on(hook, setting => { if (setting?.key === key) redraw() })
}
