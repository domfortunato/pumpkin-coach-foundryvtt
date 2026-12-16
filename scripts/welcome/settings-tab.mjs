/* global Hooks, document, game, ui */
/**
 * The system's section in Foundry's Settings sidebar (docs/design.md, "The Settings tab's buttons"): under
 * core's game details, the system's title as a divider, then the welcome, the guide and the Rulebook
 * compendium, for anyone. Base Knavery's section, ported whole but for its dashboard button: the crown atop
 * the toolbar is the dashboard's only door (the user's ruling, 2026-12-15).
 */
import { rulebookPack } from '../rulebook/world-journal.mjs'
import { GuideApp } from './guide-app.mjs'
import { WelcomeApp } from './welcome-app.mjs'

export const SETTINGS_TOOLS = 'pumpkin-coach-sidebar-tools'

/**
 * Why the Rulebook button is off for `user`, a lang key, or null while they may read the pack: one built
 * gives each user the view its ownership does, a Game Master's included (an Assistant's is Owner, and a full
 * Game Master is above it). A Game Master with no view of one built has had it taken away in the pack's own
 * ownership, so the words are the same as a player's; with none built, a Game Master is told how to build it.
 */
export const rulebookBlock = (pack, user) => {
  if (pack?.testUserPermission(user, 'OBSERVER')) return null
  return user.isGM && !pack ? 'PUMPKINCOACH.Rulebook.NotBuilt' : 'PUMPKINCOACH.Rulebook.NotShared'
}

/** The section in `html`, the Settings tab, drawn afresh (an earlier one taken away first). */
export const placeSettingsTools = (html) => {
  html?.querySelector(`.${SETTINGS_TOOLS}`)?.remove()
  const info = html?.querySelector('section.info')
  if (!info) return
  const section = document.createElement('section')
  section.className = `${SETTINGS_TOOLS} flexcol`
  const heading = document.createElement('h4')
  heading.className = 'divider'
  heading.textContent = game.system.title
  section.append(heading)
  const button = (tool, icon, label, onClick, tip = null) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.pcTool = tool
    const i = document.createElement('i')
    i.className = `fa-solid ${icon}`
    i.inert = true
    b.append(i, ` ${game.i18n.localize(label)}`)
    // Off with its reason as the tooltip, as Base Knavery's rulebook button is: a disabled button still
    // shows core's tooltip.
    if (tip) {
      b.disabled = true
      b.dataset.tooltipText = game.i18n.localize(tip)
    } else b.addEventListener('click', onClick)
    section.append(b)
  }
  button('welcome', 'fa-pumpkin', 'PUMPKINCOACH.Welcome.Sidebar', () => WelcomeApp.open())
  button('guide', 'fa-book-open-reader', 'PUMPKINCOACH.Guide.MenuLabel', () => GuideApp.open())
  button('rulebook', 'fa-book-open', 'PUMPKINCOACH.Rulebook.Pack', () => rulebookPack()?.render(true),
    rulebookBlock(rulebookPack(), game.user))
  info.after(section)
}

export const registerSettingsTools = () => {
  Hooks.on('renderSettings', (_app, html) => placeSettingsTools(html))
  // Core draws the Compendium tab again whenever a pack is made or deleted, or its ownership changes
  // (CompendiumCollection's create and delete handlers, _onConfigure), on every client: the Rulebook
  // button follows its pack without the Settings tab being drawn again.
  // The tab popped out is a window of its own, drawn apart from the sidebar's (Foundry review #13).
  Hooks.on('renderCompendiumDirectory', () => {
    placeSettingsTools(ui.settings?.element)
    placeSettingsTools(ui.settings?.popout?.element)
  })
}
