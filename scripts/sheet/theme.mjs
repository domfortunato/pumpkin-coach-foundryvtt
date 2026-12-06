/* global foundry, game */
/**
 * The Princess's colour theme on everything her sheet makes (the user's ask, 2026-12-01: "apply the
 * css and colors to everything that is produced by the character sheet"): its dialogs, its picker,
 * the market window shopping for her, and the chat cards she speaks. A themed window wears
 * `pc-themed` and `pc-theme-<theme>` (styles/princess-sheet.css gives both the sheet's colours) and
 * core's light scheme, so core's own fields read on the sheet's paper. The Game Master's dashboard
 * wears its GM's own theme (`dashboard-theme`), and so do the dialogs it opens.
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

/** The classes of a dialog in `theme`, with any of the dialog's own. */
export const themedDialogClasses = (theme, ...extra) => ['pumpkin-coach', 'pc-dialog', ...extra, 'themed', 'theme-light', 'pc-themed', `pc-theme-${known(theme)}`]

/** The classes of a dialog the sheet opens for `actor`, with any of the dialog's own. */
export const dialogClasses = (actor, ...extra) => themedDialogClasses(themeOf(actor), ...extra)

/**
 * A system dialog's opening message as a callout (the user's pick of a live trial, 2026-12-06: the
 * message at the top of a page or a dialog drawn to the eye, like the Innate Abilities' cards): the
 * glyph its action wears on the sheet, then the words, escaped. styles/princess-sheet.css `.pc-callout`.
 */
export const dialogLead = (text, icon) => `<p class="pc-callout"><i class="${icon}" inert></i><span>${foundry.utils.escapeHTML(String(text ?? ''))}</span></p>`

/** Put `actor`'s theme on an element, replacing any other theme it wore. */
export const dressElement = (el, actor) => {
  if (!el) return
  el.classList.remove(...THEME_CLASSES)
  el.classList.add('pc-themed', `pc-theme-${themeOf(actor)}`)
}

/** A chat card of the system's wears its speaker's theme, read afresh on every render (main.mjs). */
export const themeChatCard = (message, html) => {
  const card = html?.querySelector?.('.pc-chat, .pc-card')
  if (!card) return
  const actor = message.speakerActor ?? game.actors?.get(message.speaker?.actor)
  card.classList.remove(...THEME_CLASSES)
  card.classList.add(`pc-theme-${themeOf(actor)}`)
}
