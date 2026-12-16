/* global CONFIG, CSS, Roll, document, game, ui */
/**
 * A test before the damage (the user's ask, 2026-12-08; docs/design.md, Damage and Wounds: Ask for a
 * test first). The core book has no roll to hit: a Princess tests to avoid the harm, GRACE against a
 * blow, and anyone else tests their SAVE; the damage is rolled on a failure. The dashboard's Damage page
 * asks the targets ticked for that test with one card, seen by everyone, a row for each: a Test button
 * for her owner and the GMs (another character's is the GM's, and Roll the SAVEs rolls them all), then
 * the result. The test is the ordinary test card (rolls.mjs), tagged with this card and the row; the
 * active GM's client reads each tagged test as it lands onto its row, so a player never writes the GM's
 * card, and a friend's Heart Die that turns the test is read too, since the help posts the test again,
 * tag and all. The GM's Apply rolls the damage then, as the book orders it: one roll for all, kept for a
 * later Apply, or one for each; a failure takes it all, past her Armor on a natural 20, and a success
 * half, rounded down, or none, as the card asked. Each target is dealt with once, through applyDamage.
 * The active GM's client is the card's one writer: it reads the tests, and runs every GM's Apply.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { serial } from '../serial.mjs'
import { CARDS, inTurn } from '../turn.mjs'
import { applyUndo, judge, nowOf, withOwnUndo } from '../chat/undo.mjs'
import { UNDO_FLAG, conflictsOf, splitRecord } from '../chat/undo-rules.mjs'
import { queryUser, registerQueries } from '../give/relay.mjs'
import { helpedOutcome } from './heart-help.mjs'
import { DEFEND_VIRTUES, ON_SUCCESS, defendHit, defendPending, defendRows, defendState, forgetTest, keptResult } from './damage-rules.mjs'
import { DAMAGE_APPLIED, applyDamage, authorOwns, control, damageOn, gmSpeaker, postDamageRolls, stamp } from './damage.mjs'
import { damageTargetOf, damageTargetsNow, targetNames } from './damage-targets.mjs'
import { postedCard } from './roll-cards.mjs'
import { saveTest, virtueTest } from './rolls.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** The card's name in its flag (roll-cards.mjs), and the tag a test asked for by it carries. */
export const DEFEND_CARD = 'defend'
export const DEFEND_TAG = 'defend'

/**
 * The defend card's facts (its card flag's data), or null for any other message. Only a Game Master's
 * card is one (Foundry review #9): askDefend is the GM's alone, while any player may post a message with
 * any flags and speaker, and a forged card would have had the GM's Apply hit whoever its rows named, by
 * results it wrote itself. The author is `message.author`, which the server sets (docs/design.md, Undo
 * on a card: Who is trusted), and every path reads the card through here: its drawing, Test, Roll the
 * SAVEs, a test read onto it, and Apply. Its `targets` are its rows as they stand, each with its result and
 * its hit (damage-rules.mjs defendRows).
 */
const dataOf = message => {
  const card = message?.getFlag?.(FLAG_SCOPE, 'card')
  return card?.name === DEFEND_CARD && card.data && message.author?.isGM ? { ...card.data, targets: defendRows(card.data) } : null
}

/** Where the card's facts are kept, and each row's result and hit, by the row's number. */
const DATA = `flags.${FLAG_SCOPE}.card.data`
const resultPath = i => `${DATA}.results.${i}`
const hitPath = i => `${DATA}.hits.${i}`

/** Whether a row's target is still here to be tested or hit (damage-targets.mjs damageTargetOf). */
const here = id => Boolean(damageTargetOf(id))

/** A row's own name, as the Damage page's list gives it (a token's copy numbered). */
const nameOf = (names, id, target) => names.get(id) ?? (target.token ? target.actor.token?.name : target.actor.name) ?? ''

