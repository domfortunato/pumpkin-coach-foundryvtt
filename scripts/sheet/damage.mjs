/* global CONFIG, Roll, document, foundry, game, ui */
/**
 * Damage, Wounds, healing and first aid at work (damage-rules.mjs holds the rules; docs/design.md,
 * Damage and Wounds). Air Bladder's damage, ported: a damage roll's card carries an Apply control
 * for the Game Master alone, who picks the Princesses that take it; each takes it once, her Armor
 * off it, and a card of her own tells what landed. A Princess who falls to 0 Heart Points rolls on
 * the GM's Wounded table at once, and what its row marks (an Ailment, a Trauma) is marked. The
 * dashboard's Damage page rolls a formula and applies it the same way.
 *
 * The system's own, where Air Bladder has nothing: a thing with uses and a die (a potion) heals
 * the Princess who rolled it from its card, and a Princess at 0 is given first aid from her sheet.
 */
import { FLAG_SCOPE, SETTINGS, SYSTEM_ID } from '../constants.mjs'
import { worldServices } from '../chargen/create.mjs'
import { BOOK_TABLES } from '../rulebook/catalogue.mjs'
import { worldTable } from '../rulebook/world-tables.mjs'
import { serial } from '../serial.mjs'
import { AILMENTS, TRAUMA } from '../system-fields.mjs'
import { d20Outcome } from './attack.mjs'
import { AILMENT_OF, afterDamage, ailmentFor, canFirstAid, damageTaken, nextTrauma, woundEffects } from './damage-rules.mjs'
import { healed } from './dice-track.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { postedCard, rollCard } from './roll-cards.mjs'
import { dialogClasses } from './theme.mjs'
import { withUndo } from '../chat/undo.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))
const speakerOf = actor => CONFIG.ChatMessage.documentClass.getSpeaker({ actor })

/** The Wounded table, by the catalogue's name, and what each of its rows marks on her. */
export const WOUNDED_TABLE = 'Wounded'
const WOUND_EFFECTS = BOOK_TABLES.find(s => s.name === WOUNDED_TABLE)?.effects ?? {}

/** The message flags: who a damage card was applied to, and that a healing card was used. */
export const DAMAGE_APPLIED = 'damageApplied'
export const HEAL_APPLIED = 'healApplied'

/** The feature's one switch (docs/design.md: one setting per feature). */
export const damageOn = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.damage))

/**
 * The Ailments that weigh on the Virtues given, hers: `keys` the Virtues so weighed on, `html` a line
 * for a roll's dialog saying why disadvantage is its default. Nothing while the feature is off.
 */
export const ailmentHint = (actor, virtues) => {
  if (!damageOn()) return { keys: [], html: '' }
  const keys = virtues.filter(v => ailmentFor(AILMENT_OF, actor.system.ailments, v))
  const lines = keys.map(v => `<p class="pc-hint pc-ailing"><i class="fa-solid fa-face-dizzy" aria-hidden="true"></i> ${esc(F('PUMPKINCOACH.Sheet.Roll.Ailing', { ailment: L(`PUMPKINCOACH.Sheet.Ailment.${AILMENT_OF[v]}`), virtue: L(`PUMPKINCOACH.Sheet.Virtue.${v}`) }))}</p>`)
  return { keys, html: lines.join('') }
}

/** A line for the Gift Dice and casting dialogs while she has a Trauma marked: a reminder, never a refusal. */
export const traumaHint = actor => damageOn() && TRAUMA.some(k => actor.system.trauma?.[k])
  ? `<p class="pc-hint pc-ailing"><i class="fa-solid fa-heart-crack" aria-hidden="true"></i> ${esc(L('PUMPKINCOACH.Sheet.Roll.TraumaHint'))}</p>`
  : ''

/** The Princesses, by name. */
const princesses = () => game.actors.filter(a => a.type === 'character').sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))

export const speakerFor = speakerOf

/** A card with no roll, made as core's Roll#toMessage makes one, so the user's message mode applies (a Mishap's follow-up's too). */
export const postCard = async (actor, name, data) => {
  const { html, flag } = await postedCard(name, data)
  const Message = foundry.utils.getDocumentClass('ChatMessage')
  const msg = new Message({ author: game.user.id, speaker: speakerOf(actor), content: html, flags: { [FLAG_SCOPE]: { card: flag } } })
  msg.applyMode(game.settings.get('core', 'messageMode'))
  return Message.create(msg)
}

/* -------------------------------------------- */
/*  Wounded                                      */
/* -------------------------------------------- */

/** The table's formula, or one die over its rows when the GM's cannot be rolled. */
const formulaOf = (table, rows) => {
  const own = String(table?.formula ?? '').trim()
  return own && Roll.validate(own) ? own : `1d${Math.max(...rows.map(r => Number(r.range?.[1]) || 1))}`
}

