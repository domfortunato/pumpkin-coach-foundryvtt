/* global CONFIG, foundry, game */
/**
 * The books' magic things as world Items (the maintainer's ask, 2026-12-02; Part 4 of that day's
 * plan): built from the rows of the tables they stand in, as the GM reviewed them, so a box corrected
 * in the import corrects both the table and its items. In the Items folder "From your rulebook", one
 * subfolder per table (named the table's name; the scrolls in one of their own), each found again by
 * its flag, so a folder the GM renamed keeps its name.
 *
 * What each table's rows become (ITEM_TABLES, by the table's key; no name of the book's is here):
 *   spells        a `spell` each, and a scroll of it ("Scroll — " and its name), one use
 *   wondrous, hoard  a thing with its slots, text, and any die or Gift Dice its row gives (in its
 *                 brackets, else in words); a shield by the plain word gives the book's Armor for a
 *                 shield
 *   relics        a thing with its own Gift Dice and pages of the spells its text names (matched
 *                 against the Spells rows)
 * Any thing with dice of its own gets its recharge sentence.
 *   potions, herbs   a thing of one use (the uses flag 1 of 1); dice it heals by (Heart Points or
 *                 HP) are its roll, so the row's die heals
 *   weapons       a weapon with its die, slots and Gift Dice of its own
 *   book weapons  the creation table's weapons (the user's ask, 2026-12-03): each its die, slots and
 *                 the text after its damage, as creation and the market deal it
 *   book armor    the creation table's armor: each class of armor once, named as dealt ("{kind}
 *                 armor") with its row's text and the book's Armor, and a shield once; only a row
 *                 that gives one piece is linked (a row of armor and a shield gives two)
 *   magic gear    a thing each, marked by its place on the page (ROW_MARKS): the first a grimoire,
 *                 the second gives a Gift Die
 *   treasure      an adventure's things of every kind, each told by its own words: a potion, or a
 *                 thing eaten, drunk or consumed, is one use and heals by its dice; a die of damage
 *                 makes a weapon; Gift Dice of its own bring its recharge and the spells it names
 *
 * The promises are the tables' (world-tables.mjs): a rebuild replaces an item only while its digest
 * (flags.pumpkin-coach.rulebook.hash) still matches; one the GM changed, or made by hand with the
 * key, is kept and reported. The tables built after the items link each row to its item, so a roll
 * gives the item (writeTables' `links`).
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { ARMOR_VALUES, ITEM_TYPES, MAX_OWN_DICE, SHIELD_RE } from '../system-fields.mjs'
import { pageKey } from '../sheet/magic-rules.mjs'
import { buildStatus, changedFrom, escapeBuilt, hashText, htmlAsStored, noDefaults, sameData, sealedBy, stable, systemDefaults, withoutAdded } from './digest.mjs'
import { itemParts, keyOf, magicWeaponParts, namedParts, spellParts, weaponParts } from './row-shapes.mjs'
import { flaggedFolder, replaceWhole } from './world-build.mjs'
import { TABLES, armorParts, shieldName } from '../chargen/rules.mjs'

const L = k => game.i18n.localize(k)

/** The tables whose rows become items, by key, and what each row builds. */
export const ITEM_TABLES = {
  spells: 'spell',
  'wondrous-items': 'gear',
  hoard: 'gear',
  relics: 'relic',
  potions: 'consumable',
  'herbs-mushrooms': 'consumable',
  'enchanted-weapons': 'weapon',
  'magic-gear': 'gear',
  'potions-of-healing': 'consumable',
  'adventure-treasure': 'thing',
  weapons: 'book-weapon',
  armor: 'book-armor'
}

/**
 * What a row's place marks its thing as, by table key and row number: structure, not words (the
 * book's page sets the spellbook first and the garments second).
 */
export const ROW_MARKS = {
  'magic-gear': { 1: { grimoire: true }, 2: { giftDie: true } }
}

/** The folder flag of the scrolls made from the Spells rows. */
const SCROLLS = 'spells-scrolls'

const para = text => (String(text ?? '').trim() ? `<p>${escapeBuilt(String(text).trim())}</p>` : '')
const reEscape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The Spells rows as spells: { name, range, save, text }, those that read. */
export const spellsOf = rows => (rows ?? []).map(r => spellParts(r.text)).filter(Boolean)

