/* global CONFIG, HTMLElement, Roll, foundry, game, ui */
/**
 * The sheet's dice, on Foundry's dice and in the chat: a Virtue test (a d20 at or under the Virtue,
 * with advantage keeping the lower of two and disadvantage the higher), a plain d20, a pool of d4s
 * or d6s, the Heart Dice (d4s, as the rulebook has them), the Gift Dice (whose doubles bring a Mishap, read from the GM's table), and an item's card
 * and damage roll. The cards are the system's own templates and classes (docs/design.md, Design decisions).
 */
import { FLAG_SCOPE, SYSTEM_ID, SYSTEM_PATH, SETTINGS } from '../constants.mjs'
import { armorLine, rollFormula } from '../system-fields.mjs'
import { D20, IMPROVISED, UNARMED, UNARMED_FORMULA, attackOutcome, critFormula, d20Outcome, improvisedFormula, modeButtons } from './attack.mjs'
import { askAttack, targetFold } from './attack-window.mjs'
import { doubles } from './gift-lookup.mjs'
import { bindDicePickers, dicePicker, pickerMax, pickerValue } from './dice-picker.mjs'
import { diceUpdate, giftKeys, heartKeys, sapOutcome, spendPatch, unspentOf } from './dice-track.mjs'
import { giftMishaps, giftSaps, giftView, mishapFor } from './gift-view.mjs'
import { rollFollowUps } from './mishap-rules.mjs'
import { bakeGoodie, goodieName, goodiesFor, pickGoodie } from './goodies.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { DIALOG_WIDTH, dialogClasses, dialogLead } from './theme.mjs'
import { postRollCard, postedCard, rollCard, speakerOf, withBadges } from './roll-cards.mjs'
import { ailmentHint, damageOn, traumaHint } from './damage.mjs'
import { usesOf } from './uses-rules.mjs'
import { armorParagraph } from './item-rows.mjs'
import { plural } from '../i18n.mjs'
import { withUndo, withUndoFor } from '../chat/undo.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const render = (name, data) => foundry.applications.handlebars.renderTemplate(`${SYSTEM_PATH}/templates/chat/${name}.hbs`, data)
const dialogWindow = (title, from) => ({ window: { title }, ...dialogBesideOf(from) })

/** The d20's glyph, on the sheet's test, d20 and attack buttons, and so on their dialogs' callouts (theme.mjs dialogLead). */
const D20_ICON = 'fa-solid fa-dice-d20'

/**
 * Asks how the d20 is rolled; the mode's key, or null when the dialog is dismissed. `preset` is the
 * way Enter takes: disadvantage while an Ailment weighs on the Virtue (damage.mjs ailmentHint), when
 * `ailing` says so, and its button glows (attack.mjs modeButtons). As wide as the Attack window
 * (DIALOG_WIDTH): with no width, DialogV2.wait grows the window to the callout's one long line
 * (the user's report, 2026-12-10).
 */
export const askD20 = ({ title, content, from, preset = 'normal', ailing = false } = {}) => foundry.applications.api.DialogV2.wait({
  ...dialogWindow(title, from),
  classes: dialogClasses(from?.actor),
  position: { width: DIALOG_WIDTH },
  content,
  rejectClose: false,
  buttons: modeButtons(null, preset, { ailing })
})

/**
 * The dice picker (dice-picker.mjs) under its label: `die` the glyph (d4 or d6), each die named by
 * its count of dice in the user's language, for a screen reader.
 */
export const pickerField = ({ label, name = 'count', max, value = 1, die = 'd6', zero = false, more = null }) =>
  `<div class="form-group pc-picker-group"><label>${foundry.utils.escapeHTML(label)}</label>` +
  `<div class="form-fields">${dicePicker({ name, max, value, die, zero, label, more, moreLabel: L('PUMPKINCOACH.Sheet.Roll.PickMore'), labelOf: n => n ? plural('PUMPKINCOACH.Sheet.Roll.PickDice', n) : L('PUMPKINCOACH.Sheet.Roll.PickNone') })}</div></div>`

