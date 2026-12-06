/**
 * Magic's rules, pure (the core book's, pages 54-59; Air Bladder's cast flow, in this book's terms):
 * which dice a cast spends and how many it has left, why a cast is refused, what it casts, the pages
 * a thing holds, a page made from a spell, and the range a spell cast with [DICE] reaches. No
 * Foundry: the actors and items are plain objects or documents (sheet/magic.mjs casts on them).
 *
 * The book's rules: a spell rolls [DICE] Gift Dice and fills [SUM]; 4 to 6 are used up and 1 to 3
 * come back; doubles bring a Magic Mishap. A grimoire casts its spells with her own Gift Dice; a
 * thing with Gift Dice of its own (a relic, an enchanted weapon) casts with those, given back by its
 * recharge; a sigil (a scroll) holds one Gift Die that never comes back, and is used up. A spell cast
 * at will (the user's ask, 2026-12-06) needs no Gift Dice left and always rolls two, which are never
 * used up, whatever they show.
 */
import { MAX_OWN_DICE, RELIC_DICE } from '../system-fields.mjs'
import { giftKeysOf, unspentOf } from './dice-track.mjs'
import { isGoodie } from './goodie-rules.mjs'

/** The GM's Magic Mishaps table, by the catalogue's name (found by its key: world-tables.mjs). */
export const MAGIC_MISHAPS_TABLE = 'Magic Mishaps'

/** The Spells table, by the catalogue's name. */
export const SPELLS_TABLE = 'Spells'

/** How many Gift Dice a spell cast at will rolls, every time. */
export const AT_WILL_DICE = 2

/**
 * How a thing casts, or null when it does not:
 *   'scroll'    a scroll: one die of its own, never back, and the scroll is used up
 *   'known'     a spell she knows (a spell item that is no scroll): her own Gift Dice
 *   'atWill'    a spell cast at will (no scroll): two dice of no one's, never used up
 *   'own'       a thing with Gift Dice of its own: those, from its pages or its own power
 *   'grimoire'  a grimoire: its pages, with her own Gift Dice
 *   'goodie'    a goodie: its one spell, with the dice it was baked with, and it is eaten
 */
export const castSource = item => {
  if (item?.type === 'spell') return item.system?.scroll ? 'scroll' : item.system?.atWill ? 'atWill' : 'known'
  if (item?.type !== 'item') return null
  if (isGoodie(item)) return 'goodie'
  if (ownDiceOf(item) > 0) return 'own'
  if (item.system?.grimoire) return 'grimoire'
  return null
}

/**
 * Whether a thing holds pages: a grimoire, or a thing with Gift Dice of its own (castSource names
 * those for the `item` type only), so a spell dropped onto its row is written in and a cast from it
 * picks one.
 */
export const takesPages = item => ['grimoire', 'own'].includes(castSource(item))

/** How many Gift Dice of its own a thing has: 0 to 4. */
export const ownDiceOf = item => Math.max(0, Math.min(MAX_OWN_DICE, Math.round(Number(item?.system?.magic?.dice) || 0)))

/** The boxes of a thing's own dice, in the order they are spent. */
export const ownKeys = item => RELIC_DICE.slice(0, ownDiceOf(item))

/** The pages a thing holds, those with a name. */
export const pagesOf = item => (Array.isArray(item?.system?.spells) ? item.system.spells : []).filter(p => String(p?.name ?? '').trim())

