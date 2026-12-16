/* global CONFIG, Roll, document, foundry, game, ui */
/**
 * Damage, Wounds, healing and first aid at work (damage-rules.mjs holds the rules; docs/design.md,
 * Damage and Wounds). Air Bladder's damage, ported: a damage roll's card carries an Apply control
 * for the Game Master alone, who picks who takes it (damage-targets.mjs: the Princesses, and other
 * characters as their tokens on the scene viewed); each takes it once, Armor off it, and a card of
 * their own tells what landed. A Princess who falls to 0 Heart Points, however it happens, has her
 * owner and the GM asked to roll on the GM's Wounded table (a card and her sheet); what its row marks
 * (an Ailment, a Trauma) is marked and the wound listed on her sheet; another character at 0 is down.
 * The dashboard's Damage page rolls a formula and applies it the same way.
 *
 * The system's own, where Air Bladder has nothing: a thing with uses and a die (a potion) heals
 * the Princess who rolled it from its card, and a Princess at 0 is given first aid from her sheet.
 */
import { FLAG_SCOPE, SETTINGS, SYSTEM_ID } from '../constants.mjs'
import { rollOnTable, worldServices } from '../rulebook/world-rows.mjs'
import { BOOK_TABLES } from '../rulebook/catalogue.mjs'
import { serial } from '../serial.mjs'
import { CARDS, inTurn } from '../turn.mjs'
import { AILMENTS, TRAUMA } from '../system-fields.mjs'
import { D20, d20Outcome, modeButtons } from './attack.mjs'
import { AILMENT_OF, WOUNDED_TABLE, afterDamage, ailmentFor, canFirstAid, cardDamage, damageTaken, nextTrauma, woundEffects, woundList, woundToRemove } from './damage-rules.mjs'
import { healed } from './dice-track.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { hpQueue } from './number-steps.mjs'
import { postCardMessage, postRollCard, rollCard, whisperCard } from './roll-cards.mjs'
import { DIALOG_WIDTH, dialogClasses, dialogLead } from './theme.mjs'
import { withOwnUndo, withUndo } from '../chat/undo.mjs'
import { queryUser, registerQueries } from '../give/relay.mjs'
import { WEARY_FLAG } from '../encumbrance.mjs'
import { bindDamageList, damageListHtml, damageTargetOf, damageTargetsNow, targetNames, unlightDamageList, worldTargetName } from './damage-targets.mjs'
import { redrawDrawn } from '../chat/redraw.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/** What each row of the Wounded table (damage-rules.mjs WOUNDED_TABLE) marks on her and what ends it, by the catalogue. */
export const WOUND_EFFECTS = BOOK_TABLES.find(s => s.name === WOUNDED_TABLE)?.effects ?? {}

/** The message flags: who a damage card was applied to, and that a healing card was used. */
export const DAMAGE_APPLIED = 'damageApplied'
export const HEAL_APPLIED = 'healApplied'

/** The feature's one switch (docs/design.md: one setting per feature). */
export const damageOn = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.damage))

/**
 * The warning glyph of every Ailment's line in a roll's dialog (the user's pick of a live trial,
 * 2026-12-06: one fantasy warning for them all, Font Awesome's, shipped with Foundry).
 */
const AILING_ICON = 'fa-solid fa-shield-exclamation'

/**
 * A warning line in a dialog: the glyph, then the words, escaped, on the glowing strip both warnings
 * share (`pc-ailing`, styles/princess-sheet.css; upright, never a hint's italics).
 */
const warningLine = (icon, text) => `<p class="pc-ailing"><i class="${icon}" aria-hidden="true"></i><span>${esc(text)}</span></p>`

/**
 * The Ailments that weigh on the Virtues given, hers: `keys` the Virtues so weighed on, `html` a line
 * for a roll's dialog saying why disadvantage is its default (the maintainer's ruling, 2026-12-05:
 * the default, never forced, and the reason told): the Ailment, and for a Weary her load ticked, what
 * she carries against her RESOLVE (encumbrance-hooks.mjs). Nothing while the feature is off.
 */
export const ailmentHint = (actor, virtues) => {
  if (!damageOn()) return { keys: [], html: '' }
  const keys = virtues.filter(v => ailmentFor(AILMENT_OF, actor.system.ailments, v))
  const load = actor.system.load
  const lines = keys.map(v => {
    const words = { ailment: L(`PUMPKINCOACH.Sheet.Ailment.${AILMENT_OF[v]}`), virtue: L(`PUMPKINCOACH.Sheet.Virtue.${v}`) }
    const fromLoad = AILMENT_OF[v] === 'weary' && actor.getFlag?.(FLAG_SCOPE, WEARY_FLAG) && load?.over
    const text = fromLoad ? F('PUMPKINCOACH.Sheet.Roll.AilingLoad', { ...words, load: load.load, limit: load.limit }) : F('PUMPKINCOACH.Sheet.Roll.Ailing', words)
    return warningLine(AILING_ICON, text)
  })
  return { keys, html: lines.join('') }
}

/**
 * A line for the Gift Dice and casting dialogs while she has a Trauma marked: a reminder, never a
 * refusal, under its own broken heart on the Ailments' warning strip.
 */
export const traumaHint = actor => damageOn() && TRAUMA.some(k => actor.system.trauma?.[k])
  ? warningLine('fa-solid fa-heart-crack', L('PUMPKINCOACH.Sheet.Roll.TraumaHint'))
  : ''

/** The Princesses, by name. */
const princesses = () => game.actors.filter(a => a.type === 'character').sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))

/* -------------------------------------------- */
/*  Wounded                                      */
/* -------------------------------------------- */