/**
 * Ask the targets ticked (`ids`, the Damage page's tick values) for a test before the damage: one card,
 * spoken by the Game Master as the damage card is, and public whatever the chat mode, so each player
 * sees her Test button. The GM's alone; nothing while Damage and Wounds is off. The formula is checked
 * now and rolled at Apply; or `amount`, damage already rolled (a Gift ability's or a spell's [SUM],
 * area-damage.mjs), is kept as the card's roll, so Apply rolls nothing. `names`, each row's name by its
 * id as another GM's list names it (an area Apply run here for them), stands in for this client's list.
 * @returns {Promise<ChatMessage|null>}
 */
export const askDefend = async ({ source = '', formula = '', amount = null, ids = [], names: given = null, virtue = 'grace', onSuccess = 'none', each = false, physical = true, ignoreArmor = false } = {}) => {
  if (!damageOn()) return null
  if (!game.user.isGM) {
    ui.notifications.warn('PUMPKINCOACH.Damage.GmOnly', { localize: true })
    return null
  }
  const fixed = amount != null && Number.isFinite(Number(amount)) ? Math.max(0, Math.round(Number(amount))) : null
  const dice = fixed != null ? String(fixed) : String(formula ?? '').trim()
  if (!dice || (fixed == null && !Roll.validate(dice))) {
    ui.notifications.warn('PUMPKINCOACH.Damage.BadFormula', { localize: true })
    return null
  }
  const names = targetNames(damageTargetsNow())
  const targets = []
  for (const id of new Set(ids)) {
    const target = damageTargetOf(id)
    if (target) targets.push({ id, name: String(given?.[id] ?? '') || nameOf(names, id, target), princess: target.actor.type === 'character' })
  }
  if (!targets.length) {
    ui.notifications.warn('PUMPKINCOACH.Defend.NeedTargets', { localize: true })
    return null
  }
  const data = {
    source: String(source ?? '').trim(),
    formula: dice,
    virtue: DEFEND_VIRTUES.includes(virtue) ? virtue : DEFEND_VIRTUES[0],
    onSuccess: ON_SUCCESS.includes(onSuccess) ? onSuccess : ON_SUCCESS[0],
    // One amount already rolled is one roll for all.
    each: fixed == null && Boolean(each),
    physical: Boolean(physical),
    ignoreArmor: Boolean(ignoreArmor),
    rolled: fixed,
    ...(fixed != null ? { fixed: true } : {}),
    targets,
    results: {},
    hits: {}
  }
  const { html, flag } = await postedCard(DEFEND_CARD, data)
  return CONFIG.ChatMessage.documentClass.create({ author: game.user.id, speaker: gmSpeaker(), content: html, flags: { [FLAG_SCOPE]: { card: flag } } })
}

/** Whether this user may roll a row's test: a Princess's for her owner or a GM, anyone else's for a GM. */
const mayTest = row => {
  if (!row.princess) return game.user.isGM
  return Boolean(damageTargetOf(row.id)?.actor?.isOwner)
}

/** Roll a row's test from the card: hers through the Virtue test's dialog, anyone else's SAVE through its own. */
const testRow = async (message, id) => {
  const data = dataOf(game.messages.get(message.id))
  const row = data?.targets?.find(t => t.id === id)
  if (!row || defendState(row) !== 'waiting' || !damageOn()) return null
  const target = damageTargetOf(id)
  if (!target) return null
  const defend = { card: message.id, target: id }
  if (row.princess && target.actor.type === 'character') return virtueTest(target.actor, data.virtue, { defend })
  if (!row.princess && game.user.isGM) return saveTest(target.actor, { defend })
  return null
}

/** The GM's Roll the SAVEs: every waiting row that is not a Princess's, plainly, with no dialog, as initiative rolls them. */
export const rollSaves = async message => {
  if (!damageOn() || !game.user.isGM) return
  const data = dataOf(game.messages.get(message.id))
  for (const row of data?.targets ?? []) {
    if (row.princess || defendState(row) !== 'waiting') continue
    const target = damageTargetOf(row.id)
    if (target) await saveTest(target.actor, { mode: 'normal', defend: { card: message.id, target: row.id } })
  }
}

/**
 * A tagged test card's facts for its row, or null when it is not that row's test: hers is a test of the
 * card's Virtue by her, from a card its author owns her for (damage.mjs authorOwns: a speaker is the
 * author's word); anyone else's is a SAVE from a GM's card. The outcome as it stands, friends' Heart Dice
 * taken off (heart-help.mjs).
 */
