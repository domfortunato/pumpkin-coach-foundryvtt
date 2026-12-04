/* global CONFIG, Roll, foundry, game, ui */
/**
 * Rest and Picnic, the sheet's two buttons while spent dice are kept track of (the `track-dice`
 * setting; the maintainer's asks, 2026-12-02, by the core book's rules):
 * - a Rest fills her Heart Points and gives back every spent Gift Die and her spent Level Heart
 *   Dice; her Bonus Die and Self-Care dice stay spent (the maintainer's ruling, 2026-12-04);
 * - a Picnic spends the Heart Dice she chooses, rolls them and heals their sum, up to her maximum,
 *   and gives no dice back;
 * - each eats one meal from her Purse, and warns when she has none (it still goes ahead: the GM may
 *   allow it); each may end her Ailments, which the book leaves to the GM, so the dialog asks.
 * Each posts a card of its own in each reader's language, so its writes keep the change log quiet.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { bySortThenName } from '../chargen/order.mjs'
import { AILMENTS, GIFT_DICE, LEVEL_HEART } from '../system-fields.mjs'
import { serial } from '../serial.mjs'
import { healed, mealOf, restPatch, spendPatch, unspentOf } from './dice-track.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { postedCard, rollCard } from './roll-cards.mjs'
import { diceUpdate, heartKeys, heartSources, pickerField } from './rolls.mjs'
import { bindDicePickers } from './dice-picker.mjs'
import { dialogClasses } from './theme.mjs'
import { spoilGoodies } from './goodies.mjs'
import { withUndo } from '../chat/undo.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))
const speakerOf = actor => CONFIG.ChatMessage.documentClass.getSpeaker({ actor })

/** Her Ailments, all ended. */
const ailmentsEnded = () => Object.fromEntries(AILMENTS.map(k => [`system.ailments.${k}`, false]))

/** The dialog's box for ending her Ailments, shown only while she has one; unticked, the GM's call. */
const ailmentBox = actor => AILMENTS.some(k => actor.system.ailments?.[k])
  ? `<div class="form-group"><label class="checkbox"><input type="checkbox" name="ailments"> ${esc(L('PUMPKINCOACH.Rest.EndAilments'))}</label></div>`
  : ''

/** Ask, beside the sheet and in her theme; the form's values, or null when dismissed. */
/**
 * The Princesses with a Rest or Picnic dialog open on this client: one at a time each, so a double click
 * opens one dialog, not two that would each eat a meal and post a card (review #5). A second press while
 * one is open does nothing.
 */
const asking = new Set()

const ask = async (actor, { title, content, label, icon, from }) => {
  if (asking.has(actor.uuid)) return null
  asking.add(actor.uuid)
  try {
    return await foundry.applications.api.DialogV2.input({
      window: { title },
      ...dialogBesideOf(from),
      classes: dialogClasses(actor),
      content,
      rejectClose: false,
      render: (_event, dialog) => bindDicePickers(dialog.element),
      ok: { label, icon }
    })
  } finally {
    asking.delete(actor.uuid)
  }
}

/** Eat one meal of her first food with any left; its name, or null (with a warning) when she has none. */
const eatMeal = async actor => {
  const items = actor.items.contents.slice().sort(bySortThenName(game.i18n.lang))
  const meal = mealOf(items)
  if (!meal) {
    ui.notifications.warn('PUMPKINCOACH.Rest.NoFoodWarn', { format: { name: actor.name } })
    return null
  }
  await meal.item.update(meal.patch, { pcSilent: true })
  return meal.item.name
}

/** A card with no roll, made as core's Roll#toMessage makes one, so the user's message mode applies. */
const postCard = async (actor, name, data) => {
  const { html, flag } = await postedCard(name, data)
  const Message = foundry.utils.getDocumentClass('ChatMessage')
  const msg = new Message({ author: game.user.id, speaker: speakerOf(actor), content: html, flags: { [FLAG_SCOPE]: { card: flag } } })
  msg.applyMode(game.settings.get('core', 'messageMode'))
  return Message.create(msg)
}