/** The message flag that names the Princess a Wounded prompt is for. */
export const WOUND_PROMPT = 'woundPrompt'

/**
 * Whether a Wounded roll is owed for her: she fell to 0 (data/models.mjs marks it in the
 * fall's own write) and nobody has rolled it yet.
 */
export const woundOwed = actor => Boolean(actor?.getFlag?.(FLAG_SCOPE, 'wound')?.pending)

/**
 * The prompt at her fall to 0 (the user's ruling, 2026-12-07: her owner and the GM are asked to roll):
 * a card whispered to the GMs and her owners, its Roll button theirs (bindWoundPrompt); her sheet has
 * the same button while the roll is owed. Posted once: by the tab that wrote the fall (main.mjs,
 * updateActor), or by applyDamage inside its own Undo. It names her by uuid (Foundry review #8): an
 * unlinked token's own actor is the one that fell, its flag on the token's delta, and by id the card
 * read the sidebar actor instead.
 */
export const promptWounded = actor => whisperCard(actor, 'wound-prompt', { name: actor.name }, { [WOUND_PROMPT]: actor.uuid })
  .catch(err => console.warn('Pumpkin Coach | the Wounded prompt could not be posted', err))

/** The Princess a prompt names: by uuid, or by id on a card from before (Foundry review #8); null for anything else. */
const promptActor = ref => {
  if (typeof ref !== 'string' || !ref) return null
  const actor = ref.includes('.') ? foundry.utils.fromUuidSync(ref, { strict: false }) : game.actors.get(ref)
  return actor?.documentName === 'Actor' && !actor.pack ? actor : null
}

/** Whether a prompt names her: by her uuid, or by her id on a card from before. */
const promptFor = (message, actor) => {
  const ref = message.getFlag?.(FLAG_SCOPE, WOUND_PROMPT)
  return Boolean(ref) && (ref === actor.uuid || ref === actor.id)
}

/**
 * Roll on the GM's Wounded table for a Princess who fell to 0, once (the user's ruling, 2026-12-07):
 * only her owner or a GM may, and only while the roll is owed. The first press wins; a later one, on
 * another card or another client, is told it was rolled (looked at again after the dice, as a level-up
 * step is). One write: what the row marks (damage-rules.mjs woundEffects: an Ailment, a Trauma), the
 * row on her list of wounds (`system.wounds`, a reminder: what a wound changes later is changed by
 * hand), and the roll no longer owed; then the row's words on a card. With the table not built, the
 * card says to roll in the book, and the roll is no longer owed; its card's facts are still given back,
 * so a follow-up that asked for it is done (Foundry review #8: given nothing, its button stayed and
 * each press posted another card). `owed: false`, a roll asked for by something else (a Magic Mishap's
 * follow-up, mishap-card.mjs, which keeps its own once-only and reads the switch itself): rolled
 * whether or not a fall's roll is owed, which it leaves as it is. A fall's roll is not made while
 * Damage and Wounds is off: the write happens here, so the switch is read here (Foundry review #8).
 */
export const rollWounded = async (actor, { owed = true } = {}) => {
  if (owed && !damageOn()) return null
  if (!actor?.isOwner) {
    ui.notifications.warn('PUMPKINCOACH.Wounded.NotYours', { format: { name: actor?.name ?? '' } })
    return null
  }
  const rolled = owed ? { [`flags.${FLAG_SCOPE}.wound.pending`]: false } : {}
  const notOwed = () => {
    ui.notifications.info('PUMPKINCOACH.Wounded.NotOwed', { format: { name: actor.name } })
    return null
  }
  return woundsQueue(actor, () => withUndo(async () => {
    if (owed && !woundOwed(actor)) return notOwed()
    if (!worldServices().rows(WOUNDED_TABLE)) {
      if (owed) await actor.update(rolled, { pcSilent: true })
      const unbuilt = { name: actor.name, unbuilt: true }
      await postCardMessage(actor, 'wounded', unbuilt)
      return unbuilt
    }
    // Silent on an unreadable formula: the notice is worded for the GM, and this may be a player's roll.
    const got = await rollOnTable(WOUNDED_TABLE, { warn: false })
    if (!got) return null
    if (owed && !woundOwed(actor)) return notOwed()
    const { roll, hit, row } = got
    const effects = woundEffects(WOUND_EFFECTS, row)
    const ailments = effects.ailments.filter(k => AILMENTS.includes(k) && !actor.system.ailments?.[k])
    const traumaKey = effects.trauma ? nextTrauma(actor.system.trauma, TRAUMA) : null
    await actor.update({
      ...Object.fromEntries(ailments.map(k => [`system.ailments.${k}`, true])),
      ...(traumaKey ? { [`system.trauma.${traumaKey}`]: true } : {}),
      ...(Number.isInteger(row) ? { 'system.wounds': [...(actor._source.system.wounds ?? []), row] } : {}),
      ...rolled
    }, { pcSilent: true })
    const data = { name: actor.name, total: roll.total, row: Number.isInteger(row) ? row : null, wound: hit?.name ?? '', text: hit?.description ?? '', ailments, trauma: Boolean(traumaKey) }
    await postRollCard(actor, roll, 'wounded', data, { roll: { kind: 'wounded' } })
    return data
  }))
}

/**
 * Run `job` in her wounds queue: the Wounded roll, a cross, and the wounds part of a Rest or Picnic
 * each read her list inside it and write it there, so none loses another's write (Foundry review #8).
 */
export const woundsQueue = (actor, job) => serial(`wounds:${actor.uuid}`, job)

