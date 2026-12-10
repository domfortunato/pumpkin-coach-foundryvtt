/**
 * The change log's pure half (Air Bladder's change log, ported at the user's ask, 2026-11-30): what
 * is tracked on a Princess, the entries a change makes, their lines and the fields' names. Numbers (Heart Points and
 * their maximum, the Virtues, Armor, Level, Pluck), ticks (Ailments, Trauma, Curses, Heart and Gift Dice) and her
 * things (added, removed, quantity, a consumable's uses, renamed); never story text, descriptions or the list's order.
 * Entries are data, never text, so each reader's card is written in the reader's own language
 * (changelog.mjs). No Foundry here, but for the plural lines' default (i18n.mjs plural, which reads
 * the reader's language when a line is written).
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { plural } from '../i18n.mjs'
import { AILMENTS, GIFT_DICE, HEART_DICE, PATHS, RELIC_DICE, TRAUMA, VIRTUES } from '../system-fields.mjs'

/** The tracked fields of a Princess: the source path, the label's id, and whether it is a tick box. */
export const TRACKED = [
  { path: `system.${PATHS.hp}`, id: 'hp' },
  { path: `system.${PATHS.hpMax}`, id: 'hpMax' },
  ...VIRTUES.map(v => ({ path: `system.${PATHS.virtue(v)}`, id: `virtue.${v}` })),
  { path: `system.${PATHS.armor}`, id: 'armor' },
  // Her Armor is worked out from what she wears; a value typed over it is told as such.
  { path: `system.${PATHS.armorOverride}`, id: 'armorSet' },
  { path: `system.${PATHS.level}`, id: 'level' },
  ...AILMENTS.map(a => ({ path: `system.${PATHS.ailment(a)}`, id: `ailment.${a}`, tick: true })),
  ...TRAUMA.map(t => ({ path: `system.${PATHS.trauma(t)}`, id: `trauma.${t}`, tick: true })),
  { path: `system.${PATHS.sapped}`, id: 'sapped', tick: true },
  // Her curses, a set of the GM's Curses rows (sheet/curse-view.mjs): one entry per curse ticked or unticked.
  { path: 'system.curses', id: 'curses', rows: true },
  ...HEART_DICE.map(d => ({ path: `system.${PATHS.heartDie(d)}`, id: `heart.${d}`, tick: true })),
  // Her Pluck (sheet/pluck.mjs); its ceiling follows what is set, so it is not told apart.
  { path: 'system.pluck.value', id: 'pluck' },
  ...GIFT_DICE.map(d => ({ path: `system.${PATHS.giftDie(d)}`, id: `gift.${d}`, tick: true })),
  // The GM's grants on her sheet: the Bonus Heart Die (heart) and the extra Gift Die (gift).
  ...['heart', 'gift'].map(row => ({ path: `system.extraDice.${row}`, id: `extra.${row}`, tick: true, grant: true }))
]

/** A consumable's uses (sheet: the Purse's - and +), kept in the system's flag. */
const USES_FLAG = `flags.${FLAG_SCOPE}.uses`
const USES = `${USES_FLAG}.value`
/** Magic (sheet/magic.mjs): a thing's own Gift Dice ticked or given back, its pages, a scroll's one use. */
const OWN_DICE = RELIC_DICE.map(k => `system.relicDice.${k}`)
const PAGES = 'system.spells'
const SCROLL_USE = 'system.uses.value'
/** An item's tracked fields. */
export const ITEM_TRACKED = ['system.quantity', 'name', USES, 'system.equipped', ...OWN_DICE, PAGES, SCROLL_USE]

/** The names of a list of pages, for what an update wrote in or took out. */
const pageNames = pages => (Array.isArray(pages) ? pages : []).map(p => String(p?.name ?? '')).filter(Boolean)

/** A cap on one card's lines. */
export const MAX_LINES = 100

const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)
const same = (a, b) => String(a ?? '') === String(b ?? '')

/** The old values of the tracked paths an update touches: `changed` flattened, `source` before it. */
export const stashOf = (source, changedFlat, paths) => {
  const before = {}
  for (const path of paths) if (path in changedFlat) before[path] = get(source, path) ?? null
  return before
}

/** The actor stash for an update. */
export const stashActor = (source, changedFlat) => stashOf(source, changedFlat, TRACKED.map(t => t.path))

/** The item stash for an update. */
export const stashItem = (source, changedFlat) => stashOf(source, changedFlat, ITEM_TRACKED)

