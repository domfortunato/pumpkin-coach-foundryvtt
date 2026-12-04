/* global foundry, game */
/**
 * Read the catalogued tables out of the GM's own books, in the GM's browser, with the pdf.js build
 * Foundry serves for its own PDF journal pages. Each book (catalogue.mjs SOURCES) is a PDF the GM
 * has set a path for; a book with no path is simply not read, and the rows that come from it are
 * reported as unread rather than missing. Nothing is read on the server, and nothing is written
 * here: the import window shows what was read, and writes only on Build.
 */
import { SYSTEM_ID } from '../constants.mjs'
import { ALL_SPECS, MONSTER_SPECS, SOURCES, SOURCE_IDS, resolveSpec } from './catalogue.mjs'
import { fontNames, pageItems, pageKey, parseTable } from './tables.mjs'

let pdfjs = null
/** Foundry's own pdf.js build, loaded once. */
const loadPdfjs = async () => {
  if (pdfjs) return pdfjs
  pdfjs = await import(foundry.utils.getRoute('scripts/pdfjs/build/pdf.mjs'))
  pdfjs.GlobalWorkerOptions.workerSrc = foundry.utils.getRoute('scripts/pdfjs/build/pdf.worker.mjs')
  return pdfjs
}

const isPdf = path => /\.pdf$/i.test(String(path ?? ''))

/** A book's path as the world has it, trimmed, or ''. */
export const sourcePath = id => String(game.settings.get(SYSTEM_ID, SOURCES[id].settings.pdf) ?? '').trim()
export const hasSource = id => isPdf(sourcePath(id))
/** A book's page offset as the world has it, else the catalogue's. */
export const sourceOffset = id => {
  const n = Number(game.settings.get(SYSTEM_ID, SOURCES[id].settings.offset))
  return Number.isFinite(n) ? n : SOURCES[id].offset
}
/** The core book, for the callers that know only the one rulebook. */
export const rulebookPath = () => sourcePath('core')
export const hasRulebook = () => hasSource('core')
export const pageOffset = () => sourceOffset('core')

/** Every book's path and offset as the world has them, by id. */
export const sourceSettings = () => Object.fromEntries(SOURCE_IDS.map(id => [id, { path: sourcePath(id), offset: sourceOffset(id) }]))

/**
 * Read every catalogued table out of the books that have a path. A path is a file under the user
 * data folder (or an absolute URL); the offset is added to printed page numbers.
 * @param {object} [options]
 * @param {Object<string, {path: string, offset: number}>} [options.sources]  by book id; the world's settings by default
 * @returns {Promise<{tables: object[], characters: object[], sources: Object<string, {pages: number}>, failed: Object<string, string>}>}
 *   each table its resolved spec plus rows, missing, duplicates, unread; each adventure's stat blocks
 *   (MONSTER_SPECS) the same, with the title read; each book read, its page count; and each book
 *   with a path that could not be opened, pdf.js's reason (for the console, not the user)
 */
export const readRulebookTables = async ({ sources = sourceSettings() } = {}) => {
  const lib = await loadPdfjs()
  const tasks = {}
  const docs = {}
  const read = {}
  const failed = {}
  try {
    for (const [id, { path }] of Object.entries(sources)) {
      if (!isPdf(path)) continue
      const url = URL.parse(path) ? path : foundry.utils.getRoute(path)
      // A book that cannot be opened (moved, mistyped, damaged, locked) is read as one with no path,
      // its rows unread, and the other books still are; the import window names it.
      try {
        // The loading task is what gets destroyed: pdf.js 6 (Foundry 14.371) dropped the document's own destroy().
        // fontExtraProperties: without it the browser's pdf.js keeps a face's real name in its worker,
        // and no run could be told bold (tables.mjs fontNames).
        tasks[id] = lib.getDocument({ url, fontExtraProperties: true })
        docs[id] = await tasks[id].promise
        read[id] = { pages: docs[id].numPages }
      } catch (err) {
        delete docs[id]
        console.warn(`Pumpkin Coach | the book "${id}" could not be opened from ${path}`, err)
        failed[id] = String(err?.message ?? err)
      }
    }
    const loaded = new Set(Object.keys(docs))
    const offsets = Object.fromEntries(Object.entries(sources).map(([id, s]) => [id, s.offset]))
    const cache = {}
    // A page read for a `rich` table also has its faces named, so bold runs are known (the faces
    // load with the page's drawing, which costs time: only those pages pay it).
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
    const readAll = async specs => {
      const out = []
      for (const raw of specs) {
        const spec = resolveSpec(raw, offsets)
        const pages = {}
        for (const ref of [...spec.refs, ...spec.append.map(a => a.ref), ...(spec.titleRef ? [spec.titleRef] : [])]) {
          const p = await page(ref, Boolean(spec.rich))
          if (p) pages[pageKey(ref)] = p
        }
        out.push({ ...spec, ...parseTable(spec, pages, { loaded }) })
      }
      return out
    }
    return { tables: await readAll(ALL_SPECS), characters: await readAll(MONSTER_SPECS), sources: read, failed }
  } finally {
    // Every task destroyed, one failing or not, and an error from the reading kept as it was.
    await Promise.allSettled(Object.values(tasks).map(async task => task.destroy()))
  }
}

/**
 * The books a table read leaves unread, by id, each with the rows it held back: an appended row's own
 * book (the Gifts table's other Gifts), a 'paragraphs' or 'blocks' row's own page's, else every book
 * of the table's pages that was not read. `loaded` holds the ids of the books opened. Pure.
 * @param {{kind?: string, refs?: {source: string}[], append?: {n: number, ref: {source: string}}[], unread?: number[]}} t
 * @param {Set<string>} loaded
 * @returns {Object<string, number[]>}
 */
export const unreadBySource = (t, loaded) => {
  const out = {}
  const notRead = id => Boolean(id) && !loaded.has(id)
  const ownBook = new Map((t?.append ?? []).map(a => [a.n, a.ref?.source]))
  const perRef = t?.kind === 'paragraphs' || t?.kind === 'blocks'
  const tableBooks = [...new Set((t?.refs ?? []).map(r => r.source).filter(notRead))]
  for (const n of t?.unread ?? []) {
    const own = ownBook.get(n) ?? (perRef ? t.refs?.[n - 1]?.source : null)
    // A row whose own book was read is unread with the whole table: the table's books held it back.
    for (const id of notRead(own) ? [own] : tableBooks) (out[id] ??= []).push(n)
  }
  return out
}