/**
 * Take one wound off her list, when her owner or a GM says it is over: a reminder taken away, nothing
 * else changed (the user's ruling, 2026-12-07: a wound's changes are made by hand). `index` is its
 * place and `row` its row when the cross was drawn; in her wounds queue the list is read again and
 * only that wound is taken (damage-rules.mjs woundToRemove), so a double click or two crosses pressed
 * fast take no other (Foundry review #8). The change log does not follow the list (changelog/audit.mjs
 * TRACKED): a reminder is not one of her numbers or ticks.
 */
export const removeWound = async (actor, index, row) => {
  if (!actor?.isOwner) return null
  return woundsQueue(actor, () => {
    const list = [...(actor._source.system.wounds ?? [])]
    const i = woundToRemove(list, index, row)
    if (i < 0) return null
    list.splice(i, 1)
    return actor.update({ 'system.wounds': list })
  })
}

/** Her wounds as her sheet lists them (damage-rules.mjs woundList), named by the GM's Wounded table. */
export const woundsView = actor => woundList(worldServices().rows(WOUNDED_TABLE) ?? [], actor._source.system.wounds, n => F('PUMPKINCOACH.Wounded.Unnamed', { row: n }))

/**
 * The rows given, each with the GM's Wounded table's name for it, or '' when the table lacks it: a
 * card's facts keep the GM's words and the row, never the system's in the poster's language, so
 * each reader names a missing row in their own (roll-cards.mjs; Foundry review #8).
 */
export const woundNames = rows => woundList(worldServices().rows(WOUNDED_TABLE) ?? [], rows, () => '').map(({ row, name }) => ({ row, name }))

/**
 * A Wounded prompt's card, drawn (the `renderChatMessageHTML` hook): while the roll is owed, a Roll
 * button for her owner or a GM; once rolled, a line saying so. main.mjs draws the prompts again when
 * the roll is made, so no stale button stays. Nothing while Damage and Wounds is off, as the damage
 * cards (Foundry review #8: its Roll still marked a wound); the switch draws the cards again.
 */
export const bindWoundPrompt = (message, html) => {
  if (!damageOn()) return
  const ref = message.getFlag?.(FLAG_SCOPE, WOUND_PROMPT)
  if (!ref) return
  const box = html?.querySelector?.('.pc-chat')
  const actor = promptActor(ref)
  if (!box || !actor || box.querySelector('.pc-card-control, .pc-card-applied')) return
  if (!woundOwed(actor)) {
    box.append(stamp(L('PUMPKINCOACH.Wounded.PromptDone')))
    return
  }
  if (!actor.isOwner) return
  const button = control('pc-wound-roll', 'fa-solid fa-bandage', L('PUMPKINCOACH.Wounded.Roll'))
  button.addEventListener('click', async () => {
    button.disabled = true
    try {
      await rollWounded(actor)
    } finally {
      button.disabled = false
    }
  })
  box.append(button)
}

/** Draw her Wounded prompts the log shows again, once the roll owed changed (main.mjs, updateActor; chat/redraw.mjs). */
export const redrawWoundPrompts = actor => redrawDrawn(message => promptFor(message, actor))

/* -------------------------------------------- */
/*  Damage                                       */
/* -------------------------------------------- */

/**
 * The card data of what a hit or a healing is from: the words given (the GM's own), and the key of the
 * system's words when it is from something the system names (`sourceKey`: 'mishap'), worded by each
 * reader (roll-cards.mjs fromWords), never stored as words.
 */
const fromData = (source, sourceKey) => ({ source: String(source ?? ''), ...(sourceKey ? { sourceKey: String(sourceKey) } : {}) })

/**
 * One Princess takes a hit: her Armor off it (a physical hit that does not ignore it), her Heart
 * Points written, a Trauma marked when the hit was double her maximum or more, and her own card.
 * Fallen to 0 without that Trauma, her owner and the GM are asked for the Wounded roll, as at
 * any fall to 0 (the user's ruling, 2026-12-07: it was rolled at once here, and nowhere else); the
 * prompt is posted here, inside the hit's Undo, so an Undo takes it away with the fall.
 *
 * Another character (an `npc`, a token's own actor when unlinked) takes it the same way down to 0,
 * Armor and all, but the Wounded table and Trauma are a Princess's: at 0 their card says they are
 * down (docs/design.md, Damage and Wounds). `name` is who the card names, a token's numbered row.
 * @returns {Promise<{taken: number, hp: number, wounded: boolean, trauma: boolean, down: boolean}|null>}
 */
export const applyDamage = async (actor, { amount, physical = true, ignoreArmor = false, source = '', sourceKey = '', name = '' } = {}) => {
  if (!actor?.isOwner) return null
  const princess = actor.type === 'character'
  // One Undo for the hit and the Wounded prompt it brings (chat/undo.mjs: an action inside another joins it).
  return withUndo(async () => {
    const landed = await hpQueue(actor, async () => {
      const hp = Number(actor.system.hp?.value) || 0
      const max = Number(actor.system.hp?.max) || 0
      const hit = damageTaken({ amount, armor: Number(actor.system.armor?.value) || 0, physical, ignoreArmor })
      const after = afterDamage({ hp, max, taken: hit.taken })
      const wounded = princess && after.wounded
      const trauma = princess && after.trauma
      const down = !princess && after.hp === 0
      const traumaKey = trauma ? nextTrauma(actor.system.trauma, TRAUMA) : null
      const update = { ...(after.hp !== hp ? { 'system.hp.value': after.hp } : {}), ...(traumaKey ? { [`system.trauma.${traumaKey}`]: true } : {}) }
      // The fall's mark is the model's (data/models.mjs): none in place of a Trauma, and the prompt posted below.
      if (Object.keys(update).length) await actor.update(update, { pcSilent: true, ...(trauma ? { pcNoWound: true } : { pcWoundQuiet: true }) })
      await postCardMessage(actor, 'damage-taken', {
        name: String(name || actor.token?.name || actor.name), ...fromData(source, sourceKey), raw: hit.raw, armor: hit.armor, taken: hit.taken, ignoreArmor: Boolean(ignoreArmor && physical), hp: after.hp, max, wounded, trauma, ...(princess ? {} : { other: true, down })
      })
      return { taken: hit.taken, hp: after.hp, wounded, trauma, down }
    })
    if (landed?.wounded && !landed.trauma && woundOwed(actor)) await promptWounded(actor)
    return landed
  })
}