const testFacts = (message, row, data) => {
  const card = message?.getFlag?.(FLAG_SCOPE, 'card')
  const facts = card?.name === 'virtue-test' ? card.data : null
  const target = facts ? damageTargetOf(row.id) : null
  if (!target) return null
  if (row.princess) {
    if (facts.virtue !== data.virtue || facts.actorId !== target.actor.id || !authorOwns(message, target.actor)) return null
  } else if (facts.virtue !== 'save' || !message.author?.isGM) return null
  const helps = Array.isArray(facts.helps) ? facts.helps : []
  const outcome = helpedOutcome({ total: facts.total, value: facts.value, natural: facts.natural, helps })
  return { success: outcome.success, natural: Number(facts.natural) || null, total: outcome.lowered, raw: Number(facts.total) || 0, value: Number(facts.value) || 0, helps: helps.length, testId: message.id }
}

/**
 * Read a tagged test onto its row, in the card's queue (as Apply), when the row is to keep it (keptResult).
 * The write is no part of whatever action this client may be recording (`pcUndo`, chat/undo.mjs: nothing
 * is recorded): it comes from the createChatMessage hook, and inside an unrelated action's recording its
 * Undo would have set the row back (Foundry review #9).
 */
const recordTest = (tag, message) => serial(`defend:${tag.card}`, async () => {
  const live = game.messages.get(tag.card)
  const data = dataOf(live)
  const i = data?.targets?.findIndex(t => t.id === tag.target) ?? -1
  if (i < 0) return null
  const row = data.targets[i]
  const kept = keptResult(row.result, testFacts(message, row, data), { hit: Boolean(row.hit) })
  if (!kept) return null
  return live.update({ [resultPath(i)]: kept }, { pcUndo: true })
})

/**
 * A message made (the `createChatMessage` hook, on every client): a test tagged by a defend card is read
 * onto its row by the active GM's client alone, so one client writes the card.
 */
export const onDefendTest = message => {
  const tag = message?.getFlag?.(FLAG_SCOPE, DEFEND_TAG)
  if (!tag?.card || !tag.target || !game.users.activeGM?.isSelf) return
  recordTest(tag, message).catch(err => console.warn('Pumpkin Coach | a test could not be read onto its defend card', err))
}

/**
 * A message deleted (the `deleteChatMessage` hook, on every client; Foundry review #9): a tagged test that
 * a Game Master took away, by its Undo or by hand, no longer stands, so its row waits again (forgetTest),
 * its Test back and no damage dealt by it. A player deleting her own test is no reroll: her row keeps it.
 * Done by the active GM's client, in the card's queue, after any test still being read: a friend's Heart
 * Die posts the test again before it deletes the old card, and the new one is read onto the row first.
 */
export const onDefendTestGone = (message, userId) => {
  const tag = message?.getFlag?.(FLAG_SCOPE, DEFEND_TAG)
  if (!tag?.card || !tag.target || !game.users.get(userId)?.isGM || !game.users.activeGM?.isSelf) return
  serial(`defend:${tag.card}`, async () => {
    const live = game.messages.get(tag.card)
    const i = forgetTest(dataOf(live)?.targets, tag.target, message.id)
    // Not recorded, as a test read onto the card is not (recordTest).
    return i < 0 ? null : live.update({ [resultPath(i)]: null }, { pcUndo: true })
  }).catch(err => console.warn('Pumpkin Coach | a deleted test could not be taken off its defend card', err))
}

/**
 * Tests made while no GM was here, read onto the card the first time the active GM's client draws it
 * this session, in the log's order: the first of a row is kept, and a later help on it.
 */
const caughtUp = new Set()
const catchUp = message => {
  if (caughtUp.has(message.id)) return
  caughtUp.add(message.id)
  for (const m of game.messages.filter(x => x.getFlag(FLAG_SCOPE, DEFEND_TAG)?.card === message.id)) {
    recordTest(m.getFlag(FLAG_SCOPE, DEFEND_TAG), m).catch(err => console.warn('Pumpkin Coach | a test could not be read onto its defend card', err))
  }
}

