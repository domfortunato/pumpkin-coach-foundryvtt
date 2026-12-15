/* global CONST, game, ui */
/**
 * What the party's Princesses already have, which a new one's rolls steer clear of (the user's ask,
 * 2026-12-09: every Princess in the Party folder unique in her Gift, her first name, her fairy
 * godmother and her place of origin; docs/design.md, A unique party). Only in One-Shot Character Mode (the
 * user's ruling, 2026-12-10): with it off, nothing is taken and Princesses may share anything. Only
 * the Party folder's Princesses count (dashboard/party-folder.mjs), and a Princess never counts
 * against herself. Her portrait counts too (the user's ask, 2026-12-10), the default picture never.
 *
 * Each is read from what she has now. Her Gift and her godmother, which a pick is refused for, are her
 * sheet's (`system.giftChoice`, `system.fairyGodmother`), with the number her creation kept while it is
 * still that Gift, so one changed by hand since frees the old one. Her first name and realm, which only
 * steer rolls, are read from her creation record and besides from her name as the name form reads it
 * ("{name} of {realm}", her title the first word), so a Princess made or renamed by hand counts too:
 * reading too much there only steers a roll from one more value.
 *
 * Each value is kept with who has it (her players, else the Game Master), for the pickers' "Taken" badge.
 * No Gift and no godmother is ever repeated (the user's pick, 2026-12-10): with every one held, the party
 * is full and no new Princess is made for it (partyFull). Portraits never fill it: with every one held,
 * a roll takes any (portraits/paths.mjs pickFrom). The pure part (traitsOf, takenFrom, openGifts,
 * openGodmothers, fullOf) is tested in Node.
 */
import { FLAG_SCOPE, SETTINGS, SYSTEM_ID } from '../constants.mjs'
import { partyFolder, playerUsersOf } from '../dashboard/party-folder.mjs'
import { realmJoiner } from '../canvas/name-lines.mjs'
import { worldServices } from '../rulebook/world-rows.mjs'
import { normName, takenGift, takenName } from './fields.mjs'
import { TABLES, giftKeyFor } from './rules.mjs'
import { chosenGodmother, switchedOff } from './gift-switch.mjs'
import { isGiftOff } from './gift-pick.mjs'
import { isDefaultPicture } from '../portraits/paths.mjs'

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
 * key, "#n"), her godmother, first names and realms as normName keeps them, and her portrait's path
 * (none for core's default picture).
 * @param {{name?: string, record?: object|null, giftKey?: string|null, giftN?: number|null, godmotherText?: string|null, img?: string|null}} her
 *   `giftKey` her sheet's Gift; `giftN` the number her creation kept; `godmotherText` her sheet's
 *   godmother (HTML), or null to read her record's; `img` her portrait
 * @param {string|null} joiner   the name form's joining words (canvas/name-lines.mjs realmJoiner)
 */
export const traitsOf = ({ name = '', record = null, giftKey = null, giftN = null, godmotherText = null, img = null } = {}, joiner = null) => {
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
    realm: names([record?.realm, parts.realm]),
    portrait: isDefaultPicture(img) ? [] : [String(img)]
  }
}

/**
 * The maps the rolls avoid (fields.mjs context's `taken`, and the portraits the picker greys), from the
 * traits of the others: each value to who has it (a trait's `holder`, '' when it names none), the first
 * Princess to have it kept.
 */
export const takenFrom = traits => {
  const taken = { gift: new Map(), godmother: new Map(), first: new Map(), realm: new Map(), portrait: new Map() }
  for (const t of traits ?? []) {
    for (const k of Object.keys(taken)) {
      for (const v of t?.[k] ?? []) if (!taken[k].has(v)) taken[k].set(v, t.holder ?? '')
    }
  }
  return taken
}

/** The Gifts ([{ key, n }]) one may still have: switched on (`off`, the ids switched off) and held by no one in the party. */
export const openGifts = (gifts, off, taken) => (gifts ?? []).filter(g => !isGiftOff(off, g) && !takenGift(taken, g))

/** The godmothers' rows ([{ name }]) no one in the party has. */
export const openGodmothers = (rows, taken) => (rows ?? []).filter(r => !takenName(taken, r.name))

/**
 * Whether the party is full, and by what: 'gift' when no Gift is open, 'godmother' when no godmother is,
 * else null. A table not built (`gifts` or `godmothers` null or empty) fills nothing: its missing
 * table is said where it is rolled.
 */
