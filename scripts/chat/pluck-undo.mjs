/* global CONFIG, document, foundry, game, ui */
/**
 * Spend Pluck to take a d20 roll back (the user's house rule, 2026-12-15; docs/design.md, Spend Pluck): while
 * the world plays with Pluck Points, a player sees a clover at the foot of any d20 roll's card they can read,
 * whoever rolled it, a monster's SAVE too. A click asks to spend 1 of their Princess's Pluck (the one assigned
 * to them, else the one they own, else one they pick); on a yes the active GM's client takes the card away
 * with what it changed, and what later cards changed through it (an applied hit's damage, a Heart Die's help,
 * a combatant's initiative), then posts "<her name> spent Pluck to pretend that never happened." Whoever
 * rolled it rolls again by hand. The GM has the free Undo (chat/undo.mjs), so the clover is the players'.
 *
 * The work is the GM's: a player may not delete others' cards nor put back what they changed. It goes over
 * the relay (give/relay.mjs) to one tab of the active GM, which judges every record as the GM's Undo does
 * (against each card's author) and spends the Pluck only when all of it went back. A card is its author's
 * word, whoever that is, so what it names (its helps, its combatant) is believed only as far as the world
 * bears it out (Foundry review #13).
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { plural } from '../i18n.mjs'
import { QUERIES, queryUser } from '../give/relay.mjs'
import { mayQueryGM } from '../piles/pile.mjs'
import { CARDS, inTurn } from '../turn.mjs'
import { TWO_ACTIONS, initiativeResult } from '../combat/initiative-rules.mjs'
import { DAMAGE_APPLIED, authorOwns } from '../sheet/damage.mjs'
import { takeBackHit, testDealt } from '../sheet/defend.mjs'
import { stepPluck } from '../sheet/number-steps.mjs'
import { pluckOf, pluckOn } from '../sheet/pluck.mjs'
import { postedCard } from '../sheet/roll-cards.mjs'
import { dialogClasses } from '../sheet/theme.mjs'
import { applyUndo, judge, nowOf } from './undo.mjs'
import { linkedCards, ownHelps, pluckCard, pluckPayer, seenBy, spentTo } from './pluck-rules.mjs'
import { UNDO_FLAG, conflictsOf } from './undo-rules.mjs'

const L = k => game.i18n.localize(k)
const F = (k, data) => game.i18n.format(k, data)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/** The card a message holds, read for the rule (pluck-rules.mjs pluckCard). */
const factsOf = message => ({
  name: message?.getFlag(FLAG_SCOPE, 'card')?.name,
  d20: message?.rolls?.[0]?.dice?.[0]?.faces === 20,
  combatant: message?.getFlag(FLAG_SCOPE, 'combatant') ?? null
})

/** The Princesses a user owns: world characters, not a compendium's. */
const ownedBy = user => game.actors.filter(a => a.type === 'character' && !a.pack && a.testUserPermission(user, 'OWNER'))

/** Who pays for a user, by the rule (pluck-rules.mjs pluckPayer), or null. */
const payerOf = user => pluckPayer({ assigned: user.character?.id ?? null, owned: ownedBy(user).map(a => a.id) })

/** The Heart Dice' helps written onto a test card (heart-help-card.mjs) that are its own (pluck-rules.mjs ownHelps): each help card's id. */
const helpsOf = message => ownHelps(message.id, game.messages.map(m => {
  const helps = m.getFlag(FLAG_SCOPE, 'card')?.data?.helps
  return { id: m.id, helps: Array.isArray(helps) ? helps : [], help: m.getFlag(FLAG_SCOPE, 'roll')?.kind === 'heartHelp', author: m.author?.id ?? null }
}))

/**
 * The combatant an initiative card rolled for, or null: the one it names, when its author may roll for them
 * (damage.mjs authorOwns), so a card naming another's clears nobody's number (Foundry review #13).
 */
const combatantOf = message => {
  const ref = message.getFlag(FLAG_SCOPE, 'combatant')
  if (typeof ref !== 'string' || factsOf(message).name !== 'initiative') return null
  try {
    const doc = foundry.utils.fromUuidSync(ref, { strict: false })
    return doc?.documentName === 'Combatant' && authorOwns(message, doc.actor) ? doc : null
  } catch {
    return null
  }
}

/* -------------------------------------------- */
/*  The player's clover                          */
/* -------------------------------------------- */

/**
 * The clover on a d20 roll's card (the `renderChatMessageHTML` hook, beside the GM's Undo): for a player
 * with a Princess to pay, while the world plays with Pluck Points, on a card they can read.
 */
export const bindPluck = (message, html) => {
  if (game.user.isGM || !pluckOn() || !message.isContentVisible || !pluckCard(factsOf(message)) || !payerOf(game.user)) return
  const box = html?.querySelector?.('.pc-chat')
  if (!box || box.querySelector('.pc-pluck')) return
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'pc-pluck'
  button.dataset.tooltipText = L('PUMPKINCOACH.Pluck.SpendTip')
  button.setAttribute('aria-label', L('PUMPKINCOACH.Pluck.SpendTip'))
  const icon = document.createElement('i')
  icon.className = 'fa-solid fa-clover'
  icon.inert = true
  button.append(icon)
  button.addEventListener('click', event => {
    event.preventDefault()
    button.disabled = true
    spendPluck(message).catch(err => console.error('Pumpkin Coach | spending Pluck failed', err)).finally(() => { button.disabled = false })
  })
  box.append(button)
}