/** The query a GM's client sends the active GM's with its Apply (registerDefendQuery). */
const DEFEND_APPLY = 'pumpkin-coach.defendApply'

/** The cards whose Apply is under way on this client: a second click meanwhile does nothing. */
const applying = new Set()

/**
 * The GM's Apply on a defend card: every row tested and not yet dealt with. One client runs every
 * Apply, the active GM's, which also reads each test onto the card (recordTest), so an Apply and a test
 * landing, or two GMs' Applies, take turns in the card's one queue there, each reading the card as the
 * one before left it (Foundry review #9: each GM's client had its own queue, so a test landing during
 * another GM's Apply was written over, and two GMs pressing together hit everyone twice). Another GM's
 * press asks that client over the relay (give/relay.mjs), as a Heart Die's help asks its writer, and
 * the notice is shown to the GM who pressed.
 * @returns {Promise<object[]>} what landed, one for each hit
 */
export const applyDefend = async message => {
  if (!damageOn()) return []
  if (!game.user.isGM) {
    ui.notifications.warn('PUMPKINCOACH.Damage.GmOnly', { localize: true })
    return []
  }
  if (applying.has(message.id)) return []
  applying.add(message.id)
  try {
    const writer = game.users.activeGM
    let answer
    if (!writer || writer.isSelf) answer = await applyHere(message.id)
    else {
      try {
        // An Apply over many rows rolls and writes for each, so it is given longer than a help is.
        answer = await queryUser(writer, DEFEND_APPLY, { messageId: message.id }, { timeout: 30000 })
      } catch (err) {
        // No answer is not a refusal: the Apply may still be running there, so look before pressing again.
        console.error('Pumpkin Coach | the active Game Master did not answer the Apply', err)
        ui.notifications.warn('PUMPKINCOACH.Defend.NoAnswer', { format: { gm: writer.name } })
        return []
      }
    }
    if (answer?.none) ui.notifications.info('PUMPKINCOACH.Defend.NoneTested', { localize: true })
    if (answer?.bad) ui.notifications.warn('PUMPKINCOACH.Damage.BadFormula', { localize: true })
    return Array.isArray(answer?.applied) ? answer.applied : []
  } finally {
    applying.delete(message.id)
  }
}

/** The query the active GM's client answers for another GM's Apply. Called once, at init. */
export const registerDefendQuery = () => registerQueries({
  [DEFEND_APPLY]: ({ messageId }, { user }) => user?.isGM && damageOn() ? applyHere(String(messageId ?? '')) : { applied: [] }
})

/** The damage card of a defend card's kept roll (its `diceCard`), while it is still one. */
const keptDice = id => {
  const message = id ? game.messages.get(String(id)) : null
  return message?.getFlag(FLAG_SCOPE, 'card')?.name === 'damage' ? message : null
}

/**
 * An Apply, run here, in the turn every Apply takes over this Game Master's tabs (turn.mjs) and the card's
 * queue, which its tests share. The damage is rolled now, once and kept for a later Apply, or
 * once for each row a hit reaches (its dice on one damage card, stamped with who took what, so it has no
 * Apply of its own); then each row's hit, as defendHit says, through applyDamage (Armor, the Wounded
 * prompt, Trauma, her card). One Undo for it all, the card's rows with it, of its own: never joined to
 * whatever else the active GM's client is doing when another GM's Apply is run for them (chat/undo.mjs
 * withOwnUndo; Foundry review #10). Its record goes on the first card it posts, as any GM's Apply's does.
 * The kept roll's card is named on the defend card (`diceCard`), and a later Apply's hits join its stamp
 * (Foundry review #10: only the Apply that rolled stamped it). Each row's hit is written under a path of its
 * own, with the actor it landed on, the cards it posted and the dice card, so it can be taken back alone
 * (takeBackHit). The hits and the stamp are written however
 * they went, so one that fails part way leaves those before it dealt with. Waiting rows wait for a
 * later Apply; a waiting row whose target is gone (a token cleared from the map) is marked gone, since no
 * test can reach it, so the card can be done (Foundry review #9). Plain data back, for the relay: what
 * landed (`applied`), or `none` (nobody to deal with) or `bad` (a formula Foundry cannot roll).
 * @returns {Promise<{applied?: object[], none?: true, bad?: true}>}
 */
