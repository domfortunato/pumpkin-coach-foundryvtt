/* global Roll, foundry, game, ui */
/**
 * Casting, on Foundry's dice and in the chat (Air Bladder's cast flow, `module/grimoire.js`, in this
 * book's rules: magic-rules.mjs). One dialog picks the page (when the thing has pages) and how many
 * dice; one card, in each reader's language (roll-cards.mjs `spell`), carries the spell's name, its
 * range, the Virtue a target tests, its text with [DICE] and [SUM] filled in, what was spent, and on
 * doubles the Magic Mishap read from the GM's own table by the doubled face.
 *
 * What is spent, when spent dice are kept track of (the `track-dice` setting): her own Gift Dice
 * for a grimoire or a spell she knows, 4 to 6 ticked as the Gift Dice roll ticks them; a thing's own
 * dice on the thing (`relicDice`), until its recharge; a scroll's one use, always, since a used-up
 * sigil is the scroll's whole rule, not bookkeeping. A spell cast at will spends nothing: it asks
 * nothing, rolls two dice and touches none of the caster's (docs/design.md, Spells cast at will).
 *
 * Also here: writing a spell into a grimoire (Air Bladder's Transmute, for a spell, never a
 * scroll), taking a page out, and a thing's recharge.
 *
 * Anyone who is no Princess casts as she does (the maintainer's ruling, 2026-12-04; docs/design.md,
 * Magic for anyone who is no Princess), with the Gift Dice the GM gave them (dice-track.mjs giftKeys), but
 * their card keeps no Undo record and carries no Mishap follow-ups, words their dice as theirs, and
 * is whispered to the Game Masters (castMessageMode).
 */
import { worldServices } from '../rulebook/world-rows.mjs'
import { ITEM_TYPES } from '../system-fields.mjs'
import { serial } from '../serial.mjs'
import { ALL_SPECS } from '../rulebook/catalogue.mjs'
import { diceUpdate, giftKeys, sapOutcome, spendPatch } from './dice-track.mjs'
import { doubles, fillTokens } from './gift-lookup.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { AT_WILL_DICE, MAGIC_MISHAPS_TABLE, castDiceLeft, castMessageMode, castMax, castRefusal, castSource, castSpell, castsAsPrincess, ownKeys, pagesOf, takesPages, withPage, withoutPage } from './magic-rules.mjs'
import { postRollCard } from './roll-cards.mjs'
import { pickerField, trackDice } from './rolls.mjs'
import { bindDicePickers, pickerValue } from './dice-picker.mjs'
import { dialogClasses } from './theme.mjs'
import { bindTargetFold, readTargets, releaseTargetFold, targetFold } from './attack-window.mjs'
import { damageOn, traumaHint } from './damage.mjs'
import { rollFollowUps } from './mishap-rules.mjs'
import { eatGoodie } from './goodies.mjs'
import { withUndoFor } from '../chat/undo.mjs'
import { refuseNoSource } from '../piles/pile.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/** The Magic Mishap for a doubled face, from the GM's table, or null when it is not built or has no such row. */
const magicMishap = (face, { sum, dice }) => {
  const row = (worldServices().rows(MAGIC_MISHAPS_TABLE) ?? []).find(r => r.range[0] <= face && face <= r.range[1])
  return row ? { name: row.name, text: fillTokens(row.description, { sum, dice }) } : null
}

/** The catalogue's spec of the Magic Mishaps table: its Mishap that saps her (`saps`) and its follow-ups (`mishaps`). */
const magicSpec = () => ALL_SPECS.find(s => s.name === MAGIC_MISHAPS_TABLE)

/** A cast refused (magic-rules.mjs castRefusal): the warning, and null for castFrom to give. */
const stop = why => {
  ui.notifications.warn(why.key, { format: why.format })
  return null
}

/**
 * Asks which page, how many dice and, while Damage and Wounds is on, who it is aimed at (attack-window.mjs
 * targetFold, closed; for the GM's Apply on a spell that deals damage, area-damage.mjs): { page, dice,
 * targets }, or null when dismissed. A thing with no pages (a scroll, a spell she knows, an enchanted
 * weapon's own power) asks the dice alone; a scroll asks nothing, having one die, nor does a spell cast
 * at will, which always rolls two: those are aimed at the caster's Foundry targets.
 */