/** A set of row numbers as plain numbers. */
const rowsOf = v => [...new Set([...(v ?? [])].map(Number).filter(Number.isInteger))]

/**
 * What an actor update changed, as entries: a number's old and new value, a tick's new state, a
 * curse ticked or unticked, named by `curseName(row)` (the GM's table's words, kept in the entry as
 * cards keep them).
 */
export const actorEntries = (before, source, { curseName = () => '' } = {}) => {
  const entries = []
  for (const t of TRACKED) {
    if (!before || !(t.path in before)) continue
    const now = get(source, t.path) ?? null
    if (t.rows) {
      const had = rowsOf(before[t.path])
      const has = rowsOf(now)
      for (const row of has.filter(r => !had.includes(r))) entries.push({ k: 'curse', row, name: curseName(row), on: true })
      for (const row of had.filter(r => !has.includes(r))) entries.push({ k: 'curse', row, name: curseName(row), on: false })
    } else if (t.tick) {
      if (Boolean(before[t.path]) !== Boolean(now)) entries.push({ k: t.grant ? 'grant' : 'tick', id: t.id, on: Boolean(now) })
    } else if (!same(before[t.path], now)) entries.push({ k: 'field', id: t.id, from: before[t.path], to: now })
  }
  return entries
}

/** What an item update changed: its quantity and its name. `name` is the item's name now. */
export const itemEntries = (before, source) => {
  const entries = []
  if (!before) return entries
  if ('system.quantity' in before && !same(before['system.quantity'], get(source, 'system.quantity'))) {
    entries.push({ k: 'qty', name: source.name, from: before['system.quantity'], to: get(source, 'system.quantity') ?? null })
  }
  if (USES in before && !same(before[USES], get(source, USES))) {
    // Uses never stored before were all there: their maximum.
    entries.push({ k: 'uses', name: source.name, from: before[USES] ?? get(source, `${USES_FLAG}.max`) ?? null, to: get(source, USES) ?? null })
  }
  if (SCROLL_USE in before && !same(before[SCROLL_USE], get(source, SCROLL_USE))) {
    entries.push({ k: 'uses', name: source.name, from: before[SCROLL_USE], to: get(source, SCROLL_USE) ?? null })
  }
  // Its own Gift Dice: how many were ticked as spent, and how many came back.
  let spent = 0
  let back = 0
  for (const path of OWN_DICE) {
    if (!(path in before)) continue
    const was = Boolean(before[path])
    const now = Boolean(get(source, path))
    if (!was && now) spent++
    if (was && !now) back++
  }
  if (spent) entries.push({ k: 'ownDice', name: source.name, n: spent, on: true })
  if (back) entries.push({ k: 'ownDice', name: source.name, n: back, on: false })
  if (PAGES in before) {
    const had = pageNames(before[PAGES])
    const has = pageNames(get(source, PAGES))
    for (const spell of has.filter(n => !had.includes(n))) entries.push({ k: 'page', name: source.name, spell, added: true })
    for (const spell of had.filter(n => !has.includes(n))) entries.push({ k: 'page', name: source.name, spell, added: false })
  }
  if ('name' in before && !same(before.name, source.name)) entries.push({ k: 'rename', from: before.name, to: source.name })
  // Armor or a shield put on or taken off (her Armor follows).
  if ('system.equipped' in before && Boolean(before['system.equipped']) !== Boolean(get(source, 'system.equipped'))) {
    entries.push({ k: 'equip', name: source.name, on: Boolean(get(source, 'system.equipped')) })
  }
  return entries
}

/** An item added to her, or taken away. */
export const itemAdded = (name, added) => ({ k: 'item', name: String(name ?? ''), added: Boolean(added) })

const shown = v => (v === null || v === undefined || v === '' ? '—' : String(v))

const ROMAN = ['I', 'II', 'III', 'IV']

/**
 * A field's name (a TRACKED id's), through `localize(key)` and `format(key, data)` (the reader's
 * language). `extra.heart` and `extra.gift` are kept for older cards, whose flags hold them as ticks;
 * an id of no group it knows shows as itself.
 */
