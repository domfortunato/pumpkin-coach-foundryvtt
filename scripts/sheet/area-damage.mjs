/* global foundry, game, ui */
/**
 * The GM's Apply on a Gift ability's or a spell's card (the user's ask, 2026-12-08; docs/design.md,
 * Damage and Wounds: Area damage from Gift abilities and spells). A Gift Dice card for an ability, or a
 * spell's card, whose words (the GM's own table's) mention damage hands its [SUM] to the Game Master
 * (damage-rules.mjs areaDamage). By the core book, such an ability or spell hits everyone caught for
 * that amount, a passed test taking half: a monster tests its SAVE, a Princess the Virtue the spell
 * lists (GRACE for a Gift ability), and friends are caught too. So the Apply asks, in a small window: who (the Damage page's list, the card's
 * targets ticked: those ticked at the roll, attack-window.mjs targetFold), how much (the [SUM], the GM's
 * to change), whether to ask for a test first (ticked, a pass taking half), the Virtue a Princess tests,
 * and whether Armor counts (unticked: magic, as a Mishap's damage). With the test, a defend card for the
 * ticked (defend.mjs askDefend with the amount already rolled); without it, each takes the amount at
 * once (damage.mjs applyDamage), in one Undo. Either way the card is stamped once, which refuses a
 * second Apply; the GM's Undo takes the stamp off with the rest. The active GM's client does it, whoever
 * pressed, so two Applies take turns in one queue (Foundry review #10).
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { withOwnUndo } from '../chat/undo.mjs'
import { registerQueries } from '../give/relay.mjs'
import { serial } from '../serial.mjs'
import { DEFEND_VIRTUES, areaDamage, saveVirtueOf } from './damage-rules.mjs'
import { DAMAGE_APPLIED, applyDamage, control, damageOn, howFields, listedNames, onWriter, stamp } from './damage.mjs'
import { bindDamageList, countTicks, damageListHtml, damageTargetOf, damageTargetsNow, targetNames, tickedTargets, unlightDamageList } from './damage-targets.mjs'
import { askDefend } from './defend.mjs'
import { dialogClasses, dialogLead } from './theme.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/**
 * What a card hands to the Apply, or null: its [SUM], what it is from (the ability's or the spell's
 * name), the Virtue a Princess tests, and the targets it names (each a tick's value).
 */
export const areaOfCard = message => {
  const card = message?.getFlag?.(FLAG_SCOPE, 'card')
  const amount = areaDamage({ name: card?.name, data: card?.data, total: message?.rolls?.[0]?.total ?? null })
  if (amount == null) return null
  const data = card.data
  const spell = card.name === 'spell'
  return {
    amount,
    source: String((spell ? data.spell : data.ability?.name) ?? ''),
    virtue: spell ? saveVirtueOf(data.save) : DEFEND_VIRTUES[0],
    targets: Array.isArray(data.targets) ? data.targets.map(t => String(t?.value ?? '')).filter(Boolean) : []
  }
}

/** The fields under the list: the damage, Ask for a test first, Passing takes half, the Virtue, then how it lands. */
const fieldsHtml = (area) => {
  const virtues = DEFEND_VIRTUES.map(v => `<option value="${v}"${v === area.virtue ? ' selected' : ''}>${esc(L(`PUMPKINCOACH.Sheet.Virtue.${v}`))}</option>`).join('')
  return `<div class="form-group"><label>${esc(L('PUMPKINCOACH.Area.Amount'))}</label><div class="form-fields"><input type="number" name="amount" min="0" step="1" value="${area.amount}"></div></div>` +
    `<div class="form-group"><label class="checkbox"><input type="checkbox" name="test" checked> ${esc(L('PUMPKINCOACH.Area.Test'))}</label></div>` +
    `<div class="pc-area-test"><div class="form-group"><label class="checkbox"><input type="checkbox" name="half" checked> ${esc(L('PUMPKINCOACH.Area.Half'))}</label></div>` +
    `<div class="form-group"><label>${esc(L('PUMPKINCOACH.Area.Virtue'))}</label><div class="form-fields"><select name="virtue">${virtues}</select></div></div></div>` +
    howFields()
}

/**
 * Asks who takes the card's damage and how: { ids, amount, test, half, virtue, physical, ignoreArmor },
 * or null. The card's targets come ticked, their folds open.
 */
