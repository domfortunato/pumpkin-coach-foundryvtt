/* global CONFIG, HTMLElement, Roll, foundry, game, ui */
/**
 * The sheet's dice, on Foundry's dice and in the chat: a Virtue test (a d20 at or under the Virtue,
 * with advantage keeping the lower of two and disadvantage the higher), a plain d20, a pool of d4s
 * or d6s, the Heart Dice (d4s, as the rulebook has them), the Gift Dice (whose doubles bring a Mishap, read from the GM's table), and an item's card
 * and damage roll. The cards are the system's own templates and classes (docs/design.md, Design decisions).
 */
import { FLAG_SCOPE, SYSTEM_ID, SYSTEM_PATH, SETTINGS } from '../constants.mjs'
import { GIFT_DICE, HEART_DICE, hasExtra, levelOf, rollFormula } from '../system-fields.mjs'
import { attackOutcome, attackVirtue, critFormula, d20Outcome } from './attack.mjs'
import { availableDice, doubles, textBlocks } from './gift-lookup.mjs'
import { bindDicePickers, dicePicker, pickerMax } from './dice-picker.mjs'
import { giftSpent, sapsFrom, sessionFill, spendPatch, unspentOf, usableKeys } from './dice-track.mjs'
import { giftMishaps, giftSaps, giftView, mishapFor } from './gift-view.mjs'
import { rollFollowUps } from './mishap-rules.mjs'
import { bakeGoodie, goodieName, goodiesFor, pickGoodie } from './goodies.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { dialogClasses } from './theme.mjs'
import { rollCard } from './roll-cards.mjs'
import { ailmentHint, damageOn, traumaHint } from './damage.mjs'
import { usesOf } from '../chargen/order.mjs'
import { plural } from '../i18n.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const render = (name, data) => foundry.applications.handlebars.renderTemplate(`${SYSTEM_PATH}/templates/chat/${name}.hbs`, data)
const speakerOf = actor => CONFIG.ChatMessage.documentClass.getSpeaker({ actor })
const dialogWindow = (title, from) => ({ window: { title }, ...dialogBesideOf(from) })

/** The three ways to roll the d20: with advantage, plain, with disadvantage. */
export const D20 = { advantage: '2d20kl', normal: '1d20', disadvantage: '2d20kh' }
export const D20_MODES = Object.keys(D20)

/**
 * A dialog button for each way, in that order. Only the plain roll submits the form: Enter in a
 * dialog's field submits with its first submit button, which would otherwise be advantage. The
 * other two are plain buttons, which DialogV2 still answers by their action on a click.
 */
const modeButtons = (callback = null, preset = 'normal') => D20_MODES.map(mode => ({
  action: mode,
  label: `PUMPKINCOACH.Sheet.Roll.${mode}`,
  default: mode === preset,
  type: mode === preset ? 'submit' : 'button',
  ...(callback ? { callback: (event, button) => callback(mode, event, button) } : {})
}))

/**
 * Asks how the d20 is rolled; the mode's key, or null when the dialog is dismissed. `preset` is the
 * way Enter takes: disadvantage while an Ailment weighs on the Virtue (damage.mjs ailmentHint).
 */
export const askD20 = ({ title, content, from, preset = 'normal' } = {}) => foundry.applications.api.DialogV2.wait({
  ...dialogWindow(title, from),
  classes: dialogClasses(from?.actor),
  content,
  rejectClose: false,
  buttons: modeButtons(null, preset)
})

/**
 * The dice picker (dice-picker.mjs) under its label: `die` the glyph (d4 or d6), each die named "n
 * dice" in the user's language for a screen reader.
 */
export const pickerField = ({ label, name = 'count', max, value = 1, die = 'd6', zero = false }) =>
  `<div class="form-group pc-picker-group"><label>${foundry.utils.escapeHTML(label)}</label>` +
  `<div class="form-fields">${dicePicker({ name, max, value, die, zero, label, labelOf: n => n ? plural('PUMPKINCOACH.Sheet.Roll.PickDice', n) : L('PUMPKINCOACH.Sheet.Roll.PickNone') })}</div></div>`

/**
 * Asks how many dice to roll (1 to `max`, 12 at most) on the dice picker, one die picked at first
 * unless `value` says otherwise (the maintainer's ask, 2026-12-04); the count, or null when dismissed.
 */
