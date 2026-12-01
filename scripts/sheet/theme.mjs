/* global game */
/**
 * The Princess's colour theme on everything her sheet makes (the user's ask, 2026-12-01: "apply the
 * css and colors to everything that is produced by the character sheet"): its dialogs, its picker,
 * the market window shopping for her, and the chat cards she speaks. A themed window wears
 * `pc-themed` and `pc-theme-<theme>` (styles/princess-sheet.css gives both the sheet's colours) and
 * core's light scheme, so core's own fields read on the sheet's paper.
 */
import { THEMES } from '../system-fields.mjs'

const THEME_CLASSES = THEMES.map(t => `pc-theme-${t}`)

/** A Princess's theme, as her sheet shows it: the stored one when it is known, else the first. */
export const themeOf = actor => {
  const value = actor?.system?.princessTheme?.value
  return THEMES.includes(value) ? value : THEMES[0]
}

/** The classes of a dialog the sheet opens for `actor`, with any of the dialog's own. */
export const dialogClasses = (actor, ...extra) => ['pumpkin-coach', 'pc-dialog', ...extra, 'themed', 'theme-light', 'pc-themed', `pc-theme-${themeOf(actor)}`]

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
