/* global foundry, game */
/**
 * The welcome: a window the Game Master sees once per version of the system, on ready, and anyone
 * opens from the pumpkin in the sheet's foot. The publisher's Perils & Princesses Compatible logo
 * heads it, large, over the system's notice; then that the books must be the user's own, bought,
 * with where to buy them; what Pumpkin Coach does, and the
 * three things to do first, each with where it stands in this world; it opens the guide and the
 * import. Closing it records the version in a world setting, so it stays away until the next
 * version; the guide and the settings bring it back.
 */
import { ART_URL } from '../portraits/gallery.mjs'
import { SYSTEM_ID, SYSTEM_PATH, SETTINGS } from '../constants.mjs'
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

export class WelcomeApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: WELCOME_ID,
    // Always light: the full-colour logo is the publisher's file for light grounds.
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

  /** The one welcome window, brought to the front; a child of `from`, the sheet it is opened from (host-window.mjs). */
  static open ({ from = null } = {}) {
    return openFrom(foundry.applications.instances.get(WELCOME_ID) ?? new WelcomeApp(), from)
  }

  /** On ready: the Game Master sees the welcome once per version of the system. */
  static openIfNew () {
    // Only a GM who may write the world's settings, or closing could never mark the version seen.
    if (!game.user.isGM || !game.user.hasPermission('SETTINGS_MODIFY')) return null
    if (game.settings.get(SYSTEM_ID, SETTINGS.welcomed) === version()) return null
    return WelcomeApp.open()
  }

  async _prepareContext () {
    const corePath = String(game.settings.get(SYSTEM_ID, SOURCES.core.settings.pdf) ?? '').trim()
    return {
      version: version(),
      books: BOOKS.map(b => ({ ...b, need: game.i18n.localize(b.need), buy: game.i18n.localize(b.buy) })),
      logo: `${SYSTEM_PATH}/assets/compatible/pp-compatible-full-light.svg`,
      artUrl: ART_URL,
      isGM: game.user.isGM,
      pdfSet: Boolean(corePath),
      tablesBuilt: Boolean(worldTable(TABLES.gift))
    }
  }

  /** Closing marks this version as seen, for the Game Master. */
  async close (options) {
    if (game.user.isGM && game.settings.get(SYSTEM_ID, SETTINGS.welcomed) !== version()) {
      try {
        await game.settings.set(SYSTEM_ID, SETTINGS.welcomed, version())
      } catch (err) {
        console.warn('Pumpkin Coach | the welcome could not mark this version as seen', err)
      }
    }
    return super.close(options)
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
