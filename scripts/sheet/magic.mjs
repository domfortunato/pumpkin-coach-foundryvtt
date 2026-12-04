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
 * sigil is the scroll's whole rule, not bookkeeping.
 *
 * Also here: writing a spell into a grimoire (Air Bladder's Transmute, for a spell, never a
 * scroll), taking a page out, and a thing's recharge.
 *
 * Anyone who is no Princess casts as she does (the maintainer's ruling, 2026-12-04; docs/design.md,
 * Magic for anyone who is no Princess), with the Gift Dice the GM gave them (rolls.mjs giftKeys), but
 * their card keeps no Undo record and carries no Mishap follow-ups, and words their dice as theirs.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { worldServices } from '../chargen/create.mjs'
import { ITEM_TYPES } from '../system-fields.mjs'
import { serial } from '../serial.mjs'
import { ALL_SPECS } from '../rulebook/catalogue.mjs'
import { giftSpent, sapsFrom, spendPatch, unspentOf } from './dice-track.mjs'
import { doubles, fillTokens } from './gift-lookup.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { castMax, castSource, ownKeys, pagesOf, withPage, withoutPage } from './magic-rules.mjs'
import { rollCard } from './roll-cards.mjs'
import { diceUpdate, giftKeys, pickerField, trackDice } from './rolls.mjs'
import { bindDicePickers } from './dice-picker.mjs'
import { dialogClasses } from './theme.mjs'
import { damageOn, traumaHint } from './damage.mjs'
import { rollFollowUps } from './mishap-rules.mjs'
import { eatGoodie } from './goodies.mjs'
import { withUndoFor } from '../chat/undo.mjs'
import { refuseNoSource } from '../piles/pile.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/** The GM's Magic Mishaps table, by the catalogue's name (found by its key: world-tables.mjs). */
export const MAGIC_MISHAPS_TABLE = 'Magic Mishaps'

/** The Magic Mishap for a doubled face, from the GM's table, or null when it is not built or has no such row. */
const magicMishap = (face, { sum, dice }) => {
  const row = (worldServices().rows(MAGIC_MISHAPS_TABLE) ?? []).find(r => r.range[0] <= face && face <= r.range[1])
  return row ? { name: row.name, text: fillTokens(row.description, { sum, dice }) } : null
}

/** The Magic Mishap that saps her (rulebook/catalogue.mjs `saps`), or null. */
const magicSaps = () => ALL_SPECS.find(s => s.name === MAGIC_MISHAPS_TABLE)?.saps ?? null

/** How many dice a cast from `item` has left: hers, the thing's own, or the scroll's one. */
const diceLeft = (actor, item, source) => {
  if (source === 'own') return unspentOf(item.system.relicDice, ownKeys(item))
  if (source === 'scroll') return Number(item.system.uses?.value) > 0 ? 1 : 0
  return unspentOf(actor.system.giftDice, giftKeys(actor))
}

/** Whether the caster is a Princess: anyone else's card keeps no Undo record and no follow-ups, and words their dice apart. */
const isPrincess = actor => actor?.type === 'character'

/** Why a cast cannot happen, as a warning, or null. */
const refusal = (actor, item, source, left) => {
  if (!source) return null
  if (source === 'grimoire' && !pagesOf(item).length) return { key: 'PUMPKINCOACH.Magic.NoPages', format: { item: item.name } }
  if (source === 'scroll' && !left) return { key: 'PUMPKINCOACH.Magic.ScrollSpent', format: { item: item.name } }
  if (source === 'own' && !left) return { key: 'PUMPKINCOACH.Magic.NoOwnDice', format: { item: item.name } }
  // Hers come back at a Rest; anyone else's when the GM gives them, by unticking (they have no Rest),
  // and one the GM has given no dice at all is told so, not that they are spent.
  if (!left && isPrincess(actor)) return { key: 'PUMPKINCOACH.Sheet.Roll.NoGiftDice', format: { name: actor.name } }
  if (!left) return { key: giftKeys(actor).length ? 'PUMPKINCOACH.Npc.NoGiftDice' : 'PUMPKINCOACH.Npc.NoGiftDiceGiven', format: { name: actor.name } }
  return null
}

/**
 * Asks which page and how many dice: { page, dice }, or null when dismissed. A thing with no pages
 * (a scroll, a spell she knows, an enchanted weapon's own power) asks the dice alone; a scroll asks
 * nothing, having one die.
 */
const askCast = async (actor, item, { source, pages, max, from }) => {
  if (source === 'scroll') return { page: null, dice: 1 }
  const pageSelect = pages.length
    ? `<div class="form-group"><label>${esc(L('PUMPKINCOACH.Magic.Spell'))}</label><div class="form-fields"><select name="page">${pages.map(p => `<option value="${esc(p.key)}">${esc(p.name)}</option>`).join('')}</select></div></div>`
    : ''
  // The dice picker, one die at first (the maintainer's ask, 2026-12-04), and above it, while she is
  // Sapped, a line saying a 3 is spent too: on her own dice and a thing's own alike (docs/design.md, Magic).
  const sappedLine = actor.system.sapped ? `<p class="pc-cast-sapped"><i class="fa-solid fa-battery-quarter" aria-hidden="true"></i> ${esc(L(isPrincess(actor) ? 'PUMPKINCOACH.Magic.CastSapped' : 'PUMPKINCOACH.Magic.CastSappedNpc'))}</p>` : ''
  const diceSelect = sappedLine + pickerField({ label: F('PUMPKINCOACH.Magic.DicePick', { max }), name: 'dice', max, value: 1, die: 'd6' })
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: F('PUMPKINCOACH.Magic.CastTitle', { item: item.name }), icon: 'fa-solid fa-hand-sparkles' },
    ...dialogBesideOf(from),
    classes: dialogClasses(actor, 'pc-picker-dialog'),
    position: { width: 400 },
    content: pageSelect + traumaHint(actor) + diceSelect,
    rejectClose: false,
    render: (_event, dialog) => bindDicePickers(dialog.element),
    buttons: [
      {
        action: 'cast',
        label: 'PUMPKINCOACH.Magic.Cast',
        icon: 'fa-solid fa-hand-sparkles',
        default: true,
        callback: (_event, button) => ({ page: String(button.form?.elements?.page?.value ?? ''), dice: Number(button.form?.elements?.dice?.value) || 1 })
      },
      // false, never null: DialogV2 answers a null callback with the button's action (docs/design.md).
      { action: 'cancel', label: 'COMMON.Cancel', icon: 'fa-solid fa-xmark', callback: () => false }
    ]
  })
  return answer && typeof answer === 'object' ? answer : null
}