/**
 * The damage a card may be applied for (damage-rules.mjs cardDamage): its roll's total, an attack's
 * damage roll on a hit, read off the message's rolls and flags, never its HTML.
 */
const damageOfCard = message => cardDamage({
  name: message?.getFlag?.(FLAG_SCOPE, 'card')?.name,
  princess: game.actors.get(message?.speaker?.actor)?.type === 'character',
  hit: Boolean(message?.getFlag?.(FLAG_SCOPE, 'roll')?.success),
  totals: (message?.rolls ?? []).map(r => r?.total ?? null)
})

/**
 * Asks who takes the hit, and how: nobody ticked to start. The list is the Damage page's (damage-
 * targets.mjs): the Princesses and the viewed scene's other characters, in folds by Actors folder.
 * { ids, physical, ignoreArmor }, or null; an id is a tick's value (damageTargetOf).
 */
const askDamageTargets = async ({ amount, from } = {}) => {
  const now = damageTargetsNow()
  if (!now.groups.length) {
    ui.notifications.warn('PUMPKINCOACH.Damage.NoTargets', { localize: true })
    return null
  }
  let list = null
  const answer = await foundry.applications.api.DialogV2.input({
    window: { title: F('PUMPKINCOACH.Damage.PickTitle', { amount }) },
    ...dialogBesideOf(from),
    classes: dialogClasses(null, 'pc-damage-dialog'),
    content: `${dialogLead(L('PUMPKINCOACH.Damage.PickAsk'), 'fa-solid fa-burst')}<div class="pc-damage-targets">${damageListHtml(now)}</div>${howFields()}`,
    render: (_event, dialog) => {
      list = dialog.element.querySelector('.pc-damage-targets')
      bindDamageList(list)
    },
    rejectClose: false,
    ok: { label: 'PUMPKINCOACH.Damage.Apply', icon: 'fa-solid fa-burst' }
  }).finally(() => unlightDamageList(list))
  if (!answer) return null
  // A row in two folds (In combat and its folder's) sends its value twice: it is one target.
  const ids = [...new Set([answer.target].flat().filter(Boolean))]
  return ids.length ? { ids, physical: Boolean(answer.physical), ignoreArmor: Boolean(answer.ignoreArmor) } : null
}

/**
 * The rolls of a damage card made with One roll for each, each `{ id, name, total }`, or null for any other
 * card. A Game Master's alone, as a defend card is: the totals are what its Apply deals.
 */
const eachOf = message => {
  const card = message?.getFlag?.(FLAG_SCOPE, 'card')
  const each = card?.name === 'damage' && message.author?.isGM ? card.data?.each : null
  return Array.isArray(each) && each.length ? each : null
}

/**
 * The targets a card names that are still here, each a tick's value (damageTargetOf), or []: an attack
 * card's (a Princess's attack: the Attack window's ticks, attack-window.mjs), and those who each had a roll
 * of their own (eachOf). Only those cards' (Foundry review #10): any card naming targets had its Apply skip
 * the picker, a player's message made to look like one included.
 */
const cardTargets = message => {
  const card = message?.getFlag?.(FLAG_SCOPE, 'card')
  const targets = eachOf(message)?.map(t => t?.id) ?? (card?.name === 'attack' && Array.isArray(card.data?.targets) ? card.data.targets.map(t => t?.value) : [])
  return [...new Set(targets.map(v => String(v ?? '')))].filter(v => v && damageTargetOf(v))
}

/** The two boxes that say how a hit lands: from a physical source (Armor counts), and ignoring Armor. */
export const howFields = () =>
  `<div class="form-group"><label class="checkbox"><input type="checkbox" name="physical" checked> ${esc(L('PUMPKINCOACH.Damage.Physical'))}</label></div>` +
  `<div class="form-group"><label class="checkbox"><input type="checkbox" name="ignoreArmor"> ${esc(L('PUMPKINCOACH.Damage.IgnoreArmor'))}</label></div>`

/** The cards whose apply is under way on this client: a second click while the picker is open does nothing. */
const applying = new Set()

/** The queries a client sends a card's one writer with an Apply or a Heal (registerDamageQueries). */
const DAMAGE_APPLY = 'pumpkin-coach.damageApply'
const HEAL_APPLY = 'pumpkin-coach.healApply'

/**
 * Run an Apply on the client that writes the card (`writer`): here when it is this one, else asked over
 * the relay (give/relay.mjs), as a defend card's Apply is (defend.mjs). An Apply over many targets rolls
 * and writes for each, so it is given longer than a help is. No answer is no refusal: the Apply may still
 * be under way there, so whoever pressed is told to look before pressing again (`noAnswer`, a key taking
 * `{gm}`, the writer's name), and null comes back.
 */
