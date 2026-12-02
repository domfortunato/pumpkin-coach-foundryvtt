/* global CONFIG, CONST, foundry, game */
/**
 * The books' tables as world roll tables, in one folder (the Gifts' own tables in a subfolder),
 * under the names the generator and the sheet look up.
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
import { refsOf } from './catalogue.mjs'
import { keyOf, shapeRow } from './tables.mjs'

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

/** Rows, shaped for their kind, as TableResult data. */
export const resultData = (kind, rows) => rows.map(r => {
  const s = shapeRow(kind, r)
  return {
    type: CONST.TABLE_RESULT_TYPES.TEXT,
    name: s.name,
    description: s.description ? `<p>${foundry.utils.escapeHTML(s.description)}</p>` : '',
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

/**
 * Write tables into the world, honouring tableStatus: new ones created, unchanged book tables
 * replaced, everything else kept. A per-Gift table (`gift` set) goes in the Gifts subfolder.
 * @param {{name:string, key?:string, kind?:string, formula?:string|null, gift?:number, family?:string, giftKey?:string, refs?:object[], pages?:any[], rows:{range:number[], text:string}[]}[]} tables
 * @returns {Promise<{created:string[], replaced:string[], kept:string[]}>}
 */
export const writeTables = async tables => {
  const report = { created: [], replaced: [], kept: [] }
  const folder = await tableFolder()
  let gifts = null
  for (const t of tables) {
    if (!t.rows.length) continue
    if (tableStatus(t) === 'keep') {
      report.kept.push(t.name)
      continue
    }
    const results = resultData(t.kind, t.rows)
    const formula = t.formula ?? `1d${Math.max(...t.rows.map(r => r.range[1]))}`
    const ref = t.refs?.[0] ?? refsOf(t)[0] ?? null
    const flags = {
      [FLAG_SCOPE]: {
        key: keyFor(t),
        family: t.family ?? null,
        gift: t.gift ?? null,
        giftKey: t.giftKey ?? null,
        rulebook: { source: ref?.source ?? null, page: ref?.page ?? null, kind: t.kind ?? null, built: game.system?.version ?? null }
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
      await table.update({ name: t.name, formula, replacement: true, folder: table.folder?.id ?? folder.id, flags })
      report.replaced.push(t.name)
    } else {
      if (t.gift && !gifts) gifts = await giftsFolder(folder)
      table = await CONFIG.RollTable.documentClass.create({
        name: t.name, formula, replacement: true, displayRoll: true, folder: (t.gift ? gifts : folder).id, results, flags
      })
      report.created.push(t.name)
    }
    // The digest of the rows as Foundry stored them, so a later edit shows.
    await table.setFlag(FLAG_SCOPE, 'rulebook.hash', digest(table))
  }
  return report
}