const askArea = async area => {
  const now = damageTargetsNow()
  if (!now.groups.length) {
    ui.notifications.warn('PUMPKINCOACH.Damage.NoTargets', { localize: true })
    return null
  }
  let list = null
  const answer = await foundry.applications.api.DialogV2.input({
    window: { title: F('PUMPKINCOACH.Area.Title', { source: area.source || L('PUMPKINCOACH.Area.Untitled') }), icon: 'fa-solid fa-burst' },
    classes: dialogClasses(null, 'pc-damage-dialog', 'pc-area-dialog'),
    position: { width: 420 },
    content: `${dialogLead(L('PUMPKINCOACH.Area.Ask'), 'fa-solid fa-burst')}<div class="pc-damage-targets">${damageListHtml(now)}</div>${fieldsHtml(area)}`,
    render: (_event, dialog) => {
      const root = dialog.element
      list = root.querySelector('.pc-damage-targets')
      const named = new Set(area.targets)
      for (const box of list?.querySelectorAll('input[name="target"]') ?? []) {
        if (!named.has(box.value)) continue
        box.checked = true
        const fold = box.closest('details')
        if (fold) fold.open = true
      }
      bindDamageList(list)
      countTicks(list)
      // Magic, as a Mishap's damage: Armor does not count unless the GM says so.
      const physical = root.querySelector('input[name="physical"]')
      if (physical) physical.checked = false
      // The test's own fields show only while a test is asked for.
      const test = root.querySelector('input[name="test"]')
      const fields = root.querySelector('.pc-area-test')
      const sync = () => { if (fields) fields.hidden = !test?.checked }
      test?.addEventListener('change', sync)
      sync()
    },
    rejectClose: false,
    ok: {
      label: 'PUMPKINCOACH.Damage.Apply',
      icon: 'fa-solid fa-burst',
      callback: (_event, button) => {
        const f = button.form.elements
        return {
          ids: tickedTargets(list),
          amount: Math.max(0, Math.round(Number(f.amount?.value) || 0)),
          test: Boolean(f.test?.checked),
          half: Boolean(f.half?.checked),
          virtue: String(f.virtue?.value ?? area.virtue),
          physical: Boolean(f.physical?.checked),
          ignoreArmor: Boolean(f.ignoreArmor?.checked)
        }
      }
    }
  }).finally(() => unlightDamageList(list))
  return answer && typeof answer === 'object' ? answer : null
}

/** The cards whose Apply is under way on this client: a second click while the window is open does nothing. */
const applying = new Set()

/** The query a GM's client sends the active GM's with its Apply (registerAreaQuery). */
const AREA_APPLY = 'pumpkin-coach.areaApply'

/**
 * The GM's Apply on a Gift ability's or a spell's card, once: the window, then a defend card for the
 * ticked or the damage on each of them, the card stamped, by the active GM's client, the card's one
 * writer (applyAreaHere). Nothing while Damage and Wounds is off.
 * @returns {Promise<object|null>}  the defend card posted, or what landed; null when nothing was done
 */
export const applyAreaCard = async message => {
  if (!damageOn()) return null
  if (!game.user.isGM) {
    ui.notifications.warn('PUMPKINCOACH.Damage.GmOnly', { localize: true })
    return null
  }
  const area = areaOfCard(message)
  if (!area || applying.has(message.id)) return null
  if (message.getFlag(FLAG_SCOPE, DAMAGE_APPLIED)) {
    ui.notifications.warn('PUMPKINCOACH.Damage.AlreadyApplied', { localize: true })
    return null
  }
  applying.add(message.id)
  try {
    const how = await askArea(area)
    if (!how) return null
    if (!how.ids.length) {
      // Worded for what was asked: who is to test, or who takes it (Foundry review #9).
      ui.notifications.warn(how.test ? 'PUMPKINCOACH.Defend.NeedTargets' : 'PUMPKINCOACH.Damage.NeedTargets', { localize: true })
      return null
    }
    const ask = { messageId: message.id, ...how, names: listedNames(how.ids) }
    const answer = await onWriter(game.users.activeGM, AREA_APPLY, ask, () => applyAreaHere(ask))
    if (answer?.spent) ui.notifications.warn('PUMPKINCOACH.Damage.AlreadyApplied', { localize: true })
    if (answer?.asked) return game.messages.get(answer.asked) ?? null
    return Array.isArray(answer?.applied) ? answer.applied : null
  } finally {
    applying.delete(message.id)
  }
}