/**
 * Roll on the GM's Wounded table for a Princess who fell to 0: the row's words on a card, and what
 * the row marks (damage-rules.mjs woundEffects) marked on her. With the table not built, the card
 * says to roll in the book.
 */
export const rollWounded = async actor => {
  if (!actor?.isOwner) return null
  const rows = worldServices().rows(WOUNDED_TABLE)
  if (!rows) return postCard(actor, 'wounded', { name: actor.name, unbuilt: true })
  return serial(`wounds:${actor.uuid}`, () => withUndo(async () => {
    const roll = await new Roll(formulaOf(worldTable(WOUNDED_TABLE), rows)).evaluate({ allowInteractive: false })
    const hit = await worldServices().draw(WOUNDED_TABLE, { value: roll.total })
    const row = Number(hit?.range?.[0])
    const effects = woundEffects(WOUND_EFFECTS, row)
    const ailments = effects.ailments.filter(k => AILMENTS.includes(k) && !actor.system.ailments?.[k])
    const traumaKey = effects.trauma ? nextTrauma(actor.system.trauma, TRAUMA) : null
    const update = {
      ...Object.fromEntries(ailments.map(k => [`system.ailments.${k}`, true])),
      ...(traumaKey ? { [`system.trauma.${traumaKey}`]: true } : {})
    }
    if (Object.keys(update).length) await actor.update(update, { pcSilent: true })
    const data = { name: actor.name, total: roll.total, row: Number.isInteger(row) ? row : null, wound: hit?.name ?? '', text: hit?.description ?? '', ailments, trauma: Boolean(traumaKey) }
    const { flavor, flag } = await rollCard('wounded', data)
    await roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'wounded' } } } })
    return data
  }))
}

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
 * Fallen to 0 without that Trauma, she rolls on the Wounded table.
 * @returns {Promise<{taken: number, hp: number, wounded: boolean, trauma: boolean}|null>}
 */
export const applyDamage = async (actor, { amount, physical = true, ignoreArmor = false, source = '', sourceKey = '' } = {}) => {
  if (!actor?.isOwner) return null
  // One Undo for the hit and the Wounded roll it brings (chat/undo.mjs: an action inside another joins it).
  return withUndo(async () => {
    const landed = await serial(`hp:${actor.uuid}`, async () => {
      const hp = Number(actor.system.hp?.value) || 0
      const max = Number(actor.system.hp?.max) || 0
      const hit = damageTaken({ amount, armor: Number(actor.system.armor?.value) || 0, physical, ignoreArmor })
      const after = afterDamage({ hp, max, taken: hit.taken })
      const traumaKey = after.trauma ? nextTrauma(actor.system.trauma, TRAUMA) : null
      const update = { ...(after.hp !== hp ? { 'system.hp.value': after.hp } : {}), ...(traumaKey ? { [`system.trauma.${traumaKey}`]: true } : {}) }
      if (Object.keys(update).length) await actor.update(update, { pcSilent: true })
      await postCard(actor, 'damage-taken', {
        name: actor.name, ...fromData(source, sourceKey), raw: hit.raw, armor: hit.armor, taken: hit.taken, ignoreArmor: Boolean(ignoreArmor && physical), hp: after.hp, max, wounded: after.wounded, trauma: after.trauma
      })
      return { taken: hit.taken, ...after }
    })
    if (landed?.wounded && !landed.trauma) await rollWounded(actor)
    return landed
  })
}

/** The damage a card may be applied for: its roll's total, read off the message, never its HTML. */
const damageOfCard = message => {
  const name = message?.getFlag?.(FLAG_SCOPE, 'card')?.name
  if (name !== 'damage' && name !== 'item-roll') return null
  // A Princess's own thing rolled is hers to use (a potion heals her): no damage to hand out.
  if (name === 'item-roll' && game.actors.get(message.speaker?.actor)?.type === 'character') return null
  const total = Number(message.rolls?.[0]?.total)
  return Number.isFinite(total) ? total : null
}

