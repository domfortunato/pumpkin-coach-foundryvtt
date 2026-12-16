/* global CONFIG, CONST, foundry, game, ui */
/**
 * The Rulebook compendium (the user's ask, 2026-12-03): a world JournalEntry pack the Build makes,
 * one entry per book whose PDF is set, each page core's PDF type pointing at the GM's own copy (the
 * path as set, nothing copied) and opening at its section's printed page (book-pages.mjs; the
 * page's own sheet, rulebook-sheet.mjs, adds `#page=N` to the viewer's address, the book's offset
 * read as it opens). **Players see the pack** (`PLAYER: OBSERVER`, the maintainer's ruling,
 * 2026-12-04) **and, page by page, what the GM lets them**: core caps an embedded page's level by its
 * pack's (from 14.370; on 14.368 and 14.369 the system's page class does, documents.mjs
 * PumpkinJournalEntryPage), so each page's own default ownership decides. A new page takes book-pages.mjs defaultShown
 * (the core book's sections, but not its whole book or its adventure; no page of another book); the
 * GM's own choice after that is never overwritten, and the dashboard's Tables page shows or hides each
 * page (`setPageShown`). The GM still shows any page at the moment, from core's Show Players on the
 * page, the dashboard's Tables page or a built thing's sheet. The pack is locked after each Build and
 * unlocked while one writes, so a stray edit does not land.
 *
 * The promises are the tables': a page carries `flags.pumpkin-coach.rulebook` with its key
 * (`<source>:<section>`) and a digest of what the GM may change (name, file, heading level), and a
 * Build rewrites a page only while the digest still matches; a page the GM changed is kept, and a
 * section no longer read loses its page only while it is unchanged. An entry keeps its name, and a page its
 * place and whether its name shows at its top, both the GM's to change: they are set when it is made alone
 * (Foundry review #13: each Build put them back).
 *
 * Showing a page at a given page (a table's own, not its section's first) goes over this system's
 * user query (`pumpkin-coach.showPage`, answered only when the server says a GM asked): it leaves
 * the start page for that page's sheet, then opens it as core's own show socket does
 * (`Journal._showEntry` with force: a temporary Observer for that page alone, nothing written).
 */
import { FLAG_SCOPE, SETTINGS, SYSTEM_ID, isWorldWriter, mayWriteWorld } from '../constants.mjs'
import { SOURCES, SOURCE_IDS } from './catalogue.mjs'
import { WHOLE_BOOK, bookPages, defaultShown, pageFor, pagesTiedTo, pdfPageOf } from './book-pages.mjs'
import { hashText, sealedBy, stable } from './digest.mjs'
import { hasSource, sourceOffset, sourcePath } from './reader.mjs'
import { replaceWhole } from './world-build.mjs'
import { sectionLabel } from './world-tables.mjs'

const L = k => game.i18n.localize(k)

/** The pack's name and id: a world pack, so `world.<name>`. */
export const PACK_NAME = 'pumpkin-coach-rulebook'
export const PACK_ID = `world.${PACK_NAME}`

/** The sheet a Rulebook page names (rulebook-sheet.mjs, registered as `<system>.<class name>`). */
export const SHEET_CLASS = `${SYSTEM_ID}.RulebookPageSheet`

/** The query that asks a player's client to open a Rulebook page at a page (CONFIG.queries). */
export const SHOW_PAGE_QUERY = 'pumpkin-coach.showPage'

/** The Rulebook pack, or null before the first Build. */
export const rulebookPack = () => game.packs?.get(PACK_ID) ?? null

/** A page's digest: what the GM may change, so a rebuild knows the page is still as built. */
export const pageDigest = source => hashText(JSON.stringify(stable([source.name ?? '', source.src ?? '', source.title?.level ?? 1])))

/** Whether a built page still matches its digest. */
const pageSealed = page => sealedBy(page, pageDigest)

const bookTitle = id => L(`PUMPKINCOACH.Settings.${SOURCES[id].lang}Title`)

