/* global CONFIG, CONST, game, ui */
/**
 * The books' tables as world roll tables, in one folder (the Gifts' own tables in a subfolder, the
 * book's other tables in a subfolder per section: Wrinkles, Magic, each adventure; catalogue.mjs
 * SECTIONS), under the names the generator and the sheet look up.
 *
 * Two promises to the GM:
 *   - A rebuild never overwrites their work. Each table built here carries flags.pumpkin-coach
 *     .rulebook.hash, a digest of its rows as written. A rebuild replaces a world table only when
 *     that flag is there and the rows still match it; a table made by hand, or edited since it was
 *     built, is kept and reported.
 *   - Nothing is written until they press Build in the review.
 *
 * Every table also carries flags.pumpkin-coach.key (the slug of its catalogue name, or a per-Gift
 * table's own key such as "mishaps-3"), so a renamed table is still found, and keeps the GM's name
 * through a rebuild (`rulebook.name`, the name last offered: rebuiltName); a per-Gift table also
 * carries `family`, `gift` (the Gift's number) and `giftKey` (the system's key for that Gift, when
 * its name matched one), so the sheet finds a Gift's tables by flags, never by name.
 */
import { FLAG_SCOPE, isWorldWriter } from '../constants.mjs'
import { refsOf, sectionInRoot, sectionOf, sectionParent, specByKey } from './catalogue.mjs'
import { buildStatus, hashText, storedHtml } from './digest.mjs'
import { GIFT_PARTS } from './gifts.mjs'
import { plural } from '../i18n.mjs'
import { markedToHtml } from './marks.mjs'
import { keyOf, shapeRow } from './row-shapes.mjs'
import { flaggedFolder } from './world-build.mjs'

const L = k => game.i18n.localize(k)

export const tableKey = doc => doc?.flags?.[FLAG_SCOPE]?.key ?? null
const keyFor = t => (typeof t === 'string' ? keyOf(t) : t.key ?? keyOf(t.name))

const warnedKeys = new Set()

/**
 * The world table that carries this key, or null. A copy of a built table (core's Duplicate keeps its
 * flags) carries the key too: the oldest is the one used, and the console says so once.
 */
export const worldTableByKey = key => {
  const all = (game.tables ?? []).filter(t => tableKey(t) === key)
  if (all.length > 1 && !warnedKeys.has(key)) {
    warnedKeys.add(key)
    console.warn(`Pumpkin Coach | ${all.length} roll tables carry the key "${key}" (${all.map(t => t.name).join(', ')}); the oldest is used.`)
  }
  return all.sort((a, b) => (a._stats?.createdTime ?? 0) - (b._stats?.createdTime ?? 0))[0] ?? null
}

/** The world table that stands for a catalogue name: by key, else by name; or null. */
export const worldTable = name => worldTableByKey(keyOf(name)) ?? (game.tables ?? []).find(t => t.name === name) ?? null

/** The world table for a spec ({ key?, name }) or a name: by its key, else by its name. */
export const worldTableFor = t => worldTableByKey(keyFor(t)) ?? (typeof t === 'string' ? worldTable(t) : t.name ? worldTable(t.name) : null)

/** What a table's digest is taken of: the formula, the replacement and each row's fields, the rows sorted. Pure. */
const digestText = ({ formula, replacement, results }) => {
  const rows = results.map(r => [
    `${r.range[0]}-${r.range[1]}`, r.type, r.name ?? '', r.description ?? '', r.documentUuid ?? '', r.img ?? '', r.weight ?? ''
  ].join('|')).sort()
  return [`formula:${formula ?? ''}`, `replacement:${replacement}`, ...rows].join('\n')
}

/** A table's own formula, replacement and stored rows (not the prepared ones). */
const storedRows = table => ({ formula: table.formula, replacement: table.replacement, results: [...table.results].map(r => r._source) })

/**
 * A digest of a table, to tell whether the GM has edited it since it was built: every row field a
 * GM can change, and the table's formula and replacement. The stored rows, not the prepared ones.
 */
export const digest = table => hashText(digestText(storedRows(table)))

/** HTML as the server stores it (digest.mjs), read on both sides of sameRows. */
export { storedHtml }

/** The rows with each description read as the server stores it. */
const asStored = results => results.map(r => ({ ...r, description: storedHtml(r.description) }))