export const askCount = async ({ title, label, value = 1, from, max = 12, die = 'd6' } = {}) => {
  const top = pickerMax(max)
  const result = await foundry.applications.api.DialogV2.input({
    ...dialogWindow(title, from),
    classes: dialogClasses(from?.actor, 'pc-picker-dialog'),
    content: pickerField({ label, max: top, value, die }),
    rejectClose: false,
    render: (_event, dialog) => bindDicePickers(dialog.element),
    ok: { label: 'PUMPKINCOACH.Sheet.Roll.Roll', icon: 'fa-solid fa-dice' }
  })
  if (!result) return null
  return Math.max(1, Math.min(top, Math.round(Number(result.count) || 1)))
}

/** The actor flag that holds a Princess's Heart Dice count under the GM's free option. */
export const HEART_DICE_COUNT = 'heartDiceCount'

/** The actor flag that holds the session the count was set in (the GM's New session: dashboard/party.mjs). */
export const HEART_DICE_SESSION = 'heartDiceSession'

/** The session the GM last started (the `heart-session` world record; 0 before the first). */
export const currentSession = () => Number(game.settings.get(SYSTEM_ID, SETTINGS.heartSession)) || 0

/**
 * Whether her Heart Dice count is locked for this user: under the free option, set in the session the
 * GM last started (the maintainer's ask, 2026-12-02: set at the start of a session, then left alone
 * until the next). A GM may always change it.
 */
export const heartCountLocked = (actor, user = game.user) => {
  if (user?.isGM || !heartDiceFree()) return false
  const set = actor?.getFlag?.(FLAG_SCOPE, HEART_DICE_SESSION)
  return set !== undefined && set !== null && Number(set) === currentSession()
}

/** Whether the GM lets players set their Heart Dice (the `heart-dice-free` world setting). */
export const heartDiceFree = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.heartDiceFree))

/**
 * How many Heart Dice she has under the GM's free option (the count her player set, 1 to 5), or
 * undefined while the option is off, when her level decides as the book has it.
 */
export const heartDiceAvailable = actor => heartDiceFree()
  ? availableDice(actor.getFlag(FLAG_SCOPE, HEART_DICE_COUNT), levelOf(actor.system))
  : undefined

/** Whether spent dice are kept track of (the `track-dice` world setting; sheet/dice-track.mjs). */
export const trackDice = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.trackDice))

/** The boxes of one row of dice she has, in the order they are spent (dice-track.mjs usableKeys). */
export const heartKeys = actor => usableKeys(HEART_DICE, levelOf(actor.system), heartDiceAvailable(actor), hasExtra(actor.system, 'heart'))
export const giftKeys = actor => usableKeys(GIFT_DICE, levelOf(actor.system), undefined, hasExtra(actor.system, 'gift'))

/** A row's patch as an actor update: `system.heartDice.heart1: true` and so on. */
export const diceUpdate = (row, patch) => Object.fromEntries(Object.entries(patch).map(([k, v]) => [`system.${row}.${k}`, v]))

/**
 * Her Heart Dice count set for this session (the free option): the count, the session it was set in,
 * and every Heart Die within the count given back (the maintainer's ruling, 2026-12-03).
 */
export const sessionFillUpdate = (actor, count) => ({
  [`flags.${FLAG_SCOPE}.${HEART_DICE_COUNT}`]: count,
  [`flags.${FLAG_SCOPE}.${HEART_DICE_SESSION}`]: currentSession(),
  ...diceUpdate('heartDice', sessionFill(actor.system.heartDice, HEART_DICE, levelOf(actor.system), count))
})

/**
 * A Virtue test: the d20 at or under the Virtue's value succeeds; a natural 1 always succeeds and a 20
 * always fails. The card keeps the total and the Princess, so a friend's Heart Die may lower a failed
 * one (heart-help-card.mjs); `helps` starts empty.
 */
export const virtueTest = async (actor, virtue, { from } = {}) => {
  const value = Number(actor.system.virtues?.[virtue]?.value) || 0
  const label = L(`PUMPKINCOACH.Sheet.Virtue.${virtue}`)
  // An Ailment on this Virtue: disadvantage is the dialog's default, and it says why (docs/design.md, Damage and Wounds).
  const ailing = ailmentHint(actor, [virtue])
  const mode = await askD20({
    title: F('PUMPKINCOACH.Sheet.Roll.VirtueTitle', { virtue: label }),
    content: `<p>${F('PUMPKINCOACH.Sheet.Roll.VirtueAsk', { virtue: label, value })}</p>${ailing.html}`,
    from,
    preset: ailing.keys.length ? 'disadvantage' : 'normal'
  })
  if (!mode) return null
  const roll = await new Roll(D20[mode]).evaluate()
  const { success, natural } = d20Outcome(roll.total, value)
  const { flavor, flag } = await rollCard('virtue-test', { virtue, value, success, natural, mode, total: roll.total, actorId: actor.id, helps: [] })
  await roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'virtue', virtue, value, success, natural, total: roll.total, actorId: actor.id } } } })
  return roll
}

