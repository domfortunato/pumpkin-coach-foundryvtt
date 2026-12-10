/* global foundry, game */
/**
 * A picker: one row of a table chosen by hand, as a DialogV2 with a radio list under a filter box
 * (Air Bladder's promptFromRows is the model). The first entry leaves the choice to the dice. An
 * entry marked `disabled` is listed greyed with its `badge` and cannot be ticked (a godmother another
 * Princess of the party has: sheet/chargen-mode.mjs pickField). The dialog opens beside the sheet that
 * asked, in a popped-out sheet's own window (host-window.mjs).
 */
import { dialogBesideOf } from './host-window.mjs'
import { matches } from './pick-list.mjs'
import { dialogClasses } from './theme.mjs'

const L = k => game.i18n.localize(k)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

const entryHTML = (entry, i, first) => {
  const label = entry.random ? L('PUMPKINCOACH.Chargen.Pick.Random') : entry.label
  const hint = entry.hint ? `<span class="pc-pick-hint">${esc(entry.hint)}</span>` : ''
  const badge = entry.disabled && entry.badge ? `<span class="pc-pick-badge">${esc(entry.badge)}</span>` : ''
  return `<label class="pc-pick-row${entry.random ? ' pc-pick-random' : ''}${entry.disabled ? ' pc-pick-taken' : ''}" data-index="${i}">` +
    `<input type="radio" name="pick" value="${esc(entry.id)}"${i === first ? ' checked' : ''}${entry.disabled ? ' disabled' : ''}>` +
    `<span class="pc-pick-text"><span class="pc-pick-label">${esc(label)}</span>${badge}${hint}</span></label>`
}

/**
 * The filter box hides the rows that do not match. The tick stays on a row shown that may be ticked:
 * a hidden row that was ticked (or none ticked) hands it to the first such row. With none shown Choose is
 * off, so neither it nor Enter in the box (a disabled default button submits nothing) answers with a row
 * the user cannot see (Foundry review #6); the hidden tick comes back with its row when the filter is cleared.
 */
const bindFilter = (root, entries) => {
  const box = root.querySelector('.pc-pick-filter')
  const rows = [...root.querySelectorAll('.pc-pick-row')]
  const ok = root.querySelector('button[data-action="ok"]')
  box?.addEventListener('input', () => {
    for (const row of rows) row.hidden = !matches(entries[Number(row.dataset.index)], box.value)
    const shown = rows.filter(r => !r.hidden && !r.querySelector('input').disabled)
    const ticked = rows.find(r => r.querySelector('input').checked)
    if (shown.length && (!ticked || ticked.hidden)) shown[0].querySelector('input').checked = true
    if (ok) ok.disabled = !shown.length
  })
}

/**
 * Ask for one entry. Resolves to the picked entry's id (pick-list.mjs: RANDOM, or a row's), or
 * null when the dialog is dismissed. The first entry that may be ticked is ticked to begin with.
 * @param {{title: string, entries: object[], from?: object}} options  `from` the sheet asking
 */
export const pickRow = async ({ title, entries, from } = {}) => {
  const first = entries.findIndex(e => !e.disabled)
  const list = entries.map((e, i) => entryHTML(e, i, first)).join('')
  const content = '<div class="pc-pick">' +
    `<input type="search" name="filter" class="pc-pick-filter" placeholder="${esc(L('PUMPKINCOACH.Chargen.Pick.Filter'))}" autofocus>` +
    `<div class="pc-pick-list">${list}</div></div>`
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title },
    classes: dialogClasses(from?.actor, 'pc-pick-dialog'),
    position: { width: 440 },
    content,
    rejectClose: false,
    buttons: [
      { action: 'ok', label: 'PUMPKINCOACH.Chargen.Pick.Choose', icon: 'fa-solid fa-check', default: true, callback: (_event, button) => button.form.elements.pick?.value || false },
      // False, never null: DialogV2 answers a null or undefined callback with the button's action, so
      // Cancel came back as the word 'cancel' and a creation step was rolled at random.
      { action: 'cancel', label: 'COMMON.Cancel', icon: 'fa-solid fa-xmark', callback: () => false }
    ],
    render: (_event, dialog) => bindFilter(dialog.element, entries),
    ...dialogBesideOf(from)
  })
  return result || null
}