/**
 * The spells a relic's text names, longest name first so one name inside another is not taken for
 * it, as pages: { key, name, range, save, text }.
 */
export const pagesNamed = (text, spells) => {
  const pages = []
  let rest = ` ${String(text ?? '')} `
  for (const s of [...(spells ?? [])].sort((a, b) => b.name.length - a.name.length)) {
    const re = new RegExp(`(^|[^\\p{L}])${reEscape(s.name)}(?=[^\\p{L}]|$)`, 'iu')
    if (!re.test(rest)) continue
    rest = rest.replace(re, '$1 ')
    pages.push({ key: pageKey(s.name, pages), name: s.name, range: s.range ?? '', save: s.save ?? '', text: s.text ?? '' })
  }
  // In the order the text names them.
  const at = name => String(text ?? '').toLowerCase().indexOf(name.toLowerCase())
  return pages.sort((a, b) => at(a.name) - at(b.name))
}

/** A thing's recharge, as its text gives it: the first sentence that speaks of recharging. */
export const rechargeOf = text => String(text ?? '').split(/(?<=[.!?])\s+/).find(t => /\brecharg/i.test(t))?.trim() ?? ''

const dice = n => Math.max(0, Math.min(MAX_OWN_DICE, Math.round(Number(n) || 0)))

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4 }

/** Gift Dice of its own its text tells in words ("has" or "with", a digit or a number word, the dice or GD); else null. */
export const textDice = text => {
  const m = String(text ?? '').match(/\b(?:has|with)\s+(\d|one|two|three|four)\s+(?:Gift\s+Di(?:ce|e)|GD)\b/i)
  if (!m) return null
  return NUMBER_WORDS[m[1].toLowerCase()] ?? Number(m[1])
}

/** A roll of the dice its text heals by ("restores 2d4+1 HP", "d6 Heart Points"), or null. */
export const healRoll = text => {
  const m = String(text ?? '').match(/\b(\d*)d(\d+)(?:\s*\+\s*(\d+))?\s+(?:HP|Heart\s+Points)\b/i)
  return m ? { diceNum: Number(m[1] || 1), diceSize: `d${m[2]}`, diceBonus: m[3] ?? '' } : null
}

/** The die of damage its text gives (dice, then the word damage), as a roll, or null. */
export const damageRoll = text => {
  const m = String(text ?? '').match(/\b(\d*)d(\d+)\s+damage\b/i)
  return m ? { diceNum: Number(m[1] || 1), diceSize: `d${m[2]}`, diceBonus: '' } : null
}

/**
 * Whether a thing is used up once taken: a potion, elixir, draught or tonic by name, or a thing
 * its text has eaten, drunk or consumed.
 */
export const isConsumed = (name, text) => /\b(?:potion|elixir|draught|tonic)s?\b/i.test(name ?? '') ||
  /\b(?:eat|eaten|drink|drunk|drank|consumed)\b/i.test(text ?? '')

/**
 * What one table's rows build, Foundry-free: [{ key, n, data }], `n` the row number the item is
 * linked from (none for a scroll), `data` the Item data. `words.scroll(name)` names a scroll.
 * @param {string} tableKey  a key of ITEM_TABLES
 * @param {{range:number[], text:string}[]} rows
 * @param {{ spells?: object[], words: { scroll: (name:string) => string } }} options
 */