/** What a cast casts: the page picked, the spell item itself, or the thing's own power (its name and description). */
const spellOf = (item, source, pageKey) => {
  if (source === 'scroll' || source === 'known') {
    return { name: item.name, range: item.system.range ?? '', save: item.system.save ?? '', text: item.system.description ?? '', html: true }
  }
  const page = pagesOf(item).find(p => p.key === pageKey)
  if (page) return { name: page.name, range: page.range, save: page.save, text: page.text, html: false }
  return { name: item.name, range: '', save: '', text: item.system.description ?? '', html: true }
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
  // A goodie is eaten: no dialog, no dice (goodies.mjs).
  if (source === 'goodie') return eatGoodie(actor, item)
  const left = diceLeft(actor, item, source)
  const why = refusal(actor, item, source, left)
  if (why) {
    ui.notifications.warn(why.key, { format: why.format })
    return null
  }
  const pages = source === 'grimoire' || source === 'own' ? pagesOf(item) : []
  const answer = await askCast(actor, item, { source, pages, max: castMax(source, left), from })
  if (!answer) return null
  // The dialog is not modal: read the thing again, and what it has left.
  const live = actor.items.get(item.id)
  if (!live) return null
  const leftNow = diceLeft(actor, live, source)
  const whyNow = refusal(actor, live, source, leftNow)
  if (whyNow) {
    ui.notifications.warn(whyNow.key, { format: whyNow.format })
    return null
  }
  const n = Math.max(1, Math.min(castMax(source, leftNow), Math.round(answer.dice) || 1))
  const spell = spellOf(live, source, answer.page)
  const roll = await new Roll(`${n}d6`).evaluate()
  const faces = roll.dice.flatMap(d => d.results.map(r => r.result))
  const sum = roll.total
  const doubled = doubles(faces)
  const mishaps = doubled.map(face => ({ face, mishap: magicMishap(face, { sum, dice: n }) }))
  // Sapped (core page 54; her box beside the Gift Dice): a 3 is used up too, her own dice and a
  // thing's own alike. The Magic Mishap that saps her ticks the box and saps this cast too; a
  // scroll's one die is spent whatever it shows.
  const hit = source === 'scroll' ? { sapped: false, now: false } : sapsFrom(magicSaps(), doubled)
  const wasSapped = Boolean(actor.system.sapped)
  const sapped = source !== 'scroll' && (wasSapped || hit.now)
  const sappedNow = !wasSapped && hit.sapped
  const used = giftSpent(faces, { sapped })
  // What is spent: a scroll's die always (it never comes back); otherwise, kept track of, the 4 to 6.
  let spend = null
  if (source === 'scroll') spend = { spent: 1, kept: 0, short: 0 }
  else if (trackDice()) {
    const tick = source === 'own' ? spendPatch(live.system.relicDice, ownKeys(live), used) : spendPatch(actor.system.giftDice, giftKeys(actor), used)
    spend = { ...tick, spent: used, kept: n - used }
  }
  const text = spell.html ? plainCardText(spell.text) : spell.text
  const { flavor, flag } = await rollCard('spell', {
    spell: spell.name,
    item: source === 'known' || source === 'scroll' ? null : live.name,
    source,
    range: spell.range,
    save: spell.save,
    text: fillTokens(text, { sum, dice: n }),
    n,
    doubled,
    mishaps,
    sapped,
    sappedNow,
    // Anyone else's dice are worded as theirs, with no Rest (roll-cards.mjs): a fact, not words.
    ...(isPrincess(actor) ? {} : { npc: true }),
    ...(spend ? { spent: spend.spent, kept: spend.kept, short: spend.short } : {})
  })
  // What the Magic Mishaps ask that the system can do, kept on the message for its buttons
  // (mishap-card.mjs). A Princess's alone: they damage, mark and curse the roller, and damage to
  // anyone else is not built, so anyone else's card names the Mishap and its words only.
  const follow = isPrincess(actor) && damageOn() ? rollFollowUps(ALL_SPECS.find(s => s.name === MAGIC_MISHAPS_TABLE)?.mishaps, mishaps, { sum, dice: n }) : []
  // A Princess's card keeps the GM's Undo record; anyone else's keeps none, as their other rolls (chat/undo.mjs withUndoFor).
  await withUndoFor(actor, async () => {
    await roll.toMessage({
      speaker: foundry.utils.getDocumentClass('ChatMessage').getSpeaker({ actor }),
      flavor,
      flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'spell', item: live.uuid, source, dice: n, doubles: doubled }, ...(follow.length ? { follow } : {}) } }
    })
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