/**
 * A monster's or other character's SAVE, tested as a Virtue is: a d20 at or under it succeeds. The
 * core book gives them this one stat in place of the three Virtues.
 */
export const saveTest = async (actor, { from } = {}) => {
  const value = Number(actor.system.save?.value) || 0
  const label = L('PUMPKINCOACH.Npc.Save')
  const mode = await askD20({
    title: F('PUMPKINCOACH.Sheet.Roll.VirtueTitle', { virtue: label }),
    content: `<p>${F('PUMPKINCOACH.Sheet.Roll.VirtueAsk', { virtue: label, value })}</p>`,
    from
  })
  if (!mode) return null
  const roll = await new Roll(D20[mode]).evaluate()
  const { success, natural } = d20Outcome(roll.total, value)
  const { flavor, flag } = await rollCard('virtue-test', { virtue: 'save', value, success, natural, mode, total: roll.total })
  await roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'save', value, success, natural } } } })
  return roll
}

/** A d20 on its own, rolled one of the three ways. */
export const rollD20 = async (actor, { from } = {}) => {
  const mode = await askD20({ title: L('PUMPKINCOACH.Sheet.Roll.D20Title'), content: `<p>${L('PUMPKINCOACH.Sheet.Roll.D20Ask')}</p>`, from })
  if (!mode) return null
  const roll = await new Roll(D20[mode]).evaluate()
  const { natural } = d20Outcome(roll.total, 0)
  const { flavor, flag } = await rollCard('d20', { mode, natural })
  await roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag } } })
  return roll
}

/** A pool of one die size (d4 or d6), as many as asked. */
export const rollPool = async (actor, die, { count = 1, from } = {}) => {
  if (!/^d\d+$/.test(die)) return null
  const n = await askCount({ title: F('PUMPKINCOACH.Sheet.Roll.PoolTitle', { die }), label: F('PUMPKINCOACH.Sheet.Roll.PoolAsk', { die }), value: count, die, from })
  if (!n) return null
  const roll = await new Roll(`${n}${die}`).evaluate()
  const { flavor, flag } = await rollCard('pool', { formula: roll.formula })
  await roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag } } })
  return roll
}

/**
 * The Heart Dice: d4s, as many as asked (one at first, on the dice picker; the maintainer's ask,
 * 2026-12-04: it offered every unspent die), never more than she has left (the maintainer's ask, 2026-12-02); with none left, nothing is rolled and she is told.
 */
export const rollHeartDice = async (actor, { count, from } = {}) => {
  const left = unspentOf(actor.system.heartDice, heartKeys(actor))
  if (!left) {
    ui.notifications.warn('PUMPKINCOACH.Sheet.Roll.NoHeartDice', { format: { name: actor.name } })
    return null
  }
  const value = Math.min(left, count ?? 1)
  const n = await askCount({ title: L('PUMPKINCOACH.Sheet.Roll.HeartDiceTitle'), label: F('PUMPKINCOACH.Sheet.Roll.HeartDiceAskLeft', { left }), value, max: left, die: 'd4', from })
  if (!n) return null
  const roll = await new Roll(`${n}d4`).evaluate()
  // Kept track of: the dice rolled are spent until a Rest; the card says so, and the change log keeps quiet.
  const spend = trackDice() ? spendPatch(actor.system.heartDice, heartKeys(actor), n) : null
  const { flavor, flag } = await rollCard('heart-dice', { n, ...(spend ? { spent: spend.spent, short: spend.short } : {}) })
  await roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'heartDice', dice: n } } } })
  if (spend?.spent) await actor.update(diceUpdate('heartDice', spend.patch), { pcSilent: true })
  return roll
}

/**
 * The abilities a Gift Dice roll may be for (the maintainer's ask, 2026-12-04): her unlocked Special
 * Abilities, as the Gifts page shows them (giftView: the level-up's picks applied, the locked ones
 * left out), named and worded as the GM's tables have them. Her Innate Abilities are not offered (the
 * maintainer's ruling, 2026-12-04): by the core book's Gift pages they need no dice, and only Special
 * Abilities spend them. [] with no Gift or no tables built.
 */