export const labelOf = (id, { localize: L, format: F }) => {
  const [group, key] = id.split('.')
  switch (group) {
    case 'hp': return L('PUMPKINCOACH.Sheet.HeartPoints')
    case 'hpMax': return L('PUMPKINCOACH.ChangeLog.MaxHp')
    case 'armor': return L('PUMPKINCOACH.Sheet.Armor')
    case 'armorSet': return L('PUMPKINCOACH.ChangeLog.ArmorSet')
    case 'level': return L('PUMPKINCOACH.ChangeLog.Level')
    case 'virtue': return L(`PUMPKINCOACH.Sheet.Virtue.${key}`)
    case 'ailment': return L(`PUMPKINCOACH.Sheet.Ailment.${key}`)
    case 'sapped': return L('PUMPKINCOACH.Sheet.Sapped')
    case 'trauma': return F('PUMPKINCOACH.ChangeLog.Trauma', { n: ROMAN[Number(key.slice(3)) - 1] ?? key })
    // The Heart Dice's two sources (system-fields.mjs): Level I to IV and her Gift's extra, then the Bonus Die. An entry
    // from the days of Self-Care dice (care1 to care5, and their count, `selfCare`) keeps its words.
    case 'heart':
      if (/^extra/.test(key)) return F('PUMPKINCOACH.ChangeLog.HeartDie', { n: L('PUMPKINCOACH.ChangeLog.Extra') })
      if (/^bonus/.test(key)) return L('PUMPKINCOACH.ChangeLog.HeartBonus')
      if (/^care/.test(key)) return F('PUMPKINCOACH.ChangeLog.HeartCare', { n: key.slice(4) })
      return F('PUMPKINCOACH.ChangeLog.HeartDie', { n: ROMAN[Number(key.slice(5)) - 1] ?? key })
    case 'selfCare': return L('PUMPKINCOACH.ChangeLog.SelfCareCount')
    case 'pluck': return L('PUMPKINCOACH.Sheet.Pluck')
    case 'gift': return F('PUMPKINCOACH.ChangeLog.GiftDie', { n: /^extra/.test(key) ? L('PUMPKINCOACH.ChangeLog.Extra') : ROMAN[Number(key.slice(4)) - 1] ?? key })
    case 'extra': return L(key === 'heart' ? 'PUMPKINCOACH.ChangeLog.ExtraHeart' : 'PUMPKINCOACH.ChangeLog.ExtraGift')
    default: return id
  }
}

/**
 * One entry's line, through `format(key, data)` (the language's), `label(id)` (a field's name) and
 * `plural(key, n, data)` (the language's plural form; i18n.mjs plural unless given).
 * An entry of no kind it knows gives null, so a crafted flag shows nothing.
 */
export const lineOf = (entry, { format, label, plural: pluralOf = plural }) => {
  const k = 'PUMPKINCOACH.ChangeLog.'
  switch (entry?.k) {
    case 'field': return format(`${k}Field`, { label: label(entry.id), from: shown(entry.from), to: shown(entry.to) })
    case 'tick': return format(entry.on ? `${k}Marked` : `${k}Cleared`, { label: label(entry.id) })
    // Whole sentences per row and way, so a translation can make its verb agree.
    case 'grant': {
      const row = String(entry.id ?? '').split('.')[1]
      return ['heart', 'gift'].includes(row) ? format(`${k}Grant.${row}.${entry.on ? 'on' : 'off'}`, {}) : null
    }
    case 'item': return format(entry.added ? `${k}ItemAdded` : `${k}ItemRemoved`, { name: shown(entry.name) })
    case 'qty': return format(`${k}Quantity`, { name: shown(entry.name), from: shown(entry.from), to: shown(entry.to) })
    // Plural on the uses left, so one reads "1 use" (Foundry review #10).
    case 'uses': return pluralOf(`${k}Uses`, Number(entry.to) || 0, { name: shown(entry.name), from: shown(entry.from), to: shown(entry.to) })
    case 'rename': return format(`${k}Renamed`, { from: shown(entry.from), to: shown(entry.to) })
    case 'equip': return format(entry.on ? `${k}Equipped` : `${k}Unequipped`, { name: shown(entry.name) })
    case 'ownDice': return format(entry.on ? `${k}OwnSpent` : `${k}OwnBack`, { name: shown(entry.name), n: Math.max(0, Math.round(Number(entry.n) || 0)) })
    case 'curse': {
      const name = String(entry.name ?? '').trim() || format('PUMPKINCOACH.Sheet.CurseN', { n: Math.round(Number(entry.row) || 0) })
      return format(entry.on ? `${k}CurseOn` : `${k}CurseOff`, { name })
    }
    case 'page': return format(entry.added ? `${k}PageAdded` : `${k}PageRemoved`, { name: shown(entry.name), spell: shown(entry.spell) })
    default: return null
  }
}

/** Escape text for the stored HTML body. */
export const escapeHTML = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
