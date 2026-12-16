/* global CONFIG, Hooks, Roll, document, foundry, game, ui */
/**
 * Heart Dice help on a failed Virtue test's card, an attack's too (heart-help.mjs holds the rules; the
 * maintainer's rulings, 2026-12-04, and the user's ask, 2026-12-10). The card gains "Use Heart Die to
 * help!" for every user who may help it: one who owns a Princess other than the roller (a GM, any
 * Princess), while the test still fails and was no natural 20. It is drawn whatever Heart Dice anyone
 * has left; the dice left are counted at the click. A click asks first, of everyone, the GM too: "Check with GM first!",
 * the Princess who spends the die (picked there when there is more than one), Roll it! or Cancel. Then
 * it rolls her d4 as a small card of its own (so the die is seen), spends the die when dice are kept
 * track of, and writes the help onto the test card; an attack the help makes a hit has its damage
 * rolled by the writer. Only the card's author or a GM may change a message, so another user's client asks the
 * author's (or, the author away, the active GM's) over the relay (give/relay.mjs), a GM's too, so one
 * client writes every help on a card; that client trusts only who the server says asked, and reads the
 * face off the help card's own roll. Who writes, and whether this user may ask them, is checked before
 * the die is rolled; a help the writer still refuses gives its die back.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { QUERIES, queryUser, registerQueries } from '../give/relay.mjs'
import { inTurn } from '../turn.mjs'
import { diceUpdate, heartKeys, spendPatch, unspentOf } from './dice-track.mjs'
import { helpableTest, helpedAttack, helpedOutcome, helperCandidates, judgeHelp } from './heart-help.mjs'
import { DIALOG_WIDTH, dialogClasses, dialogLead } from './theme.mjs'
import { diceGlimpse, postRollCard, rollCard } from './roll-cards.mjs'
import { trackDice } from './rolls.mjs'
import { withUndo } from '../chat/undo.mjs'

const L = k => game.i18n.localize(k)
const F = (k, data) => game.i18n.format(k, data)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/** The test card's facts, when the message is a Princess's Virtue test or attack that keeps them (heart-help.mjs helpableTest). */
const testOf = message => helpableTest(message?.getFlag?.(FLAG_SCOPE, 'card'))

/**
 * The Princesses this user may help this test with: each with a Heart Die left while dice are kept
 * track of, unless `anyDice` (the button is drawn for whoever may help, whatever dice are left).
 */
export const candidatesFor = (data, user = game.user, { anyDice = false } = {}) => helperCandidates(
  game.actors.filter(a => a.type === 'character'),
  {
    rollerId: data.actorId,
    helps: data.helps,
    isGM: user.isGM,
    userId: user.id,
    ownsRoller: Boolean(game.actors.get(data.actorId)?.testUserPermission(user, 'OWNER')),
    owns: a => a.testUserPermission(user, 'OWNER'),
    unspent: a => !anyDice && trackDice() ? unspentOf(a.system.heartDice, heartKeys(a)) : null
  }
)