/**
 * Whether a world table already holds the rows and formula a rebuild would write (`results` as
 * resultData makes them; a rebuild always writes `replacement: true`): every field the digest reads,
 * compared whole, not by hash, each description as the server stores it (storedHtml: a row with an
 * apostrophe had read as changed, so its table was written in full on every Build). Pure.
 */
export const sameRows = (table, { formula, results }) => {
  const stored = storedRows(table)
  return digestText({ formula, replacement: true, results: asStored(results) }) === digestText({ ...stored, results: asStored(stored.results) })
}

/**
 * What a build would do to the world table of this spec or name:
 *   new      no world table
 *   replace  built from the book and unchanged since
 *   keep     made by hand, or edited since it was built
 */
export const tableStatus = t => buildStatus(worldTableFor(t), tableSealed)

/**
 * The name a rebuild gives a world table it replaces: the name offered (the catalogue's, or a
 * per-Gift one made from the Gift's name as read) while the table still bears the name last written
 * there (`stamp`, its `rulebook.name`), so a corrected Gift name follows; else null, and the GM's own
 * name stays (the name is outside the digest, so a rename alone never makes a table "keep"). A table
 * built before the stamp keeps the name it has. Pure.
 * @param {{current: string, stamp?: string|null, offered: string}} t
 * @returns {string|null}
 */
export const rebuiltName = ({ current, stamp = null, offered }) => ((stamp ? current === stamp : current === offered) ? offered : null)

/** Whether a world table's rows still match its digest (asked by buildStatus only of a table that has one). */
const tableSealed = table => table.getFlag(FLAG_SCOPE, 'rulebook')?.hash === digest(table)

/** tableStatus of a world table itself: replace or keep (digest.mjs buildStatus). */
export const statusOf = table => buildStatus(table, tableSealed)

/**
 * The read format a `rich` table is built in, stamped as `rulebook.format` (docs/design.md, Bold and
 * paragraphs in Gift text): 1, the bold runs and paragraphs the book sets kept. A table read before
 * has no stamp, and holds one flat paragraph.
 */
export const RICH_FORMAT = 1

/** The per-Gift families read `rich` (gifts.mjs GIFT_PARTS): a Gift's Innate and Special Abilities. */
export const RICH_FAMILIES = GIFT_PARTS.filter(p => p.rich && p.family).map(p => p.family)

/**
 * The tables an older version built flat: of a rich family, built from the book, unedited since
 * (`status` replace, so a Build would rebuild them, nothing of the GM's lost) and without the stamp.
 * Pure: `tables` are { family, format, built, status }.
 */
export const staleRich = tables => (tables ?? []).filter(t => RICH_FAMILIES.includes(t.family) && t.built &&
  t.status === 'replace' && !((Number(t.format) || 0) >= RICH_FORMAT))

/** The world's tables staleRich finds. */
export const staleRichTables = () => staleRich((game.tables ?? []).filter(t => t.getFlag(FLAG_SCOPE, 'rulebook')).map(t => ({
  name: t.name, family: t.getFlag(FLAG_SCOPE, 'family'), format: t.getFlag(FLAG_SCOPE, 'rulebook')?.format, built: true, status: statusOf(t)
})))

/**
 * Tell the active GM, once a login, that Gift ability tables were built flat by an older version and
 * a Build keeps the book's bold and paragraphs (the maintainer's ask, 2026-12-04: a world built on
 * 0.2.0 showed no bold and nothing said why). Nothing is read or written by itself.
 */
export const noticeStaleRich = () => {
  if (!isWorldWriter()) return 0
  const stale = staleRichTables()
  if (stale.length) ui.notifications.warn(plural('PUMPKINCOACH.Import.Stale', stale.length), { permanent: true })
  return stale.length
}

/**
 * Rows, shaped for their kind, as TableResult data. A row with a link in `links` (its first number:
 * the uuid of the item built from it, world-items.mjs) is a DOCUMENT result, so a roll gives the item;
 * it keeps its name and text, so the table reads the same.
 */
export const resultData = (kind, rows, links = {}) => rows.map(r => {
  const s = shapeRow(kind, r)
  const uuid = links?.[r.range[0]] ?? null
  return {
    type: uuid ? CONST.TABLE_RESULT_TYPES.DOCUMENT : CONST.TABLE_RESULT_TYPES.TEXT,
    ...(uuid ? { documentUuid: uuid } : {}),
    name: s.name,
    // Marked text (marks.mjs BOLD, PARA) becomes paragraphs and bold runs; text without marks, one paragraph.
    description: s.description ? markedToHtml(s.description) : '',
    range: [r.range[0], r.range[1]],
    weight: r.range[1] - r.range[0] + 1
  }
})