const askCast = async (actor, item, { source, pages, max, from }) => {
  if (source === 'scroll') return { page: null, dice: 1, targets: targetFold(actor).ticked }
  if (source === 'atWill') return { page: null, dice: AT_WILL_DICE, targets: targetFold(actor).ticked }
  const pageSelect = pages.length
    ? `<div class="form-group"><label>${esc(L('PUMPKINCOACH.Magic.Spell'))}</label><div class="form-fields"><select name="page">${pages.map(p => `<option value="${esc(p.key)}">${esc(p.name)}</option>`).join('')}</select></div></div>`
    : ''
  // The dice picker, one die at first (the maintainer's ask, 2026-12-04), and above it, while she is
  // Sapped, a line saying a 3 is spent too: on her own dice and a thing's own alike (docs/design.md, Magic).
  const sappedLine = actor.system.sapped ? `<p class="pc-cast-sapped"><i class="fa-solid fa-battery-quarter" aria-hidden="true"></i> ${esc(L(castsAsPrincess(actor) ? 'PUMPKINCOACH.Magic.CastSapped' : 'PUMPKINCOACH.Magic.CastSappedNpc'))}</p>` : ''
  const diceSelect = sappedLine + pickerField({ label: F('PUMPKINCOACH.Magic.DicePick', { max }), name: 'dice', max, value: 1, die: 'd6' })
  const target = targetFold(actor)
  let root = null
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: F('PUMPKINCOACH.Magic.CastTitle', { item: item.name }), icon: 'fa-solid fa-hand-sparkles' },
    ...dialogBesideOf(from),
    classes: dialogClasses(actor, 'pc-picker-dialog'),
    position: { width: 400 },
    content: pageSelect + traumaHint(actor) + diceSelect + target.html,
    rejectClose: false,
    render: (_event, dialog) => {
      root = dialog.element
      bindDicePickers(root)
      bindTargetFold(root)
    },
    buttons: [
      {
        action: 'cast',
        label: 'PUMPKINCOACH.Magic.Cast',
        icon: 'fa-solid fa-hand-sparkles',
        default: true,
        callback: (_event, button) => ({ page: String(button.form?.elements?.page?.value ?? ''), dice: Number(button.form?.elements?.dice?.value) || 1, targets: readTargets(button.form, target.names) })
      },
      // false, never null: DialogV2 answers a null callback with the button's action (docs/design.md).
      { action: 'cancel', label: 'COMMON.Cancel', icon: 'fa-solid fa-xmark', callback: () => false }
    ]
  }).finally(() => releaseTargetFold(root))
  return answer && typeof answer === 'object' ? answer : null
}

/** HTML as the card's plain text: a card keeps no markup of a thing's description, and no secret block. */
const plainCardText = html => {
  const box = globalThis.document?.createElement?.('div')
  if (!box) return String(html ?? '')
  box.innerHTML = String(html ?? '')
  for (const secret of box.querySelectorAll('section.secret')) secret.remove()
  return box.textContent.replace(/\s+/g, ' ').trim()
}

/**
 * Cast from a thing (castSource): the dialog, the roll, the card, then the dice spent. Queued per
 * thing, so a second press waits for the first and reads what it left. Returns the roll, or null.
 */