/** The button on a test or attack card that still takes help, for a user with a Princess who may help. */
export const bindHeartHelp = (message, html) => {
  const data = testOf(message)
  const box = html?.querySelector?.('.pc-chat.pc-chat-virtue, .pc-chat.pc-chat-attack')
  if (!data || !box || box.querySelector('[data-pc-heart-help]')) return
  if (!helpedOutcome(data).canHelp || !candidatesFor(data, game.user, { anyDice: true }).length) return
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

/**
 * The help asked first, on every click and of everyone, the GM too (the user's ask, 2026-12-10):
 * "Check with GM first!", the Princess who spends the die (named when she is the one, picked when there
 * are several), then Roll it! or Cancel. The Princess, or null when cancelled or closed: nothing is
 * rolled or spent. Cancel answers false, never null, which DialogV2 would turn into its action's name.
 */
const askHelper = async (candidates, roller) => {
  const options = candidates.map((a, i) => `<option value="${esc(a.id)}"${i === 0 ? ' selected' : ''}>${esc(a.name)}</option>`).join('')
  const who = candidates.length === 1
    ? `<p class="pc-heart-help-who">${esc(F('PUMPKINCOACH.HeartHelp.OneHelper', { name: candidates[0].name }))}</p>`
    : `<div class="form-group"><label>${esc(L('PUMPKINCOACH.HeartHelp.Pick'))}</label><div class="form-fields"><select name="helper" autofocus>${options}</select></div></div>`
  const id = await foundry.applications.api.DialogV2.wait({
    window: { title: L('PUMPKINCOACH.HeartHelp.Button'), icon: 'fa-solid fa-heart' },
    classes: dialogClasses(roller, 'pc-heart-help-dialog'),
    position: { width: DIALOG_WIDTH },
    content: dialogLead(L('PUMPKINCOACH.HeartHelp.CheckGM'), 'fa-solid fa-triangle-exclamation') + who,
    rejectClose: false,
    buttons: [
      { action: 'roll', label: 'PUMPKINCOACH.HeartHelp.RollIt', icon: 'fa-solid fa-heart', default: true, callback: (_event, button) => String(button.form?.elements?.helper?.value ?? candidates[0].id) },
      { action: 'cancel', label: 'PUMPKINCOACH.HeartHelp.Cancel', icon: 'fa-solid fa-xmark', callback: () => false }
    ]
  })
  return typeof id === 'string' ? candidates.find(a => a.id === id) ?? null : null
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
  const helper = await askHelper(candidates, roller)
  if (!helper) return null
  // Read again after the asking window: another help may have put the card up again meanwhile (the
  // old one gone), settled the test, or spent that Princess's die. Said, not silent (Foundry review #12:
  // Roll it! did nothing at all).
  const latest = testOf(game.messages.get(message.id))
  if (!latest || !helpedOutcome(latest).canHelp || !candidatesFor(latest).some(a => a.id === helper.id)) {
    ui.notifications.warn('PUMPKINCOACH.HeartHelp.Changed', { localize: true })
    return null
  }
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

/**
 * The damage of an attack a help has made a hit, rolled by the writer: the weapon's die kept on the card
 * (rolls.mjs weaponAttack), with its thing's roll data while the thing is still there; null when the
 * card keeps no die (an attack from before 2026-12-10) or the die cannot be rolled. A help never makes
 * a critical hit: a natural 1 hits on its own.
 */
const helpDamage = async (message, data) => {
  const formula = String(data?.weaponFormula ?? '')
  if (!formula) return null
  const uuid = message.getFlag(FLAG_SCOPE, 'roll')?.item
  const item = uuid ? foundry.utils.fromUuidSync(uuid) : null
  try {
    return await new Roll(formula, item?.getRollData?.() ?? {}).evaluate()
  } catch (err) {
    console.error('Pumpkin Coach | the damage of a helped attack could not be rolled', err)
    return null
  }
}

/**
 * The damage roll a help has made, thrown by Dice So Nice for those who may see the card (its public
 * API: shown to every such client, the card's whisper and blind kept), since the repost skips its
 * dice. Without Dice So Nice, nothing to throw: the card's sound is the roll's. A dice module's
 * failure never holds the help up.
 */
const throwDamage = async (damage, posted) => {
  if (typeof game.dice3d?.showForRoll !== 'function') return
  try {
    const whisper = posted.whisper?.length ? posted.whisper : null
    await game.dice3d.showForRoll(damage, posted.author ?? game.user, true, whisper, Boolean(posted.blind), posted.id, posted.speaker)
  } catch (err) {
    console.warn('Pumpkin Coach | the damage of a helped attack could not be thrown', err)
  }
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
 * The test cards this user has posted again with a help, by the id of the card each replaced, known in
 * every tab they have open: the write that posts one names the card it replaces (`pcReplaces`, an option
 * of the operation), and the server hands a write's options to every client with who made it. Only this
 * user's own are kept, so none is ever read off a flag another client could set.
 */
const reposted = new Map()
const keepReposted = (message, options, userId) => {
  if (userId === game.user.id && typeof options?.pcReplaces === 'string') reposted.set(options.pcReplaces, message.id)
}

/** A test card, or, once this user has posted it again with a help, its newest card. */
const newestOf = id => {
  let at = id
  while (!game.messages.has(at) && reposted.has(at)) at = reposted.get(at)
  return game.messages.get(at)
}

/**
 * Write a help onto a test card, judged here (the card's author or a GM): `user` is who asked, as
 * the server says. Helps are written one at a time, over every tab the writer has open (turn.mjs), so two
 * helpers at once both land: two tabs each posting the test again left two cards with one die each.
 * The card is not changed in place: it is posted again with the help on it, after the help's own
 * card, and the old one is deleted (the maintainer's ask, 2026-12-04), so the outcome as it now
 * stands is the newest line in the chat. The new card goes up first, so a failure leaves the old.
 * A help asked for a card this user has since posted again is judged on the newest one (Foundry
 * review #9: it was refused with its die spent). So one queue holds every card's helps: a help asked
 * for the old card and one asked for its new card are the same test's. An attack the help makes a
 * hit gets its damage roll here, as its second roll, which is where the card and the GM's Apply read
 * it (roll-cards.mjs attackAsRolled, damage.mjs damageOfCard).
 */
const applyHelp = (messageId, helpId, user) => inTurn('heart-help', async () => {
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
  const attack = card.name === 'attack'
  const damage = attack && outcome.success && !card.data.success ? await helpDamage(message, card.data) : null
  const facts = attack ? helpedAttack(card.data, helps, damage) : { ...card.data, helps }
  const { flavor, flag } = await rollCard(card.name, facts)
  const source = message.toObject()
  // Dice So Nice throws the dice of any roll message made unless told to skip it (its own flag): the
  // d20 was thrown when the test was rolled, and is not thrown again on every client (Foundry review #8).
  // A damage roll a help has just made is new, so it is thrown on its own below, and its sound played.
  const flags = foundry.utils.mergeObject(source.flags ?? {}, {
    [FLAG_SCOPE]: { card: flag, roll: { success: outcome.success, lowered: outcome.lowered, ...(damage ? { damage: damage.total } : {}) } },
    'dice-so-nice': { skip: true }
  }, { inplace: false })
  // The same author, speaker, roll and visibility; no sound, since nothing new was rolled, unless a help
  // made the hit and its damage was rolled (Foundry review #12: that roll was neither thrown nor heard).
  // The sound is set to none, not left out: core gives a roll message without one the dice sound
  // (review #5); with Dice So Nice, its own throw sounds the damage instead.
  // Recorded in no Undo this client has open (`pcUndo`, chat/undo.mjs): the repost is written for whoever
  // helped, often over a query, and is no part of this user's own action (Foundry review #10); the card
  // keeps the test's own record, copied with it.
  const data = foundry.utils.deepClone(source)
  for (const key of ['_id', 'timestamp', '_stats']) delete data[key]
  if (damage) data.rolls = [...(data.rolls ?? []).slice(0, 1), JSON.stringify(damage.toJSON())]
  const sound = damage && !game.dice3d ? CONFIG.sounds.dice : null
  const posted = await CONFIG.ChatMessage.documentClass.create({ ...data, sound, flavor, flags }, { pcUndo: true, pcReplaces: message.id })
  if (!posted) return { refusal: 'notYours' }
  await message.delete()
  if (damage) await throwDamage(damage, posted)
  return { ok: true, messageId: posted.id }
})

/** The query this client answers for the test cards it may change (relay.mjs), and the hook that keeps which card replaced which. Called once, at init. */
export const registerHeartHelp = () => {
  registerQueries({ [QUERIES.heartHelp]: ({ messageId, helpId }, { user }) => applyHelp(messageId, helpId, user) })
  Hooks.on('createChatMessage', keepReposted)
}