export const onWriter = async (writer, query, data, here, noAnswer = 'PUMPKINCOACH.Defend.NoAnswer') => {
  if (!writer || writer.isSelf) return here()
  try {
    return await queryUser(writer, query, data, { timeout: 30000 })
  } catch (err) {
    console.error('Pumpkin Coach | the card\'s writer did not answer the Apply', err)
    ui.notifications.warn(noAnswer, { format: { gm: writer.name } })
    return null
  }
}

/** Each id's name as this client's list names it (a token's copy numbered), for an Apply run on another client, which may view another scene. */
export const listedNames = ids => {
  const listed = targetNames(damageTargetsNow())
  return Object.fromEntries(ids.map(id => [id, listed.get(id)]).filter(([, name]) => name))
}

/**
 * Apply a damage card to those given, once: the Game Master's alone. With none given, the targets an
 * attack card names (a Princess's attack), or those who each had a roll of their own, else the picker asks. Each id is a tick's value (damage-targets.mjs damageTargetOf): a Princess or a linked
 * character by actor id, an unlinked token by its uuid. The card is stamped with who took what,
 * which is what shows it spent and what refuses a second apply; a token's entry keeps the name its
 * row gave it, a copy's number with it. A card made with One roll for each (the Damage page's) is applied to
 * those it names alone, each taking their own roll, landing as it was first asked (`how` on the card), so
 * one applied again after an Undo deals the same (Foundry review #13: everyone took the first roll). The
 * hits are made by the active GM's client, the card's one writer (applyCardHere).
 * @param {ChatMessage} message
 * @param {{ids?: string[], physical?: boolean, ignoreArmor?: boolean, from?: object}} [options]
 * @returns {Promise<object[]>}  what landed, one for each hit; [] when nothing was applied
 */
export const applyDamageCard = async (message, { ids = [], physical = true, ignoreArmor = false, from } = {}) => {
  // The write happens here, so the switch is read here too, not only where the Apply is drawn.
  if (!damageOn()) return []
  if (!game.user.isGM) {
    ui.notifications.warn('PUMPKINCOACH.Damage.GmOnly', { localize: true })
    return []
  }
  if (message.getFlag(FLAG_SCOPE, DAMAGE_APPLIED)) {
    ui.notifications.warn('PUMPKINCOACH.Damage.AlreadyApplied', { localize: true })
    return []
  }
  const amount = damageOfCard(message)
  if (amount == null || applying.has(message.id)) return []
  applying.add(message.id)
  try {
    // An attack card that names its targets (a Princess's attack, attack-window.mjs) hits them with no
    // picker, those still here; one naming nobody, or only the gone, and any other card, asks.
    const each = eachOf(message)
    const named = ids.length && !each ? [] : cardTargets(message)
    let how = { ids: ids.length && !each ? [...ids] : named, physical, ignoreArmor, ...(each ? message.getFlag(FLAG_SCOPE, 'card').data.how : {}) }
    if (each && !named.length) return []
    if (!how.ids.length) how = await askDamageTargets({ amount, from })
    if (!how) return []
    const ask = { messageId: message.id, ids: how.ids, names: listedNames(how.ids), physical: Boolean(how.physical), ignoreArmor: Boolean(how.ignoreArmor) }
    const answer = await onWriter(game.users.activeGM, DAMAGE_APPLY, ask, () => applyCardHere(ask))
    if (answer?.spent) ui.notifications.warn('PUMPKINCOACH.Damage.AlreadyApplied', { localize: true })
    return Array.isArray(answer?.applied) ? answer.applied : []
  } finally {
    applying.delete(message.id)
  }
}

/**
 * A damage card's Apply, run by the active GM's client, the card's one writer, in its turn (turn.mjs; Foundry
 * review #10: each GM's client checked the stamp, hit everyone and stamped last, so two GMs pressing
 * together hit everyone twice). The card is read again there: applied already (another GM's press, or one
 * before the picker closed; Foundry review #8), it is not applied twice; deleted, there is nothing to
 * stamp. The amount is read off the card here, its roll or each target's own (eachOf: one it does not name is
 * not hit); `names` (each as the pressing GM's list names it) are that GM's word. Every hit and the stamp are one Undo of their
 * own, never joined to anything else this client is doing (chat/undo.mjs withOwnUndo). A hit that fails
 * part way still stamps those hit before it, so a second Apply cannot hit them again. Plain data back, for
 * the relay: what landed (`applied`), and `spent` when the card was applied already.
 * @returns {Promise<{applied: object[], spent?: true}>}
 */
const applyCardHere = ({ messageId, ids = [], names = {}, physical = true, ignoreArmor = false } = {}) => inTurn(CARDS, () => withOwnUndo(async () => {
  const live = game.messages.get(String(messageId ?? ''))
  if (!live) return { applied: [] }
  if (live.getFlag(FLAG_SCOPE, DAMAGE_APPLIED)) return { applied: [], spent: true }
  const amount = damageOfCard(live)
  if (amount == null) return { applied: [] }
  // What it is from, for each Princess's card: the damage card's source, the thing's name or the
  // attack's weapon, or the key of the system's words (a Mishap's damage reaching those near her).
  const card = live.getFlag(FLAG_SCOPE, 'card')?.data
  const source = String(card?.source || card?.name || card?.weapon || '')
  const sourceKey = String(card?.sourceKey ?? '')
  const listed = targetNames(damageTargetsNow())
  const each = eachOf(live)
  const own = each ? new Map(each.map(t => [String(t?.id ?? ''), Number(t?.total) || 0])) : null
  const applied = []
  try {
    for (const id of new Set((Array.isArray(ids) ? ids : []).map(String))) {
      const target = own && !own.has(id) ? null : damageTargetOf(id)
      if (!target) continue
      const name = String(names?.[id] ?? '') || (listed.get(id) ?? (target.token ? target.actor.token?.name : target.actor.name) ?? '')
      const landed = await applyDamage(target.actor, { amount: own ? own.get(id) : amount, physical: Boolean(physical), ignoreArmor: Boolean(ignoreArmor), source, sourceKey, name })
      if (landed) applied.push({ id, taken: landed.taken, ...(target.token ? { name } : {}) })
    }
  } finally {
    if (applied.length && game.messages.has(live.id)) await live.setFlag(FLAG_SCOPE, DAMAGE_APPLIED, { applied })
  }
  return { applied }
}))