/** A page's name in the user's language: the whole book, creation, the sheet's, the Gifts', or the section's own (an adventure's title). */
const pageName = (section, titles = {}) => {
  const own = { [WHOLE_BOOK]: 'PUMPKINCOACH.Rulebook.WholeBook', creation: 'PUMPKINCOACH.Dashboard.Group.creation', sheet: 'PUMPKINCOACH.Dashboard.Group.sheet', gifts: 'PUMPKINCOACH.Dashboard.Tab.gifts' }[section]
  return own ? L(own) : sectionLabel(section, titles[section] ?? null)
}

/**
 * Build the Rulebook pack: one entry per book whose PDF is set, a page per section. `titles` are
 * the adventures' titles just read ({ 'adventure:<key>': title }); without one, an adventure's
 * page takes its folder's name (sectionLabel). Nothing for a user who may not change the world's settings:
 * core keeps a pack's lock and ownership in one of them, so an Assistant without that permission could make
 * the pack and not lock it, or not unlock the one there (Foundry review #13); the import window says so.
 * @returns {Promise<{books:number, created:number, replaced:number, kept:string[], removed:number}>}
 */
export const writeRulebook = async ({ titles = {} } = {}) => {
  const report = { books: 0, created: 0, replaced: 0, kept: [], removed: 0 }
  const books = SOURCE_IDS.filter(hasSource)
  if (!books.length || !mayWriteWorld()) return report
  const pack = rulebookPack() ?? await foundry.documents.collections.CompendiumCollection.createCompendium({
    type: 'JournalEntry', label: L('PUMPKINCOACH.Rulebook.Pack'), name: PACK_NAME, ownership: PACK_OWNERSHIP
  })
  if (pack.locked) await pack.configure({ locked: false })
  try {
    const entries = await pack.getDocuments()
    for (const id of books) {
      const src = sourcePath(id)
      const built = game.system?.version ?? null
      const wanted = bookPages(id).map((p, i) => {
        const data = { name: pageName(p.section, titles), type: 'pdf', src, title: { show: true, level: 1 }, sort: (i + 1) * CONST.SORT_INTEGER_DENSITY }
        const rulebook = { source: id, page: p.page, section: p.section, key: p.key, built, hash: pageDigest(data) }
        return { key: p.key, section: p.section, data, flags: { core: { sheetClass: SHEET_CLASS }, [FLAG_SCOPE]: { rulebook } } }
      })
      let entry = entries.find(e => e.getFlag(FLAG_SCOPE, 'rulebook')?.key === `book:${id}`)
      entry ??= await CONFIG.JournalEntry.documentClass.create({
        name: bookTitle(id), flags: { [FLAG_SCOPE]: { rulebook: { source: id, key: `book:${id}` } } }
      }, { pack: pack.collection })
      report.books++
      const ours = page => page.getFlag(FLAG_SCOPE, 'rulebook')?.key
      const toCreate = []
      const toUpdate = []
      for (const w of wanted) {
        const page = entry.pages.find(p => ours(p) === w.key)
        // A new page is shown to players or not by default; an existing one keeps what the GM gave it.
        if (!page) toCreate.push({ ...w.data, flags: w.flags, ownership: { default: LEVELS()[defaultShown(id, w.section)] } })
        else if (pageSealed(page)) toUpdate.push({ _id: page.id, name: w.data.name, src, 'title.level': w.data.title.level, flags: { core: { sheetClass: SHEET_CLASS }, [FLAG_SCOPE]: replaceWhole(w.flags[FLAG_SCOPE]) } })
        else report.kept.push(page.name)
      }
      if (toCreate.length) await entry.createEmbeddedDocuments('JournalEntryPage', toCreate)
      if (toUpdate.length) await entry.updateEmbeddedDocuments('JournalEntryPage', toUpdate)
      report.created += toCreate.length
      report.replaced += toUpdate.length
      // A section no longer read: its page goes while unchanged since its build.
      const keys = new Set(wanted.map(w => w.key))
      const stale = entry.pages.filter(p => ours(p) && !keys.has(ours(p)) && pageSealed(p)).map(p => p.id)
      if (stale.length) await entry.deleteEmbeddedDocuments('JournalEntryPage', stale)
      report.removed += stale.length
    }
  } finally {
    await pack.configure({ locked: true })
  }
  return report
}