export const giftAbilities = actor => {
  const view = giftView(actor)
  if (!view) return []
  const row = (group, r, i) => ({ id: `${group}:${i}`, group, index: i + 1, name: String(r.name || r.text || '').trim(), text: String(r.marked ?? r.text ?? '') })
  return view.special.map((r, i) => r.unlocked ? row('special', r, i) : null).filter(a => a?.name)
}

/**
 * Asks which ability the Gift Dice are for and how many to roll: { count, ability } (ability null
 * for Other), or null when dismissed. Other comes first and is the default; then her unlocked
 * Special Abilities under their heading.
 */
const askGiftDice = async (actor, { value, max, from }) => {
  const esc = foundry.utils.escapeHTML
  const top = pickerMax(max)
  const abilities = giftAbilities(actor)
  const group = (key, label) => {
    const rows = abilities.filter(a => a.group === key)
    return rows.length ? `<optgroup label="${esc(L(label))}">${rows.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</optgroup>` : ''
  }
  const content = `<div class="form-group"><label>${esc(L('PUMPKINCOACH.Sheet.Roll.GiftAbility'))}</label>` +
    `<div class="form-fields"><select name="ability"><option value="" selected>${esc(L('PUMPKINCOACH.Sheet.Roll.GiftAbilityOther'))}</option>` +
    group('special', 'PUMPKINCOACH.Sheet.SpecialAbilities') + '</select></div></div>' +
    traumaHint(actor) + pickerField({ label: F('PUMPKINCOACH.Sheet.Roll.GiftDiceAskLeft', { left: top }), max: top, value, die: 'd6' })
  const result = await foundry.applications.api.DialogV2.input({
    ...dialogWindow(L('PUMPKINCOACH.Sheet.Roll.GiftDiceTitle'), from),
    classes: dialogClasses(actor, 'pc-picker-dialog'),
    content,
    rejectClose: false,
    render: (_event, dialog) => bindDicePickers(dialog.element),
    ok: { label: 'PUMPKINCOACH.Sheet.Roll.Roll', icon: 'fa-solid fa-dice' }
  })
  if (!result) return null
  const picked = abilities.find(a => a.id === result.ability)
  return { count: Math.max(1, Math.min(top, Math.round(Number(result.count) || 1))), ability: picked ? { name: picked.name, text: picked.text } : null }
}

/**
 * The Gift Dice: d6s, as many as asked (one at first, on the dice picker), for an ability of
 * hers or for something else. The ability chosen heads the card, its words the GM's table's with
 * [SUM] and [DICE] filled in from the dice. Doubles bring a Mishap: the doubled face's row of the
 * Gift's Mishaps table, with [SUM] and [DICE] filled in, when the GM has built it; otherwise the card
 * says to look it up. `count` with `ability` (an ability's { name, text }, or null for Other) skips
 * the dialog.
 */
