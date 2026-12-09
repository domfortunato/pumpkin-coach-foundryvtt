/* global CONFIG, Roll, document, foundry, game, ui */
/**
 * Heart Dice help on a failed Virtue test's card (heart-help.mjs holds the rules; the maintainer's
 * rulings, 2026-12-04). The card gains "Add Heart Die" for a user who owns a Princess other than the
 * roller with a Heart Die left (a GM, any Princess), while the test still fails and was no natural 20.
 * A click picks the Princess (asked when there is more than one), rolls her d4 as a small card of its
 * own (so the die is seen), spends the die when dice are kept track of, and writes the help onto the
 * test card. Only the card's author or a GM may change a message, so another user's client asks the
 * author's (or, the author away, the active GM's) over the relay (give/relay.mjs), a GM's too, so one
 * client writes every help on a card; that client trusts only who the server says asked, and reads the
 * face off the help card's own roll. Who writes, and whether this user may ask them, is checked before
 * the die is rolled; a help the writer still refuses gives its die back.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { QUERIES, queryUser, registerQueries } from '../give/relay.mjs'
import { serial } from '../serial.mjs'
import { diceUpdate, heartKeys, spendPatch, unspentOf } from './dice-track.mjs'
import { helpedOutcome, helperCandidates, judgeHelp } from './heart-help.mjs'
import { dialogClasses } from './theme.mjs'
import { diceGlimpse, postRollCard, rollCard } from './roll-cards.mjs'
import { trackDice } from './rolls.mjs'
import { withUndo } from '../chat/undo.mjs'

const L = k => game.i18n.localize(k)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/** The test card's facts, when the message is a Princess's Virtue test that keeps them (since 2026-12-04). */
const testOf = message => {
  const card = message?.getFlag?.(FLAG_SCOPE, 'card')
  const data = card?.name === 'virtue-test' ? card.data : null
  return data && data.virtue !== 'save' && data.total != null && data.actorId ? data : null
}

/** The Princesses this user may help this test with. */
export const candidatesFor = (data, user = game.user) => helperCandidates(
  game.actors.filter(a => a.type === 'character'),
  {
    rollerId: data.actorId,
    helps: data.helps,
    isGM: user.isGM,
    userId: user.id,
    ownsRoller: Boolean(game.actors.get(data.actorId)?.testUserPermission(user, 'OWNER')),
    owns: a => a.testUserPermission(user, 'OWNER'),
    unspent: a => trackDice() ? unspentOf(a.system.heartDice, heartKeys(a)) : null
  }
)

/** The button on a test card that still takes help, for a user with a Princess to help with. */
export const bindHeartHelp = (message, html) => {
  const data = testOf(message)
  const box = html?.querySelector?.('.pc-chat.pc-chat-virtue')
  if (!data || !box || box.querySelector('[data-pc-heart-help]')) return
  if (!helpedOutcome(data).canHelp || !candidatesFor(data).length) return
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'pc-heart-help'
  button.dataset.pcHeartHelp = ''
  button.dataset.tooltipText = L('PUMPKINCOACH.HeartHelp.ButtonTip')
  const icon = document.createElement('i')
  icon.className = 'fa-solid fa-heart'
  icon.inert = true
  button.append(icon, document.createTextNode(` ${L('PUMPKINCOACH.HeartHelp.Button')}`))
  button.addEventListener('click', event => {
    event.preventDefault()
    button.disabled = true
    addHeartDie(message).catch(err => console.error('Pumpkin Coach | the Heart Die help failed', err)).finally(() => { button.disabled = false })
  })
  box.append(button)
}

/** Which Princess helps: the one, or the user's pick of several; null when dismissed. */
const pickHelper = async (candidates, roller) => {
  if (candidates.length === 1) return candidates[0]
  const options = candidates.map((a, i) => `<option value="${esc(a.id)}"${i === 0 ? ' selected' : ''}>${esc(a.name)}</option>`).join('')
  const result = await foundry.applications.api.DialogV2.input({
    window: { title: L('PUMPKINCOACH.HeartHelp.PickTitle'), icon: 'fa-solid fa-heart' },
    classes: dialogClasses(roller),
    content: `<div class="form-group"><label>${esc(L('PUMPKINCOACH.HeartHelp.Pick'))}</label><div class="form-fields"><select name="helper" autofocus>${options}</select></div></div>`,
    rejectClose: false,
    ok: { label: 'PUMPKINCOACH.HeartHelp.Button', icon: 'fa-solid fa-heart' }
  })
  return result ? candidates.find(a => a.id === result.helper) ?? null : null
}