/**
 * Asks how many dice to roll (1 to `max`, 12 at most) on the dice picker, one die picked at first
 * unless `value` says otherwise (the maintainer's ask, 2026-12-04); the count, or null when dismissed.
 * `more`, above `max`, adds the picker's dropdown up to that count, which is then the answer.
 */
const askDice = async ({ title, label, value = 1, from, max = 12, more = null, die = 'd6' } = {}) => {
  const top = pickerMax(max)
  const most = more ? Math.max(top, pickerMax(more)) : top
  const result = await foundry.applications.api.DialogV2.input({
    ...dialogWindow(title, from),
    classes: dialogClasses(from?.actor, 'pc-picker-dialog'),
    content: pickerField({ label, max: top, value, die, more }),
    rejectClose: false,
    render: (_event, dialog) => bindDicePickers(dialog.element),
    ok: { label: 'PUMPKINCOACH.Sheet.Roll.Roll', icon: 'fa-solid fa-dice' }
  })
  if (!result) return null
  return pickerValue({ max: most, value: result.more ?? result.count })
}

/** Whether spent dice are kept track of (the `track-dice` world setting; sheet/dice-track.mjs). */
export const trackDice = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.trackDice))

/** A test's callout: "Testing {virtue} against {value}:" in bold, then the rules (theme.mjs dialogLead). */
const testLead = (virtue, value) => dialogLead(L('PUMPKINCOACH.Sheet.Roll.VirtueAskRules'), D20_ICON, { lead: F('PUMPKINCOACH.Sheet.Roll.VirtueAskLead', { virtue, value }) })

/**
 * A Virtue test: the d20 at or under the Virtue's value succeeds; a natural 1 always succeeds and a 20
 * always fails. The card keeps the total and the Princess, so a friend's Heart Die may lower a failed
 * one (heart-help-card.mjs); `helps` starts empty. `defend`, a test asked for by a defend card
 * (defend.mjs: { card, target }), is tagged so, and posted for everyone, as that card is: the active
 * GM's client reads it from there onto the card's row.
 */
export const virtueTest = async (actor, virtue, { from, defend = null } = {}) => {
  const value = Number(actor.system.virtues?.[virtue]?.value) || 0
  const label = L(`PUMPKINCOACH.Sheet.Virtue.${virtue}`)
  // An Ailment on this Virtue: disadvantage is the dialog's default, and it says why (docs/design.md, Damage and Wounds).
  const ailing = ailmentHint(actor, [virtue])
  const mode = await askD20({
    title: F('PUMPKINCOACH.Sheet.Roll.VirtueTitle', { virtue: label }),
    content: testLead(label, value) + ailing.html,
    from,
    preset: ailing.keys.length ? 'disadvantage' : 'normal',
    ailing: ailing.keys.length > 0
  })
  if (!mode) return null
  const roll = await new Roll(D20[mode]).evaluate()
  const { success, natural } = d20Outcome(roll.total, value)
  const data = { virtue, value, success, natural, mode, total: roll.total, actorId: actor.id, helps: [] }
  const flags = { roll: { kind: 'virtue', virtue, value, success, natural, total: roll.total, actorId: actor.id }, ...(defend ? { defend } : {}) }
  await withUndoFor(actor, () => postRollCard(actor, roll, 'virtue-test', data, flags, defend ? { messageMode: 'public' } : {}))
  return roll
}

/**
 * A monster's or other character's SAVE, tested as a Virtue is: a d20 at or under it succeeds. The
 * core book gives them this one stat in place of the three Virtues. `mode` given, it is rolled so with
 * no dialog (a defend card's Roll the SAVEs, as initiative rolls them); `defend` tags it, and posts it
 * for everyone, as virtueTest's.
 */