/**
 * Spoken by the Game Master, never by a token that happens to be selected (core's default speaker): the
 * tokens ticked from the map are often still selected, and a card would read as theirs.
 */
export const gmSpeaker = () => ({ scene: null, actor: null, token: null, alias: game.user.name })

/**
 * Post damage rolls as one damage card, made as core's Roll#toMessage makes a message (the user's
 * message mode, the dice sound): `rolls` its dice, `each` each roll's target (`id`, `name`) and total when
 * every target has a roll of their own, and `how` they land (`physical`, `ignoreArmor`), `flags` beside the
 * card's (a stamp already given).
 */
export const postDamageRolls = async (rolls, { source = '', sourceKey = '', each = [], how = null, flags = {} } = {}) => {
  const { flavor, flag } = await rollCard('damage', { ...fromData(source, sourceKey), ...(each.length ? { each, ...(how ? { how } : {}) } : {}) })
  const Message = CONFIG.ChatMessage.documentClass
  // A copy of the list: the message's data takes the rolls in, putting their data in the list it is given.
  const msg = new Message({ author: game.user.id, speaker: gmSpeaker(), flavor, sound: CONFIG.sounds.dice, rolls: [...rolls], content: String(rolls[0]?.total ?? ''), flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'damage' }, ...flags } } })
  msg.applyMode(game.settings.get('core', 'messageMode'))
  return Message.create(msg)
}

/**
 * The dashboard's Damage page (Air Bladder's, ported): roll what the Game Master typed and post it
 * as a damage card; with anyone ticked (`ids`, the ticks' values), apply it to them at once through
 * the card's own apply. `each` (the page's One roll for each, the user's ask, 2026-12-08): every target
 * ticked has a roll of their own, all on the one card, each named, and takes their own; it needs them
 * ticked.
 * Nothing while Damage and Wounds is off: a dashboard left open when it was turned off, or a caller
 * of this export, rolls nothing.
 * @returns {Promise<ChatMessage|null>}
 */
export const rollDashboardDamage = async ({ source = '', formula = '', ids = [], physical = true, ignoreArmor = false, each = false } = {}) => {
  if (!damageOn()) return null
  if (!game.user.isGM) {
    ui.notifications.warn('PUMPKINCOACH.Damage.GmOnly', { localize: true })
    return null
  }
  const dice = String(formula ?? '').trim()
  if (!dice || !Roll.validate(dice)) {
    ui.notifications.warn('PUMPKINCOACH.Damage.BadFormula', { localize: true })
    return null
  }
  const from = String(source ?? '').trim()
  if (each) {
    const names = targetNames(damageTargetsNow())
    const targets = [...new Set(ids)].map(id => ({ id, target: damageTargetOf(id) })).filter(t => t.target)
    if (!targets.length) {
      ui.notifications.warn('PUMPKINCOACH.Damage.EachNeedsTargets', { localize: true })
      return null
    }
    const rolls = []
    for (let i = 0; i < targets.length; i++) rolls.push(await new Roll(dice).evaluate())
    // Each total read before the card is made from the rolls.
    const totals = rolls.map(r => r.total)
    const nameOf = ({ id, target }) => names.get(id) ?? (target.token ? target.actor.token?.name : target.actor.name) ?? ''
    const message = await postDamageRolls(rolls, {
      source: from,
      each: targets.map((t, i) => ({ id: t.id, name: nameOf(t), total: totals[i] })),
      how: { physical: Boolean(physical), ignoreArmor: Boolean(ignoreArmor) }
    })
    if (message) await applyDamageCard(message)
    return message
  }
  const roll = await new Roll(dice).evaluate()
  const { flavor, flag } = await rollCard('damage', { source: from })
  const message = await roll.toMessage({ speaker: gmSpeaker(), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'damage' } } } })
  if (message && ids.length) await applyDamageCard(message, { ids, physical, ignoreArmor })
  return message
}

/* -------------------------------------------- */
/*  Healing and first aid                        */
/* -------------------------------------------- */

/** Heal a Princess by an amount, never past her maximum, and say so on a card (what healed her: fromData). */
export const applyHeal = async (actor, amount, { source = '', sourceKey = '' } = {}) => {
  if (!actor?.isOwner) return null
  return hpQueue(actor, () => withUndo(async () => {
    const hp = Number(actor.system.hp?.value) || 0
    const max = Number(actor.system.hp?.max) || 0
    const now = healed(hp, max, amount)
    if (now !== hp) await actor.update({ 'system.hp.value': now }, { pcSilent: true })
    await postCardMessage(actor, 'healed', { name: actor.name, ...fromData(source, sourceKey), healed: now - hp, hp: now, max })
    return { healed: now - hp, hp: now }
  }))
}

/**
 * The healing a card may be used for: a Princess's thing with uses, rolled (rolls.mjs rollItem marks it).
 * She is the actor the card speaks as, an unlinked token's own when it names a token (Foundry review #9:
 * by `speaker.actor` alone the heal landed on the sidebar Princess); never the author's own character,
 * which core's `speakerActor` falls back to.
 */