export const castFrom = (actor, item, { from } = {}) => serial(`cast:${item?.uuid}`, async () => {
  const source = castSource(item)
  if (!actor || !source) return null
  // A goodie is eaten: no dialog, no dice (goodies.mjs). A second press, queued behind the first, finds
  // it eaten already (Foundry review #9: it was eaten twice, with two cards).
  if (source === 'goodie') return actor.items.has(item.id) ? eatGoodie(actor, item) : null
  const left = castDiceLeft(actor, item, source)
  const why = castRefusal(actor, item, source, left)
  if (why) return stop(why)
  const pages = takesPages(item) ? pagesOf(item) : []
  const answer = await askCast(actor, item, { source, pages, max: castMax(source, left), from })
  if (!answer) return null
  // The dialog is not modal: read the thing again, and what it has left.
  const live = actor.items.get(item.id)
  if (!live) return null
  const leftNow = castDiceLeft(actor, live, source)
  const whyNow = castRefusal(actor, live, source, leftNow)
  if (whyNow) return stop(whyNow)
  const n = pickerValue({ max: castMax(source, leftNow), value: answer.dice })
  const spell = castSpell(live, source, answer.page)
  const roll = await new Roll(`${n}d6`).evaluate()
  const faces = roll.dice.flatMap(d => d.results.map(r => r.result))
  const sum = roll.total
  const doubled = doubles(faces)
  const mishaps = doubled.map(face => ({ face, mishap: magicMishap(face, { sum, dice: n }) }))
  // Sapped (core page 54; her box beside the Gift Dice): a 3 is used up too, her own dice and a
  // thing's own alike. The Magic Mishap that saps her (rulebook/catalogue.mjs `saps`) ticks the box
  // and saps this cast too; a scroll's one die is spent whatever it shows, and a spell cast at will
  // touches none of the caster's dice, so neither is sapped (dice-track.mjs sapOutcome, which the Gift
  // Dice roll shares).
  const { sapped, sappedNow, used } = sapOutcome({ faces, doubled, saps: magicSpec()?.saps ?? null, wasSapped: actor.system.sapped, immune: source === 'scroll' || source === 'atWill' })
  // What is spent: a scroll's die always (it never comes back); at will, nothing; otherwise, kept
  // track of, the 4 to 6.
  let spend = null
  if (source === 'scroll') spend = { spent: 1, kept: 0, short: 0 }
  else if (source !== 'atWill' && trackDice()) {
    const tick = source === 'own' ? spendPatch(live.system.relicDice, ownKeys(live), used) : spendPatch(actor.system.giftDice, giftKeys(actor), used)
    spend = { ...tick, spent: used, kept: n - used }
  }
  const text = spell.html ? plainCardText(spell.text) : spell.text
  const data = {
    spell: spell.name,
    item: ['known', 'scroll', 'atWill'].includes(source) ? null : live.name,
    source,
    range: spell.range,
    save: spell.save,
    text: fillTokens(text, { sum, dice: n }),
    n,
    doubled,
    mishaps,
    sapped,
    sappedNow,
    // Who it was aimed at, for the GM's Apply on a spell that deals damage (area-damage.mjs).
    ...(answer.targets?.length ? { targets: answer.targets } : {}),
    // Anyone else's dice are worded as theirs, with no Rest (roll-cards.mjs): a fact, not words.
    ...(castsAsPrincess(actor) ? {} : { npc: true }),
    ...(spend ? { spent: spend.spent, kept: spend.kept, short: spend.short } : {})
  }
  // What the Magic Mishaps ask that the system can do, kept on the message for its buttons
  // (mishap-card.mjs). A Princess's alone: they damage, mark and curse the roller, and damage to
  // anyone else is not built, so anyone else's card names the Mishap and its words only.
  const follow = castsAsPrincess(actor) && damageOn() ? rollFollowUps(magicSpec()?.mishaps, mishaps, { sum, dice: n }) : []
  // A Princess's card keeps the GM's Undo record; anyone else's keeps none, as their other rolls (chat/undo.mjs withUndoFor).
  await withUndoFor(actor, async () => {
    await postRollCard(actor, roll, 'spell', data, { roll: { kind: 'spell', item: live.uuid, source, dice: n, doubles: doubled }, ...(follow.length ? { follow } : {}) }, { messageMode: castMessageMode(actor) })
    // The spend, after the card, so a failed card never eats the dice. The card tells it all: the change log keeps quiet.
    let hers = sappedNow ? { 'system.sapped': true } : {}
    if (source === 'scroll') await live.update({ 'system.uses.value': 0 }, { pcSilent: true })
    else if (spend?.patch && Object.keys(spend.patch).length) {
      if (source === 'own') await live.update(diceUpdate('relicDice', spend.patch), { pcSilent: true })
      else hers = { ...diceUpdate('giftDice', spend.patch), ...hers }
    }
    if (Object.keys(hers).length) await actor.update(hers, { pcSilent: true })
  })
  return roll
})