export const rollGiftDice = async (actor, { count, ability, from } = {}) => {
  // Never more than she has left (the maintainer's ask, 2026-12-02); with none left, she is told.
  const left = unspentOf(actor.system.giftDice, giftKeys(actor))
  if (!left) {
    ui.notifications.warn('PUMPKINCOACH.Sheet.Roll.NoGiftDice', { format: { name: actor.name } })
    return null
  }
  const value = Math.min(left, count ?? 1)
  const asked = count != null && ability !== undefined
    ? { count: Math.max(1, Math.min(left, Math.round(Number(count) || 1))), ability: ability?.name ? { name: String(ability.name), text: String(ability.text ?? '') } : null }
    : await askGiftDice(actor, { value, max: left, from })
  if (!asked) return null
  const n = asked.count
  const roll = await new Roll(`${n}d6`).evaluate()
  const faces = roll.dice.flatMap(d => d.results.map(r => r.result))
  const doubled = doubles(faces)
  const mishaps = doubled.map(face => ({ face, mishap: mishapFor(actor, face, { sum: roll.total, dice: n }) }))
  // The ability that bakes goodies (goodies.mjs): the dice pick the spell her new goodie holds, hers to choose among several.
  const abilityNo = asked.ability ? giftAbilities(actor).find(a => a.name === asked.ability.name)?.index ?? null : null
  const baked = await pickGoodie(actor, goodiesFor(actor, { ability: abilityNo, text: asked.ability?.text ?? '', dice: faces }), { from })
  // Sapped (core page 54; her box beside the Gift Dice): a 3 is used up too. Her Gift's own Mishap
  // that saps her (rulebook/gifts.mjs `saps`) ticks the box, and where it says so (`now`) saps
  // this roll too, as a cast's Magic Mishap does (magic.mjs castFrom).
  const hit = sapsFrom(giftSaps(actor), doubled)
  const wasSapped = Boolean(actor.system.sapped)
  const sapped = wasSapped || hit.now
  const sappedNow = !wasSapped && hit.sapped
  // Kept track of: the dice showing 4 to 6 (3 to 6, sapped) are used up until a Rest, the others stay.
  const used = giftSpent(faces, { sapped })
  const spend = trackDice() ? spendPatch(actor.system.giftDice, giftKeys(actor), used) : null
  // A Mishap's words are the GM's table's, kept as they are; the card's own words follow each reader's language.
  const { flavor, flag } = await rollCard('gift-dice', { n, sum: roll.total, ...(asked.ability ? { ability: asked.ability } : {}), ...(baked ? { goodie: goodieName(baked.spell.name) } : {}), doubled, mishaps, sapped, sappedNow, ...(spend ? { spent: used, kept: n - used, short: spend.short } : {}) })
  // What the Mishaps ask that the system can do, kept on the message for its buttons (mishap-card.mjs).
  const follow = damageOn() ? rollFollowUps(giftMishaps(actor), mishaps, { sum: roll.total, dice: n }) : []
  await roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'giftDice', dice: n, doubles: doubled }, ...(follow.length ? { follow } : {}) } } })
  if (baked) await bakeGoodie(actor, { spell: baked.spell, sum: roll.total, dice: n })
  const update = { ...(spend?.spent ? diceUpdate('giftDice', spend.patch) : {}), ...(sappedNow ? { 'system.sapped': true } : {}) }
  if (Object.keys(update).length) await actor.update(update, { pcSilent: true })
  return roll
}

// A card is stored for everyone who can see the message, so it never holds a secret block: core only
// hides one on screen, and the message's source would still carry it (review #3).
const enrich = (html, doc) => foundry.applications.ux.TextEditor.implementation.enrichHTML(html ?? '', {
  secrets: false, relativeTo: doc, rollData: doc.getRollData?.() ?? {}
})

/** An item's card in the chat: its picture, name, description and, when it has a die, a roll button. */
export const postItem = async (actor, item) => {
  const content = await render('item', {
    uuid: item.uuid,
    name: item.name,
    img: item.img,
    description: await enrich(item.system.description, item),
    formula: rollFormula(item.system.roll)
  })
  return CONFIG.ChatMessage.documentClass.create({ speaker: speakerOf(actor), content, flags: { [FLAG_SCOPE]: { item: item.uuid } } })
}

/**
 * A Gift ability, or a Gift's own words, shown in the chat (the maintainer's ask, 2026-12-04): its
 * kind, name and words, the GM's tables' as they stand now; `text` may carry the tables' marks
 * (rulebook/tables.mjs BOLD, PARA), drawn as paragraphs and bold runs. A public card: no
 * message mode is applied, as an item's card.
 */
export const postAbility = async (actor, { name, text = '', kind = '' }) => {
  if (!name) return null
  const content = await render('ability', { name: String(name), blocks: textBlocks(String(text ?? '')), kind: String(kind ?? '') })
  return CONFIG.ChatMessage.documentClass.create({ speaker: speakerOf(actor), content })
}

/**
 * A weapon's attack: the dialog picks the Virtue (RESOLVE at hand, GRACE ranged, the weapon's own by
 * default, since some weapons may test the other) and how the d20 is rolled; a hit rolls the damage
 * at once, two dice on a critical 1; a 20 always misses. One card carries both rolls, made as core's Roll#toMessage makes
 * a message, so the user's message mode applies.
 */