export const itemsFromRows = (tableKey, rows, { spells = [], words }) => {
  const build = ITEM_TABLES[tableKey]
  const out = []
  const seen = new Map()
  const keyFor = (prefix, name) => {
    const slug = keyOf(name) || 'item'
    const id = `${prefix}:${slug}`
    const n = (seen.get(id) ?? 0) + 1
    seen.set(id, n)
    return n > 1 ? `${id}-${n}` : id
  }
  if (build === 'book-armor') return armorItems(rows, words)
  for (const row of rows ?? []) {
    const n = row.range?.[0] ?? null
    if (build === 'book-weapon') {
      const w = weaponParts(String(row.text ?? ''))
      if (!w?.name) continue
      const system = { description: para(w.description), weight: w.slots ?? 0, roll: { diceNum: 1, diceSize: w.damage, diceBonus: '' } }
      out.push({ key: keyFor(tableKey, w.name), n, data: { name: w.name, type: ITEM_TYPES.gear, system } })
      continue
    }
    if (build === 'spell') {
      const s = spellParts(row.text)
      if (!s) continue
      const system = { description: para(s.text), range: s.range ?? '', save: s.save ?? '' }
      out.push({ key: keyFor(tableKey, s.name), n, data: { name: s.name, type: ITEM_TYPES.spell, system: { ...system, scroll: false } } })
      out.push({ key: keyFor(SCROLLS, s.name), n: null, folder: SCROLLS, data: { name: words.scroll(s.name), type: ITEM_TYPES.spell, system: { ...system, scroll: true, uses: { value: 1, max: 1 } } } })
      continue
    }
    const p = build === 'weapon' ? magicWeaponParts(row.text) : itemParts(row.text)
    if (!p?.name) continue
    const die = /^d\d+$/.test(p.die ?? '') ? p.die : ''
    // Treasure says what it is in its own words; the other tables' kind is the table's.
    const consumed = build === 'consumable' || (build === 'thing' && isConsumed(p.name, p.text))
    const roll = (die && { diceNum: 1, diceSize: die, diceBonus: '' }) ||
      (consumed && healRoll(p.text)) ||
      (build === 'thing' && !consumed && damageRoll(p.text)) ||
      { diceNum: 1, diceSize: '', diceBonus: '' }
    const system = {
      description: para(p.text),
      weight: p.slots ?? 0,
      roll,
      magic: { dice: dice(p.gd ?? textDice(p.text)), recharge: '' },
      armor: SHIELD_RE.test(p.name) ? ARMOR_VALUES.shield : 0,
      ...(n !== null ? ROW_MARKS[tableKey]?.[n] : null)
    }
    const flags = {}
    // A thing with dice of its own recharges as its text says; a relic (or treasure with dice of
    // its own) holds the spells it names.
    if (system.magic.dice) system.magic.recharge = rechargeOf(p.text)
    if (build === 'relic' || (build === 'thing' && system.magic.dice)) system.spells = pagesNamed(p.text, spells)
    if (consumed) flags[FLAG_SCOPE] = { uses: { value: 1, max: 1 } }
    out.push({ key: keyFor(tableKey, p.name), n, data: { name: p.name, type: ITEM_TYPES.gear, system, flags } })
  }
  return out
}

/**
 * The armor table's rows as items: each class of armor once (the first text a row gives it) and a shield
 * once, as creation deals them (chargen/fields.mjs). A row that gives one piece links to it.
 */
const armorItems = (rows, words) => {
  const pieces = new Map()
  for (const row of rows ?? []) {
    const { name, rest } = namedParts(String(row.text ?? ''))
    const p = armorParts(name || row.text)
    const n = row.range?.[0] ?? null
    const given = []
    if (p.armor) given.push([`armor:${p.armor}`, { name: words.armorItem?.({ kind: p.word }) ?? p.word, type: ITEM_TYPES.gear, system: { description: para(rest), weight: p.slots, armor: ARMOR_VALUES[p.armor] } }])
    if (p.shield) given.push(['armor:shield', { name: words.shield?.(p.shieldWord) ?? p.shieldWord, type: ITEM_TYPES.gear, system: { description: '', weight: p.shield, armor: ARMOR_VALUES.shield } }])
    for (const [key, data] of given) {
      const had = pieces.get(key)
      if (!had) pieces.set(key, { key, n: null, data })
      // A row of armor and a shield may carry no text: the class's text is the first row's that has it.
      else if (!had.data.system.description && data.system.description) had.data.system.description = data.system.description
    }
    if (given.length === 1 && n !== null) {
      const piece = pieces.get(given[0][0])
      piece.n ??= n
    }
  }
  return [...pieces.values()]
}

/**
 * A digest of an item, to tell whether the GM has changed it since it was built: its name, type,
 * picture, system data and uses. The stored data, not the prepared, less every value still at its
 * model's initial (`initial(documentName, type)`, digest.mjs), so a field a later version adds
 * changes nothing.
 */
export const itemDigest = (source, initial = noDefaults) => hashText(JSON.stringify(stable([
  source.name, source.type, source.img ?? '', changedFrom(source.system ?? {}, initial('Item', source.type)) ?? {}, source.flags?.[FLAG_SCOPE]?.uses ?? null
])))

