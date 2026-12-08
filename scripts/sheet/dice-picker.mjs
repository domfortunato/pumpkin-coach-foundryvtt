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
 *
 * `more`, above `max`, adds a dropdown of 1 to `more` at the row's end, for a count past the dice
 * shown (the user's ask, 2026-12-08: the rail's d6 and d4 windows show six dice, and roll up to
 * twelve). The two are kept in step: a die picked sets the dropdown, a count picked there lights its
 * die, or every die past the last; the form reads the count from the dropdown, under `more`.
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

/** The die a count lights in a picker of `max` dice: its own, or the last when the count is past them. */
export const pickerDieOf = (count, max) => Math.min(pickerValue({ max: PICKER_MAX, value: count }), pickerMax(max))

/** A dropdown's top: `more` held within PICKER_MAX, and null unless it is above the dice shown. */
const moreOf = (more, top) => {
  const m = more == null ? 0 : pickerMax(more)
  return m > top ? m : null
}

/**
 * The picker's HTML. `label` is the group's accessible name (already in the user's language);
 * `die` names the glyph (`d4` or `d6`); `labelOf(n)` gives each die's accessible name.
 */
export const dicePicker = ({ name = 'count', max, value = 1, die = 'd6', zero = false, label = '', labelOf = n => String(n), more = null, moreLabel = '' } = {}) => {
  const top = pickerMax(max)
  const most = moreOf(more, top)
  const count = pickerValue({ max: most ?? top, value, zero })
  const start = most ? pickerDieOf(count, top) : count
  const glyph = PICKER_DICE[die] ?? PICKER_DICE.d6
  const radio = n => `<input type="radio" name="${esc(name)}" value="${n}"${n === start ? ' checked autofocus' : ''}`
  const none = zero
    ? `<label class="pc-pick-die pc-pick-none">${radio(0)} aria-label="${esc(labelOf(0))}"></label>`
    : ''
  const dice = Array.from({ length: top }, (_, i) => i + 1).map(n =>
    `<label class="pc-pick-die" data-n="${n}">${radio(n)} aria-label="${esc(labelOf(n))}">` +
    `<i class="fa-solid ${glyph}" aria-hidden="true"></i><span class="pc-pick-n" aria-hidden="true">${n}</span></label>`).join('')
  const picker = `<div class="pc-dice-picker" role="radiogroup" aria-label="${esc(label)}"${zero ? ' data-zero' : ''}>${none}${dice}</div>`
  if (!most) return picker
  const options = Array.from({ length: most }, (_, i) => i + 1)
    .map(n => `<option value="${n}"${n === count ? ' selected' : ''}>${esc(labelOf(n))}</option>`).join('')
  return `<div class="pc-dice-pick">${picker}<label class="pc-pick-more"><span>${esc(moreLabel)}</span>` +
    `<select name="more" data-dtype="Number">${options}</select></label></div>`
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
    // A dropdown past the dice (`more`): each follows the other.
    const select = picker.closest('.pc-dice-pick')?.querySelector('.pc-pick-more select')
    if (select) {
      const dice = picker.querySelectorAll('.pc-pick-die[data-n]').length
      // On a die's click as well as its change: a count past the dice lights the last die, and a click
      // on a die already lit fires no change, so the dropdown had kept the count (Foundry review #9).
      const follow = event => {
        if (event.target?.type === 'radio') select.value = event.target.value
      }
      picker.addEventListener('change', follow)
      picker.addEventListener('click', follow)
      select.addEventListener('change', () => {
        const input = picker.querySelector(`input[value="${pickerDieOf(select.value, dice)}"]`)
        if (input) input.checked = true
      })
      select.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || !select.form) return
        event.preventDefault()
        select.form.requestSubmit(select.form.querySelector('button[autofocus]') ?? undefined)
      })
    }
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