/**
 * An area Apply, run by the active GM's client in the card's queue, as a damage card's is (damage.mjs
 * applyCardHere; Foundry review #10: two GMs pressing together each hit everyone, or each asked for a
 * test). The window waits on the GM while others play on, so the card is read again here: applied
 * meanwhile, it is not applied twice. `how` is the pressing GM's answer to the window, and `names` each
 * target as that GM's list names it. The defend card or the hits, and the stamp, are one Undo of their own
 * (chat/undo.mjs withOwnUndo); a hit that fails part way still stamps those hit before it. Plain data back,
 * for the relay: the defend card's id (`asked`), what landed (`applied`), or `spent`.
 * @returns {Promise<{asked?: string|null, applied?: object[], spent?: true}>}
 */
const applyAreaHere = ({ messageId, ids = [], names = {}, amount = 0, test = false, half = false, virtue, physical = false, ignoreArmor = false } = {}) => serial(`damage:${messageId}`, () => withOwnUndo(async () => {
  const live = game.messages.get(String(messageId ?? ''))
  const area = areaOfCard(live)
  if (!area) return {}
  if (live.getFlag(FLAG_SCOPE, DAMAGE_APPLIED)) return { spent: true }
  const hit = Math.max(0, Math.round(Number(amount) || 0))
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))]
  if (test) {
    const asked = await askDefend({ source: area.source, amount: hit, ids: list, names, virtue, onSuccess: half ? 'half' : 'none', physical: Boolean(physical), ignoreArmor: Boolean(ignoreArmor) })
    if (asked) await live.setFlag(FLAG_SCOPE, DAMAGE_APPLIED, { defend: asked.id })
    return { asked: asked?.id ?? null }
  }
  const listed = targetNames(damageTargetsNow())
  const applied = []
  try {
    for (const id of list) {
      const target = damageTargetOf(id)
      if (!target) continue
      const name = String(names?.[id] ?? '') || (listed.get(id) ?? (target.token ? target.actor.token?.name : target.actor.name) ?? '')
      const landed = await applyDamage(target.actor, { amount: hit, physical: Boolean(physical), ignoreArmor: Boolean(ignoreArmor), source: area.source, name })
      if (landed) applied.push({ id, taken: landed.taken, ...(target.token ? { name } : {}) })
    }
  } finally {
    if (applied.length && game.messages.has(live.id)) await live.setFlag(FLAG_SCOPE, DAMAGE_APPLIED, { applied })
  }
  return { applied }
}))

/** The query the active GM's client answers for another GM's area Apply. Called once, at init. */
export const registerAreaQuery = () => registerQueries({
  [AREA_APPLY]: (data, { user }) => user?.isGM && damageOn() ? applyAreaHere(data) : {}
})

/**
 * A Gift ability's or a spell's card, drawn (the `renderChatMessageHTML` hook): the GM's Apply while
 * it is not spent; once spent, who took what, or that it went to a test. Nothing while Damage and
 * Wounds is off.
 */
export const bindAreaCard = (message, html) => {
  if (!damageOn()) return
  const box = html?.querySelector?.('.pc-chat')
  if (!box || box.querySelector('.pc-area-apply, .pc-area-applied')) return
  const area = areaOfCard(message)
  if (!area) return
  const spent = message.getFlag(FLAG_SCOPE, DAMAGE_APPLIED)
  if (spent) {
    let line
    if (spent.defend) line = stamp(L('PUMPKINCOACH.Area.SentToTest'))
    else {
      const list = game.i18n.getListFormatter({ type: 'conjunction' })
      const names = (spent.applied ?? []).map(a => F('PUMPKINCOACH.Damage.AppliedOne', { name: game.actors.get(a.id)?.name ?? a.name ?? '?', taken: a.taken }))
      line = stamp(F('PUMPKINCOACH.Damage.AppliedTo', { names: list.format(names) }))
    }
    line.classList.add('pc-area-applied')
    box.append(line)
  } else if (game.user.isGM) {
    const button = control('pc-area-apply', 'fa-solid fa-burst', F('PUMPKINCOACH.Area.Apply', { amount: area.amount }))
    button.dataset.tooltipText = L('PUMPKINCOACH.Area.ApplyTip')
    button.addEventListener('click', () => applyAreaCard(message))
    box.append(button)
  }
}
