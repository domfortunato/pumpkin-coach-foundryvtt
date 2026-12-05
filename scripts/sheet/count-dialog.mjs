/* global foundry, game */
/**
 * How many of a thing she has, set from its Purse row (the user's ask, 2026-12-01): a click on the
 * row's quantity or uses opens this dialog. A thing may have uses (spent one at a time with the
 * row's - and +, as the book has torches, candles, lamp oil, food and arrows bundled), with its uses
 * left and most uses; or no uses and a quantity. Never a weapon, armor or coins
 * (uses-rules.mjs canHaveUses): their quantity is the item sheet's.
 */
import { QUANTITY_MAX, USES_MAX, canHaveUses, countPatch, usesFor, usesOf } from './uses-rules.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { dialogClasses } from './theme.mjs'

const L = k => game.i18n.localize(k)
const esc = s => foundry.utils.escapeHTML(String(s))

const numberField = (id, name, label, value, min, max, cls) =>
  `<div class="form-group ${cls}"><label for="${id}">${esc(label)}</label>` +
  `<div class="form-fields"><input type="number" id="${id}" name="${name}" value="${value}" min="${min}" max="${max}" step="1"></div></div>`

/** Show the uses fields or the quantity, as the checkbox says; keep uses left within most uses. */
const bindFields = form => {
  const box = form?.elements?.hasUses
  if (!box) return
  const show = () => {
    for (const g of form.querySelectorAll('.pc-count-uses')) g.style.display = box.checked ? '' : 'none'
    for (const g of form.querySelectorAll('.pc-count-quantity')) g.style.display = box.checked ? 'none' : ''
  }
  box.addEventListener('change', show)
  const { usesLeft, usesMax } = form.elements
  usesMax?.addEventListener('input', () => { if (usesLeft) usesLeft.max = usesMax.value || USES_MAX })
  show()
}

/**
 * Ask how many of `item` she has. Resolves to the update to make (uses-rules.mjs countPatch),
 * or null when the dialog is dismissed or the thing may not have uses.
 */
export const askCount = async (item, { from } = {}) => {
  if (!item || !canHaveUses(item)) return null
  const uses = usesOf(item)
  const max = uses?.max ?? (usesFor(item.name) || 1)
  const value = uses?.value ?? max
  const quantity = Number(item.system?.quantity) || 0
  const id = `pc-count-${item.id}`
  const content = '<div class="pc-count">' +
    `<div class="form-group"><label class="checkbox" for="${id}-has"><input type="checkbox" id="${id}-has" name="hasUses"${uses ? ' checked' : ''}> ${esc(L('PUMPKINCOACH.Sheet.Count.HasUses'))}</label></div>` +
    `<p class="hint">${esc(L('PUMPKINCOACH.Sheet.Count.HasUsesHint'))}</p>` +
    numberField(`${id}-value`, 'usesLeft', L('PUMPKINCOACH.Sheet.Count.UsesLeft'), value, 0, max, 'pc-count-uses') +
    numberField(`${id}-max`, 'usesMax', L('PUMPKINCOACH.Sheet.Count.MostUses'), max, 1, USES_MAX, 'pc-count-uses') +
    numberField(`${id}-quantity`, 'quantity', L('PUMPKINCOACH.Sheet.Count.Quantity'), quantity, 0, QUANTITY_MAX, 'pc-count-quantity') +
    '</div>'
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.format('PUMPKINCOACH.Sheet.Count.Title', { name: item.name }) },
    classes: dialogClasses(from?.actor, 'pc-count-dialog'),
    position: { width: 360 },
    content,
    rejectClose: false,
    buttons: [
      {
        action: 'ok',
        label: 'PUMPKINCOACH.Sheet.Count.Save',
        icon: 'fa-solid fa-check',
        default: true,
        callback: (_event, button) => {
          const f = button.form.elements
          return { hasUses: f.hasUses.checked, value: f.usesLeft.value, max: f.usesMax.value, quantity: f.quantity.value }
        }
      },
      // False, never null: DialogV2 answers a null or undefined callback with the button's action, so
      // Cancel would come back as the word 'cancel'.
      { action: 'cancel', label: 'COMMON.Cancel', icon: 'fa-solid fa-xmark', callback: () => false }
    ],
    render: (_event, dialog) => bindFields(dialog.element.querySelector('form') ?? dialog.element),
    ...dialogBesideOf(from)
  })
  return result && typeof result === 'object' ? countPatch(item, result) : null
}