const healOfCard = message => {
  const roll = message?.getFlag?.(FLAG_SCOPE, 'roll')
  if (roll?.kind !== 'item' || !roll.heals) return null
  const actor = CONFIG.ChatMessage.documentClass.getSpeakerActor(message.speaker)
  const total = Number(message.rolls?.[0]?.total)
  return actor?.type === 'character' && Number.isFinite(total) ? { actor, total } : null
}

/**
 * Whether a card's author owns the Princess it speaks for, or is a Game Master (Foundry review #8). A
 * card's speaker is its author's word, written freely: a player's card speaking as another player's
 * Princess would have a GM's press of its Heal or a Mishap's follow-ups write to her. As giving's
 * `authorOwnsGiver` and the Undo's judge (docs/design.md, Undo on a card: Who is trusted), the
 * author is `message.author`, which the server sets.
 */
export const authorOwns = (message, actor) => {
  const author = message?.author
  return Boolean(actor && author && (author.isGM || actor.testUserPermission?.(author, 'OWNER')))
}

/** Whether this user may use a healing card: its Princess theirs, the card theirs or they a GM, and the card's author hers. */
const mayHeal = (message, heal) => Boolean(heal?.actor.isOwner && (message.isAuthor || game.user.isGM) && authorOwns(message, heal.actor))

/**
 * The one client that writes a healing card's Heal: its author's while they are online, else the active
 * GM's, as a Heart Die's help is written (heart-help-card.mjs writerOf). The author may press Heal, and so
 * may a GM, so both presses are run in one place.
 */
const healWriterOf = message => message.author?.active ? message.author : (game.users.activeGM ?? null)

/**
 * Use a healing card, once: its roll put on the Princess who rolled it, by the card's one writer
 * (healHere). Nothing while Damage and Wounds is off: the write happens there, so the switch is read
 * there, as applyDamageCard reads it (Foundry review #8: a Heal drawn before the switch was turned off
 * still healed).
 */
export const applyHealCard = async message => {
  if (!damageOn()) return null
  const heal = healOfCard(message)
  if (!mayHeal(message, heal) || message.getFlag(FLAG_SCOPE, HEAL_APPLIED) || applying.has(message.id)) return null
  applying.add(message.id)
  try {
    const answer = await onWriter(healWriterOf(message), HEAL_APPLY, { messageId: message.id }, () => healHere(message.id, game.user), 'PUMPKINCOACH.Heal.NoAnswer')
    return answer?.healed === undefined ? null : answer
  } finally {
    applying.delete(message.id)
  }
}

/**
 * A healing card's Heal, run by its one writer (healWriterOf), in the card's turn (turn.mjs; Foundry review #10: the
 * stamp was checked first and written last on whichever client pressed, so the author and a GM pressing
 * together healed her twice). The card is read again there. `user`, who pressed, as the server says, must
 * be its author or a GM, and this client one that may heal from it (mayHeal). The healing and the stamp are
 * one Undo of their own (chat/undo.mjs withOwnUndo).
 * @returns {Promise<{healed: number, hp: number}|null>}
 */
const healHere = (messageId, user) => inTurn(`heal:${messageId}`, () => withOwnUndo(async () => {
  const live = game.messages.get(String(messageId ?? ''))
  const heal = healOfCard(live)
  if (!heal || !(user?.isGM || user?.id === live.author?.id) || !mayHeal(live, heal) || live.getFlag(FLAG_SCOPE, HEAL_APPLIED)) return null
  const card = live.getFlag(FLAG_SCOPE, 'card')?.data
  const done = await applyHeal(heal.actor, heal.total, { source: card?.name ?? '', sourceKey: card?.sourceKey ?? '' })
  if (done) await live.setFlag(FLAG_SCOPE, HEAL_APPLIED, true)
  return done
}))

/** The queries a card's one writer answers (onWriter): a GM's Apply on a damage card, and a Heal. Called once, at init. */
export const registerDamageQueries = () => registerQueries({
  [DAMAGE_APPLY]: (data, { user }) => user?.isGM && damageOn() ? applyCardHere(data) : { applied: [] },
  [HEAL_APPLY]: ({ messageId }, { user }) => damageOn() ? healHere(String(messageId ?? ''), user) : null
})

/**
 * First aid for a Princess at 0 Heart Points (the core book's Wounds): a friend tests WITS, or uses
 * a healing kit or a healing talent with no roll; it brings her back to 1.
 */
