/* global foundry, game */
/**
 * The Princess's colour theme on everything her sheet makes (the user's ask, 2026-12-01: "apply the
 * css and colors to everything that is produced by the character sheet"): its dialogs, its picker,
 * the market window shopping for her, and the chat cards she speaks. A themed window wears
 * `pc-themed` and `pc-theme-<theme>` (styles/princess-sheet.css gives both the sheet's colours) and
 * core's light scheme, so core's own fields read on the sheet's paper, or its dark one in Goth, the
 * one dark theme (`schemeOf`). The Game Master's dashboard
 * wears its GM's own theme (`dashboard-theme`), and so do the dialogs it opens. Every other window the
 * system opens wears a theme too (docs/design.md, "Every window in a theme"): one about a character, the
 * character's; any other, the user's own (`UserThemed`).
 */
import { SETTINGS, SYSTEM_ID } from '../constants.mjs'
import { THEMES } from '../system-fields.mjs'

const THEME_CLASSES = THEMES.map(t => `pc-theme-${t}`)

/** A theme by its stored value: one the sheet knows, else the first. */
const known = value => THEMES.includes(value) ? value : THEMES[0]

/** A Princess's theme, as her sheet shows it: the stored one when it is known, else the first. */
export const themeOf = actor => known(actor?.system?.princessTheme?.value)

/**
 * The dashboard's theme: this Game Master's own pick at its foot (the `dashboard-theme` user setting;
 * the user's pick of a live trial, 2026-12-06), the first while none is picked.
 */
export const dashboardTheme = () => known(game.settings.get(SYSTEM_ID, SETTINGS.dashboardTheme))

/**
 * Core's colour scheme for a themed window in `theme`: light on the parchment, so core's fields read on
 * it, and dark on Goth's black paper (the one dark theme, the user's ask, 2026-12-08).
 */
const DARK_THEMES = new Set(['goth'])
export const schemeOf = theme => (DARK_THEMES.has(known(theme)) ? 'theme-dark' : 'theme-light')

/** The classes of a dialog in `theme`, with any of the dialog's own. */
export const themedDialogClasses = (theme, ...extra) => ['pumpkin-coach', 'pc-dialog', ...extra, 'themed', schemeOf(theme), 'pc-themed', `pc-theme-${known(theme)}`]

/**
 * The classes of a dialog opened for `actor`, in their theme, with any of the dialog's own; one about nobody
 * (the Apply's picker, a choice of Gift before she is made) is in the user's own theme.
 */
export const dialogClasses = (actor, ...extra) => themedDialogClasses(actor ? themeOf(actor) : dashboardTheme(), ...extra)

/**
 * The width of a system dialog that opens on a callout (dialogLead), the Attack window's: DialogV2.wait
 * sets none, and the window would grow to the callout's one long line (the user's report, 2026-12-10).
 */
export const DIALOG_WIDTH = 400

/**
 * A system dialog's opening message as a callout (the user's pick of a live trial, 2026-12-06: the
 * message at the top of a page or a dialog drawn to the eye, like the Innate Abilities' cards): the
 * glyph its action wears on the sheet, then the words, escaped. styles/princess-sheet.css `.pc-callout`.
 * `lead`, words that open the message in bold (a test's "Testing GRACE against 10:", the user's ask and
 * pick of a mock-up, 2026-12-10), goes before them on the same lines.
 */
export const dialogLead = (text, icon, { lead = '' } = {}) => {
  const esc = words => foundry.utils.escapeHTML(String(words ?? ''))
  const head = lead ? `<strong>${esc(lead)}</strong> ` : ''
  return `<p class="pc-callout"><i class="${icon}" inert></i><span>${head}${esc(text)}</span></p>`
}

/** Put `actor`'s theme on an element, replacing any other theme it wore, with its scheme on a themed window. */
export const dressElement = (el, actor) => {
  if (!el) return
  el.classList.remove(...THEME_CLASSES)
  el.classList.add('pc-themed', `pc-theme-${themeOf(actor)}`)
  if (!el.classList.contains('themed')) return
  el.classList.remove('theme-light', 'theme-dark')
  el.classList.add(schemeOf(themeOf(actor)))
}

/**
 * Put `theme` on an open window, nothing drawn again: its theme class, and core's scheme on a window
 * themed whole (`pc-themed` and `themed`). The welcome, themed in its title bar and frame alone, keeps
 * its light scheme.
 */
export const dressInTheme = (el, theme) => {
  if (!el) return
  el.classList.remove(...THEME_CLASSES)
  el.classList.add(`pc-theme-${known(theme)}`)
  if (!el.classList.contains('pc-themed') || !el.classList.contains('themed')) return
  el.classList.remove('theme-light', 'theme-dark')
  el.classList.add(schemeOf(theme))
}

/** The classes of a window themed whole, as the dialogs are, with core's fields re-coloured (`pc-window`). */
export const THEMED_WINDOW = ['themed', 'pc-themed', 'pc-window']

/** The classes of a window themed whole in `theme`, not a dialog's, with any of its own. */
export const themedWindowClasses = (theme, ...extra) => ['pumpkin-coach', ...extra, ...THEMED_WINDOW, schemeOf(theme), `pc-theme-${known(theme)}`]

/** The mark of a window in the user's own theme, re-dressed when it changes (redressUserThemed). */
const USER_THEMED = 'pc-user-theme'

/**
 * A window in the user's own theme (dashboardTheme: a Game Master's pick at the dashboard's foot, the
 * first for anyone else), put on each time its frame is drawn, so a window kept and opened again wears
 * the theme of now. An anonymous class, so the hook names stay the window's own.
 */
export const UserThemed = Base => class extends Base {
  async _renderFrame (options) {
    const frame = await super._renderFrame(options)
    frame.classList.add(USER_THEMED)
    dressInTheme(frame, dashboardTheme())
    return frame
  }
}

/** Every open window in the user's own theme wears `theme`: the setting changed (dashboard-app.mjs refreshDashboardTheme). */
export const redressUserThemed = (theme = dashboardTheme()) => {
  for (const app of foundry.applications.instances.values()) {
    if (app.element?.classList.contains(USER_THEMED)) dressInTheme(app.element, theme)
  }
}

/** A chat card of the system's wears its speaker's theme, read afresh on every render (main.mjs). */
export const themeChatCard = (message, html) => {
  const card = html?.querySelector?.('.pc-chat, .pc-card')
  if (!card) return
  const actor = message.speakerActor ?? game.actors?.get(message.speaker?.actor)
  card.classList.remove(...THEME_CLASSES)
  card.classList.add(`pc-theme-${themeOf(actor)}`)
}