/**
 * The rows of a world table that a read left unread (`unread`, their numbers: the book they are in is not set
 * or could not be opened), but for any number the rows read now give (`rows`; one typed into the box). Pure.
 * @param {{range: number[]}[]} stored  the table's own rows
 * @returns {object[]}
 */
export const unreadRows = (stored, { unread = [], rows = [] } = {}) => {
  const left = (unread ?? []).filter(n => !rows.some(r => r.range[0] <= n && n <= r.range[1]))
  return (stored ?? []).filter(r => left.some(n => r.range[0] <= n && n <= r.range[1]))
}

/**
 * The rows and formula a rebuild writes for a table read from the books (`links` as writeTables takes them):
 * those read, and with them the rows of `table`, the world's own, that this read left unread (Foundry review
 * #13: a Build with one book fewer set took that book's rows away).
 */
const freshTable = (t, links = {}, table = null) => {
  const kept = unreadRows([...(table?.results ?? [])].map(r => r.toObject()), t)
    .map(({ type, documentUuid, name, description, img, range, weight }) => ({ type, ...(documentUuid ? { documentUuid } : {}), name, description, ...(img ? { img } : {}), range, weight }))
  const results = [...resultData(t.kind, t.rows, links?.[keyFor(t)]), ...kept].sort((a, b) => a.range[0] - b.range[0])
  return { results, formula: t.formula ?? `1d${Math.max(...results.map(r => r.range[1]))}` }
}

/**
 * What a Build would do to the world table of a table read from the books, for the import window's
 * counts (docs/design.md): `new`, `keep` (tableStatus), `same` (sealed and already holding the rows
 * and formula a rebuild would write: writeTables writes none) or `change`. `links` as a Build would
 * give them (world-items.mjs plannedLinks).
 */
export const tableFate = (t, links = {}) => {
  const table = worldTableFor(t)
  const sealed = Boolean(table) && tableSealed(table)
  const status = buildStatus(table, () => sealed)
  if (status !== 'replace') return status
  return sealed && t.rows?.length && sameRows(table, freshTable(t, links, table)) ? 'same' : 'change'
}

/** The world folder the books' tables go in, made on the first build; and its Gifts subfolder. */
const tableFolder = () => flaggedFolder('RollTable', { rulebookFolder: true }, L('PUMPKINCOACH.Import.Folder'))
const giftsFolder = parent => flaggedFolder('RollTable', { rulebookGiftsFolder: true }, L('PUMPKINCOACH.Import.GiftsFolder'), parent)

/** The roll-table folder of a section, found by its flag (`rulebookSection`), or null. */
export const sectionFolderOf = section => game.folders.find(f => f.type === 'RollTable' && f.getFlag(FLAG_SCOPE, 'rulebookSection') === section) ?? null

/**
 * A section's name in the user's language: an adventure's is the title given, else its tables'
 * folder's name, else its characters' folder's, else a plain word (never its key).
 */
export const sectionLabel = (section, title = null) => {
  if (String(section).startsWith('adventure:')) {
    const key = section.slice('adventure:'.length)
    return title ?? sectionFolderOf(section)?.name ??
      game.folders.find(f => f.type === 'Actor' && f.getFlag(FLAG_SCOPE, 'adventure') === key)?.name ??
      L('PUMPKINCOACH.Import.Section.adventure')
  }
  const key = `PUMPKINCOACH.Import.Section.${section}`
  return game.i18n.has(key) ? L(key) : section
}

/**
 * The folder a section's tables go in: the root for creation, the sheet and the Gifts' shared tables;
 * else its own subfolder, made on the first build, under its parent section's (Monster Maker in
 * Monsters) or the root. Named in the user's language, an adventure's by its title read; found again
 * by its flag, so a folder the GM renamed keeps its name.
 */
const sectionFolder = async (section, root, title = null) => {
  if (sectionInRoot(section)) return root
  const existing = sectionFolderOf(section)
  if (existing) return existing
  const parentKey = sectionParent(section)
  const parent = parentKey ? await sectionFolder(parentKey, root) : root
  return CONFIG.Folder.documentClass.create({
    name: sectionLabel(section, title), type: 'RollTable', folder: parent.id, flags: { [FLAG_SCOPE]: { rulebookSection: section } }
  })
}