/** A Rest: Heart Points full, spent dice back, a meal eaten, her Ailments ended if asked. */
export const restPrincess = async (actor, { from } = {}) => {
  if (!actor?.isOwner) return null
  const answer = await ask(actor, {
    title: F('PUMPKINCOACH.Rest.Title', { name: actor.name }),
    content: `<p>${esc(L('PUMPKINCOACH.Rest.Ask'))}</p>${ailmentBox(actor)}`,
    label: 'PUMPKINCOACH.Rest.Button',
    icon: 'fa-solid fa-bed',
    from
  })
  if (!answer) return null
  return serial(`hp:${actor.uuid}`, () => withUndo(async () => {
    const sys = actor.system
    const hp = Number(sys.hp?.value) || 0
    const max = Number(sys.hp?.max) || 0
    // Only her Level dice come back; the Bonus Die and the Self-Care dice she spent stay spent.
    const heart = restPatch(sys.heartDice, LEVEL_HEART)
    const { bonus, care } = heartSources(sys)
    const kept = [...bonus, ...care].filter(k => sys.heartDice?.[k]).length
    const gift = restPatch(sys.giftDice, GIFT_DICE)
    const now = max > 0 ? Math.max(hp, max) : hp
    const ailments = Boolean(answer.ailments)
    await actor.update({
      'system.hp.value': now,
      ...diceUpdate('heartDice', heart.patch),
      ...diceUpdate('giftDice', gift.patch),
      ...(ailments ? ailmentsEnded() : {})
    }, { pcSilent: true })
    const meal = await eatMeal(actor)
    // The goodies she holds lose their potency (goodies.mjs).
    const spoiled = await spoilGoodies(actor)
    await postCard(actor, 'rest', { name: actor.name, hp: now, max, healed: now - hp, heart: heart.back, gift: gift.back, kept, meal, ailments, spoiled: spoiled.length })
    return { hp: now, heart: heart.back, gift: gift.back, meal }
  }))
}

/**
 * A Picnic: the Heart Dice she chooses spent and rolled, their sum healed up to her maximum, a meal
 * eaten, her Ailments ended if asked. With no Heart Die left she may still picnic, for the meal.
 * The count offered at first is what would fill her up on an average roll (2.5 a die), at least one.
 */
export const picnicPrincess = async (actor, { from } = {}) => {
  if (!actor?.isOwner) return null
  const keys = heartKeys(actor)
  const unspent = unspentOf(actor.system.heartDice, keys)
  const missing = Math.max(0, (Number(actor.system.hp?.max) || 0) - (Number(actor.system.hp?.value) || 0))
  const offer = Math.max(1, Math.min(unspent, Math.ceil(missing / 2.5)))
  // The Heart Dice's picker (the maintainer's ask, 2026-12-04), which may be cleared to spend none.
  const diceField = unspent > 0
    ? pickerField({ label: F('PUMPKINCOACH.Picnic.HowMany', { unspent }), name: 'dice', max: unspent, value: offer, die: 'd4', zero: true })
    : `<p>${esc(L('PUMPKINCOACH.Picnic.NoDiceAsk'))}</p>`
  const answer = await ask(actor, {
    title: F('PUMPKINCOACH.Picnic.Title', { name: actor.name }),
    content: `<p>${esc(L('PUMPKINCOACH.Picnic.Ask'))}</p>${diceField}${ailmentBox(actor)}`,
    label: 'PUMPKINCOACH.Picnic.Button',
    icon: 'fa-solid fa-sandwich',
    from
  })
  if (!answer) return null
  return serial(`hp:${actor.uuid}`, () => withUndo(async () => {
    const sys = actor.system
    const left = unspentOf(sys.heartDice, heartKeys(actor))
    const dice = Math.max(0, Math.min(left, Math.round(Number(answer.dice) || 0)))
    const hp = Number(sys.hp?.value) || 0
    const max = Number(sys.hp?.max) || 0
    const roll = dice > 0 ? await new Roll(`${dice}d4`).evaluate() : null
    const now = healed(hp, max, roll?.total ?? 0)
    const spend = spendPatch(sys.heartDice, heartKeys(actor), dice)
    const ailments = Boolean(answer.ailments)
    await actor.update({
      'system.hp.value': now,
      ...diceUpdate('heartDice', spend.patch),
      ...(ailments ? ailmentsEnded() : {})
    }, { pcSilent: true })
    const meal = await eatMeal(actor)
    const data = { name: actor.name, dice, hp: now, max, healed: now - hp, meal, ailments }
    if (roll) {
      const { flavor, flag } = await rollCard('picnic', data)
      await roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'picnic', dice } } } })
    } else await postCard(actor, 'picnic', data)
    return { dice, hp: now, meal }
  }))
}