/**
 * The fields each item model has gained since items were last sealed over their whole system data
 * (`wholeItemDigest`). Each field added later must be named here, or those seals stop matching and
 * every such item reads as the GM's (found by the fleet, 2026-12-04, when `goodie` was added).
 * tests/unit/models.test.mjs holds the gear and spell lists to the models.
 */
export const ADDED_SINCE_WHOLE = { [ITEM_TYPES.gear]: ['goodie'], [ITEM_TYPES.spell]: ['atWill'] }

/** The first digest's form, over the whole system data, as the item was stored then: without the fields added since while they are at their initial values. */
export const wholeItemDigest = (source, initial = noDefaults) => itemDigest({
  ...source,
  system: ADDED_SINCE_WHOLE[source.type] ? withoutAdded(source.system, ADDED_SINCE_WHOLE[source.type], initial('Item', source.type) ?? {}) : source.system
})

/**
 * Whether a built item's digest still matches it: unchanged since its build. Items built before
 * the digest left out initial values were sealed over the whole system data (`wholeItemDigest`).
 * One argument only: probes pass it to Array.filter.
 */
export const itemSealed = item => sealedBy(item, s => itemDigest(s, systemDefaults), s => wholeItemDigest(s, systemDefaults))

/**
 * This system's flags on an item's stored data, less the digest and the version that built it: what a
 * rebuild writes whole. The version alone is no change, as a character left alone keeps hers, so a
 * system update does not write every thing again (the import's counts, docs/design.md). Pure.
 */
const ownFlags = source => {
  const { rulebook = {}, ...rest } = source?.flags?.[FLAG_SCOPE] ?? {}
  const { hash, built, ...book } = rulebook
  return { ...rest, rulebook: book }
}

/** An item's data with its description read as the server stores it (digest.mjs storedHtml). */
const asStored = source => htmlAsStored(source, ['description'])

/**
 * Whether a built item already holds what a rebuild would write (Foundry review #8, as writeCharacters
 * leaves an unchanged character): the same digest (name, type, picture, system data less its initial
 * values, uses) and the same flags of this system, its digest aside. The description is read on both
 * sides as the server stores it: the fresh one writes a quote as `&quot;`, which the server stores as
 * the character, so a thing whose text held one was written again on every Build (Foundry review #9).
 * Pure: both are stored data, the fresh one made by the model from the build's data (`toObject`).
 */
export const builtAlready = (stored, fresh, initial = noDefaults) =>
  itemDigest(asStored(stored), initial) === itemDigest(asStored(fresh), initial) && sameData(ownFlags(stored), ownFlags(fresh))

/** The world item built for this key, or null (the oldest, should a copy carry it too). */
export const worldItem = key => (game.items ?? []).filter(i => i.getFlag(FLAG_SCOPE, 'key') === key)
  .sort((a, b) => (a._stats?.createdTime ?? 0) - (b._stats?.createdTime ?? 0))[0] ?? null

/** What a build would do to the item of this key: new, replace (built and unchanged, or cut off) or keep. */
export const itemStatus = key => buildStatus(worldItem(key), itemSealed)

/** Every item built from the books, for probes: { name, key, type, table, folder }. */
export const worldItems = () => (game.items ?? []).filter(i => i.getFlag(FLAG_SCOPE, 'rulebook'))
  .map(i => ({ name: i.name, key: i.getFlag(FLAG_SCOPE, 'key'), type: i.type, table: i.getFlag(FLAG_SCOPE, 'rulebook')?.table ?? null, folder: i.folder?.name ?? null }))

/** How many items a table's rows build: the import window's "builds N items". */
export const itemCount = (tableKey, rows) => (ITEM_TABLES[tableKey] ? itemsFromRows(tableKey, rows, { words: { scroll: n => n, armorItem: d => d.kind } }).length : 0)

/** A description as plain words: tags dropped, the usual entities read, spaces squeezed. Pure. */
const plainWords = html => String(html ?? '').replace(/<[^>]*>/g, ' ')
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim()

/** A description shorter than this is never taken for a cut-short copy: too little to match on. */
const CUT_MIN = 40