/** The click: pick, roll her d4 as its own card, spend it, and write the help onto the test card. */
export const addHeartDie = async message => {
  const data = testOf(message)
  if (!data || !helpedOutcome(data).canHelp) return null
  const roller = game.actors.get(data.actorId)
  // The button was drawn with the card, and nothing draws it again when a helper's Heart Dice change:
  // with nobody left to help, say so rather than open a picker with nothing in it (Foundry review #9).
  const candidates = candidatesFor(data)
  if (!candidates.length) {
    ui.notifications.warn('PUMPKINCOACH.HeartHelp.NoneLeft', { localize: true })
    return null
  }
  const helper = await pickHelper(candidates, roller)
  if (!helper) return null
  const latest = testOf(game.messages.get(message.id))
  if (!latest || !helpedOutcome(latest).canHelp || !candidatesFor(latest).some(a => a.id === helper.id)) return null
  // Who will write the help, and whether this user may ask them, are known before the die is rolled:
  // a help nobody can write costs no Heart Die (review #5).
  const writer = writerOf(message)
  if (!writer) {
    ui.notifications.warn('PUMPKINCOACH.HeartHelp.NoWriter', { format: { author: message.author?.name ?? '' } })
    return null
  }
  if (!writer.isSelf && !game.user.hasPermission('QUERY_USER')) {
    ui.notifications.warn('PUMPKINCOACH.HeartHelp.NoQuery', { format: { permission: L('PERMISSION.QueryUser') } })
    return null
  }
  const roll = await new Roll('1d4').evaluate()
  const face = roll.total
  const helpData = { helper: helper.name, target: roller?.name ?? message.speaker?.alias ?? '', face }
  // The GM's Undo (chat/undo.mjs) gives the die back and takes the help off the test card. Putting the help
  // onto the card is left out of the record: that card is posted again, maybe by another client.
  let spent = {}
  const help = await withUndo(async rec => {
    const posted = await postRollCard(helper, roll, 'heart-help', helpData, { roll: { kind: 'heartHelp', of: message.id, actorId: helper.id, face } })
    if (trackDice()) {
      const spend = spendPatch(helper.system.heartDice, heartKeys(helper), 1)
      if (spend.spent) {
        await helper.update(diceUpdate('heartDice', spend.patch), { pcSilent: true })
        spent = spend.patch
      }
    }
    if (posted) rec.ops.push({ type: 'help', helpId: posted.id })
    return posted
  })
  if (!help) return null
  // The d4 is seen to land before the test card changes (Foundry review #10): Dice So Nice's own wait, a
  // few seconds at most, and none without it (roll-cards.mjs diceGlimpse).
  await diceGlimpse(help.id, { timeoutMs: 5000 })
  const answer = await writeHelp(message, help, writer)
  if (answer?.refusal) await giveBack(helper, help, spent)
  return answer
}

/**
 * A help the writer refused once its die was rolled (the test settled by a help just before, or this
 * user or Princess helped it already): the die given back and its card taken away, so a refused help
 * costs nothing (Foundry review #9). A writer that did not answer is no refusal: the help may have
 * been written, so its die and card stay.
 */
const giveBack = async (helper, help, spent) => {
  const boxes = helper.system.heartDice
  const back = Object.fromEntries(Object.keys(spent).filter(k => boxes?.[k]).map(k => [k, false]))
  if (Object.keys(back).length) await helper.update(diceUpdate('heartDice', back), { pcSilent: true })
  if (game.messages.has(help.id)) await help.delete()
}

/** Whether this client may put a test card up again and take the old one down. */
const mayReplace = message => message.canUserModify(game.user, 'update') && message.canUserModify(game.user, 'delete')

/**
 * The one client that writes every help onto a test card: its author's while they are online, else the
 * active GM's. Every other client asks it, a GM's too, so two helps at once queue in one place and both
 * land on one card (review #5: a GM writing locally beside the author's client posted two cards).
 */
const writerOf = message => message.author?.active ? message.author : (game.users.activeGM ?? null)