export const weaponAttack = async (actor, item, { from, virtue } = {}) => {
  const formula = rollFormula(item.system.roll)
  if (!formula) return null
  // A hotbar macro names its Virtue (attack-macro.mjs); otherwise the weapon's own way.
  const preferred = virtue ?? attackVirtue({ name: item.name, description: item.system.description })
  const virtues = ['resolve', 'grace'].map(key => ({ key, label: L(`PUMPKINCOACH.Sheet.Virtue.${key}`), value: Number(actor.system.virtues?.[key]?.value) || 0 }))
  const esc = foundry.utils.escapeHTML
  const radio = v => `<label class="pc-attack-virtue"><input type="radio" name="virtue" value="${v.key}"${v.key === preferred ? ' checked' : ''}> ` +
    `${esc(F(v.key === 'grace' ? 'PUMPKINCOACH.Sheet.Roll.AttackRanged' : 'PUMPKINCOACH.Sheet.Roll.AttackAtHand', { virtue: v.label, value: v.value }))}</label>`
  // An Ailment on either Virtue is told; one on the Virtue ticked to start makes disadvantage the default.
  const ailing = ailmentHint(actor, ['resolve', 'grace'])
  const choice = await foundry.applications.api.DialogV2.wait({
    ...dialogWindow(F('PUMPKINCOACH.Sheet.Roll.AttackTitle', { weapon: item.name }), from),
    classes: dialogClasses(actor),
    content: `<p>${esc(L('PUMPKINCOACH.Sheet.Roll.AttackAsk'))}</p><div class="pc-attack-virtues">${virtues.map(radio).join('')}</div>${ailing.html}`,
    rejectClose: false,
    buttons: modeButtons((mode, _event, button) => ({ mode, virtue: button.form?.elements?.virtue?.value }), ailing.keys.includes(preferred) ? 'disadvantage' : 'normal')
  })
  if (!choice) return null
  const v = virtues.find(x => x.key === choice.virtue) ?? virtues.find(x => x.key === preferred)
  const attack = await new Roll(D20[choice.mode]).evaluate()
  const { success, critical, fumble } = attackOutcome(attack.total, v.value)
  const damageFormula = success ? (critical ? critFormula(formula) : formula) : null
  const damage = damageFormula ? await new Roll(damageFormula, item.getRollData()).evaluate() : null
  const { flavor, flag } = await rollCard('attack', {
    weapon: item.name, virtue: v.key, value: v.value, success, critical, fumble, damage: damage?.total ?? null, damageFormula, mode: choice.mode
  })
  const Message = foundry.utils.getDocumentClass('ChatMessage')
  const msg = new Message({
    author: game.user.id,
    speaker: speakerOf(actor),
    flavor,
    sound: CONFIG.sounds.dice,
    rolls: damage ? [attack, damage] : [attack],
    flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'attack', item: item.uuid, virtue: v.key, success, critical, fumble, damage: damage?.total ?? null } } }
  })
  msg.applyMode(game.settings.get('core', 'messageMode'))
  await Message.create(msg)
  return { attack, damage }
}

/** An item's die, rolled to the chat. */
export const rollItem = async item => {
  const formula = rollFormula(item.system.roll)
  if (!formula) return null
  const roll = await new Roll(formula, item.getRollData()).evaluate()
  const { flavor, flag } = await rollCard('item-roll', { name: item.name })
  // `heals`: a thing with uses and a die is a remedy, whose roll may be put on her Heart Points from the card (damage.mjs).
  await roll.toMessage({ speaker: speakerOf(item.actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'item', item: item.uuid, heals: Boolean(usesOf(item)) } } } })
  return roll
}

/**
 * The chat: a card's roll button rolls its item's die, for one who owns the item, since the roll
 * speaks as her. Others see no button where the item is at hand to ask; a click checks again.
 * Bound to every rendered message (main.mjs).
 */
export const bindChatCard = (_message, html) => {
  const root = html instanceof HTMLElement ? html : null
  for (const button of root?.querySelectorAll('button[data-pc-roll]') ?? []) {
    const known = foundry.utils.fromUuidSync(button.dataset.pcRoll, { strict: false })
    if (known && known.isOwner === false) {
      button.remove()
      continue
    }
    // The button's words in this reader's language, as the roll cards' (roll-cards.mjs).
    const label = button.querySelector('.pc-chat-roll-label')
    if (label && button.dataset.pcFormula) label.textContent = F('PUMPKINCOACH.Sheet.Roll.RollFormula', { formula: button.dataset.pcFormula })
    button.addEventListener('click', async event => {
      event.preventDefault()
      const item = await foundry.utils.fromUuid(button.dataset.pcRoll)
      if (!item) return ui.notifications.warn('PUMPKINCOACH.Sheet.Roll.ItemGone', { localize: true })
      if (!item.isOwner) return ui.notifications.warn('PUMPKINCOACH.Sheet.Roll.NotYours', { localize: true })
      return rollItem(item)
    })
  }
}