/** What else the confirm says comes back with the card, read from what this player can see of it. */
const alsoBack = message => {
  const lines = []
  if (message.getFlag(FLAG_SCOPE, DAMAGE_APPLIED) || testDealt(message)) lines.push(L('PUMPKINCOACH.Pluck.AlsoDamage'))
  if (helpsOf(message).length) lines.push(L('PUMPKINCOACH.Pluck.AlsoHelp'))
  if (combatantOf(message)) lines.push(L('PUMPKINCOACH.Pluck.AlsoInitiative'))
  return lines
}

/**
 * Ask which Princess pays and whether to spend: a yes and her id, or null. With one to pay, a confirm whose
 * default is Yes; with several and none assigned, the same with a choice of them, each with her Pluck.
 */
const askSpend = async (message, payer) => {
  const choices = payer.id ? [game.actors.get(payer.id)] : payer.pick.map(id => game.actors.get(id)).filter(Boolean)
  const first = choices.find(a => pluckOf(a.system).value > 0) ?? choices[0]
  if (!first) return null
  const also = alsoBack(message).map(t => `<p>${esc(t)}</p>`).join('')
  const pick = choices.length > 1
    ? `<div class="form-group"><label>${esc(L('PUMPKINCOACH.Pluck.Pick'))}</label><div class="form-fields"><select name="payer">${choices.map(a => `<option value="${esc(a.id)}"${a === first ? ' selected' : ''}>${esc(F('PUMPKINCOACH.Pluck.PickOption', { name: a.name, n: pluckOf(a.system).value }))}</option>`).join('')}</select></div></div>`
    : ''
  const ask = choices.length > 1
    ? L('PUMPKINCOACH.Pluck.AskPick')
    : F('PUMPKINCOACH.Pluck.Ask', { name: first.name, n: pluckOf(first.system).value })
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: L('PUMPKINCOACH.Pluck.Title'), icon: 'fa-solid fa-clover' },
    classes: dialogClasses(first, 'pc-pluck-dialog'),
    content: `<p>${esc(ask)}</p>${pick}<p>${esc(L('PUMPKINCOACH.Pluck.Again'))}</p>${also}`,
    buttons: [
      { action: 'yes', label: 'COMMON.Yes', icon: 'fa-solid fa-clover', default: true, callback: (_event, button) => ({ id: button.form?.elements?.payer?.value || first.id }) },
      { action: 'no', label: 'COMMON.No', icon: 'fa-solid fa-xmark', type: 'button', callback: () => false }
    ],
    rejectClose: false
  })
  // Told by its shape: a No callback's false resolves false, a closed window null.
  return answer && typeof answer === 'object' ? answer : null
}

/** The refusals the GM's client may answer with, each a notice for the player. */
const REFUSALS = new Set(['off', 'gone', 'notD20', 'notYours', 'none', 'applied', 'partial', 'refused'])

/** The player's click: who pays, the confirm, then the active GM's client does it. */
export const spendPluck = async message => {
  const payer = payerOf(game.user)
  if (!payer) return
  const gm = game.users.activeGM
  if (!gm) return ui.notifications.warn('PUMPKINCOACH.Pluck.NoGM', { localize: true })
  if (!mayQueryGM()) return ui.notifications.warn('PUMPKINCOACH.Pluck.NoQuery', { format: { permission: L('PERMISSION.QueryUser') } })
  if (payer.id && pluckOf(game.actors.get(payer.id)?.system).value < 1) {
    return ui.notifications.warn('PUMPKINCOACH.Pluck.None', { format: { name: game.actors.get(payer.id)?.name ?? '' } })
  }
  const answer = await askSpend(message, payer)
  if (!answer) return
  const actor = game.actors.get(answer.id)
  if (!actor) return
  if (pluckOf(actor.system).value < 1) return ui.notifications.warn('PUMPKINCOACH.Pluck.None', { format: { name: actor.name } })
  let result = null
  try {
    result = await queryUser(gm, QUERIES.pluckUndo, { messageId: message.id, actorId: actor.id }, { timeout: 30000 })
  } catch (err) {
    console.warn('Pumpkin Coach | the Game Master\'s client did not answer the Pluck', err)
  }
  if (result?.ok) {
    if (result.left) ui.notifications.info(plural('PUMPKINCOACH.Pluck.DoneLeft', result.left))
    return
  }
  const refusal = REFUSALS.has(result?.refusal) ? result.refusal : 'noAnswer'
  ui.notifications.warn(F(`PUMPKINCOACH.Pluck.Refusal.${refusal}`, { name: actor.name }))
}

/* -------------------------------------------- */
/*  The Game Master's side                       */
/* -------------------------------------------- */