const applyHere = messageId => inTurn(CARDS, () => serial(`defend:${messageId}`, () => withOwnUndo(async rec => {
  const live = game.messages.get(messageId)
  const data = dataOf(live)
  if (!data) return { applied: [] }
  const { now, dice, gone } = defendPending(data.targets, data.onSuccess, here)
  if (!now.length && !gone.length) return { none: true }
  // A card posted before each row had a place for its hit is given one first, in no record, so the Undo
  // of this Apply names each hit's own path, as a new card's does.
  if (!live.getFlag(FLAG_SCOPE, 'card')?.data?.hits) {
    await live.update({ [`${DATA}.hits`]: Object.fromEntries(data.targets.map((t, i) => [i, t.hit])) }, { pcUndo: true })
  }
  let shared = data.rolled ?? null
  // Checked before it is rolled, as askDefend checked it: the card's words are read, never trusted to roll.
  if (dice.length && (data.each || shared == null) && !Roll.validate(String(data.formula ?? ''))) return { bad: true }
  const own = new Map()
  const rolls = []
  const each = []
  if (dice.length && data.each) {
    for (const row of dice) {
      const roll = await new Roll(data.formula).evaluate()
      own.set(row.id, roll.total)
      rolls.push(roll)
      each.push({ id: row.id, name: row.name, total: roll.total })
    }
  } else if (dice.length && shared == null) {
    const roll = await new Roll(data.formula).evaluate()
    shared = roll.total
    rolls.push(roll)
  }
  // The dice first, so they are seen before what they did; stamped at once, so no Apply shows on them.
  const posted = rolls.length ? await postDamageRolls(rolls, { source: data.source, each, flags: { [DAMAGE_APPLIED]: { applied: [] } } }) : null
  // One roll for all: this Apply's card, or the one a first Apply posted with the roll it kept.
  const diceCard = posted ?? (data.each ? null : keptDice(data.diceCard))
  const names = targetNames(damageTargetsNow())
  const applied = []
  const lost = new Set(gone.map(t => t.id))
  const hits = {}
  try {
    for (const [i, row] of data.targets.entries()) {
      if (row.hit) continue
      if (!row.result) {
        if (lost.has(row.id)) hits[hitPath(i)] = { gone: true, taken: 0 }
        continue
      }
      const plan = defendHit(row.result, { amount: data.each ? own.get(row.id) ?? 0 : shared ?? 0, onSuccess: data.onSuccess })
      if (plan.avoided) {
        hits[hitPath(i)] = { avoided: true, taken: 0 }
        continue
      }
      const target = damageTargetOf(row.id)
      if (!target) {
        hits[hitPath(i)] = { gone: true, taken: 0 }
        continue
      }
      // A token's as its row has it: a copy's number, whichever scene this client views (Foundry review #13:
      // away from its scene the list has no such token, and the number was lost).
      const name = (target.token ? row.name : '') || nameOf(names, row.id, target)
      const before = new Set(rec.messages)
      const landed = await applyDamage(target.actor, { amount: plan.amount, physical: data.physical, ignoreArmor: data.ignoreArmor || plan.ignoreArmor, source: data.source, name })
      const taken = landed?.taken ?? 0
      hits[hitPath(i)] = { taken, dealt: plan.amount, half: plan.half, uuid: target.actor.uuid, cards: rec.messages.filter(id => !before.has(id)), dice: diceCard?.id ?? null }
      applied.push({ id: row.id, taken, ...(target.token ? { name } : {}) })
    }
  } finally {
    if (diceCard && applied.length && game.messages.has(diceCard.id)) {
      const before = posted ? [] : (diceCard.getFlag(FLAG_SCOPE, DAMAGE_APPLIED)?.applied ?? [])
      await diceCard.setFlag(FLAG_SCOPE, DAMAGE_APPLIED, { applied: [...before, ...applied] })
    }
    if (game.messages.has(messageId)) {
      await live.update({
        ...hits,
        [`${DATA}.rolled`]: shared,
        ...(posted && !data.each ? { [`${DATA}.diceCard`]: posted.id } : {})
      })
    }
  }
  return { applied }
})))