export const fullOf = ({ gifts = null, godmothers = null, off = null, taken = null } = {}) => {
  if (!taken) return null
  if (gifts?.length && !openGifts(gifts, off, taken.gift).length) return 'gift'
  if (godmothers?.length && !openGodmothers(godmothers, taken.godmother).length) return 'godmother'
  return null
}

/** The Princesses in the Party folder, but the one of this id. */
const othersInParty = except => partyFolder()?.contents.filter(a => a.type === 'character' && a.id !== except) ?? []

/** Who has her traits, as the pickers' "Taken" badge names them: her players (party-folder.mjs playerUsersOf), else the Game Master. */
const holderOf = actor => {
  const names = playerUsersOf(actor).map(u => u.name)
  return names.length ? game.i18n.getListFormatter({ type: 'conjunction' }).format(names) : game.i18n.localize('PUMPKINCOACH.Chargen.TakenGm')
}

/**
 * Whether the party's Princesses must differ: One-Shot Character Mode's rule (the user's ruling, 2026-12-10).
 * Read here rather than through chargen/create.mjs oneShotOn, which imports this file.
 */
export const uniqueParty = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.oneShot))

/**
 * What the Party folder's other Princesses have (takenFrom), or null, nothing taken, with no Party
 * folder or while One-Shot Character Mode is off (uniqueParty). `except`: the Princess being rolled again, who
 * never counts against herself. While the GM has chosen one Fairy Godmother for every new Princess
 * (gift-switch.mjs chosenGodmother; the user's ask, 2026-12-14), no godmother is held: the party shares
 * her, so none is avoided, refused or greyed, and the party never fills up over godmothers.
 */
export const partyTaken = ({ except = null } = {}) => {
  if (!uniqueParty() || !partyFolder()) return null
  const joiner = realmJoiner(game.i18n.localize('PUMPKINCOACH.Chargen.NameForm'))
  const taken = takenFrom(othersInParty(except).map(a => {
    const chargen = a.getFlag(FLAG_SCOPE, 'chargen') ?? {}
    return {
      ...traitsOf({
        name: a.name,
        record: chargen.record ?? null,
        giftKey: a.system?.giftChoice?.value || null,
        giftN: chargen.gift?.n ?? null,
        godmotherText: a.system?.fairyGodmother ?? '',
        img: a.img
      }, joiner),
      holder: holderOf(a)
    }
  }))
  if (chosenGodmother()) taken.godmother = new Map()
  return taken
}

/**
 * Whether the Party folder is full (fullOf over the world's tables, the Gifts switched off, and
 * `taken`, the party's by default): 'gift', 'godmother' or null. Null with no Party folder.
 */
export const partyFull = (taken = partyTaken()) => {
  if (!taken) return null
  const { rows } = worldServices()
  const gifts = (rows(TABLES.gift) ?? []).map(r => ({ key: giftKeyFor(r.name), n: r.range[0] }))
  return fullOf({ gifts, godmothers: rows(TABLES.godmother) ?? [], off: switchedOff(), taken })
}

/** The warning for a full party ('gift' or 'godmother'), said on this client. */
export const warnPartyFull = full => ui.notifications.warn(fullKey(full), { localize: true })

/** The language key of a full party's warning. */
export const fullKey = full => (full === 'godmother' ? 'PUMPKINCOACH.Chargen.PartyFullGodmother' : 'PUMPKINCOACH.Chargen.PartyFullGift')

/** Whether a Princess is in the Party folder now, so the party's others count against her rolls. */
export const inParty = actor => {
  const folder = partyFolder()
  return Boolean(folder && actor?.folder?.id === folder.id)
}

/** The Princesses in the Party folder a user owns by name (never by the default level): One-Shot Character Mode's one each. */
export const partyPrincessesOf = user => (user
  ? othersInParty(null).filter(a => (a.ownership?.[user.id] ?? 0) >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER)
  : [])

/**
 * One-Shot Character Mode's warning that this player has a Princess in the Party folder already, naming her (the
 * user's ask, 2026-12-10: a player was told so and nobody could see which). Core escapes the name.
 * With no name to give (the GM's client saw her before this one did), the warning names none.
 */
export const warnOneShotHave = names => {
  const list = (Array.isArray(names) ? names : []).filter(n => typeof n === 'string' && n.trim()).map(n => n.trim().slice(0, 120))
  if (!list.length) return ui.notifications.warn('PUMPKINCOACH.Chargen.OneShotHave', { localize: true })
  return ui.notifications.warn('PUMPKINCOACH.Chargen.OneShotHaveName', { format: { name: game.i18n.getListFormatter({ type: 'conjunction' }).format(list) } })
}