export const saveTest = async (actor, { from, defend = null, mode: given = null } = {}) => {
  const value = Number(actor.system.save?.value) || 0
  const label = L('PUMPKINCOACH.Npc.Save')
  const mode = given in D20
    ? given
    : await askD20({
      title: F('PUMPKINCOACH.Sheet.Roll.VirtueTitle', { virtue: label }),
      content: testLead(label, value),
      from
    })
  if (!mode) return null
  const roll = await new Roll(D20[mode]).evaluate()
  const { success, natural } = d20Outcome(roll.total, value)
  const data = { virtue: 'save', value, success, natural, mode, total: roll.total }
  await postRollCard(actor, roll, 'virtue-test', data, { roll: { kind: 'save', value, success, natural }, ...(defend ? { defend } : {}) }, defend ? { messageMode: 'public' } : {})
  return roll
}

/** A d20 on its own, rolled one of the three ways. */
export const rollD20 = async (actor, { from } = {}) => {
  const mode = await askD20({ title: L('PUMPKINCOACH.Sheet.Roll.D20Title'), content: dialogLead(L('PUMPKINCOACH.Sheet.Roll.D20Ask'), D20_ICON), from })
  if (!mode) return null
  const roll = await new Roll(D20[mode]).evaluate()
  const { natural } = d20Outcome(roll.total, 0)
  await withUndoFor(actor, () => postRollCard(actor, roll, 'd20', { mode, natural }))
  return roll
}

/**
 * A pool of one die size (d4 or d6), as many as asked: six dice shown, one picked, and a dropdown up
 * to twelve (the user's ask, 2026-12-08; docs/design.md, Dice are counted on the dice).
 */