export const firstAid = async (actor, { from } = {}) => {
  if (!actor?.isOwner) return null
  if (!canFirstAid({ hp: actor.system.hp?.value, max: actor.system.hp?.max })) {
    ui.notifications.warn('PUMPKINCOACH.FirstAid.NotWounded', { format: { name: actor.name } })
    return null
  }
  // Any other Princess may help: the test is her friend's, whoever plays her.
  const helpers = princesses().filter(a => a.id !== actor.id)
  const options = helpers.map(a => `<option value="${a.id}">${esc(F('PUMPKINCOACH.FirstAid.Helper', { name: a.name, value: Number(a.system.virtues?.wits?.value) || 0 }))}</option>`).join('')
  const read = (mode, _event, button) => ({ mode, helper: button.form?.elements?.helper?.value ?? '', kit: Boolean(button.form?.elements?.kit?.checked) })
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: F('PUMPKINCOACH.FirstAid.Title', { name: actor.name }) },
    ...dialogBesideOf(from),
    classes: dialogClasses(actor),
    position: { width: DIALOG_WIDTH },
    content: dialogLead(L('PUMPKINCOACH.FirstAid.Ask'), 'fa-solid fa-kit-medical') +
      (helpers.length ? `<div class="form-group"><label>${esc(L('PUMPKINCOACH.FirstAid.Who'))}</label><div class="form-fields"><select name="helper">${options}</select></div></div>` : `<p class="pc-hint">${esc(L('PUMPKINCOACH.FirstAid.NoHelper'))}</p>`) +
      `<div class="form-group"><label class="checkbox"><input type="checkbox" name="kit"> ${esc(L('PUMPKINCOACH.FirstAid.Kit'))}</label></div>`,
    rejectClose: false,
    buttons: modeButtons(read)
  })
  if (!answer || typeof answer !== 'object') return null
  const helper = game.actors.get(answer.helper) ?? null
  if (!answer.kit && !helper) {
    ui.notifications.warn('PUMPKINCOACH.FirstAid.NoHelper', { localize: true })
    return null
  }
  let success = true
  let roll = null
  let value = null
  if (!answer.kit) {
    value = Number(helper.system.virtues?.wits?.value) || 0
    roll = await new Roll(D20[answer.mode]).evaluate()
    success = d20Outcome(roll.total, value).success
  }
  return hpQueue(actor, () => withUndo(async () => {
    const still = canFirstAid({ hp: actor.system.hp?.value, max: actor.system.hp?.max })
    if (success && still) await actor.update({ 'system.hp.value': 1 }, { pcSilent: true })
    const data = { name: actor.name, helper: helper?.name ?? '', kit: Boolean(answer.kit), success, value, mode: answer.mode }
    // The test speaks as the friend who made it; the kit's card, with no roll, as the Princess helped.
    if (roll) await postRollCard(helper, roll, 'first-aid', data, { roll: { kind: 'firstAid' } })
    else await postCardMessage(actor, 'first-aid', data)
    return data
  }))
}

/* -------------------------------------------- */
/*  The cards' controls                          */
/* -------------------------------------------- */

export const control = (className, icon, label) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = `pc-card-control ${className}`
  const glyph = document.createElement('i')
  glyph.className = icon
  glyph.inert = true
  button.append(glyph, ` ${label}`)
  return button
}

export const stamp = text => {
  const p = document.createElement('p')
  p.className = 'pc-chat-line pc-hint pc-card-applied'
  p.textContent = text
  return p
}

/**
 * A rendered message (the `renderChatMessageHTML` hook, after the card is drawn again): a damage
 * card's Apply for the Game Master, or who it was applied to once it is spent; a healing card's
 * Heal for its author or a GM who owns the Princess, when the author owns her too (mayHeal), or that
 * it was used.
 */
export const bindDamageCard = (message, html) => {
  if (!damageOn()) return
  const box = html?.querySelector?.('.pc-chat')
  if (!box || box.querySelector('.pc-card-control, .pc-card-applied')) return
  const list = game.i18n.getListFormatter({ type: 'conjunction' })
  const amount = damageOfCard(message)
  if (amount != null) {
    const spent = message.getFlag(FLAG_SCOPE, DAMAGE_APPLIED)
    if (spent) {
      // An actor by its name now; a token by the name its row gave it when hit. A defend card's dice,
      // stamped before anyone has taken them (defend.mjs), name nobody: no line (Foundry review #10).
      const names = (spent.applied ?? []).map(a => F('PUMPKINCOACH.Damage.AppliedOne', { name: game.actors.get(a.id)?.name ?? a.name ?? '?', taken: a.taken }))
      if (names.length) box.append(stamp(F('PUMPKINCOACH.Damage.AppliedTo', { names: list.format(names) })))
    } else if (game.user.isGM) {
      // One roll for each, with none of them still here (or a card from before it kept who they are): nobody to hit.
      const each = eachOf(message)
      if (each && !cardTargets(message).length) return
      const button = control('pc-damage-apply', 'fa-solid fa-burst', L('PUMPKINCOACH.Damage.Apply'))
      // An attack card naming its targets says who the Apply hits; any other, that it asks. Each is named
      // from the world by the value the Apply hits, never by the name the card carries beside it, which is
      // its author's word and tied to nothing (Foundry review #9). The amount is the one the Apply deals,
      // read off the card's roll (Foundry review #10).
      const hits = cardTargets(message)
      const now = hits.length ? targetNames(damageTargetsNow()) : null
      const names = hits.map(v => worldTargetName(v, now)).filter(Boolean)
      // One roll for each says each one's own roll beside their name.
      const rolled = each ? hits.map(v => F('PUMPKINCOACH.Damage.AppliedOne', { name: worldTargetName(v, now) ?? '?', taken: Number(each.find(t => t?.id === v)?.total) || 0 })) : []
      button.dataset.tooltipText = each
        ? F('PUMPKINCOACH.Damage.ApplyEachTip', { names: list.format(rolled) })
        : names.length ? F('PUMPKINCOACH.Damage.ApplyToTip', { names: list.format(names), amount }) : F('PUMPKINCOACH.Damage.ApplyTip', { amount })
      button.addEventListener('click', () => applyDamageCard(message))
      box.append(button)
    }
    return
  }
  const heal = healOfCard(message)
  if (!heal) return
  if (message.getFlag(FLAG_SCOPE, HEAL_APPLIED)) {
    box.append(stamp(F('PUMPKINCOACH.Heal.Applied', { name: heal.actor.name })))
  } else if (mayHeal(message, heal)) {
    const button = control('pc-heal-apply', 'fa-solid fa-heart-circle-plus', F('PUMPKINCOACH.Heal.Apply', { name: heal.actor.name, amount: heal.total }))
    button.addEventListener('click', () => applyHealCard(message))
    box.append(button)
  }
}
