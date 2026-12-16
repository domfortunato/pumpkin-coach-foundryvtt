/* global foundry, game */
/**
 * The guide: how to use Pumpkin Coach, in the system's own words, in a window of its own. Opened
 * from the welcome, from the system's settings (a menu entry anyone may open), and from the API.
 * Its text is the template `templates/guide.hbs`; it explains the system and links to the
 * publisher's shop, and carries nothing of the book (CLAUDE.md, Content policy).
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { THEMED_WINDOW, UserThemed } from '../sheet/theme.mjs'
import { ImportApp } from '../rulebook/import-app.mjs'

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api

export const GUIDE_ID = 'pumpkin-coach-guide'

export class GuideApp extends UserThemed(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = {
    id: GUIDE_ID,
    classes: ['pumpkin-coach', 'pc-guide', ...THEMED_WINDOW],
    window: { title: 'PUMPKINCOACH.Guide.Title', icon: 'fa-solid fa-book-open', resizable: true },
    position: { width: 720, height: 800 },
    actions: {
      jump: GuideApp.#onJump,
      openImport: GuideApp.#onOpenImport,
      openWelcome: GuideApp.#onOpenWelcome
    }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/guide.hbs`, scrollable: ['.pc-guide-body'] }
  }

  /**
   * The one guide window, kept and reused as the dashboard is (Foundry review #9: core lists a window
   * only once its first render ends, so two quick opens made two), brought to the front.
   */
  static #instance = null

  static open () {
    GuideApp.#instance ??= new GuideApp()
    return GuideApp.#instance.render({ force: true })
  }

  async _prepareContext () {
    const mod = game.system
    return { version: mod?.version ?? '', title: mod?.title ?? 'Pumpkin Coach', isGM: game.user.isGM }
  }

  /** The contents list: a jump to a section of the guide, inside the window. */
  static #onJump (_event, target) {
    const section = this.element.querySelector(`[data-section="${target.dataset.target}"]`)
    section?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  static #onOpenImport () {
    ImportApp.open()
  }

  static async #onOpenWelcome () {
    const { WelcomeApp } = await import('./welcome-app.mjs')
    WelcomeApp.open()
  }
}