export const rollPool = async (actor, die, { count = 1, from } = {}) => {
  if (!/^d\d+$/.test(die)) return null
  const n = await askDice({ title: F('PUMPKINCOACH.Sheet.Roll.PoolTitle', { die }), label: F('PUMPKINCOACH.Sheet.Roll.PoolAsk', { die }), value: count, die, from, max: 6, more: 12 })
  if (!n) return null
  const roll = await new Roll(`${n}${die}`).evaluate()
  await withUndoFor(actor, () => postRollCard(actor, roll, 'pool', { formula: roll.formula }))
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
  const n = await askDice({ title: L('PUMPKINCOACH.Sheet.Roll.HeartDiceTitle'), label: F('PUMPKINCOACH.Sheet.Roll.HeartDiceAskLeft', { left }), value, max: left, die: 'd4', from })
  if (!n) return null
  const roll = await new Roll(`${n}d4`).evaluate()
  // Kept track of: the dice rolled are spent until a Rest; the card says so, and the change log keeps quiet.
  const spend = trackDice() ? spendPatch(actor.system.heartDice, heartKeys(actor), n) : null
  const data = { n, ...(spend ? { spent: spend.spent, short: spend.short } : {}) }
  // Kept for the GM's Undo (chat/undo.mjs), as every one of a Princess's own cards is.
  await withUndo(async () => {
    await postRollCard(actor, roll, 'heart-dice', data, { roll: { kind: 'heartDice', dice: n } })
    if (spend?.spent) await actor.update(diceUpdate('heartDice', spend.patch), { pcSilent: true })
  })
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

/** The Gift Dice dialog's choice for something else than a Special Ability (askGiftDice). */
const OTHER_ABILITY = 'other'

/**
 * Asks which ability the Gift Dice are for and how many to roll: { count, ability, targets } (ability
 * null for Other), or null when dismissed. The choice opens on "Select before rolling…" and Roll waits
 * for one; her unlocked Special Abilities come under their heading, then Other, last (the user's ask,
 * 2026-12-10). The warning below the choice is the dialogs' callout, the user's words. The dice are
 * aimed at her Foundry targets, read as Roll is pressed (attack-window.mjs targetFold, for the GM's
 * Apply on an ability that deals damage, area-damage.mjs); the dialog had a Target fold until then.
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
    `<div class="form-fields"><select name="ability"><option value="" selected disabled>${esc(L('PUMPKINCOACH.Sheet.Roll.GiftAbilityPick'))}</option>` +
    group('special', 'PUMPKINCOACH.Sheet.SpecialAbilities') +
    `<option value="${OTHER_ABILITY}">${esc(L('PUMPKINCOACH.Sheet.Roll.GiftAbilityOther'))}</option></select></div></div>` +
    dialogLead(L('PUMPKINCOACH.Sheet.Roll.GiftDiceWarn'), 'fa-solid fa-triangle-exclamation') +
    traumaHint(actor) + pickerField({ label: F('PUMPKINCOACH.Sheet.Roll.GiftDiceAskLeft', { left: top }), max: top, value, die: 'd6' })
  const result = await foundry.applications.api.DialogV2.input({
    ...dialogWindow(L('PUMPKINCOACH.Sheet.Roll.GiftDiceTitle'), from),
    classes: dialogClasses(actor, 'pc-picker-dialog'),
    content,
    rejectClose: false,
    render: (_event, dialog) => {
      const root = dialog.element
      bindDicePickers(root)
      // Roll waits for a choice (the user's ask, 2026-12-10).
      const select = root.querySelector('select[name="ability"]')
      const roll = root.querySelector('footer button[data-action="ok"]')
      const sync = () => { if (roll) roll.disabled = !select?.value }
      select?.addEventListener('change', sync)
      sync()
    },
    ok: {
      label: 'PUMPKINCOACH.Sheet.Roll.Roll',
      icon: 'fa-solid fa-dice',
      callback: (_event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    }
  })
  if (!result?.ability) return null
  const picked = abilities.find(a => a.id === result.ability)
  return { count: pickerValue({ max: top, value: result.count }), ability: picked ? { name: picked.name, text: picked.text } : null, targets: targetFold(actor).ticked }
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
  // Asked for without the dialog, the dice are aimed at her Foundry targets.
  const asked = count != null && ability !== undefined
    ? { count: Math.max(1, Math.min(left, Math.round(Number(count) || 1))), ability: ability?.name ? { name: String(ability.name), text: String(ability.text ?? '') } : null, targets: targetFold(actor).ticked }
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
  // this roll too, as a cast's Magic Mishap does (dice-track.mjs sapOutcome, which magic.mjs
  // castFrom shares).
  const { sapped, sappedNow, used } = sapOutcome({ faces, doubled, saps: giftSaps(actor), wasSapped: actor.system.sapped })
  // Kept track of: the dice showing 4 to 6 (3 to 6, sapped) are used up until a Rest, the others stay.
  const spend = trackDice() ? spendPatch(actor.system.giftDice, giftKeys(actor), used) : null
  // A Mishap's words are the GM's table's, kept as they are; the card's own words follow each reader's language.
  const data = {
    n,
    sum: roll.total,
    ...(asked.ability ? { ability: asked.ability } : {}),
    // Who it was aimed at, for the GM's Apply on an ability that deals damage (area-damage.mjs).
    ...(asked.ability && asked.targets?.length ? { targets: asked.targets } : {}),
    ...(baked ? { goodie: goodieName(baked.spell.name) } : {}),
    doubled,
    mishaps,
    sapped,
    sappedNow,
    ...(spend ? { spent: used, kept: n - used, short: spend.short } : {})
  }
  // What the Mishaps ask that the system can do, kept on the message for its buttons (mishap-card.mjs).
  const follow = damageOn() ? rollFollowUps(giftMishaps(actor), mishaps, { sum: roll.total, dice: n }) : []
  await withUndo(async () => {
    await postRollCard(actor, roll, 'gift-dice', data, { roll: { kind: 'giftDice', dice: n, doubles: doubled }, ...(follow.length ? { follow } : {}) })
    if (baked) await bakeGoodie(actor, { spell: baked.spell, sum: roll.total, dice: n })
    const update = { ...(spend?.spent ? diceUpdate('giftDice', spend.patch) : {}), ...(sappedNow ? { 'system.sapped': true } : {}) }
    if (Object.keys(update).length) await actor.update(update, { pcSilent: true })
  })
  return roll
}

// A card is stored for everyone who can see the message, so it never holds a secret block: core only
// hides one on screen, and the message's source would still carry it (review #3).
const enrich = (html, doc) => foundry.applications.ux.TextEditor.implementation.enrichHTML(html ?? '', {
  secrets: false, relativeTo: doc, rollData: doc.getRollData?.() ?? {}
})

/**
 * An item's card in the chat: its picture, name, description (an armor's or a shield's ending with the
 * Armor it gives: docs/design.md, The Armor line) and, when it has a die, a roll button.
 */
export const postItem = async (actor, item) => {
  const content = await render('item', {
    uuid: item.uuid,
    name: item.name,
    img: item.img,
    description: (await enrich(item.system.description, item)) + armorParagraph(item.system.armor, F),
    formula: rollFormula(item.system.roll)
  })
  return CONFIG.ChatMessage.documentClass.create({ speaker: speakerOf(actor), content, flags: { [FLAG_SCOPE]: { item: item.uuid } } })
}

/**
 * A Gift ability, or a Gift's own words, shown in the chat (the maintainer's ask, 2026-12-04): its
 * kind, name and words, the GM's tables' as they stand now; `text` may carry the tables' marks
 * (rulebook/marks.mjs BOLD, PARA), drawn as paragraphs and bold runs. A public card: no
 * message mode is applied, as an item's card. Its facts are kept on the card, the kind by its language
 * key (`kindKey`), so each reader's client draws it in their own language (roll-cards.mjs; Foundry review
 * #10: the kind was written in the poster's); `kind`, words already in a language, is kept as given.
 */
export const postAbility = async (actor, { name, text = '', kindKey = '', kind = '' }) => {
  if (!name) return null
  const kindOf = kindKey ? { kindKey: String(kindKey) } : kind ? { kind: String(kind) } : {}
  const { html, flag } = await postedCard('ability', { name: String(name), text: String(text ?? ''), ...kindOf })
  return CONFIG.ChatMessage.documentClass.create({ speaker: speakerOf(actor), content: html, flags: { [FLAG_SCOPE]: { card: flag } } })
}

/**
 * What an Attack window's answer attacks with: her thing (its name, die and roll data), Improvised (the
 * dice typed, a d4 when they cannot be rolled; named by nothing more since the user's ask of 2026-12-10,
 * so a new card says just Improvised attack, while an older card keeps its what-with) or Unarmed (1).
 * `kind` keeps the reader's word for the last two (roll-cards.mjs); null when her thing is gone.
 */
const attackWeapon = (actor, { weaponId, formula = '' }) => {
  if (weaponId === IMPROVISED) return { name: '', kind: IMPROVISED, formula: improvisedFormula(formula, f => Roll.validate(f)), item: null }
  if (weaponId === UNARMED) return { name: '', kind: UNARMED, formula: UNARMED_FORMULA, item: null }
  const item = actor.items.get(weaponId)
  const f = item ? rollFormula(item.system.roll) : ''
  return f ? { name: item.name, kind: null, formula: f, item } : null
}

/**
 * A Princess's attack (the user's ask, 2026-12-08; docs/design.md, Damage and Wounds: A Princess's
 * Attack window): the Attack window asks who, with what, which Virtue and how the d20 is rolled
 * (attack-window.mjs askAttack), opened on `item` when one is given (the Purse's d20, a hotbar macro,
 * with its `virtue`). The Virtue is tested; a hit rolls the damage once, for every target (the books
 * give an area one amount for all), two dice on a critical 1; a 20 always misses. One card carries
 * both rolls and the targets, made as core's Roll#toMessage makes a message, so the user's message mode
 * applies; the GM's Apply on a hit hits the targets it names (damage.mjs applyDamageCard). The card keeps
 * what a friend's Heart Die needs (heart-help-card.mjs; the user's ask, 2026-12-10): the d20 kept, its
 * natural 1 or 20, the Princess, the helps, and the weapon's die, so a miss a help makes a hit has its
 * damage rolled then.
 */
export const weaponAttack = async (actor, item = null, { from, virtue } = {}) => {
  const choice = await askAttack(actor, { weaponId: item?.id, virtue, from })
  if (!choice) return null
  const weapon = attackWeapon(actor, choice)
  if (!weapon) {
    ui.notifications.warn('PUMPKINCOACH.Attack.Gone', { localize: true })
    return null
  }
  const v = ['resolve', 'grace'].includes(choice.virtue) ? choice.virtue : 'resolve'
  const value = Number(actor.system.virtues?.[v]?.value) || 0
  const attack = await new Roll(D20[choice.mode] ?? D20.normal).evaluate()
  const { success, critical, fumble } = attackOutcome(attack.total, value)
  const { natural } = d20Outcome(attack.total, value)
  const damageFormula = success ? (critical ? critFormula(weapon.formula) : weapon.formula) : null
  const damage = damageFormula ? await new Roll(damageFormula, weapon.item?.getRollData() ?? {}).evaluate() : null
  // Read before the message is made from the rolls (ChatMessage takes the list it is given).
  const total = damage?.total ?? null
  const targets = (choice.targets ?? []).filter(t => t?.value).map(t => ({ value: String(t.value), name: String(t.name ?? '') }))
  const { flavor, flag } = await rollCard('attack', withBadges(actor, 'attack', {
    weapon: weapon.name,
    // Improvised and Unarmed are named in each reader's words, and so is what a hit by them is from.
    ...(weapon.kind ? { weaponKind: weapon.kind, sourceKey: weapon.kind } : {}),
    virtue: v,
    value,
    success,
    critical,
    fumble,
    damage: total,
    damageFormula,
    mode: choice.mode,
    total: attack.total,
    natural,
    actorId: actor.id,
    helps: [],
    weaponFormula: weapon.formula,
    ...(targets.length ? { targets } : {})
  }))
  const Message = foundry.utils.getDocumentClass('ChatMessage')
  const msg = new Message({
    author: game.user.id,
    speaker: speakerOf(actor),
    flavor,
    sound: CONFIG.sounds.dice,
    rolls: damage ? [attack, damage] : [attack],
    flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'attack', item: weapon.item?.uuid ?? null, virtue: v, success, critical, fumble, damage: total } } }
  })
  msg.applyMode(game.settings.get('core', 'messageMode'))
  await withUndoFor(actor, () => Message.create(msg))
  return { attack, damage }
}

/** An item's die, rolled to the chat. */
export const rollItem = async item => {
  const formula = rollFormula(item.system.roll)
  if (!formula) return null
  const roll = await new Roll(formula, item.getRollData()).evaluate()
  // `heals`: a thing with uses and a die is a remedy, whose roll may be put on her Heart Points from the card (damage.mjs).
  await withUndoFor(item.actor, () => postRollCard(item.actor, roll, 'item-roll', { name: item.name }, { roll: { kind: 'item', item: item.uuid, heals: Boolean(usesOf(item)) } }))
  return roll
}

/**
 * The chat: a card's roll button rolls its item's die, for one who owns the item, since the roll
 * speaks as her. Others see no button where the item is at hand to ask; a click checks again. The card's own
 * words, the button's and the Armor line's, are in this reader's language.
 * Bound to every rendered message (main.mjs).
 */
export const bindChatCard = (_message, html) => {
  const root = html instanceof HTMLElement ? html : null
  for (const line of root?.querySelectorAll('.pc-armor-line[data-pc-armor]') ?? []) {
    const words = armorLine(line.dataset.pcArmor, F)
    if (words) line.textContent = words
  }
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