/**
 * The defend card's row a test card stands on and was dealt with by, `{ card, i, row, rows, old }`, or null.
 * A friend's Heart Die given after the Apply posts the test again, and the row, dealt with, keeps the id of
 * the card before (`old`): that card gone, the one with the help on it is the test.
 */
const dealtRow = test => {
  const tag = test?.getFlag?.(FLAG_SCOPE, DEFEND_TAG)
  const card = tag?.card ? game.messages.get(tag.card) : null
  const rows = dataOf(card)?.targets ?? []
  const i = rows.findIndex(t => t.id === tag?.target)
  const row = rows[i]
  if (!row?.hit || !row.result) return null
  const old = row.result.testId !== test.id
  if (old && (game.messages.has(row.result.testId) || !test.getFlag(FLAG_SCOPE, 'card')?.data?.helps?.length)) return null
  return { card, i, row, rows, old }
}

/** Whether a hit did anything to anyone: not one avoided, nor one whose target was gone. */
const landedHit = hit => Boolean(hit && !hit.avoided && !hit.gone)

/** Whether a test card's hit has landed on its defend card, so spending Pluck on the test puts it back. */
export const testDealt = test => landedHit(dealtRow(test)?.row.hit)

/**
 * A test's hit taken back off its defend card, for Pluck spent on the test (chat/pluck-undo.mjs; Foundry review
 * #13: the Pluck went and the damage stayed). In the card's queue, on the active GM's client: what the hit did
 * to its target is put back as the GM's Undo would, out of the Apply's own record, judged whole as ever. An
 * Apply that hit nobody else is undone whole, its dice with it, so the damage is rolled again; with others hit
 * too, only this hit goes, theirs stays on the dice card and in the Apply's Undo, and the roll kept for all
 * stands. The row's test goes with the test card itself (onDefendTestGone), so it waits again.
 * @returns {Promise<number|'applied'|null>}  how many values were left because they changed since; 'applied'
 *   when nothing was touched because the Apply's record is gone (its card deleted, or an old card's one value
 *   for every row); null when part of it failed
 */
export const takeBackHit = test => {
  const id = test?.getFlag?.(FLAG_SCOPE, DEFEND_TAG)?.card
  if (!id) return Promise.resolve(0)
  return serial(`defend:${id}`, async () => {
    const at = dealtRow(test)
    if (!at) return 0
    const { card, i, row, rows, old } = at
    const path = hitPath(i)
    // The row waits again when the test card goes (onDefendTestGone); one that names an older card, now.
    const waits = old ? { [resultPath(i)]: null } : {}
    if (!landedHit(row.hit)) {
      await card.update({ [path]: null, ...waits }, { pcUndo: true })
      return 0
    }
    const holder = game.messages.find(m => m.author?.isGM && (m.getFlag(FLAG_SCOPE, UNDO_FLAG)?.ops ?? [])
      .some(op => op?.type === 'update' && op.uuid === card.uuid && (op.changes ?? []).some(c => c?.path === path)))
    const record = holder?.getFlag(FLAG_SCOPE, UNDO_FLAG)
    const verdict = record && row.hit.uuid ? judge(holder, record, { quiet: true }) : null
    if (!verdict) return 'applied'
    const back = async (part, message) => {
      const skip = new Set(conflictsOf(part, nowOf).map(c => c.key))
      return await applyUndo(part, skip, message, verdict.kinds) ? null : skip.size
    }
    if (old) await card.update(waits, { pcUndo: true })
    if (rows.filter(t => landedHit(t.hit)).length === 1) return back(record, holder)
    const { mine, rest } = splitRecord(record, { uuid: row.hit.uuid, card: { uuid: card.uuid, path }, messages: row.hit.cards ?? [] })
    // The record's own card waits: when it is this hit's, the others' record moves to a card of theirs first.
    const left = await back({ ...mine, messages: mine.messages.filter(m => m !== holder.id) }, null)
    if (left === null) return null
    const goes = mine.messages.includes(holder.id)
    const heir = goes ? game.messages.get(rest.messages.find(m => game.messages.has(m)) ?? '') : holder
    if (heir) await heir.update({ [`flags.${FLAG_SCOPE}.${UNDO_FLAG}`]: rest }, { pcUndo: true })
    if (goes) await holder.delete({ pcUndo: true })
    const dice = game.messages.get(row.hit.dice ?? '')
    const applied = dice?.getFlag(FLAG_SCOPE, DAMAGE_APPLIED)?.applied
    if (Array.isArray(applied)) await dice.update({ [`flags.${FLAG_SCOPE}.${DAMAGE_APPLIED}.applied`]: applied.filter(a => a?.id !== row.id) }, { pcUndo: true })
    return left
  })
}

