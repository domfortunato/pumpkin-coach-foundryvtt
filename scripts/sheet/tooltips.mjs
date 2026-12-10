/* global foundry, game */
/**
 * Tooltips on the Princess sheet, in the system's own words: what a heading or a control is for on
 * this sheet, never the rulebook's text (CLAUDE.md, content policy). A template marks an element
 * with data-pc-tip="<id>" (and data-pc-arg-<name>="…" for a {name} in the text); the text is the
 * language string PUMPKINCOACH.Tip.<id>. A client preference (SETTINGS.sheetTooltips) takes them
 * off; the icon buttons' labels are not tips and stay.
 */
import { SYSTEM_ID, SETTINGS } from '../constants.mjs'

export const TIP_PREFIX = 'PUMPKINCOACH.Tip.'
const ARG_PREFIX = 'pcArg'

/** The language key of a tip id. */
export const tipKey = id => `${TIP_PREFIX}${id}`

/** The format arguments on an element's dataset: data-pc-arg-virtue="Grace" gives { virtue: 'Grace' }. */
export const tipArgs = (dataset = {}) => {
  const args = {}
  for (const [name, value] of Object.entries(dataset)) {
    if (!name.startsWith(ARG_PREFIX) || name.length === ARG_PREFIX.length) continue
    const key = name.slice(ARG_PREFIX.length)
    args[key[0].toLowerCase() + key.slice(1)] = value
  }
  return args
}

/** Whether this user wants the tips (on unless turned off). */
export const tooltipsEnabled = () => game.settings.get(SYSTEM_ID, SETTINGS.sheetTooltips) !== false

/**
 * Put the tips on every marked element under root, or take them off. Safe on every render. An
 * element may carry its tip's text from the GM's own table (`data-pc-tip-text`: what a Virtue is
 * tested for, virtue-view.mjs), shown in place of the system's words for its id; the user's
 * preference governs both. A tip whose text is empty shows nothing (the Self-Care Dice tips, left
 * blank by the user, 2026-12-10, until Self-Care Dice are reworked).
 */
export const applyTooltips = (root, on = tooltipsEnabled()) => {
  for (const el of root?.querySelectorAll?.('[data-pc-tip]') ?? []) {
    const key = tipKey(el.dataset.pcTip)
    const text = !on ? '' : el.dataset.pcTipText || (game.i18n.has(key) ? game.i18n.format(key, tipArgs(el.dataset)) : '')
    if (text) el.dataset.tooltipText = text
    else delete el.dataset.tooltipText
  }
}

/** The preference changed: every open Princess sheet follows, without a re-render. */
export const syncTooltips = () => {
  const on = tooltipsEnabled()
  for (const app of foundry.applications.instances.values()) {
    if (app.rendered && app.element?.classList.contains('pc-sheet')) applyTooltips(app.element, on)
  }
}
