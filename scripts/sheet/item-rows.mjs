/**
 * The parts of a thing's row that the Princess sheet's Purse and the NPC sheet share (docs/design.md,
 * Magic, and Magic for anyone who is no Princess): its kind's glyph, Air Bladder's prefix before a
 * scroll's or a spell's name, and its magic (how it casts, its dice as marks, its recharge, Into the
 * grimoire, a scroll used up, the pages under it). One module, so the two sheets show a magic thing
 * alike. Pure: the item is a document or plain data, the words come from `word`.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { itemKind } from '../chargen/order.mjs'
import { ITEM_TYPES, armorLine } from '../system-fields.mjs'
import { escapeHtml } from '../rulebook/marks.mjs'
import { isRanged } from './attack.mjs'
import { unspentOf } from './dice-track.mjs'
import { castSource, ownDiceOf, ownKeys, pagesOf } from './magic-rules.mjs'

/**
 * A thing's Armor as the last paragraph of its description, where the description is shown (the Purse's
 * fold, its chat card): the `Sheet.ArmorLine` words with its number (system-fields.mjs armorLine); ''
 * for a thing that gives none. The number is on the paragraph too, so a chat card's reader gets the words in
 * their own language (rolls.mjs bindChatCard; Foundry review #13: they read the poster's).
 */
export const armorParagraph = (armor, format) => {
  const line = armorLine(armor, format)
  return line ? `<p class="pc-armor-line" data-pc-armor="${Math.trunc(Number(armor))}">${escapeHtml(line)}</p>` : ''
}

/** Each kind of thing's Font Awesome glyph on its row (the set and style of the row's other icons). */
export const KIND_ICONS = {
  weapon: 'fa-sword',
  ranged: 'fa-bow-arrow',
  armor: 'fa-helmet-battle',
  light: 'fa-candle-holder',
  food: 'fa-apple-whole',
  coins: 'fa-coins',
  other: 'fa-sack',
  feature: 'fa-star',
  grimoire: 'fa-book-sparkles',
  scroll: 'fa-scroll',
  spell: 'fa-sparkles',
  magic: 'fa-wand-sparkles'
}

/** Air Bladder's prefixes before a scroll's and a spell's name on the row (its `spellbookPrefix`), unless the name has one. */
export const PREFIX_KEYS = { scroll: 'PUMPKINCOACH.Magic.ScrollPrefix', spell: 'PUMPKINCOACH.Magic.SpellPrefix' }

/** The prefix before the name of a spell cast at will, in place of the spell's (the user's ask, 2026-12-06). */
export const AT_WILL_PREFIX = 'PUMPKINCOACH.Magic.AtWillPrefix'

/** Foundry's own pictures (its white default bag among them): unreadable on the sheet, so the kind's icon stands in. */
export const isCoreIcon = img => !img || String(img).startsWith('icons/svg/')

/** A row's dice as marks: one per die, true while it is left (the dice left first, as the rows keep them). */
export const diceMarks = (left, max, { own, sapped }) => {
  const n = Math.max(0, Number(max) || 0)
  const l = Math.max(0, Math.min(n, Number(left) || 0))
  return n ? { left: l, max: n, own, sapped, marks: Array.from({ length: n }, (_, k) => k < l) } : null
}

/**
 * The actor's own Gift Dice as a grimoire's row shows them (it casts with them): `keys` the boxes
 * they have (dice-track.mjs giftKeys), `system` their data with its ticks and Sapped box.
 */
export const ownerDiceMarks = (system, keys) => diceMarks(unspentOf(system?.giftDice, keys), keys.length, { own: false, sapped: Boolean(system?.sapped) })

/** A row's kind: a feature's own, else the thing's (order.mjs itemKind). */
export const rowKind = (item, type = item?.type) => (type === ITEM_TYPES.feature ? 'feature' : itemKind(item))

/**
 * A row's glyph: its kind's, a bow for a ranged weapon (its name or description says so in plain words,
 * attack.mjs; the user's ask, 2026-12-02), the sack for anything else.
 */
export const kindIcon = (item, kind) => KIND_ICONS[kind === 'weapon' && isRanged({ name: item.name, description: item.system?.description }) ? 'ranged' : kind] ?? KIND_ICONS.other

/**
 * The shared part of a row: its kind, glyph and picture, the prefix before its name, and its magic.
 * `herDice` the actor's own Gift Dice as marks (ownerDiceMarks), shown on a grimoire's row, since it
 * casts with them; `sapped` the actor's Sapped box, which saps a thing's own dice too (the user's
 * ask, 2026-12-03); `grimoire` whether the actor carries one, which offers Into the grimoire;
 * `word` a key's words in this reader's language.
 */
export const magicRow = (item, { kind = rowKind(item), herDice = null, sapped = false, grimoire = false, word = k => k } = {}) => {
  const type = item.type
  const system = item.system ?? {}
  const spell = type === ITEM_TYPES.spell
  // A scroll cast is used up (core page 55): faded, Spent, and thrown away, never restored.
  const scrollSpent = spell && Boolean(system.scroll) && !(Number(system.uses?.value) > 0)
  const own = ownDiceOf(item)
  const source = castSource(item)
  const prefixKey = kind === 'spell' && source === 'atWill' ? AT_WILL_PREFIX : PREFIX_KEYS[kind]
  const prefix = prefixKey ? word(prefixKey) : ''
  return {
    kind,
    icon: kindIcon(item, kind),
    custom: !isCoreIcon(item.img),
    scrollSpent,
    // Magic (magic.mjs): how it casts, its own dice left of its most, and its pages under it.
    cast: !scrollSpent && Boolean(source),
    // Its dice as marks, filled for each left and hollow for each spent, then "n of m" (the
    // maintainer's ask, 2026-12-04: the "1/2 GD" chip said too little). A thing's own dice; a
    // grimoire's, the actor's own Gift Dice, since it casts with theirs.
    ownDice: own ? diceMarks(own - ownKeys(item).filter(k => system.relicDice?.[k]).length, own, { own: true, sapped }) : (source === 'grimoire' ? herDice : null),
    recharge: own > 0 && ownKeys(item).some(k => system.relicDice?.[k]),
    into: spell && !system.scroll && grimoire,
    pages: type === ITEM_TYPES.gear ? pagesOf(item).map(p => ({ key: p.key, name: p.name, range: p.range, save: p.save, text: p.text })) : [],
    // A scroll the import built carries its word in its name already, in the language of the GM who
    // built it, which need not be this reader's: it gets no second one.
    prefix: prefix && !String(item.name ?? '').startsWith(prefix) && !(kind === 'scroll' && item.flags?.[FLAG_SCOPE]?.rulebook) ? prefix : ''
  }
}