/** A slug of a name, for a page's key. */
const slug = name => String(name ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page'

/** A key for a new page, not among the keys of `pages`. */
export const pageKey = (name, pages = []) => {
  const taken = new Set(pages.map(p => p?.key))
  const base = slug(name)
  let key = base
  for (let n = 2; taken.has(key); n++) key = `${base}-${n}`
  return key
}

const SECTION = /<(\/?)section\b([^>]*)>/gi
const CLASS = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i

/** Whether a section's attributes make it a secret not yet revealed (core's `section.secret:not(.revealed)`). */
const hidesSecret = attrs => {
  const m = CLASS.exec(attrs)
  const names = String(m?.[1] ?? m?.[2] ?? m?.[3] ?? '').split(/\s+/)
  return names.includes('secret') && !names.includes('revealed')
}

/**
 * HTML without its secret blocks not yet revealed, and any section inside one; a secret left open
 * hides the rest. Core's enrichHTML drops the same blocks when secrets are off (docs/design.md, A
 * page never holds a secret block).
 */
export const withoutSecrets = html => {
  const text = String(html ?? '')
  let out = ''
  let at = 0
  let depth = 0
  for (const m of text.matchAll(SECTION)) {
    if (!depth) out += text.slice(at, m.index)
    at = m.index + m[0].length
    const closing = m[1] === '/'
    if (depth) depth += closing ? -1 : 1
    else if (!closing && hidesSecret(m[2])) depth = 1
    else out += m[0]
  }
  return depth ? out : out + text.slice(at)
}

/** HTML as plain text, for a page (a page holds plain strings): its secret blocks dropped, tags gone, the common entities read. */
export const plainOf = html => withoutSecrets(html)
  .replace(/<(br|\/p|\/div|\/li|\/h\d)\s*\/?>/gi, ' ')
  .replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim()

/** A spell item (or its data) as a page of `pages`: its name, range, save and text. */
export const pageFromSpell = (spell, pages = []) => ({
  key: pageKey(spell?.name, pages),
  name: String(spell?.name ?? '').trim(),
  range: String(spell?.system?.range ?? '').trim(),
  save: String(spell?.system?.save ?? '').trim(),
  text: plainOf(spell?.system?.description)
})

/**
 * The pages with a spell written in, or null when a page of that name is already there (the same
 * spell twice in one book is a slip, not a second copy).
 */
export const withPage = (pages, spell) => {
  const list = Array.isArray(pages) ? pages : []
  const name = String(spell?.name ?? '').trim().toLowerCase()
  if (!name || list.some(p => String(p?.name ?? '').trim().toLowerCase() === name)) return null
  return [...list, pageFromSpell(spell, list)]
}

/** The pages without the one keyed `key`. */
export const withoutPage = (pages, key) => (Array.isArray(pages) ? pages : []).filter(p => p?.key !== key)

/** Whether a range is the book's [DICE] range, which the dice cast decide. */
export const isDiceRange = range => /\[\s*dice\s*\]/i.test(String(range ?? ''))

/** The range [DICE] reaches (core page 54): the near range for one die, the middle for two, the far for three and more. */
export const diceRangeKey = dice => {
  const n = Math.round(Number(dice) || 0)
  if (n >= 3) return 'yonder'
  return n === 2 ? 'stone' : 'nearby'
}

/** The most dice a cast may roll: what is left, one only for a scroll, and always two at will. */
export const castMax = (source, left) => {
  if (source === 'atWill') return AT_WILL_DICE
  return source === 'scroll' ? Math.min(1, left) : left
}

/** Whether the caster is a Princess: anyone else's card keeps no Undo record and no follow-ups, and words their dice apart. */
export const castsAsPrincess = actor => actor?.type === 'character'

/**
 * The chat mode of a spell's card (the user's ask, 2026-12-06): anyone who is no Princess casts in a
 * whisper to the Game Masters (core's `gm` mode; the caster sees it too), a Princess as the user's
 * own chat mode has it (null).
 */
export const castMessageMode = actor => (castsAsPrincess(actor) ? null : 'gm')

/**
 * How many dice a cast from `item` has left: hers (dice-track.mjs giftKeysOf, by her level or, for
 * anyone else, the number the GM gave them), the thing's own, the scroll's one, or the two a spell
 * cast at will always has.
 */
export const castDiceLeft = (actor, item, source) => {
  if (source === 'atWill') return AT_WILL_DICE
  if (source === 'own') return unspentOf(item.system.relicDice, ownKeys(item))
  if (source === 'scroll') return Number(item.system.uses?.value) > 0 ? 1 : 0
  return unspentOf(actor.system.giftDice, giftKeysOf(actor.type, actor.system))
}

/**
 * Why a cast cannot happen, as a warning (its i18n key and format data), or null; `left` is
 * castDiceLeft's count. The checks go in this order: a grimoire with no pages, a scroll spent, a
 * thing's own dice spent, then the caster's Gift Dice (docs/design.md, Magic for anyone who is no
 * Princess). A spell cast at will is never refused: it needs none of their dice.
 */
export const castRefusal = (actor, item, source, left) => {
  if (!source || source === 'atWill') return null
  if (source === 'grimoire' && !pagesOf(item).length) return { key: 'PUMPKINCOACH.Magic.NoPages', format: { item: item.name } }
  if (source === 'scroll' && !left) return { key: 'PUMPKINCOACH.Magic.ScrollSpent', format: { item: item.name } }
  if (source === 'own' && !left) return { key: 'PUMPKINCOACH.Magic.NoOwnDice', format: { item: item.name } }
  // Hers come back at a Rest; anyone else's when the GM gives them, by unticking (they have no Rest),
  // and one the GM has given no dice at all is told so, not that they are spent.
  if (!left && castsAsPrincess(actor)) return { key: 'PUMPKINCOACH.Sheet.Roll.NoGiftDice', format: { name: actor.name } }
  if (!left) return { key: giftKeysOf(actor.type, actor.system).length ? 'PUMPKINCOACH.Npc.NoGiftDice' : 'PUMPKINCOACH.Npc.NoGiftDiceGiven', format: { name: actor.name } }
  return null
}

/**
 * What a cast casts: the page picked (by its `key`), the spell item itself, or the thing's own power
 * (its name and description). `html`: the text is a description's HTML, not a page's plain words.
 */
export const castSpell = (item, source, key) => {
  if (source === 'scroll' || source === 'known' || source === 'atWill') {
    return { name: item.name, range: item.system.range ?? '', save: item.system.save ?? '', text: item.system.description ?? '', html: true }
  }
  const page = pagesOf(item).find(p => p.key === key)
  if (page) return { name: page.name, range: page.range, save: page.save, text: page.text, html: false }
  return { name: item.name, range: '', save: '', text: item.system.description ?? '', html: true }
}
