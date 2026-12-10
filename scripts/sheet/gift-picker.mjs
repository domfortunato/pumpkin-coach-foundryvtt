/* global Event, foundry, game, ui */
/**
 * The Gift picker (the user's ask, 2026-12-08: see each Gift's description while choosing it): Air
 * Bladder's background picker ported (`promptBackground`, module/character-generator.js). A DialogV2 of
 * two columns: on the left a list of radio rows, Random first, then the GM's Gifts under the book each
 * comes from (chargen/gift-pick.mjs), each its name and the first sentence of its introduction; on the
 * right a panel that follows the row checked, arrow keys too, with that Gift's introduction alone (the
 * user's answer the same day). The GM sees an eye on each row to switch the Gift off and on
 * (chargen/gift-switch.mjs); a player never sees a Gift switched off. A Gift another Princess of the
 * party has is listed greyed for everyone, with a badge naming who has it, and cannot be chosen (`taken`;
 * chargen/party-taken.mjs; the user's answers, 2026-12-09, and their ask, 2026-12-10: the picker stays
 * open with every Gift held).
 *
 * As Air Bladder's: the radio group opens with a row checked, the Gift she has or else Random (a group
 * with none checked draws every circle invisible in core's styles); the buttons answer at once and a
 * wrapped close() covers the window's X and Escape, a guard keeping a close from overwriting a choice
 * made; the answer is read from the Gifts the picker was built from, never from whatever the form holds.
 * The panel's words go in as text. It opens beside the sheet that asked, in a popped-out sheet's window.
 */
import { TABLES } from '../chargen/rules.mjs'
import { RANDOM_GIFT, giftPickGroups, isGiftOff, pickedGift } from '../chargen/gift-pick.mjs'
import { maySwitchGifts, switchedOff, toggleGift } from '../chargen/gift-switch.mjs'
import { giftRows } from './gift-view.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { dialogClasses } from './theme.mjs'
import { takenBadge } from './taken-badge.mjs'

const L = k => game.i18n.localize(k)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

const eyeHTML = gift => {
  const tip = esc(L(gift.off ? 'PUMPKINCOACH.GiftPick.SwitchOn' : 'PUMPKINCOACH.GiftPick.SwitchOff'))
  return `<button type="button" class="pc-gift-pick-eye" data-n="${gift.n}" aria-pressed="${gift.off}" aria-label="${tip}" data-tooltip-text="${tip}">` +
    `<i class="fa-solid ${gift.off ? 'fa-eye-slash' : 'fa-eye'}" inert></i></button>`
}

const rowHTML = (gift, checked, eyes) => {
  const taken = gift.taken != null
  const badge = taken ? `<span class="pc-gift-pick-badge">${esc(takenBadge(gift.taken))}</span>` : ''
  return `<label class="pc-gift-pick-row${gift.off ? ' pc-gift-pick-off' : ''}${taken ? ' pc-gift-pick-taken' : ''}">` +
    `<input type="radio" name="gift" value="${gift.n}"${checked ? ' checked' : ''}${gift.off || taken ? ' disabled' : ''}>` +
    `<span class="pc-gift-pick-name">${esc(gift.name)}${badge}</span>` +
    `<span class="pc-gift-pick-tag">${esc(gift.tagline)}</span>${eyes ? eyeHTML(gift) : ''}</label>`
}

/**
 * The picker open on this client for each Princess, by her uuid. DialogV2 is not modal: a double click
 * opened two, and the one left behind could take a Gift over the one just chosen (Foundry review #9).
 */
const openFor = new Map()

/**
 * Ask for a Gift. Resolves to `{ n, key }` for a Gift of the Gifts table, `{ random: true }` for
 * Random, or false when dismissed (or when the Gifts table is not built, with a warning). One picker
 * at a time for a Princess: asked again while hers is open, it is brought to the front and this ask
 * resolves to false.
 * @param {{current?: number|null, from?: object, actor?: object, taken?: Map<string, string>|null}} [options]
 *   `current` the Gifts-table number of the Gift she has; `from` the application asking; `actor` whose
 *   theme the window wears; `taken` the Gifts the party's other Princesses have, to who has each, greyed
 */