/** Asks who takes the hit, and how: nobody ticked to start. { ids, physical, ignoreArmor }, or null. */
const askDamageTargets = async ({ amount, from } = {}) => {
  const list = princesses()
  if (!list.length) {
    ui.notifications.warn('PUMPKINCOACH.Damage.NoPrincesses', { localize: true })
    return null
  }
  const rows = list.map(a => `<label class="checkbox pc-damage-target"><input type="checkbox" name="target" value="${a.id}"> ${esc(a.name)}</label>`).join('')
  const answer = await foundry.applications.api.DialogV2.input({
    window: { title: F('PUMPKINCOACH.Damage.PickTitle', { amount }) },
    ...dialogBesideOf(from),
    classes: dialogClasses(null, 'pc-damage-dialog'),
    content: `<p>${esc(L('PUMPKINCOACH.Damage.PickAsk'))}</p><div class="pc-damage-targets">${rows}</div>${howFields()}`,
    rejectClose: false,
    ok: { label: 'PUMPKINCOACH.Damage.Apply', icon: 'fa-solid fa-burst' }
  })
  if (!answer) return null
  const ids = [answer.target].flat().filter(Boolean)
  return ids.length ? { ids, physical: Boolean(answer.physical), ignoreArmor: Boolean(answer.ignoreArmor) } : null
}

/** The two boxes that say how a hit lands: from a physical source (Armor counts), and ignoring Armor. */
export const howFields = () =>
  `<div class="form-group"><label class="checkbox"><input type="checkbox" name="physical" checked> ${esc(L('PUMPKINCOACH.Damage.Physical'))}</label></div>` +
  `<div class="form-group"><label class="checkbox"><input type="checkbox" name="ignoreArmor"> ${esc(L('PUMPKINCOACH.Damage.IgnoreArmor'))}</label></div>`

/** The cards whose apply is under way on this client: a second click while the picker is open does nothing. */
const applying = new Set()

/**
 * Apply a damage card to the Princesses given, once: the Game Master's alone. With none given, the
 * picker asks. The card is stamped with who took what, which is what shows it spent and what
 * refuses a second apply.
 * @param {ChatMessage} message
 * @param {{ids?: string[], physical?: boolean, ignoreArmor?: boolean, from?: object}} [options]
 * @returns {Promise<object[]>}  what landed, one for each Princess; [] when nothing was applied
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
    let how = { ids: [...ids], physical, ignoreArmor }
    if (!how.ids.length) how = await askDamageTargets({ amount, from })
    if (!how) return []
    // What it is from, for each Princess's card: the damage card's source or the thing's name, or the
    // key of the system's words (a Mishap's damage reaching those near her).
    const card = message.getFlag(FLAG_SCOPE, 'card')?.data
    const source = String(card?.source || card?.name || '')
    const sourceKey = String(card?.sourceKey ?? '')
    // One Undo for the whole apply: every Princess's hit, and the card's stamp, so it may be applied again.
    return await withUndo(async () => {
      const applied = []
      for (const id of how.ids) {
        const actor = game.actors.get(id)
        if (actor?.type !== 'character') continue
        const landed = await applyDamage(actor, { amount, physical: how.physical, ignoreArmor: how.ignoreArmor, source, sourceKey })
        if (landed) applied.push({ id, taken: landed.taken })
      }
      if (applied.length) await message.setFlag(FLAG_SCOPE, DAMAGE_APPLIED, { applied })
      return applied
    })
  } finally {
    applying.delete(message.id)
  }
}

/**
 * The dashboard's Damage page (Air Bladder's, ported): roll what the Game Master typed and post it
 * as a damage card; with Princesses ticked, apply it to them at once through the card's own apply.
 * Nothing while Damage and Wounds is off: a dashboard left open when it was turned off, or a caller
 * of this export, rolls nothing.
 * @returns {Promise<ChatMessage|null>}
 */
export const rollDashboardDamage = async ({ source = '', formula = '', ids = [], physical = true, ignoreArmor = false } = {}) => {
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
  const roll = await new Roll(dice).evaluate()
  const { flavor, flag } = await rollCard('damage', { source: String(source ?? '').trim() })
  const message = await roll.toMessage({ flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'damage' } } } })
  if (message && ids.length) await applyDamageCard(message, { ids, physical, ignoreArmor })
  return message
}

/* -------------------------------------------- */
/*  Healing and first aid                        */
/* -------------------------------------------- */

/** Heal a Princess by an amount, never past her maximum, and say so on a card (what healed her: fromData). */
export const applyHeal = async (actor, amount, { source = '', sourceKey = '' } = {}) => {
  if (!actor?.isOwner) return null
  return serial(`hp:${actor.uuid}`, () => withUndo(async () => {
    const hp = Number(actor.system.hp?.value) || 0
    const max = Number(actor.system.hp?.max) || 0
    const now = healed(hp, max, amount)
    if (now !== hp) await actor.update({ 'system.hp.value': now }, { pcSilent: true })
    await postCard(actor, 'healed', { name: actor.name, ...fromData(source, sourceKey), healed: now - hp, hp: now, max })
    return { healed: now - hp, hp: now }
  }))
}