/** A thing's recharge (core page 59: its own way, never a Rest): every one of its own dice back. */
export const recharge = item => {
  const back = ownKeys(item).filter(k => item.system.relicDice?.[k])
  if (!back.length) return null
  return item.update(Object.fromEntries(back.map(k => [`system.relicDice.${k}`, false])))
}

/** The grimoires she carries. */
export const grimoiresOf = actor => (actor?.items ?? []).filter(i => i.type === ITEM_TYPES.gear && i.system?.grimoire)

/**
 * Write a spell into a thing's pages, from the Princess sheet's row, the NPC sheet's and the item
 * sheet's pages alike.
 * A loose spell on the book's own actor is used up by it (Air Bladder's Transmute: the loose page
 * becomes the book's), and so is one on a pile of the user's, which is moved as a drop elsewhere on
 * her sheet moves it; a world or compendium spell, or one on another actor of the user's (another
 * of her Princesses: a spell is not given), is copied. One on a sheet the user may not change is
 * refused, never copied (docs/design.md, Item piles and Drop). A scroll is never written in: its
 * sigil is used up when cast (core page 55). Returns the updated thing, or null.
 */
export const writeIn = async (book, spell) => {
  if (!book || book.type !== ITEM_TYPES.gear || spell?.type !== ITEM_TYPES.spell) return null
  const from = spell.actor
  if (from && !from.pack && !from.isOwner) return refuseNoSource()
  if (spell.system?.scroll) {
    ui.notifications.warn('PUMPKINCOACH.Magic.NoScroll', { format: { spell: spell.name } })
    return null
  }
  const pages = withPage(book.system.spells, spell)
  if (!pages) {
    ui.notifications.warn('PUMPKINCOACH.Magic.AlreadyWritten', { format: { spell: spell.name, item: book.name } })
    return null
  }
  const updated = await book.update({ 'system.spells': pages })
  // Taken away only once the page is in the book. Not silent: her change log tells a spell of hers
  // used up, as it always has (a pile keeps no change log).
  const usedUp = from && !from.pack && (from === book.parent || (from.type === 'pile' && from.isOwner))
  if (updated && usedUp) await spell.delete()
  return updated
}

/**
 * The row's "Into the grimoire": the grimoire she carries, or the one she picks when she carries more.
 */
export const intoGrimoire = async (actor, spell, { from } = {}) => {
  const books = grimoiresOf(actor)
  if (!books.length) {
    ui.notifications.warn('PUMPKINCOACH.Magic.NoGrimoire', { format: { name: actor.name } })
    return null
  }
  let book = books[0]
  if (books.length > 1) {
    const id = await foundry.applications.api.DialogV2.wait({
      window: { title: F('PUMPKINCOACH.Magic.IntoTitle', { spell: spell.name }), icon: 'fa-solid fa-book-medical' },
      ...dialogBesideOf(from),
      classes: dialogClasses(actor),
      content: `<div class="form-group"><label>${esc(L('PUMPKINCOACH.Magic.Grimoire'))}</label><div class="form-fields"><select name="book">${books.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></div></div>`,
      rejectClose: false,
      buttons: [
        { action: 'write', label: 'PUMPKINCOACH.Magic.Into', icon: 'fa-solid fa-book-medical', default: true, callback: (_event, button) => String(button.form?.elements?.book?.value ?? '') },
        { action: 'cancel', label: 'COMMON.Cancel', icon: 'fa-solid fa-xmark', callback: () => false }
      ]
    })
    if (typeof id !== 'string' || id === 'write') return null
    book = actor.items.get(id)
    if (!book) return null
  }
  return writeIn(book, spell)
}

/** A page taken out of a thing. */
export const removePage = (item, key) => {
  const pages = withoutPage(item?.system?.spells, key)
  if (pages.length === (item?.system?.spells?.length ?? 0)) return null
  return item.update({ 'system.spells': pages })
}