/**
 * One card taken away as the GM's Undo would (chat/undo.mjs applyUndo), its record judged against its own
 * author; a card with no record (a monster's, or a help's with nothing kept) is simply deleted. Returns how
 * many values were left because they changed since, or null when part of it failed or was refused.
 */
const takeAway = async message => {
  if (!game.messages.has(message.id)) return 0
  const record = message.getFlag(FLAG_SCOPE, UNDO_FLAG)
  if (!record) {
    await message.delete({ pcUndo: true })
    return 0
  }
  const verdict = judge(message, record, { quiet: true })
  if (!verdict) return null
  const skip = new Set(conflictsOf(record, nowOf).map(c => c.key))
  const failed = await applyUndo(record, skip, message, verdict.kinds)
  return failed ? null : skip.size
}

/**
 * A rolled initiative cleared, so the tracker offers the roll again: only the number this very card gave. A
 * newer one (rolled again, or typed by the GM) is left, and counted as one left (Foundry review #13).
 * @returns {Promise<number>}
 */
const clearInitiative = async (combatant, data) => {
  if (!combatant?.parent?.combatants.has(combatant.id) || combatant.initiative === null) return 0
  if (combatant.initiative !== initiativeResult({ success: data?.success, natural: data?.natural }).initiative) return 1
  await combatant.update({ initiative: null, [`flags.${FLAG_SCOPE}.${TWO_ACTIONS}`]: false }, { pcUndo: true })
  return 0
}

/**
 * All a d20 card did, taken back, then the card: a defend's test its hit first (defend.mjs takeBackHit), the
 * cards that changed it, newest first, the card itself, then a combatant's initiative. How many values were
 * left because they changed since, or a refusal's name.
 * @returns {Promise<number|'applied'|'partial'>}
 */
const takeAllBack = async message => {
  // Read before the card goes: they are named on it.
  const combatant = combatantOf(message)
  const data = message.getFlag(FLAG_SCOPE, 'card')?.data
  let left = await takeBackHit(message)
  if (left === 'applied') return left
  if (left === null) return 'partial'
  const linked = linkedCards(
    { id: message.id, uuid: message.uuid, helps: helpsOf(message) },
    game.messages.map(m => ({ id: m.id, timestamp: m.timestamp, record: m.getFlag(FLAG_SCOPE, UNDO_FLAG) ?? null }))
  )
  for (const id of [...linked, message.id]) {
    const card = game.messages.get(id)
    const n = card ? await takeAway(card) : 0
    if (n === null) return 'partial'
    left += n
  }
  return left + await clearInitiative(combatant, data)
}

/**
 * The asker's Pluck spent and the roll taken back, on the elected tab of the active GM (relay.mjs serves it).
 * The asker, as the server says, must be a player who owns the Princess that pays, by the payer rule, and
 * can read the card; the card must be a d20 roll's; she must have Pluck. Then all of it goes back
 * (takeAllBack); only when all of it did is the Pluck spent and the card left that says so, whispered as the
 * card taken was, to the player who paid too. One spend at a time, whatever the card, and never beside an
 * Apply, over every tab of this Game Master (turn.mjs): two cards of one Princess with 1 Pluck left, asked
 * together, each found her with it (Foundry review #13). Once something
 * may have gone back, a failure is told as one, never as no answer; a "spent" card that cannot be posted
 * takes nothing from what was done.
 */
export const servePluckUndo = async ({ messageId, actorId } = {}, { user } = {}) => {
  if (!game.user.isGM || !user || user.isGM) return { refusal: 'notYours' }
  if (!pluckOn()) return { refusal: 'off' }
  return inTurn(CARDS, async () => {
    const message = game.messages.get(String(messageId ?? ''))
    if (!message) return { refusal: 'gone' }
    if (!seenBy({ author: message.author?.id ?? null, whisper: message.whisper ?? [], blind: Boolean(message.blind) }, user.id)) return { refusal: 'gone' }
    if (!pluckCard(factsOf(message))) return { refusal: 'notD20' }
    const actor = game.actors.get(String(actorId ?? ''))
    const payer = payerOf(user)
    if (!actor || !payer || !(payer.id === actor.id || payer.pick.includes(actor.id))) return { refusal: 'notYours' }
    if (pluckOf(actor.system).value < 1) return { refusal: 'none' }
    const whisper = spentTo(message.whisper, user.id)
    let left
    try {
      left = await takeAllBack(message)
      if (typeof left === 'string') return { refusal: left }
      await stepPluck(actor, -1, { pcSilent: true, pcUndo: true })
    } catch (err) {
      console.error('Pumpkin Coach | the roll could not be taken back for Pluck', err)
      return { refusal: 'partial' }
    }
    try {
      const { html, flag } = await postedCard('pluck-spent', { name: actor.name })
      const Message = CONFIG.ChatMessage.documentClass
      const speaker = Message.getSpeaker({ actor })
      await Message.create({ author: game.user.id, speaker, content: html, whisper, flags: { [FLAG_SCOPE]: { card: flag } } }, { pcUndo: true })
    } catch (err) {
      console.error('Pumpkin Coach | the card that says Pluck was spent could not be posted', err)
    }
    return { ok: true, left }
  })
}