/** Every built Rulebook page, for probes and the dashboard: { book, entry, id, uuid, name, key, page, section, src, sheet, shown }. */
export const worldRulebook = async () => {
  const pack = rulebookPack()
  if (!pack) return []
  return (await pack.getDocuments()).flatMap(e => e.pages.contents.map(p => {
    const f = p.getFlag(FLAG_SCOPE, 'rulebook') ?? {}
    return {
      book: e.getFlag(FLAG_SCOPE, 'rulebook')?.source ?? null,
      entry: e.id,
      bookName: e.name,
      id: p.id,
      uuid: p.uuid,
      name: p.name,
      key: f.key ?? null,
      page: f.page ?? null,
      section: f.section ?? null,
      src: p.src,
      sheet: p.getFlag('core', 'sheetClass') ?? null,
      shown: shownToPlayers(p)
    }
  }))
}

/** The pack's ownership: players see it, and each page's own ownership decides what they read. */
export const PACK_OWNERSHIP = { PLAYER: 'OBSERVER', ASSISTANT: 'OWNER' }

/** Core's ownership levels by name (read when needed: CONST is not there in tests). */
const LEVELS = () => CONST.DOCUMENT_OWNERSHIP_LEVELS

/** Whether players read a page by default: its own default ownership, or its entry's when it inherits. */
const shownToPlayers = page => {
  const own = page.ownership?.default ?? LEVELS().INHERIT
  const level = own === LEVELS().INHERIT ? (page.parent?.ownership?.default ?? LEVELS().NONE) : own
  return level >= LEVELS().OBSERVER
}

/** Unlock the pack, run `fn`, lock it again whatever happens. */
const unlocked = async (pack, fn) => {
  const was = pack.locked
  if (was) await pack.configure({ locked: false })
  try {
    return await fn()
  } finally {
    if (was) await pack.configure({ locked: true })
  }
}

/**
 * Show a Rulebook page to players, or hide it (the dashboard's eye, a GM's act): its default
 * ownership OBSERVER or NONE, with the pages tied to it (book-pages.mjs pagesTiedTo: the core book's
 * whole book follows its adventure). Unlocks the pack for the write and locks it again, which takes the
 * permission to change the world's settings (mayWriteWorld), as a Build does; the eyes are off without it.
 */
export const setPageShown = async (uuid, shown) => {
  const pack = rulebookPack()
  if (!pack || !mayWriteWorld()) return null
  const page = await foundry.utils.fromUuid(uuid)
  const entry = page?.parent
  if (!entry || entry.pack !== pack.collection) return null
  const f = page.getFlag(FLAG_SCOPE, 'rulebook') ?? {}
  const tied = pagesTiedTo(f.source, f.section)
  const pages = [page, ...entry.pages.filter(p => tied.includes(p.getFlag(FLAG_SCOPE, 'rulebook')?.section))]
  const level = shown ? LEVELS().OBSERVER : LEVELS().NONE
  return unlocked(pack, () => entry.updateEmbeddedDocuments('JournalEntryPage', pages.map(p => ({ _id: p.id, 'ownership.default': level }))))
}

/**
 * Once per world, by the active Game Master who may write settings: a Rulebook pack built before
 * players could see it (`PLAYER: NONE`) gets each page its default (defaultShown) where the page still
 * inherits, and only then the pack's PLAYER OBSERVER, so no page is open to players for a moment
 * through the entry it inherits from. A page the GM gave its own ownership keeps it. The record
 * (`rulebook-shown`) is set once done, or at once when there is no pack yet (a new pack is made so).
 */