/**
 * Whether `owned` is a copy of `full` cut short (docs/design.md, the import's notes: a paragraph
 * wrapped round a picture once lost its last line): its plain words are a strict start of the full
 * description's and stop mid-sentence. Pure.
 */
export const cutShortOf = (owned, full) => {
  const a = plainWords(owned)
  const b = plainWords(full)
  return a.length >= CUT_MIN && b.length > a.length && b.startsWith(a) && !/[.!?…]["'”’)\]]*$/.test(a)
}

/**
 * Bring up to date the things characters carry whose description is a cut-short copy of a thing just
 * rebuilt (`rebuilt`: [{ type, description }]). The match is by text, as the GM may have renamed the
 * thing; only the description changes. Returns how many were brought up to date.
 */
export const repairCutCopies = async rebuilt => {
  const fulls = (rebuilt ?? []).filter(r => plainWords(r.description).length > CUT_MIN)
  if (!fulls.length) return 0
  let n = 0
  for (const actor of game.actors ?? []) {
    const updates = actor.items.contents.flatMap(i => {
      const owned = i.system?._source?.description ?? i.system?.description
      const full = fulls.find(f => f.type === i.type && cutShortOf(owned, f.description))
      return full ? [{ _id: i.id, 'system.description': full.description }] : []
    })
    if (!updates.length) continue
    await actor.updateEmbeddedDocuments('Item', updates)
    n += updates.length
  }
  return n
}

/**
 * The words the books' things are named with: a scroll's, a class of armor's, and the shield's, which
 * takes the one name every shield takes (chargen/rules.mjs shieldName): from the Gift Items rows among
 * `tables`, else the world's table.
 */
export const itemWords = async tables => {
  // (world-rows.mjs loaded here, not at the top: it reads the world, and this file's pure parts load in tests.)
  const giftRows = (tables ?? []).find(t => (t.key ?? keyOf(t.name)) === keyOf(TABLES.giftItems))?.rows ??
    (await import('./world-rows.mjs')).worldServices().rows(TABLES.giftItems) ?? []
  const giftTexts = giftRows.map(r => r.text ?? r.name ?? '')
  return {
    scroll: name => game.i18n.format('PUMPKINCOACH.Magic.ScrollName', { name }),
    armorItem: d => game.i18n.format('PUMPKINCOACH.Chargen.ArmorItem', d),
    shield: word => shieldName(giftTexts, word)
  }
}

/**
 * What a Build would do to each thing the tables' rows make, worked out before anything is written,
 * so the import window counts what writeItems then does (docs/design.md, the import's counts). For
 * each table that makes things: each piece (`b`, itemsFromRows), the world item built for it before,
 * the flags it is written with, and its fate:
 *   new     no world item
 *   keep    made by hand, or changed since it was built
 *   same    built, unchanged, and holding what a rebuild would write: nothing is written
 *   change  built and unchanged, but the book's data differs (or a build was cut off): written again
 */
export const planItems = (tables, { spells = [], words }) => {
  const spellList = spellsOf(spells)
  const ItemClass = CONFIG.Item.documentClass
  return (tables ?? []).flatMap(t => {
    const tableKey = t.key ?? keyOf(t.name)
    if (!ITEM_TABLES[tableKey] || !t.rows?.length) return []
    const built = itemsFromRows(tableKey, t.rows, { spells: spellList, words })
    if (!built.length) return []
    const ref = t.refs?.[0] ?? null
    const pieces = built.map(b => {
      const item = worldItem(b.key)
      // Sealed worked out once: a build cut off reads replace unsealed, and must still be written and sealed.
      const sealed = Boolean(item) && itemSealed(item)
      const flags = foundry.utils.mergeObject(b.data.flags ?? {}, {
        [FLAG_SCOPE]: { key: b.key, rulebook: { source: ref?.source ?? null, page: ref?.page ?? null, table: tableKey, built: game.system?.version ?? null } }
      }, { inplace: false })
      let fate = buildStatus(item, () => sealed)
      if (fate === 'replace') fate = sealed && builtAlready(item.toObject(), new ItemClass({ ...b.data, flags }).toObject(), systemDefaults) ? 'same' : 'change'
      return { b, item, flags, fate }
    })
    return [{ t, tableKey, pieces }]
  })
}

/**
 * The links a Build would give each table's rows (writeTables `links`), from a plan (planItems): a
 * thing built before keeps its uuid, as it is updated in place; a new one has none yet, so its row
 * stands as `'new'`, which no stored row holds. For the import window's counts. Pure.
 */
export const plannedLinks = plan => Object.fromEntries((plan ?? []).map(({ tableKey, pieces }) => [tableKey,
  Object.fromEntries(pieces.filter(p => p.b.n !== null).map(p => [p.b.n, p.fate === 'new' ? 'new' : p.item.uuid]))]))

/**
 * Build the items of the tables given (each { key, name, rows, source? }) into the world, honouring
 * their plan (planItems). `spells` are the Spells rows the relics' pages are matched against. A built item of a
 * table that its rows no longer make (a name corrected in the box) is deleted while it is unchanged
 * since its build, and listed in `removed`; one the GM changed stays.
 * `rebuilt` lists each item made or replaced as { type, description }, for repairCutCopies.
 * @returns {Promise<{created:string[], replaced:string[], kept:string[], removed:string[], rebuilt:object[], links:Record<string, Record<number, string>>}>}
 */
export const writeItems = async (tables, { spells = [] } = {}) => {
  const report = { created: [], replaced: [], kept: [], removed: [], rebuilt: [], links: {} }
  const words = await itemWords(tables)
  let root = null
  for (const { t, tableKey, pieces } of planItems(tables, { spells, words })) {
    root ??= await flaggedFolder('Item', { rulebookItemsFolder: true }, L('PUMPKINCOACH.Import.Folder'))
    const folders = {}
    const folderOf = async flag => {
      folders[flag] ??= await flaggedFolder('Item', { rulebookItems: flag }, flag === SCROLLS ? L('PUMPKINCOACH.Import.ScrollsFolder') : t.name, root)
      return folders[flag]
    }
    const links = report.links[tableKey] = {}
    const built = pieces.map(p => p.b)
    for (const { b, item: found, flags, fate } of pieces) {
      let item = found
      if (fate === 'keep') {
        if (b.n !== null) links[b.n] = item.uuid
        report.kept.push(b.data.name)
        continue
      }
      // Unchanged in the book and in the world: nothing to write (three requests an item before).
      // Still listed as rebuilt and linked, so the copies and the tables see it as they did.
      if (fate === 'same') {
        report.replaced.push(b.data.name)
        report.rebuilt.push({ type: b.data.type, description: b.data.system.description ?? '' })
        if (b.n !== null) links[b.n] = item.uuid
        continue
      }
      if (item) {
        // The digest goes first, so a replace cut off part way reads as unfinished and is built again.
        // The system data and this system's flags are set whole (a field the row no longer gives
        // goes); other packages' flags and core's (a sheet chosen) are left as they are.
        await item.unsetFlag(FLAG_SCOPE, 'rulebook.hash')
        await item.update({ name: b.data.name, system: replaceWhole(b.data.system), flags: { [FLAG_SCOPE]: replaceWhole(flags[FLAG_SCOPE]) } })
        report.replaced.push(b.data.name)
      } else {
        const folder = await folderOf(b.folder ?? tableKey)
        item = await CONFIG.Item.documentClass.create({ ...b.data, folder: folder.id, flags })
        report.created.push(b.data.name)
      }
      await item.setFlag(FLAG_SCOPE, 'rulebook.hash', itemDigest(item.toObject(), systemDefaults))
      report.rebuilt.push({ type: b.data.type, description: b.data.system.description ?? '' })
      if (b.n !== null) links[b.n] = item.uuid
    }
    // What this table built before and its rows make no more: gone while unchanged since its build. Not
    // while the GM's table is kept as they left it: its rows may still link those items (review #5); nor while
    // a book of its is unread, whose rows the table keeps (world-tables.mjs freshTable).
    if (t.tableKept || t.unread?.length) continue
    const keys = new Set(built.map(b => b.key))
    const stale = (game.items ?? []).filter(i => i.getFlag(FLAG_SCOPE, 'rulebook')?.table === tableKey &&
      !keys.has(i.getFlag(FLAG_SCOPE, 'key')) && itemSealed(i))
    if (stale.length) {
      await CONFIG.Item.documentClass.deleteDocuments(stale.map(i => i.id))
      report.removed.push(...stale.map(i => i.name))
    }
  }
  return report
}