/** The help onto the test card: here, when this client is its writer, else by asking the writer's client. */
const writeHelp = async (message, help, writer) => {
  if (writer.isSelf) {
    const answer = await applyHelp(message.id, help.id, game.user)
    if (answer?.refusal) ui.notifications.warn('PUMPKINCOACH.HeartHelp.Refused', { localize: true })
    return answer
  }
  try {
    const answer = await queryUser(writer, QUERIES.heartHelp, { messageId: message.id, helpId: help.id })
    if (answer?.refusal) ui.notifications.warn('PUMPKINCOACH.HeartHelp.Refused', { localize: true })
    return answer
  } catch (err) {
    console.error('Pumpkin Coach | no client wrote the Heart Die help onto the card', err)
    ui.notifications.warn('PUMPKINCOACH.HeartHelp.NoAnswer', { format: { writer: writer.name } })
    return null
  }
}

/**
 * The test cards this client has posted again with a help, by the id of the card each replaced. Kept
 * here, by the writer itself, never read off a flag another client could set.
 */
const reposted = new Map()

/** A test card, or, once this client has posted it again with a help, its newest card. */
const newestOf = id => {
  let at = id
  while (!game.messages.has(at) && reposted.has(at)) at = reposted.get(at)
  return game.messages.get(at)
}

/**
 * Write a help onto a test card, judged here (the card's author or a GM): `user` is who asked, as
 * the server says. Helps are written one at a time, so two helpers at once both land.
 * The card is not changed in place: it is posted again with the help on it, after the help's own
 * card, and the old one is deleted (the maintainer's ask, 2026-12-04), so the outcome as it now
 * stands is the newest line in the chat. The new card goes up first, so a failure leaves the old.
 * A help asked for a card this client has since posted again is judged on the newest one (Foundry
 * review #9: it was refused with its die spent). So one queue holds every card's helps: a help asked
 * for the old card and one asked for its new card are the same test's.
 */
const applyHelp = (messageId, helpId, user) => serial('heart-help', async () => {
  const message = newestOf(messageId ?? '')
  const help = game.messages.get(helpId ?? '')
  if (!message || !help || !user || !mayReplace(message)) return { refusal: 'notYours' }
  const card = message.getFlag(FLAG_SCOPE, 'card')
  const helpRoll = help.getFlag(FLAG_SCOPE, 'roll')
  const helper = game.actors.get(helpRoll?.actorId ?? '')
  // The help card names the card it was clicked on, which may be an older card of this test.
  const verdict = judgeHelp(card, helpRoll, {
    testId: messageId,
    helpAuthorIsUser: help.author?.id === user.id,
    userIsGM: user.isGM,
    userOwnsHelper: Boolean(helper?.testUserPermission(user, 'OWNER')),
    helperExists: Boolean(helper),
    face: Number(help.rolls?.[0]?.total),
    userId: user.id,
    userOwnsRoller: Boolean(game.actors.get(card?.data?.actorId ?? '')?.testUserPermission(user, 'OWNER'))
  })
  if (verdict.refusal) return verdict
  const helps = [...(card.data.helps ?? []), { actorId: helper.id, userId: user.id, name: helper.name, face: verdict.face, messageId: help.id }]
  const outcome = helpedOutcome({ ...card.data, helps })
  const { flavor, flag } = await rollCard('virtue-test', { ...card.data, helps })
  const source = message.toObject()
  // Dice So Nice throws the dice of any roll message made unless told to skip it (its own flag): the
  // d20 was thrown when the test was rolled, and is not thrown again on every client (Foundry review #8).
  const flags = foundry.utils.mergeObject(source.flags ?? {}, {
    [FLAG_SCOPE]: { card: flag, roll: { success: outcome.success, lowered: outcome.lowered } },
    'dice-so-nice': { skip: true }
  }, { inplace: false })
  // The same author, speaker, roll and visibility; no sound, since nothing new was rolled. The sound
  // is set to none, not left out: core gives a roll message without one the dice sound (review #5).
  // Recorded in no Undo this client has open (`pcUndo`, chat/undo.mjs): the repost is written for whoever
  // helped, often over a query, and is no part of this user's own action (Foundry review #10); the card
  // keeps the test's own record, copied with it.
  const data = foundry.utils.deepClone(source)
  for (const key of ['_id', 'timestamp', '_stats']) delete data[key]
  const posted = await CONFIG.ChatMessage.documentClass.create({ ...data, sound: null, flavor, flags }, { pcUndo: true })
  if (!posted) return { refusal: 'notYours' }
  reposted.set(message.id, posted.id)
  await message.delete()
  return { ok: true, messageId: posted.id }
})

/** The query this client answers for the test cards it may change (relay.mjs). Called once, at init. */
export const registerHeartHelpQuery = () => registerQueries({
  [QUERIES.heartHelp]: ({ messageId, helpId }, { user }) => applyHelp(messageId, helpId, user)
})