/**
 * A defend card, drawn (the `renderChatMessageHTML` hook, after roll-cards.mjs draws it again from its
 * facts): each waiting row's Test for whoever may roll it, and for the GMs Roll the SAVEs and Apply
 * damage while they have work; once every row is dealt with, a line says so. Nothing while Damage and
 * Wounds is off.
 */
export const bindDefendCard = (message, html) => {
  if (!damageOn()) return
  const data = dataOf(message)
  const box = html?.querySelector?.('.pc-chat.pc-chat-defend')
  if (!data || !box || box.querySelector('.pc-card-control, .pc-card-applied')) return
  const virtue = L(`PUMPKINCOACH.Sheet.Virtue.${data.virtue}`)
  for (const row of data.targets ?? []) {
    if (defendState(row) !== 'waiting' || !mayTest(row)) continue
    const li = box.querySelector(`.pc-defend-row[data-target="${CSS.escape(row.id)}"]`)
    if (!li) continue
    const button = control('pc-defend-test', 'fa-solid fa-dice-d20', row.princess ? F('PUMPKINCOACH.Defend.Test', { virtue }) : L('PUMPKINCOACH.Defend.TestSave'))
    button.addEventListener('click', () => {
      button.disabled = true
      testRow(message, row.id).catch(err => console.error('Pumpkin Coach | the test failed', err)).finally(() => { button.disabled = false })
    })
    li.append(button)
  }
  if ((data.targets ?? []).every(t => t.hit)) {
    box.append(stamp(L('PUMPKINCOACH.Defend.AllDone')))
    return
  }
  if (!game.user.isGM) return
  if (game.users.activeGM?.isSelf) catchUp(message)
  const foot = document.createElement('div')
  foot.className = 'pc-defend-foot'
  // Roll the SAVEs while someone waiting is here to roll one; Apply too while a waiting row's target is
  // gone, so the Apply marks it and the card can be done (Foundry review #9).
  if ((data.targets ?? []).some(t => !t.princess && defendState(t) === 'waiting' && here(t.id))) {
    const saves = control('pc-defend-saves', 'fa-solid fa-dice-d20', L('PUMPKINCOACH.Defend.RollSaves'))
    saves.addEventListener('click', () => {
      saves.disabled = true
      rollSaves(message).catch(err => console.error('Pumpkin Coach | the SAVEs failed', err)).finally(() => { saves.disabled = false })
    })
    foot.append(saves)
  }
  const pending = defendPending(data.targets, data.onSuccess, here)
  if (pending.now.length || pending.gone.length) {
    const apply = control('pc-defend-apply', 'fa-solid fa-burst', L('PUMPKINCOACH.Defend.Apply'))
    apply.dataset.tooltipText = L('PUMPKINCOACH.Defend.ApplyTip')
    apply.addEventListener('click', () => {
      apply.disabled = true
      applyDefend(message).catch(err => console.error('Pumpkin Coach | the damage could not be applied', err)).finally(() => { apply.disabled = false })
    })
    foot.append(apply)
  }
  if (foot.children.length) box.append(foot)
}