/** The healing a card may be used for: a Princess's thing with uses, rolled (rolls.mjs rollItem marks it). */
const healOfCard = message => {
  const roll = message?.getFlag?.(FLAG_SCOPE, 'roll')
  if (roll?.kind !== 'item' || !roll.heals) return null
  const actor = game.actors.get(message.speaker?.actor)
  const total = Number(message.rolls?.[0]?.total)
  return actor?.type === 'character' && Number.isFinite(total) ? { actor, total } : null
}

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
  const D20 = { advantage: '2d20kl', normal: '1d20', disadvantage: '2d20kh' }
  const read = (mode, _event, button) => ({ mode, helper: button.form?.elements?.helper?.value ?? '', kit: Boolean(button.form?.elements?.kit?.checked) })
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: F('PUMPKINCOACH.FirstAid.Title', { name: actor.name }) },
    ...dialogBesideOf(from),
    classes: dialogClasses(actor),
    content: `<p>${esc(L('PUMPKINCOACH.FirstAid.Ask'))}</p>` +
      (helpers.length ? `<div class="form-group"><label>${esc(L('PUMPKINCOACH.FirstAid.Who'))}</label><div class="form-fields"><select name="helper">${options}</select></div></div>` : `<p class="pc-hint">${esc(L('PUMPKINCOACH.FirstAid.NoHelper'))}</p>`) +
      `<div class="form-group"><label class="checkbox"><input type="checkbox" name="kit"> ${esc(L('PUMPKINCOACH.FirstAid.Kit'))}</label></div>`,
    rejectClose: false,
    buttons: Object.keys(D20).map(mode => ({ action: mode, label: `PUMPKINCOACH.Sheet.Roll.${mode}`, default: mode === 'normal', type: mode === 'normal' ? 'submit' : 'button', callback: (event, button) => read(mode, event, button) }))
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
  return serial(`hp:${actor.uuid}`, () => withUndo(async () => {
    const still = canFirstAid({ hp: actor.system.hp?.value, max: actor.system.hp?.max })
    if (success && still) await actor.update({ 'system.hp.value': 1 }, { pcSilent: true })
    const data = { name: actor.name, helper: helper?.name ?? '', kit: Boolean(answer.kit), success, value, mode: answer.mode }
    if (roll) {
      const { flavor, flag } = await rollCard('first-aid', data)
      await roll.toMessage({ speaker: speakerOf(helper), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'firstAid' } } } })
    } else await postCard(actor, 'first-aid', data)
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
 * Heal for its author or a GM who owns the Princess, or that it was used.
 */
export const bindDamageCard = (message, html) => {
  if (!damageOn()) return
  const box = html?.querySelector?.('.pc-chat')
  if (!box || box.querySelector('.pc-card-control, .pc-card-applied')) return
  const list = game.i18n.getListFormatter({ type: 'conjunction' })
  if (damageOfCard(message) != null) {
    const spent = message.getFlag(FLAG_SCOPE, DAMAGE_APPLIED)
    if (spent) {
      const names = (spent.applied ?? []).map(a => F('PUMPKINCOACH.Damage.AppliedOne', { name: game.actors.get(a.id)?.name ?? '?', taken: a.taken }))
      box.append(stamp(F('PUMPKINCOACH.Damage.AppliedTo', { names: list.format(names) })))
    } else if (game.user.isGM) {
      const button = control('pc-damage-apply', 'fa-solid fa-burst', L('PUMPKINCOACH.Damage.Apply'))
      button.dataset.tooltipText = L('PUMPKINCOACH.Damage.ApplyTip')
      button.addEventListener('click', () => applyDamageCard(message))
      box.append(button)
    }
    return
  }
  const heal = healOfCard(message)
  if (!heal) return
  if (message.getFlag(FLAG_SCOPE, HEAL_APPLIED)) {
    box.append(stamp(F('PUMPKINCOACH.Heal.Applied', { name: heal.actor.name })))
  } else if (heal.actor.isOwner && (message.isAuthor || game.user.isGM)) {
    const button = control('pc-heal-apply', 'fa-solid fa-heart-circle-plus', F('PUMPKINCOACH.Heal.Apply', { name: heal.actor.name, amount: heal.total }))
    button.addEventListener('click', async () => {
      if (message.getFlag(FLAG_SCOPE, HEAL_APPLIED) || applying.has(message.id)) return
      applying.add(message.id)
      try {
        await withUndo(async () => {
          const card = message.getFlag(FLAG_SCOPE, 'card')?.data
          const done = await applyHeal(heal.actor, heal.total, { source: card?.name ?? '', sourceKey: card?.sourceKey ?? '' })
          if (done) await message.setFlag(FLAG_SCOPE, HEAL_APPLIED, true)
        })
      } finally {
        applying.delete(message.id)
      }
    })
    box.append(button)
  }
}