export const upgradeRulebookShown = async () => {
  if (!isWorldWriter()) return
  if (game.settings.get(SYSTEM_ID, SETTINGS.rulebookShown)) return
  const pack = rulebookPack()
  if (pack) {
    await unlocked(pack, async () => {
      for (const entry of await pack.getDocuments()) {
        const updates = entry.pages.filter(p => (p.ownership?.default ?? LEVELS().INHERIT) === LEVELS().INHERIT).map(p => {
          const f = p.getFlag(FLAG_SCOPE, 'rulebook') ?? {}
          return { _id: p.id, 'ownership.default': LEVELS()[defaultShown(f.source ?? entry.getFlag(FLAG_SCOPE, 'rulebook')?.source, f.section)] }
        })
        if (updates.length) await entry.updateEmbeddedDocuments('JournalEntryPage', updates)
      }
      if (pack.ownership?.PLAYER !== 'OBSERVER') await pack.configure({ ownership: { ...pack.ownership, PLAYER: 'OBSERVER' } })
    })
  }
  await game.settings.set(SYSTEM_ID, SETTINGS.rulebookShown, true)
}

/** The built page that shows a table or thing of a book (book-pages.mjs pageFor), or null. */
export const findRulebookPage = async ({ source, section = null, page = null } = {}) => {
  const pack = rulebookPack()
  if (!pack || !source) return null
  const entry = (await pack.getDocuments()).find(e => e.getFlag(FLAG_SCOPE, 'rulebook')?.key === `book:${source}`)
  if (!entry) return null
  const pages = entry.pages.contents.map(p => ({ ...(p.getFlag(FLAG_SCOPE, 'rulebook') ?? {}), doc: p })).filter(p => p.key)
  return pageFor(pages, { source, section, page })?.doc ?? null
}

/** Where each page's sheet opens next, by the page's uuid: taken once (rulebook-sheet.mjs). */
const starts = new Map()
export const takeStart = uuid => {
  const n = starts.get(uuid) ?? null
  starts.delete(uuid)
  return n
}

/** Open a Rulebook page on this client at a PDF page (null: its own), as core's show socket opens a page shown with force. */
export const openRulebookPage = async (uuid, at = null) => {
  if (Number.isFinite(at)) starts.set(uuid, at)
  return foundry.documents.collections.Journal._showEntry(uuid, true)
}

/**
 * Show the players the Rulebook page of a table or thing, at its own printed page when it has one:
 * each active user's client opens it (a user query; only a GM's ask is answered), the GM's own too.
 * @param {{source:string, section?:string|null, page?:number|null}} at  as a built table's or item's rulebook flag gives it
 */
export const showRulebookPage = async ({ source, section = null, page = null } = {}) => {
  if (!game.user.isGM) return null
  const target = await findRulebookPage({ source, section, page })
  if (!target) {
    ui.notifications.warn('PUMPKINCOACH.Rulebook.NoPage', { localize: true })
    return null
  }
  const at = Number.isFinite(page) ? pdfPageOf(page, sourceOffset(source)) : null
  for (const user of game.users.filter(u => u.active && u.id !== game.user.id)) {
    user.query(SHOW_PAGE_QUERY, { uuid: target.uuid, page: at }, { timeout: 10000 }).catch(err => console.warn(`Pumpkin Coach | ${user.name} was not shown the page`, err))
  }
  await openRulebookPage(target.uuid, at)
  ui.notifications.info('PUMPKINCOACH.Rulebook.Shown', { format: { name: target.name } })
  return target
}

/** The show-page query, answered only when a Game Master asked (the query context's user, the server's word). */
export const registerShowPageQuery = () => {
  CONFIG.queries[SHOW_PAGE_QUERY] = async (data = {}, { user } = {}) => {
    if (!user?.isGM || typeof data.uuid !== 'string' || !data.uuid.startsWith(`Compendium.${PACK_ID}.`)) return false
    await openRulebookPage(data.uuid, Number.isFinite(data.page) ? data.page : null)
    return true
  }
}