export const promptGift = async ({ current = null, from = null, actor = null, taken = null } = {}) => {
  const mine = actor?.uuid ?? null
  const already = mine ? openFor.get(mine) : null
  if (already) {
    if (already.rendered) already.bringToFront()
    return false
  }
  const rows = giftRows()
  if (!rows.length) {
    ui.notifications.warn('PUMPKINCOACH.Chargen.Pick.NoTable', { format: { table: TABLES.gift } })
    return false
  }
  const eyes = maySwitchGifts()
  const groups = giftPickGroups(rows, { off: switchedOff(), showOff: eyes, taken })
  const all = groups.flatMap(g => g.gifts)
  const intros = Object.fromEntries(all.map(g => [String(g.n), g.intro]))
  const hasCurrent = current != null && all.some(g => g.n === current && !g.off && g.taken == null)
  let list = `<label class="pc-gift-pick-row pc-gift-pick-random"><input type="radio" name="gift" value="${RANDOM_GIFT}"${hasCurrent ? '' : ' checked'}>` +
    `<span class="pc-gift-pick-name"><i class="fa-solid fa-dice" inert></i> ${esc(L('PUMPKINCOACH.GiftPick.Random'))}</span></label>`
  for (const group of groups) {
    list += `<div class="pc-gift-pick-group">${esc(L(`PUMPKINCOACH.GiftPick.Book.${group.book}`))}</div>`
    for (const gift of group.gifts) list += rowHTML(gift, hasCurrent && gift.n === current, eyes)
  }
  const content = `<div class="pc-gift-picker"><div class="pc-gift-pick-list">${list}</div><div class="pc-gift-pick-desc" aria-live="polite"></div></div>`

  return new Promise(resolve => {
    let done = false
    const finish = v => {
      if (done) return
      done = true
      if (mine && openFor.get(mine) === dialog) openFor.delete(mine)
      resolve(v)
    }
    const dialog = new foundry.applications.api.DialogV2({
      window: { title: 'PUMPKINCOACH.GiftPick.Title', icon: 'fa-solid fa-gift' },
      classes: dialogClasses(actor, 'pc-gift-pick-dialog'),
      position: { width: 620 },
      content,
      buttons: [
        {
          action: 'choose',
          label: 'PUMPKINCOACH.GiftPick.Choose',
          icon: 'fa-solid fa-check',
          default: true,
          callback: (_event, button) => {
            finish(button.form?.elements?.gift?.value || RANDOM_GIFT)
            return true
          }
        },
        // True, never null: DialogV2 answers a null callback with the button's action (pick-dialog.mjs).
        { action: 'cancel', label: 'COMMON.Cancel', icon: 'fa-solid fa-xmark', callback: () => { finish(false); return true } }
      ]
    })
    const close = dialog.close.bind(dialog)
    dialog.close = (...args) => {
      finish(false)
      return close(...args)
    }
    if (mine) openFor.set(mine, dialog)
    // A window that fails to draw answers as dismissed, so it does not hold her picker shut.
    dialog.render({ force: true, ...(dialogBesideOf(from).renderOptions ?? {}) }).then(() => bind(dialog.element, intros), err => {
      console.error('Pumpkin Coach | the Gift picker failed to open', err)
      finish(false)
    })
  }).then(value => pickedGift(value, groups, switchedOff()))
}

/** The panel follows the row checked; the GM's eyes switch a Gift off and on. */
const bind = (root, intros) => {
  const panel = root.querySelector('.pc-gift-pick-desc')
  const show = value => {
    panel.replaceChildren()
    const p = document.createElement('p')
    if (value === RANDOM_GIFT) {
      p.className = 'pc-hint'
      p.textContent = L('PUMPKINCOACH.GiftPick.RandomHint')
    } else p.textContent = intros[value] || L('PUMPKINCOACH.GiftPick.NoIntro')
    panel.append(p)
  }
  const radios = [...root.querySelectorAll('input[name="gift"]')]
  for (const radio of radios) {
    radio.addEventListener('change', () => show(radio.value))
    if (radio.checked) show(radio.value)
  }
  for (const eye of root.querySelectorAll('.pc-gift-pick-eye')) {
    eye.addEventListener('click', async event => {
      // The row is a <label>: the click must not check the radio beside the eye.
      event.preventDefault()
      event.stopPropagation()
      const n = Number(eye.dataset.n)
      const row = eye.closest('.pc-gift-pick-row')
      const radio = row.querySelector('input[name="gift"]')
      const key = giftRows().find(r => r.n === n)?.key ?? null
      const now = await toggleGift({ key, n })
      if (!now) return
      const off = isGiftOff(now, { key, n })
      row.classList.toggle('pc-gift-pick-off', off)
      // A Gift another Princess has stays out of reach when switched on again.
      radio.disabled = off || row.classList.contains('pc-gift-pick-taken')
      if (off && radio.checked) {
        // The check cannot rest on a Gift nobody may have: it goes to Random.
        radio.checked = false
        const random = root.querySelector(`input[name="gift"][value="${RANDOM_GIFT}"]`)
        if (random) {
          random.checked = true
          random.dispatchEvent(new Event('change'))
        }
      }
      const tip = L(off ? 'PUMPKINCOACH.GiftPick.SwitchOn' : 'PUMPKINCOACH.GiftPick.SwitchOff')
      eye.setAttribute('aria-pressed', String(off))
      eye.setAttribute('aria-label', tip)
      eye.dataset.tooltipText = tip
      eye.querySelector('i').className = `fa-solid ${off ? 'fa-eye-slash' : 'fa-eye'}`
    })
  }
}
