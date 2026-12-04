#!/usr/bin/env node
/**
 * Check the table catalogue against local copies of the books: for every table in
 * scripts/rulebook/catalogue.mjs (the Gifts' own tables included), how many rows
 * scripts/rulebook/tables.mjs reads, and which numbers are missing, doubled or unread. Prints no
 * book text unless --show names a table (its name, or a per-Gift table's key such as mishaps-3),
 * or "all" (for the terminal only; never commit its output).
 *
 *   node tools/dev/catalogue-check.mjs <core.pdf> [--source dragon <pdf>] [--source bog <pdf>]
 *        [--pdfjs <dir with pdf.mjs>] [--offset 2] [--offset-dragon 2] [--offset-bog 0] [--show <table>|all] [--text]
 *
 * --text prints each shown row's words as read, marks and all (for the terminal only, as --show).
 * pdf.js comes from a Foundry install (node_modules/@foundryvtt/pdfjs/build), the same build the
 * module uses in the browser: --pdfjs, else $PDFJS_DIR, else $FOUNDRY_APP, else ~/foundry/app.
 * Exit 1 when a read table is short or doubled, 2 on bad arguments.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ALL_SPECS, MONSTER_SPECS, SOURCES, SOURCE_IDS, resolveSpec, specKey } from '../../scripts/rulebook/catalogue.mjs'
import { fontNames, listLike, markedBlocks, pageItems, pageKey, parseTable, shapeRow } from '../../scripts/rulebook/tables.mjs'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : fallback
}
const usage = () => {
  console.error('usage: node tools/dev/catalogue-check.mjs <core.pdf> [--source <id> <pdf>]... [--pdfjs dir] [--offset n] [--offset-<id> n] [--show name|key|all]')
  process.exit(2)
}
const corePdf = args[0]
if (!corePdf || corePdf.startsWith('--')) usage()
const paths = { core: corePdf }
for (let i = 1; i < args.length; i++) {
  if (args[i] !== '--source') continue
  const id = args[i + 1]
  if (!SOURCE_IDS.includes(id) || !args[i + 2]) usage()
  paths[id] = args[i + 2]
}
const home = process.env.USERPROFILE ?? process.env.HOME ?? ''
const pdfjsDir = opt('--pdfjs', process.env.PDFJS_DIR ??
  path.join(process.env.FOUNDRY_APP ?? path.join(home, 'foundry', 'app'), 'node_modules/@foundryvtt/pdfjs/build'))
const offsets = Object.fromEntries(SOURCE_IDS.map(id => [id, Number(opt(id === 'core' ? '--offset' : `--offset-${id}`, SOURCES[id].offset))]))
const show = opt('--show', null)
const withText = args.includes('--text')

// pdf.js 6 (Foundry 14.371) uses Uint8Array.prototype.toHex and Math.sumPrecise, which Node 24
// lacks: polyfills, only here (the browser has them).
if (!Uint8Array.prototype.toHex) {
  // eslint-disable-next-line no-extend-native
  Uint8Array.prototype.toHex = function () { return Array.from(this, b => b.toString(16).padStart(2, '0')).join('') }
}
if (!Math.sumPrecise) Math.sumPrecise = values => [...values].reduce((a, b) => a + b, 0)
const pdfjs = await import(pathToFileURL(path.join(pdfjsDir, 'pdf.mjs')).href)
pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(pdfjsDir, 'pdf.worker.mjs')).href

const tasks = {}
const docs = {}
for (const [id, file] of Object.entries(paths)) {
  tasks[id] = pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), fontExtraProperties: true })
  docs[id] = await tasks[id].promise
  console.log(`${id}: ${docs[id].numPages} pages (the catalogue was read from ${SOURCES[id].pdfPages}), offset ${offsets[id]}`)
}
console.log(`pdf.js ${pdfjs.version ?? '?'}`)
const loaded = new Set(Object.keys(docs))

const cache = {}
const page = async (ref, rich = false) => {
  const doc = docs[ref.source]
  if (!doc || ref.pdfIndex < 1 || ref.pdfIndex > doc.numPages) return null
  const key = pageKey(ref)
  if (!cache[key] || (rich && !cache[key].rich)) {
    const p = await doc.getPage(ref.pdfIndex)
    const vp = p.getViewport({ scale: 1 })
    const content = await p.getTextContent()
    cache[key] = { items: pageItems(content, vp.height, rich ? await fontNames(p, content) : null), width: vp.width, rich }
  }
  return cache[key]
}

let bad = 0
for (const raw of ALL_SPECS) {
  const spec = resolveSpec(raw, offsets)
  const pages = {}
  for (const ref of [...spec.refs, ...spec.append.map(a => a.ref)]) {
    const p = await page(ref, Boolean(spec.rich))
    if (p) pages[pageKey(ref)] = p
  }
  const { rows, missing, duplicates, unread } = parseTable(spec, pages, { loaded })
  const label = spec.name ?? `${spec.family}: Gift ${spec.gift}`
  const total = listLike(spec) ? spec.count : spec.last - spec.first + 1
  const want = total - unread.length
  const unset = !rows.length && unread.length >= total
  const ok = unset || (!missing.length && !duplicates.length)
  if (!ok) bad++
  const unit = listLike(spec) ? 'lines' : 'numbers'
  const where = `${spec.refs[0]?.source ?? '?'} p${spec.refs.map(r => r.page).join(',')}`
  console.log(`${unset ? 'unset' : ok ? 'ok   ' : 'SHORT'} ${label.padEnd(28)} ${where.padEnd(14)} ${String(rows.length).padStart(3)} rows, ${String(want - missing.length).padStart(3)}/${want} ${unit}` +
    (missing.length ? `  missing ${missing.join(',')}` : '') + (duplicates.length ? `  doubled ${duplicates.join(',')}` : '') +
    (unread.length && !unset ? `  unread ${unread.join(',')}` : ''))
  if (show && (show === 'all' || spec.name === show || specKey(spec) === show)) {
    for (const r of rows) {
      const s = shapeRow(spec.kind, r)
      const range = r.range[0] === r.range[1] ? String(r.range[0]) : `${r.range[0]}-${r.range[1]}`
      const blocks = spec.rich ? markedBlocks(s.description) : []
      const shape = spec.rich ? `, ${blocks.length} paragraphs, ${blocks.flat().filter(b => b.bold).length} bold runs` : ''
      console.log(`      ${range.padStart(5)} ${s.name}${s.description ? `  [+${s.description.length} chars${shape}]` : ''}`)
      if (withText && s.description) console.log(`            ${s.description}`)
    }
  }
}
// The stat blocks, one spec per adventure: how many read of how many expected, and whether the title
// page gave a title. Names and stats print only under --show with the spec's key (or all).
for (const raw of MONSTER_SPECS) {
  const spec = resolveSpec(raw, offsets)
  const pages = {}
  for (const ref of [...spec.refs, ...(spec.titleRef ? [spec.titleRef] : [])]) {
    const p = await page(ref)
    if (p) pages[pageKey(ref)] = p
  }
  const { rows, missing, unread, title } = parseTable(spec, pages, { loaded })
  const unset = !rows.length && unread.length > 0
  const ok = unset || !missing.length
  if (!ok) bad++
  const where = `${spec.refs[0]?.source ?? '?'} p${spec.refs[0]?.page}-${spec.refs.at(-1)?.page}`
  const noAttack = rows.filter(r => !r.attack).length
  console.log(`${unset ? 'unset' : ok ? 'ok   ' : 'SHORT'} ${`characters ${spec.key}`.padEnd(28)} ${where.padEnd(14)} ${String(rows.length).padStart(3)}/${spec.count} blocks` +
    (spec.titleRef ? (title ? '  title read' : '  NO TITLE') : '') + (noAttack ? `  ${noAttack} without an attack` : ''))
  if (show && (show === 'all' || show === spec.key)) {
    for (const r of rows) console.log(`      p${r.page} ${r.name} | HP ${r.hp} SAVE ${r.save} Armor ${r.armor} | ${r.attack}  [+${r.description.length} chars]`)
    if (title) console.log(`      title: ${title}`)
  }
}
console.log(bad ? `\n${bad} table(s) short or doubled.` : '\nevery table read is complete.')
for (const task of Object.values(tasks)) await task.destroy()
process.exit(bad ? 1 : 0)
