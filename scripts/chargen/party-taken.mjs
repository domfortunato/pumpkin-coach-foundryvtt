/* global CONST, game */
/**
 * What the party's Princesses already have, which a new one's rolls steer clear of (the user's ask,
 * 2026-12-09: every Princess in the Party folder unique in her Gift, her first name, her fairy
 * godmother and her place of origin; docs/design.md, A unique party). Only the Party folder's
 * Princesses count (dashboard/party-folder.mjs), and a Princess never counts against herself.
 *
 * Each is read from what she has now. Her Gift and her godmother, which a pick is refused for, are her
 * sheet's (`system.giftChoice`, `system.fairyGodmother`), with the number her creation kept while it is
 * still that Gift, so one changed by hand since frees the old one. Her first name and realm, which only
 * steer rolls, are read from her creation record and besides from her name as the name form reads it
 * ("{name} of {realm}", her title the first word), so a Princess made or renamed by hand counts too:
 * reading too much there only steers a roll from one more value. The pure part (traitsOf, takenFrom)
 * is tested in Node.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { partyFolder } from '../dashboard/party-folder.mjs'
import { realmJoiner } from '../canvas/name-lines.mjs'
import { normName } from './fields.mjs'

/** The common entities of a text that went through escapeHtml (rulebook/marks.mjs), read back. */
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'", '&#39;': "'", '&nbsp;': ' ' }

/** The words of a prose field's HTML, its tags and entities read away. */
export const plainText = html => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&(?:amp|lt|gt|quot|#x27|#39|nbsp);/g, m => ENTITIES[m]).replace(/\s+/g, ' ').trim()

/**
 * A name split by the name form's joining words (the last of them, as a realm holds none): the part
 * before, its first word taken for her title when it has more than one, and the realm after.
 * @returns {{first: string|null, realm: string|null}}
 */
export const nameParts = (name, joiner) => {
  const text = String(name ?? '').replace(/\s+/g, ' ').trim()
  const at = joiner ? text.lastIndexOf(joiner) : -1
  const before = (at > 0 ? text.slice(0, at) : text).trim()
  const realm = at > 0 ? text.slice(at + joiner.length).trim() || null : null
  const words = before ? before.split(' ') : []
  const first = words.length > 1 ? words.slice(1).join(' ') : (words[0] ?? null)
  return { first, realm }
}

/**
 * One Princess's traits as party uniqueness reads them: her Gift as the ids `takenGift` compares (its
 * key, "#n"), and her godmother, first names and realms as normName keeps them.
 * @param {{name?: string, record?: object|null, giftKey?: string|null, giftN?: number|null, godmotherText?: string|null}} her
 *   `giftKey` her sheet's Gift; `giftN` the number her creation kept; `godmotherText` her sheet's
 *   godmother (HTML), or null to read her record's
 * @param {string|null} joiner   the name form's joining words (canvas/name-lines.mjs realmJoiner)
 */
export const traitsOf = ({ name = '', record = null, giftKey = null, giftN = null, godmotherText = null } = {}, joiner = null) => {
  const parts = nameParts(name, joiner)
  const had = record?.gift ?? null
  const n = Number.isInteger(giftN) ? giftN : (Number.isInteger(had?.n) ? had.n : null)
  // The number counts while her sheet's Gift is still the one rolled: that key, or none for a Gift no key names.
  const key = giftKey || null
  const same = Boolean(had) && (key ? had.key === key : !had.key)
  const names = list => [...new Set(list.map(normName).filter(Boolean))]
  return {
    gift: [key, n != null && same ? `#${n}` : null].filter(Boolean),
    godmother: names([godmotherText == null ? record?.godmother : plainText(godmotherText)]),
    first: names([record?.first, parts.first]),
    realm: names([record?.realm, parts.realm])
  }
}

/** The four sets the rolls avoid (fields.mjs context's `taken`), from the traits of the others. */
export const takenFrom = traits => {
  const taken = { gift: new Set(), godmother: new Set(), first: new Set(), realm: new Set() }
  for (const t of traits ?? []) for (const k of Object.keys(taken)) for (const v of t?.[k] ?? []) taken[k].add(v)
  return taken
}

/** The Princesses in the Party folder, but the one of this id. */
const othersInParty = except => partyFolder()?.contents.filter(a => a.type === 'character' && a.id !== except) ?? []

/**
 * What the Party folder's other Princesses have (takenFrom), or null with no Party folder. `except`:
 * the Princess being rolled again, who never counts against herself.
 */
export const partyTaken = ({ except = null } = {}) => {
  if (!partyFolder()) return null
  const joiner = realmJoiner(game.i18n.localize('PUMPKINCOACH.Chargen.NameForm'))
  return takenFrom(othersInParty(except).map(a => {
    const chargen = a.getFlag(FLAG_SCOPE, 'chargen') ?? {}
    return traitsOf({
      name: a.name,
      record: chargen.record ?? null,
      giftKey: a.system?.giftChoice?.value || null,
      giftN: chargen.gift?.n ?? null,
      godmotherText: a.system?.fairyGodmother ?? ''
    }, joiner)
  }))
}

/** Whether a Princess is in the Party folder now, so the party's others count against her rolls. */
export const inParty = actor => {
  const folder = partyFolder()
  return Boolean(folder && actor?.folder?.id === folder.id)
}

/** Whether a user owns a Princess in the Party folder by name (never by the default level): One-shot Princesses' one each. */
export const ownsPartyPrincess = user => Boolean(user) && othersInParty(null)
  .some(a => (a.ownership?.[user.id] ?? 0) >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER)
