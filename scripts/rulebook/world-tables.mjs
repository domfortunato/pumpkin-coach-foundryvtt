/* global CONFIG, CONST, game */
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
 * table's own key such as "mishaps-3"), so a renamed table is still found; a per-Gift table also
 * carries `family`, `gift` (the Gift's number) and `giftKey` (the system's key for that Gift, when
 * its name matched one), so the sheet finds a Gift's tables by flags, never by name.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { refsOf, sectionInRoot, sectionOf, sectionParent, specByKey } from './catalogue.mjs'
import { keyOf, markedToHtml, shapeRow } from './tables.mjs'

export { keyOf }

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

const hashText = key => {
  let h = 5381
  for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/**
 * A digest of a table, to tell whether the GM has edited it since it was built: every row field a
 * GM can change, and the table's formula and replacement. The stored rows, not the prepared ones.
 */
export const digest = table => {
  const rows = [...table.results].map(r => r._source).map(r => [
    `${r.range[0]}-${r.range[1]}`, r.type, r.name ?? '', r.description ?? '', r.documentUuid ?? '', r.img ?? '', r.weight ?? ''
  ].join('|')).sort()
  return hashText([`formula:${table.formula ?? ''}`, `replacement:${table.replacement}`, ...rows].join('\n'))
}

/**
 * What a build would do to the world table of this spec or name:
 *   new      no world table
 *   replace  built from the book and unchanged since
 *   keep     made by hand, or edited since it was built
 */
export const tableStatus = t => {
  const table = worldTableFor(t)
  if (!table) return 'new'
  const flag = table.getFlag(FLAG_SCOPE, 'rulebook')
  // Built from the book but never sealed with its digest: a Build that was cut off, so built again.
  if (!flag?.hash) return flag?.built ? 'replace' : 'keep'
  return flag.hash === digest(table) ? 'replace' : 'keep'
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
    // Marked text (tables.mjs BOLD, PARA) becomes paragraphs and bold runs; text without marks, one paragraph.
    description: s.description ? markedToHtml(s.description) : '',
    range: [r.range[0], r.range[1]],
    weight: r.range[1] - r.range[0] + 1
  }
})

const flaggedFolder = async (flag, name, parent = null) => {
  const existing = game.folders.find(f => f.type === 'RollTable' && f.getFlag(FLAG_SCOPE, flag))
  if (existing) return existing
  return CONFIG.Folder.documentClass.create({ name, type: 'RollTable', folder: parent?.id ?? null, flags: { [FLAG_SCOPE]: { [flag]: true } } })
}

/** The world folder the books' tables go in, made on the first build; and its Gifts subfolder. */
const tableFolder = () => flaggedFolder('rulebookFolder', L('PUMPKINCOACH.Import.Folder'))
const giftsFolder = parent => flaggedFolder('rulebookGiftsFolder', L('PUMPKINCOACH.Import.GiftsFolder'), parent)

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
 * replaced, everything else kept. A per-Gift table (`gift` set) goes in the Gifts subfolder, any
 * other in its section's folder (`sectionTitle` names an adventure's). A table, built or kept, that
 * still stands in the root folder while its section has a subfolder moves there; one the GM moved
 * elsewhere stays. `links` (by table key, then row number: an item's uuid) make linked rows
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
    if (tableStatus(t) === 'keep') {
      const kept = worldTableFor(t)
      if (kept && home && homeFor(kept) !== (kept.folder?.id ?? null)) await kept.update({ folder: homeFor(kept) })
      report.kept.push(t.name)
      continue
    }
    const results = resultData(t.kind, t.rows, links[keyFor(t)])
    const formula = t.formula ?? `1d${Math.max(...t.rows.map(r => r.range[1]))}`
    const ref = t.refs?.[0] ?? refsOf(t)[0] ?? null
    const flags = {
      [FLAG_SCOPE]: {
        key: keyFor(t),
        family: t.family ?? null,
        gift: t.gift ?? null,
        giftKey: t.giftKey ?? null,
        rulebook: { source: ref?.source ?? null, page: ref?.page ?? null, kind: t.kind ?? null, section, built: game.system?.version ?? null }
      }
    }
    let table = worldTableFor(t)
    if (table) {
      // The digest goes first, so a replace cut off part way reads as unfinished and is built again.
      await table.unsetFlag(FLAG_SCOPE, 'rulebook.hash')
      // The new rows first, then the old ones go: a failure in between leaves rows, never an empty table.
      const old = table.results.map(r => r.id)
      await table.createEmbeddedDocuments('TableResult', results)
      await table.deleteEmbeddedDocuments('TableResult', old)
      await table.update({ name: t.name, formula, replacement: true, folder: t.gift ? table.folder?.id ?? folder.id : homeFor(table), flags })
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
