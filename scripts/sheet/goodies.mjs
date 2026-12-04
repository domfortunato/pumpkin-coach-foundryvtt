/* global foundry, game */
/**
 * The goodies at work (goodie-rules.mjs holds the rules; docs/design.md, The goodies): baked by a Gift Dice
 * roll for the ability that makes them (rolls.mjs), each a thing in her Purse that holds its spell as
 * a page and the roll's [SUM] and [DICE]; eaten from its row's cast button with no roll, by whoever
 * holds it; gone at her Rest.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { worldServices } from '../chargen/create.mjs'
import { spellsOf } from '../rulebook/world-items.mjs'
import { GIFT_GOODIES, ITEM_TYPES } from '../system-fields.mjs'
import { fillTokens } from './gift-lookup.mjs'
import { goodieChoices, goodieFaces, goodieOf, isGoodie } from './goodie-rules.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { pageFromSpell, pagesOf, plainOf } from './magic-rules.mjs'
import { postedCard } from './roll-cards.mjs'
import { dialogClasses } from './theme.mjs'
import { withUndoFor } from '../chat/undo.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/** The Spells table, by the catalogue's name. */
const SPELLS_TABLE = 'Spells'

/**
 * The world's spells, as { name, range, save, text }: the spell items the import built (or the GM
 * made), then any row of the Spells table no item names.
 */
const worldSpells = () => {
  const items = game.items.filter(i => i.type === ITEM_TYPES.spell && !i.system.scroll)
    .map(i => ({ name: i.name, range: i.system.range ?? '', save: i.system.save ?? '', text: plainOf(i.system.description) }))
  const have = new Set(items.map(s => s.name.trim().toLowerCase()))
  const rows = spellsOf((worldServices().rows(SPELLS_TABLE) ?? []).map(r => ({ text: r.description || r.name })))
  return [...items, ...rows.filter(s => !have.has(s.name.trim().toLowerCase()))]
}

/**
 * The spells a Gift Dice roll offers as a goodie: none unless the dice were for the ability of her
 * Gift that bakes them and its list of six reads against the world's spells.
 * @param {Actor} actor
 * @param {{ability: number|null, text: string, dice: number[]}} roll  the ability's number and words, the dice's faces
 */
export const goodiesFor = (actor, { ability, text, dice }) => {
  const spec = GIFT_GOODIES[actor?.system?.giftChoice?.value ?? '']
  if (!spec || !ability || spec.ability !== ability) return []
  return goodieChoices(goodieFaces(text, worldSpells()), dice)
}

/** Asks which of the spells rolled the goodie holds: the choice, the first when the dialog is dismissed. */
export const pickGoodie = async (actor, choices, { from } = {}) => {
  if (choices.length < 2) return choices[0] ?? null
  const options = choices.map((c, i) => `<option value="${i}">${esc(F('PUMPKINCOACH.Goodie.Choice', { face: c.face, spell: c.spell.name }))}</option>`).join('')
  const answer = await foundry.applications.api.DialogV2.input({
    window: { title: L('PUMPKINCOACH.Goodie.PickTitle'), icon: 'fa-solid fa-cookie-bite' },
    ...dialogBesideOf(from),
    classes: dialogClasses(actor),
    content: `<p>${esc(L('PUMPKINCOACH.Goodie.PickAsk'))}</p><div class="form-group"><label>${esc(L('PUMPKINCOACH.Magic.Spell'))}</label><div class="form-fields"><select name="pick">${options}</select></div></div>`,
    rejectClose: false,
    ok: { label: 'PUMPKINCOACH.Goodie.PickOk', icon: 'fa-solid fa-cookie-bite' }
  })
  return choices[Number(answer?.pick) || 0] ?? choices[0]
}

/** The name a goodie of a spell goes by, in the baker's language. */
export const goodieName = spell => F('PUMPKINCOACH.Goodie.Name', { spell })

/** A goodie in her Purse: one thing, weightless, its spell a page, the roll kept in it. */
export const bakeGoodie = async (actor, { spell, sum, dice }) => {
  const [item] = await actor.createEmbeddedDocuments('Item', [{
    name: goodieName(spell.name),
    type: ITEM_TYPES.gear,
    system: { quantity: 1, weight: 0, spells: [pageFromSpell({ name: spell.name, system: { range: spell.range, save: spell.save, description: spell.text } })], goodie: { sum, dice } },
    flags: { [FLAG_SCOPE]: { source: 'goodie' } }
  }], { pcSilent: true })
  return item ?? null
}

/**
 * Eat a goodie: its spell on a spell's card, the [SUM] and [DICE] it was baked with filled in, no
 * dice rolled and no Mishap; then it is gone.
 */
export const eatGoodie = async (actor, item) => {
  const made = goodieOf(item)
  const page = pagesOf(item)[0]
  if (!actor?.isOwner || !made || !page) return null
  const { html, flag } = await postedCard('spell', {
    spell: page.name, source: 'goodie', sum: made.sum, range: page.range, save: page.save, text: fillTokens(page.text, made), n: made.dice, doubled: [], mishaps: []
  })
  const Message = foundry.utils.getDocumentClass('ChatMessage')
  const msg = new Message({ author: game.user.id, speaker: Message.getSpeaker({ actor }), content: html, flags: { [FLAG_SCOPE]: { card: flag } } })
  msg.applyMode(game.settings.get('core', 'messageMode'))
  // A goodie carried by anyone who is no Princess is eaten with no Undo record, as their casts (chat/undo.mjs withUndoFor).
  return withUndoFor(actor, async () => {
    const posted = await Message.create(msg)
    await item.delete({ pcSilent: true })
    return posted
  })
}

/** A Rest spoils the goodies she holds: they are removed, and their names told. */
export const spoilGoodies = async actor => {
  const stale = actor.items.filter(isGoodie)
  if (!stale.length) return []
  await actor.deleteEmbeddedDocuments('Item', stale.map(i => i.id), { pcSilent: true })
  return stale.map(i => i.name)
}
