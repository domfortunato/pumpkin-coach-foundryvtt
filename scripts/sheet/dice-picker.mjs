/**
 * How many dice to roll, picked on the dice themselves (the maintainer's ask, 2026-12-04: the number
 * box was clumsy, and offered every unspent die). A row of radio inputs, 1 to `max`, each drawn as the
 * die it counts (the sheet's own glyphs: a d4 for Heart Dice, a d6 for Gift Dice). It fills as a
 * star rating does: the die picked and those before it are lit, the dice after it faded (one CSS
 * rule, `:has(:checked) ~`). Radios keep it keyboard-usable: the arrow keys move between dice, and
 * Enter submits the dialog (`bindDicePickers`). The form reads it back under `name`.
 *
 * `zero` adds a hidden choice of none, for the Picnic, which may spend no die: a click on the die
 * already picked, while it is the only one lit, clears the row.
 */

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** The most dice a picker shows: a dialog never rolls more than twelve. */
export const PICKER_MAX = 12

/** The glyph of each die the pickers draw (Font Awesome's, as the sheet's rows). */
export const PICKER_DICE = { d4: 'fa-dice-d4', d6: 'fa-dice-d6' }

/** A picker's count (its start or its answer): `value`, rounded, held within 0 (with `zero`) or 1, and `max` as pickerMax holds it. */
export const pickerValue = ({ max, value = 1, zero = false } = {}) => {
  const top = pickerMax(max)
  const low = zero ? 0 : 1
  const v = Math.round(Number(value))
  return Math.max(low, Math.min(top, Number.isFinite(v) ? v : low))
}

/** The dice a picker shows: `max` held within 1 and PICKER_MAX. */
export const pickerMax = max => Math.max(1, Math.min(PICKER_MAX, Math.round(Number(max)) || 1))

/**
 * The picker's HTML. `label` is the group's accessible name (already in the user's language);
 * `die` names the glyph (`d4` or `d6`); `labelOf(n)` gives each die's accessible name.
 */
export const dicePicker = ({ name = 'count', max, value = 1, die = 'd6', zero = false, label = '', labelOf = n => String(n) } = {}) => {
  const top = pickerMax(max)
  const start = pickerValue({ max: top, value, zero })
  const glyph = PICKER_DICE[die] ?? PICKER_DICE.d6
  const radio = n => `<input type="radio" name="${esc(name)}" value="${n}"${n === start ? ' checked autofocus' : ''}`
  const none = zero
    ? `<label class="pc-pick-die pc-pick-none">${radio(0)} aria-label="${esc(labelOf(0))}"></label>`
    : ''
  const dice = Array.from({ length: top }, (_, i) => i + 1).map(n =>
    `<label class="pc-pick-die" data-n="${n}">${radio(n)} aria-label="${esc(labelOf(n))}">` +
    `<i class="fa-solid ${glyph}" aria-hidden="true"></i><span class="pc-pick-n" aria-hidden="true">${n}</span></label>`).join('')
  return `<div class="pc-dice-picker" role="radiogroup" aria-label="${esc(label)}"${zero ? ' data-zero' : ''}>${none}${dice}</div>`
}

/**
 * Wire the pickers inside a rendered dialog: Enter on a die submits with the dialog's default button,
 * and in a picker with a choice of none, a click on the only lit die clears it. Give it as (or call
 * it from) a DialogV2 `render` callback.
 */
export const bindDicePickers = root => {
  for (const picker of root?.querySelectorAll?.('.pc-dice-picker') ?? []) {
    if (picker.dataset.pcBound) continue
    picker.dataset.pcBound = '1'
    picker.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.target?.type !== 'radio') return
      const form = event.target.form
      if (!form) return
      event.preventDefault()
      form.requestSubmit(form.querySelector('button[autofocus]') ?? undefined)
    })
    if (picker.dataset.zero === undefined) continue
    // The click lands on the label before its radio changes: note whether the die was the only one lit.
    picker.addEventListener('pointerdown', event => {
      const input = event.target.closest('.pc-pick-die')?.querySelector('input')
      picker.dataset.clear = input?.checked && input.value === '1' ? '1' : ''
    })
    picker.addEventListener('click', event => {
      const label = event.target.closest('.pc-pick-die')
      if (!label || picker.dataset.clear !== '1') return
      picker.dataset.clear = ''
      event.preventDefault()
      const none = picker.querySelector('input[value="0"]')
      if (none) none.checked = true
    })
  }
}