/** A spec's section, or the section of the catalogue spec with its key. */
const sectionFor = t => t.section ?? sectionOf(specByKey(keyFor(t)) ?? t)

/**
 * Write tables into the world, honouring tableStatus: new ones created, unchanged book tables
 * replaced (their rows left as they are when they already match, and those of a book this read did not open
 * kept: freshTable), everything else kept. A per-Gift
 * table (`gift` set) goes in the Gifts subfolder, any other in its section's folder (`sectionTitle`
 * names an adventure's). A table, built or kept, that still stands in the root folder while its
 * section has a subfolder moves there; one the GM moved elsewhere stays. `links` (by table key, then row number: an item's uuid) make linked rows
 * DOCUMENT results.
 * @param {{name:string, key?:string, kind?:string, formula?:string|null, gift?:number, family?:string, giftKey?:string, section?:string, sectionTitle?:string, refs?:object[], pages?:any[], rows:{range:number[], text:string}[]}[]} tables
 * @returns {Promise<{created:string[], replaced:string[], kept:string[]}>}
 */
export const writeTables = async (tables, { links = {} } = {}) => {
  const report = { created: [], replaced: [], kept: [] }
  const folder = await tableFolder()
  let gifts = null
  for (const t of tables) {
    if (!t.rows.length) continue
    const section = sectionFor(t)
    const home = t.gift ? null : await sectionFolder(section, folder, t.sectionTitle ?? null)
    // Left in the root by an older build, or never filed: its section's folder. A GM's own folder stays.
    const homeFor = table => (!home || (table.folder && table.folder.id !== folder.id) ? table.folder?.id ?? folder.id : home.id)
    let table = worldTableFor(t)
    if (buildStatus(table, tableSealed) === 'keep') {
      if (home && homeFor(table) !== (table.folder?.id ?? null)) await table.update({ folder: homeFor(table) })
      report.kept.push(t.name)
      continue
    }
    const { results, formula } = freshTable(t, links, table)
    const ref = t.refs?.[0] ?? refsOf(t)[0] ?? null
    // `name`: the name offered, always (never a GM's rename), so the next Build tells a rename (rebuiltName).
    const flags = {
      [FLAG_SCOPE]: {
        key: keyFor(t),
        family: t.family ?? null,
        gift: t.gift ?? null,
        giftKey: t.giftKey ?? null,
        rulebook: { source: ref?.source ?? null, page: ref?.page ?? null, kind: t.kind ?? null, section, built: game.system?.version ?? null, name: t.name, ...(t.rich ? { format: RICH_FORMAT } : {}) }
      }
    }
    if (table) {
      const name = rebuiltName({ current: table.name, stamp: table.getFlag(FLAG_SCOPE, 'rulebook')?.name ?? null, offered: t.name })
      const update = { ...(name === null ? {} : { name }), formula, replacement: true, folder: t.gift ? table.folder?.id ?? folder.id : homeFor(table), flags }
      // Sealed and holding these very rows: none is written again (Foundry review #8: every Build
      // rewrote every table, five requests each, and gave its rows new ids). What lies outside the
      // digest (the name, folder and flags) is still brought up to date; core sends nothing when
      // nothing differs. The digest still matches, so it stays.
      if (tableSealed(table) && sameRows(table, { formula, results })) {
        await table.update(update)
        report.replaced.push(t.name)
        continue
      }
      // The digest goes first, so a replace cut off part way reads as unfinished and is built again.
      await table.unsetFlag(FLAG_SCOPE, 'rulebook.hash')
      // The new rows first, then the old ones go: a failure in between leaves rows, never an empty table.
      const old = table.results.map(r => r.id)
      await table.createEmbeddedDocuments('TableResult', results)
      await table.deleteEmbeddedDocuments('TableResult', old)
      await table.update(update)
      report.replaced.push(t.name)
    } else {
      if (t.gift && !gifts) gifts = await giftsFolder(folder)
      table = await CONFIG.RollTable.documentClass.create({
        name: t.name, formula, replacement: true, displayRoll: true, folder: (t.gift ? gifts : home).id, results, flags
      })
      report.created.push(t.name)
    }
    // The digest of the rows as Foundry stored them, so a later edit shows.
    await table.setFlag(FLAG_SCOPE, 'rulebook.hash', digest(table))
  }
  return report
}
