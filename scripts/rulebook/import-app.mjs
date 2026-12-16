/* global foundry, game, ui */
/**
 * The import window: the GM's books (each a PDF on the server, picked there or uploaded from this
 * computer, with its page offset), a Read button, and then every table read, grouped by what it
 * is for and by Gift, with its rows in an editable box, for review before Build writes them into
 * the world (world-tables.mjs). A table from a book that has no path is shown as not read.
 */
import { SYSTEM_ID, SYSTEM_PATH, RULEBOOK_DIR, mayWriteWorld } from '../constants.mjs'
import { THEMED_WINDOW, UserThemed } from '../sheet/theme.mjs'
import { GIFT_FAMILIES, TABLES, giftKeyFor } from '../chargen/rules.mjs'
import { MONSTER_SPECS, SOURCES, SOURCE_IDS, sectionOf, sectionOrder, specKey } from './catalogue.mjs'
import { readRulebookTables, sourceOffset, sourcePath, unreadBySource } from './reader.mjs'
import { shapeRow } from './row-shapes.mjs'
import { listLike, monstersToText, parseMonsterRows, parseRows, rowsToText } from './tables.mjs'
import { tableFate, tableStatus, worldTable, writeTables } from './world-tables.mjs'
import { characterKeys, characterStatus, characterWords, loadIcons, planCharacters, worldSpellData, writeCharacters } from './world-actors.mjs'
import { itemCount, itemWords, planItems, plannedLinks, repairCutCopies, writeItems } from './world-items.mjs'
import { writeRulebook } from './world-journal.mjs'
import { openFrom } from '../sheet/host-window.mjs'
import { listOf, numberList, plural } from '../i18n.mjs'

/** A Gift family's words in the user's language, by its fixed name (chargen/rules.mjs GIFT_FAMILIES). */
const FAMILY_KEYS = Object.fromEntries(Object.entries(GIFT_FAMILIES).map(([key, name]) => [name, `PUMPKINCOACH.Import.Family.${key}`]))

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api
const L = k => game.i18n.localize(k)
/**
 * A status or a plan's fate as the window shows it: a plain status (buildStatus) says `replace` for
 * whatever a Build would write again; a plan tells `change` from `same` (#planFates).
 */
const FATE_OF = { new: 'new', replace: 'change', change: 'change', same: 'same', keep: 'keep' }
const F = (k, d) => game.i18n.format(k, d)
const bookName = id => L(`PUMPKINCOACH.Settings.${SOURCES[id].lang}Book`)
/** Books' names by id, as one list in the user's language. */
const bookNames = ids => listOf(ids.map(bookName))
/** A book's plain title, for a folder named after it: a string of its own, so a translation words it whole. */
const bookTitle = id => L(`PUMPKINCOACH.Settings.${SOURCES[id].lang}Title`)

/**
 * One of Build's reports: how many were made, replaced and kept; the kept by name; and, given a
 * `removed` key, the removed by name (docs/design.md, The import). Made and replaced are names, or
 * counts in the Rulebook's report (world-journal.mjs).
 */
const announce = (report, { done, kept, removed = null }) => {
  const n = v => (Array.isArray(v) ? v.length : v)
  ui.notifications.info(done, { format: { created: n(report.created), replaced: n(report.replaced), kept: report.kept.length } })
  if (report.kept.length) ui.notifications.warn(kept, { format: { names: listOf(report.kept) } })
  if (removed && report.removed.length) ui.notifications.info(removed, { format: { names: listOf(report.removed) } })
}

export const IMPORT_ID = 'pumpkin-coach-import'

export class ImportApp extends UserThemed(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = {
    id: IMPORT_ID,
    tag: 'form',
    classes: ['pumpkin-coach', 'pc-import', ...THEMED_WINDOW],
    window: { title: 'PUMPKINCOACH.Import.Title', icon: 'fa-solid fa-table-list', resizable: true },
    position: { width: 720, height: 760 },
    form: { handler: ImportApp.#onBuild, closeOnSubmit: false },
    actions: {
      browse: ImportApp.#onBrowse,
      upload: ImportApp.#onUpload,
      read: ImportApp.#onRead,
      selectAll: ImportApp.#onSelectAll,
      selectNone: ImportApp.#onSelectNone
    }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/import.hbs`, scrollable: ['.pc-list'] }
  }

  /**
   * The tables as last read, or null before a read; each adventure's stat blocks; the books read, each
   * with its page count; and the books with a path that could not be opened (reader.mjs `failed`).
   */
  #tables = null
  #characters = null
  #sources = null
  #failed = {}
  /**
   * The boxes as the GM left them at the last redraw or Build, by table index ("c<n>" for an
   * adventure's characters): ticked or not, and an unbuilt box's text.
   */
  #ticks = new Map()
  #drafts = new Map()
  /** What a Build would do, as last worked out for a render (#planFates), or null. */
  #fates = null
  /** A book's path or offset as typed and not yet saved, by the field's name (its setting's key). */
  #typed = new Map()
  /** Each path and offset field's value as last drawn, by its name: what the GM's typing is told from. */
  #drawnSources = new Map()
  /**
   * Whether the next render draws from what is stored, not from the form as it stands: after a fresh
   * read, a change of book, or a Build (which keeps the form itself).
   */
  #fresh = false
  /** Whether a Build is running: its button is drawn disabled, and a second Build is refused. */
  #building = false

  /**
   * Keep what the GM did in the form: before every redraw but a fresh one, so opening the window
   * again while it is open (any of its entries does) or moving it to another window undoes nothing
   * (Foundry review #8), and at the end of a Build.
   */
  #keepForm () {
    // Closed while a Build ran (it takes a while over many characters): no form is left to keep.
    if (!this.element) return
    for (const box of this.element.querySelectorAll('input[name^="build-"]')) this.#ticks.set(box.name.slice(6), box.checked)
    for (const area of this.element.querySelectorAll('textarea[data-index]')) this.#drafts.set(area.dataset.index, area.value)
    // A path or offset is typed when it differs from what was drawn in it; one left as drawn keeps its
    // state, so a setting changed elsewhere (Configure Settings) shows at the next redraw, and is never
    // written back over by the next Read. A typed value that is now the setting's is typed no longer.
    for (const id of SOURCE_IDS) {
      const { pdf, offset } = SOURCES[id].settings
      for (const [name, stored] of [[pdf, sourcePath(id)], [offset, String(sourceOffset(id))]]) {
        const value = this.element.querySelector(`[name="${name}"]`)?.value
        if (value === undefined) this.#typed.delete(name)
        else if (value !== this.#drawnSources.get(name)) this.#typed.set(name, value)
        if (this.#typed.get(name) === stored) this.#typed.delete(name)
      }
    }
  }

  /** A fresh read, or another book: what was typed or ticked belonged to the old tables. */
  #forgetForm () {
    this.#ticks.clear()
    this.#drafts.clear()
    this.#typed.clear()
    this.#fresh = true
  }

  /** What a path or offset field is drawn with: the GM's typing, else the setting; remembered as drawn. */
  #drawSource (name, stored) {
    const value = this.#typed.get(name) ?? stored
    this.#drawnSources.set(name, String(value ?? ''))
    return value
  }

  /** A Build starts or ends: the flag the render reads, and the buttons already drawn. */
  #setBuilding (on) {
    this.#building = on
    const button = this.element?.querySelector('button[type="submit"]')
    if (button) button.disabled = on
    this.#lockSources()
  }

  /**
   * While a Build runs, Read, Browse and Upload are disabled, after every redraw too, and their
   * handlers refuse: a new book or a new read under a Build swapped out the tables it ends on
   * (Foundry review #9).
   */
  #lockSources () {
    for (const button of this.element?.querySelectorAll('[data-action="read"], [data-action="browse"], [data-action="upload"]') ?? []) button.disabled = this.#building
  }

  /**
   * GM: the one import window, kept and reused as the dashboard is (Foundry review #9: core lists a
   * window only once its first render ends, so two quick opens made two), so a window closed and
   * opened again keeps its read and its Build; brought to the front; a child of `from`, the sheet it
   * is opened from (host-window.mjs).
   */
  static #instance = null

  static open ({ from = null } = {}) {
    if (!game.user.isGM) return null
    ImportApp.#instance ??= new ImportApp()
    return openFrom(ImportApp.#instance, from)
  }

  /** Closed, the form is kept as the GM left it, as before a redraw: opened again, it shows the same. */
  async _preClose (options) {
    await super._preClose(options)
    this.#keepForm()
  }

  get #loaded () {
    return new Set(Object.keys(this.#sources ?? {}))
  }

  /**
   * Books not read, split: those with no PDF set, and those whose PDF could not be opened, so a
   * mistyped path never reads as "not set". Ids in, ids out, in the order given.
   */
  #splitUnread (ids) {
    return { unset: ids.filter(id => !this.#failed[id]), failed: ids.filter(id => this.#failed[id]) }
  }

  /**
   * The Gifts' names by number: from the Gifts table's rows (as given, else as last read), then
   * the world's Gifts table for any still unknown.
   */
  #giftNames (giftRows = null) {
    const names = {}
    const rows = giftRows ?? this.#tables?.find(t => t.name === TABLES.gift)?.rows ?? []
    for (const r of rows) names[r.range[0]] = shapeRow('gift', r).name
    const world = worldTable(TABLES.gift)
    if (world) for (const r of world.results) if (!names[r.range[0]] && r.name?.trim()) names[r.range[0]] = r.name.trim()
    return names
  }

  /** A per-Gift table's name: its family and the Gift's name, "Mishaps: <name>". */
  #giftTableName (t, names) {
    const family = FAMILY_KEYS[t.family] ? L(FAMILY_KEYS[t.family]) : t.family
    return F('PUMPKINCOACH.Import.GiftTable', { family, gift: names[t.gift] ?? F('PUMPKINCOACH.Import.GiftN', { n: t.gift }) })
  }

  /**
   * What a Build writes from, given the ticked tables' rows by index (`edited`, as their boxes hold
   * them): those tables, each named with the Gifts' names (from the Gifts rows as edited when ticked,
   * else as read, else the world's); the same with each one's key, for writeItems (a table the GM has
   * made their own keeps its rows' links, so its items are not taken away); and the Spells rows the
   * relics' pages are matched against (as edited when ticked, else as read). #onBuild writes from it
   * and #planFates plans from it, so the window's counts read the shield's word and the relics' spells
   * as the Build does (Foundry review #10).
   */
  #buildInputs (edited) {
    const read = this.#tables ?? []
    const giftsIndex = read.findIndex(t => t.name === TABLES.gift)
    const names = this.#giftNames(giftsIndex >= 0 ? (edited[giftsIndex] ?? read[giftsIndex].rows) : null)
    const chosen = Object.keys(edited).map(Number).map(index => {
      const t = read[index]
      const section = sectionOf(t)
      const sectionTitle = section.startsWith('adventure:') ? this.#sectionAdventureTitle(section) : null
      return { ...t, name: t.name ?? this.#giftTableName(t, names), giftKey: t.gift ? giftKeyFor(names[t.gift]) : null, section, sectionTitle, rows: edited[index] }
    })
    const spellsIndex = read.findIndex(t => specKey(t) === 'spells')
    const spells = spellsIndex >= 0 ? (edited[spellsIndex] ?? read[spellsIndex].rows) : []
    return { chosen, forItems: chosen.map(t => ({ ...t, key: specKey(t), tableKept: tableStatus(t) === 'keep' })), spells }
  }

  /**
   * What a Build would do, worked out from the rows as drawn (a box's text as typed, else as read) by
   * the plans the Build itself follows (world-items.mjs planItems, world-tables.mjs tableFate,
   * world-actors.mjs planCharacters), so the window says how many would change, not only how many
   * would be rebuilt (the user's ask, 2026-12-08; docs/design.md, the import's counts): each table's
   * fate by index, the fates of the things each table makes by its key, and each adventure's
   * characters' fates by its index. A box's text typed or a tick changed since shows at the next draw.
   * Null when it cannot be worked out, and the window shows the plain status.
   */
  async #planFates (names) {
    try {
      const tables = (this.#tables ?? []).map((t, index) => ({
        index,
        t: { ...t, name: t.name ?? this.#giftTableName(t, names), rows: t.rows.length ? parseRows(this.#drafts.get(String(index)) ?? rowsToText(t.rows)) : [] }
      }))
      const withRows = tables.filter(x => x.t.rows.length)
      // The shield's word and the relics' spells from the boxes drawn ticked (#tableView: read, with rows,
      // not the GM's own), as the Build reads them (#buildInputs). Every table with rows is planned with
      // them: a table's things hang on its own rows, so a ticked one's count is the Build's.
      const ticked = tables.filter(x => this.#tables[x.index].rows.length && (this.#ticks.get(String(x.index)) ?? true) && tableStatus(x.t) !== 'keep')
      const { forItems: built, spells } = this.#buildInputs(Object.fromEntries(ticked.map(x => [x.index, x.t.rows])))
      const forItems = withRows.map(x => ({ ...x.t, key: specKey(x.t) }))
      const itemPlan = planItems(forItems, { spells, words: await itemWords(built) })
      const links = plannedLinks(itemPlan)
      const items = new Map(itemPlan.map(({ tableKey, pieces }) => [tableKey, pieces.map(p => p.fate)]))
      const tablesFates = new Map(withRows.map(x => [x.index, tableFate(x.t, links)]))
      const adventures = (this.#characters ?? []).map((c, i) => {
        const draft = this.#drafts.get(`c${i}`)
        return { i, key: c.key, rows: draft === undefined ? c.rows : parseMonsterRows(draft) }
      })
      const people = planCharacters(adventures, { icons: await loadIcons(), words: characterWords(), spells: worldSpellData() })
      const characters = new Map(people.map(({ adv, people }) => [`c${adv.i}`, people.map(p => p.fate)]))
      return { tables: tablesFates, items, characters }
    } catch (err) {
      console.warn('Pumpkin Coach | what a Build would change could not be worked out; the window shows the plain status', err)
      return null
    }
  }

  /** The things a table makes, and what a Build would do to them when that is known. */
  #itemsLine (n, fates) {
    if (!fates?.length) return plural('PUMPKINCOACH.Import.BuildsItems', n)
    const counts = { new: 0, change: 0, same: 0, keep: 0 }
    for (const fate of fates) counts[fate]++
    return plural('PUMPKINCOACH.Import.BuildsItemsFates', fates.length, { fates: F('PUMPKINCOACH.Import.FateCounts', counts) })
  }

  #tableView (t, index, names) {
    const total = listLike(t) ? t.count : t.last - t.first + 1
    const unset = !t.rows.length && t.unread.length >= total
    const name = t.name ?? this.#giftTableName(t, names)
    // What a Build would do to it, from the plan (#planFates); the plain status if there is none.
    const fate = this.#fates?.tables.get(index)
    const status = unset ? 'unset' : FATE_OF[fate ?? tableStatus({ key: specKey(t), name })]
    const complete = !unset && !t.missing.length && !t.duplicates.length
    // The books' magic things a Build makes from these rows (world-items.mjs), as read.
    const things = unset ? 0 : itemCount(specKey(t), t.rows)
    // The books not read, each with the rows it held back: those with no PDF set, and those that could not be opened.
    const bySource = unreadBySource(t, this.#loaded)
    const books = this.#splitUnread(Object.keys(bySource))
    const rowsOf = ids => numberList([...new Set(ids.flatMap(id => bySource[id]))].sort((a, b) => a - b))
    const partly = t.unread.length && !unset
    // No box to tick: not read, made the GM's own, or no rows.
    const locked = unset || status === 'keep' || !t.rows.length
    return {
      index,
      name,
      page: t.refs[0]?.page ?? null,
      count: t.rows.length,
      expected: total - t.unread.length,
      complete,
      missing: numberList(t.missing),
      doubled: numberList(t.duplicates),
      unread: partly && books.unset.length ? plural('PUMPKINCOACH.Import.UnreadLine', books.unset.length, { rows: rowsOf(books.unset), books: bookNames(books.unset) }) : '',
      unreadFailed: partly && books.failed.length ? plural('PUMPKINCOACH.Import.UnreadFailedLine', books.failed.length, { rows: rowsOf(books.failed), books: bookNames(books.failed) }) : '',
      // Not read at all, for want of its books: their names in place of its count, and no box.
      notRead: Boolean(unset && (books.unset.length || books.failed.length)),
      unsetBooks: unset ? bookNames(books.unset) : '',
      failedBooks: unset ? bookNames(books.failed) : '',
      rich: Boolean(t.rich),
      status,
      statusLabel: L(`PUMPKINCOACH.Import.Status.${status}`),
      // None for a locked table: a Build never builds it, so it makes nothing (Foundry review #10).
      items: things && !locked ? this.#itemsLine(things, this.#fates?.items.get(specKey(t))) : '',
      checked: !locked && (this.#ticks.get(String(index)) ?? true),
      disabled: locked,
      text: this.#drafts.get(String(index)) ?? rowsToText(t.rows),
      lines: Math.min(12, Math.max(4, t.rows.length))
    }
  }

  /**
   * An adventure's folder name: its title as read from the GM's PDF, else its book's name (an
   * adventure that is a whole book), else the system's own label, else the book and its number.
   */
  #adventureTitle (c) {
    if (c.title) return c.title
    if (c.titleBook) return bookTitle(c.titleBook)
    if (c.label) return L(c.label)
    return F('PUMPKINCOACH.Import.AdventureN', { book: bookTitle(c.source), n: c.adventure ?? 1 })
  }

  /** An adventure's stat blocks for review: one line each, and what a Build would do to them. */
  #characterView (c, i) {
    const index = `c${i}`
    const unset = !c.rows.length && c.unread.length > 0
    const loaded = this.#loaded
    const books = this.#splitUnread([...new Set(c.refs.filter(r => !loaded.has(r.source)).map(r => r.source))])
    // What a Build would do to each, from the plan (#planFates); the plain status if there is none.
    const counts = { new: 0, change: 0, same: 0, keep: 0 }
    const planned = this.#fates?.characters.get(index)
    if (planned) for (const fate of planned) counts[fate]++
    else for (const key of characterKeys(c.key, c.rows)) counts[FATE_OF[characterStatus(key)]]++
    const allKept = c.rows.length > 0 && counts.keep === c.rows.length
    const locked = unset || allKept || !c.rows.length
    return {
      index,
      name: this.#adventureTitle(c),
      page: c.refs[0]?.page ?? null,
      count: c.rows.length,
      expected: c.count ?? c.rows.length,
      complete: !unset && !c.missing.length,
      short: c.missing.length ? F('PUMPKINCOACH.Import.CharactersShort', { n: c.rows.length, expected: c.count }) : '',
      notRead: Boolean(unset && (books.unset.length || books.failed.length)),
      unsetBooks: unset ? bookNames(books.unset) : '',
      failedBooks: unset ? bookNames(books.failed) : '',
      status: unset ? 'unset' : allKept ? 'keep' : counts.change ? 'change' : counts.new ? 'new' : 'same',
      statusLabel: F('PUMPKINCOACH.Import.FateCounts', counts),
      checked: !locked && (this.#ticks.get(index) ?? true),
      disabled: locked,
      text: this.#drafts.get(index) ?? monstersToText(c.rows),
      lines: Math.min(12, Math.max(4, c.rows.length))
    }
  }

  /**
   * An adventure section's title ('adventure:<key>'): the adventure's title as its characters were
   * read, so its tables' folder and its characters' share a name.
   */
  #sectionAdventureTitle (section) {
    const key = section.slice('adventure:'.length)
    const read = this.#characters?.find(c => c.key === key)
    const spec = read ?? MONSTER_SPECS.find(m => m.key === key)
    return spec ? this.#adventureTitle(spec) : key
  }

  /** A section's heading in the window. */
  #sectionTitle (section) {
    if (section.startsWith('adventure:')) return this.#sectionAdventureTitle(section)
    const fixed = { creation: 'PUMPKINCOACH.Import.Group.Creation', sheet: 'PUMPKINCOACH.Import.Group.Sheet', gifts: 'PUMPKINCOACH.Import.Group.Gifts' }
    return L(fixed[section] ?? `PUMPKINCOACH.Import.Section.${section}`)
  }

  /**
   * The tables in groups, by section in the catalogue's order (creation, the sheet's, Wrinkles,
   * Wounds, Magic, Monsters, Monster Maker, Curses, Strangers, Treasure, each adventure, the Gifts'
   * shared tables), then each Gift's own.
   */
  #groups (views, names) {
    const bySection = new Map()
    const perGift = new Map()
    views.forEach((v, i) => {
      const t = this.#tables[i]
      if (t.gift) {
        if (!perGift.has(t.gift)) {
          const title = names[t.gift] ? F('PUMPKINCOACH.Import.GiftTitle', { n: t.gift, gift: names[t.gift] }) : F('PUMPKINCOACH.Import.GiftN', { n: t.gift })
          perGift.set(t.gift, { title, tables: [] })
        }
        perGift.get(t.gift).tables.push(v)
        return
      }
      const section = sectionOf(t)
      if (!bySection.has(section)) bySection.set(section, { title: this.#sectionTitle(section), tables: [] })
      bySection.get(section).tables.push(v)
    })
    const sections = [...bySection.keys()].sort((a, b) => sectionOrder(a) - sectionOrder(b)).map(k => bySection.get(k))
    return [...sections, ...[...perGift.keys()].sort((a, b) => a - b).map(n => perGift.get(n))].filter(g => g.tables.length)
  }

  async _prepareContext () {
    // The form as the GM left it, kept before the boxes are drawn from it again.
    if (this.#fresh) this.#fresh = false
    else if (this.rendered) this.#keepForm()
    const sources = SOURCE_IDS.map(id => {
      const s = SOURCES[id]
      const pages = this.#sources?.[id]?.pages
      return {
        id,
        label: L(`PUMPKINCOACH.Settings.${s.lang}Pdf`),
        hint: L(`PUMPKINCOACH.Settings.${s.lang}PdfHint`),
        pdfSetting: s.settings.pdf,
        offsetSetting: s.settings.offset,
        path: this.#drawSource(s.settings.pdf, sourcePath(id)),
        offset: this.#drawSource(s.settings.offset, sourceOffset(id)),
        otherEdition: pages && pages !== s.pdfPages ? F('PUMPKINCOACH.Import.OtherEdition', { book: bookName(id), pages, expected: s.pdfPages }) : '',
        failed: this.#failed[id] ? F('PUMPKINCOACH.Import.BookFailed', { book: bookName(id) }) : ''
      }
    })
    const names = this.#giftNames()
    this.#fates = this.#tables || this.#characters ? await this.#planFates(names) : null
    const views = (this.#tables ?? []).map((t, index) => this.#tableView(t, index, names))
    const readable = views.filter(v => v.status !== 'unset')
    return {
      sources,
      canUpload: game.user.can('FILES_UPLOAD'),
      // The books' paths and offsets are world settings: a GM whose role may not write them sees them, read-only.
      canSetBooks: mayWriteWorld(),
      canUploadBooks: mayWriteWorld() && game.user.can('FILES_UPLOAD'),
      building: this.#building,
      groups: this.#tables ? this.#groups(views, names) : null,
      characters: this.#characters?.length ? { title: L('PUMPKINCOACH.Import.Group.Characters'), adventures: this.#characters.map((c, i) => this.#characterView(c, i)) } : null,
      summary: this.#tables ? F('PUMPKINCOACH.Import.Summary', { n: readable.length, complete: readable.filter(v => v.complete).length }) : ''
    }
  }

  /** Enter in a book's path or offset reads the books; it never submits the form, which builds. */
  async _onRender (context, options) {
    await super._onRender(context, options)
    this.#lockSources()
    for (const input of this.element.querySelectorAll('.pc-book input')) {
      input.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        this.element.querySelector('[data-action="read"]')?.click()
      })
    }
  }

  /** The paths and offsets as typed in the window, saved to the world. */
  async #saveSources () {
    if (!mayWriteWorld()) return
    const form = this.element
    for (const id of SOURCE_IDS) {
      const s = SOURCES[id]
      const path = String(form.querySelector(`[name="${s.settings.pdf}"]`)?.value ?? '').trim()
      const offset = Number(form.querySelector(`[name="${s.settings.offset}"]`)?.value)
      if (path !== sourcePath(id)) await game.settings.set(SYSTEM_ID, s.settings.pdf, path)
      if (Number.isFinite(offset) && offset !== sourceOffset(id)) await game.settings.set(SYSTEM_ID, s.settings.offset, offset)
    }
  }

  async #setPath (id, path) {
    if (!mayWriteWorld()) return
    await game.settings.set(SYSTEM_ID, SOURCES[id].settings.pdf, path)
    this.#tables = null
    this.#characters = null
    this.#sources = null
    this.#failed = {}
    this.#forgetForm()
    await this.render()
  }

  /**
   * Core's file picker, for a PDF already on the server: at the book's path when one is set, else where
   * the picker was last (RULEBOOK_DIR exists only once a book was uploaded, and the picker warned that
   * it did not; Foundry review #9).
   */
  static #onBrowse (_event, target) {
    if (this.#building) return
    const id = target.dataset.source ?? 'core'
    const FP = foundry.applications.apps.FilePicker.implementation
    openFrom(new FP({ type: 'text', current: sourcePath(id) || undefined, callback: path => this.#setPath(id, path) }), this)
  }

  /** This computer's own file dialog, then an upload into RULEBOOK_DIR on the server. */
  static #onUpload (_event, target) {
    if (this.#building) return
    const id = target.dataset.source ?? 'core'
    if (!game.user.can('FILES_UPLOAD')) return ui.notifications.warn('PUMPKINCOACH.Import.NoUpload', { format: { permission: L('PERMISSION.FilesUpload') } })
    // This window's own document: opened from a popped-out sheet it lives in that browser window, and a
    // file chooser opens only from the window the click was in (review #5).
    const input = (this.element?.ownerDocument ?? document).createElement('input')
    input.type = 'file'
    input.accept = 'application/pdf,.pdf'
    input.addEventListener('change', async () => {
      const file = input.files?.[0]
      if (!file) return
      if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
        return ui.notifications.warn('PUMPKINCOACH.Import.NotPdf', { localize: true })
      }
      const path = await uploadRulebook(file)
      if (path) await this.#setPath(id, path)
    }, { once: true })
    input.click()
  }

  static async #onRead (_event, target) {
    if (this.#building) return
    await this.#saveSources()
    if (!SOURCE_IDS.some(id => /\.pdf$/i.test(sourcePath(id)))) return ui.notifications.warn('PUMPKINCOACH.Import.NotSet', { localize: true })
    const note = ui.notifications.info('PUMPKINCOACH.Import.Reading', { localize: true, permanent: true })
    target.disabled = true
    try {
      const { tables, characters, sources, failed = {} } = await readRulebookTables()
      this.#tables = tables
      this.#characters = characters
      this.#sources = sources
      this.#failed = failed
      this.#forgetForm()
      // A book that could not be opened is named (and on its row): the others were read, a warning;
      // none opened at all, an error, though the window shows every table as not read.
      const failedIds = Object.keys(failed)
      if (failedIds.length) {
        const text = plural('PUMPKINCOACH.Import.BooksFailed', failedIds.length, { books: bookNames(failedIds) })
        if (Object.keys(sources).length) ui.notifications.warn(text)
        else ui.notifications.error(text)
      }
    } catch (err) {
      console.error('Pumpkin Coach | reading the books\' tables failed', err)
      ui.notifications.error('PUMPKINCOACH.Import.ReadFailed', { localize: true })
    } finally {
      if (note) ui.notifications.remove(note)
      target.disabled = this.#building
    }
    await this.render()
  }

  static #onSelectAll () {
    for (const box of this.element.querySelectorAll('input[name^="build-"]:not(:disabled)')) box.checked = true
  }

  static #onSelectNone () {
    for (const box of this.element.querySelectorAll('input[name^="build-"]')) box.checked = false
  }

  static async #onBuild (_event, form) {
    // One Build at a time: a redraw while one runs draws its button disabled too (Foundry review #8).
    if (!this.#tables || this.#building) return null
    // The read this Build ends on (see its end).
    const read = this.#tables
    const cast = this.#characters
    const edited = {}
    for (const [index, t] of this.#tables.entries()) {
      const box = form.querySelector(`input[name="build-${index}"]`)
      if (!box?.checked) continue
      const area = form.querySelector(`textarea[data-index="${index}"]`)
      edited[index] = parseRows(area?.value ?? rowsToText(t.rows))
    }
    const chosenIndexes = Object.keys(edited).map(Number)
    // Each adventure's characters, as edited in its box.
    const adventures = []
    for (const [i, c] of (this.#characters ?? []).entries()) {
      if (!form.querySelector(`input[name="build-c${i}"]`)?.checked) continue
      const area = form.querySelector(`textarea[data-index="c${i}"]`)
      const rows = area ? parseMonsterRows(area.value) : c.rows
      // A row's page stays with it while its name does; a row typed in has none.
      const pages = new Map(c.rows.map(r => [r.name, r.page]))
      adventures.push({ i, key: c.key, title: this.#adventureTitle(c), source: c.source, rows: rows.map(r => ({ ...r, page: pages.get(r.name) ?? null })) })
    }
    if (!chosenIndexes.length && !adventures.length) return ui.notifications.warn('PUMPKINCOACH.Import.NoneChosen', { localize: true })
    const { chosen, forItems, spells } = this.#buildInputs(edited)
    this.#setBuilding(true)
    let report
    let people
    let things
    let repaired = 0
    try {
      // The items first, so the tables built after them link their rows to them.
      things = await writeItems(forItems, { spells })
      // Things characters carry, copied from a row once read cut short, read in full (world-items.mjs).
      repaired = await repairCutCopies(things.rebuilt)
      report = await writeTables(chosen, { links: things.links })
      people = await writeCharacters(adventures)
    } catch (err) {
      console.error('Pumpkin Coach | building the books\' tables failed', err)
      ui.notifications.error('PUMPKINCOACH.Import.BuildFailed', { localize: true })
      this.#setBuilding(false)
      return null
    }
    // The Rulebook compendium, a page per section of each book whose PDF is set (world-journal.mjs);
    // the adventures' pages named by the titles just read. Its own failure leaves the tables built.
    let book = null
    try {
      const titles = Object.fromEntries([
        ...chosen.filter(t => t.sectionTitle).map(t => [t.section, t.sectionTitle]),
        ...adventures.filter(a => a.title).map(a => [`adventure:${a.key}`, a.title])
      ])
      book = await writeRulebook({ titles })
    } catch (err) {
      console.error('Pumpkin Coach | building the Rulebook compendium failed', err)
      ui.notifications.error('PUMPKINCOACH.Rulebook.Failed', { localize: true })
    } finally {
      this.#setBuilding(false)
    }
    if (chosen.length) announce(report, { done: 'PUMPKINCOACH.Import.Done', kept: 'PUMPKINCOACH.Import.KeptList' })
    if (things.created.length + things.replaced.length + things.kept.length) announce(things, { done: 'PUMPKINCOACH.Import.ItemsDone', kept: 'PUMPKINCOACH.Import.ItemsKept' })
    if (repaired) ui.notifications.info(plural('PUMPKINCOACH.Import.CopiesRepaired', repaired))
    // Where it stood: after the copies repaired, on a guard of its own.
    if (things.removed.length) ui.notifications.info('PUMPKINCOACH.Import.ItemsRemoved', { format: { names: listOf(things.removed) } })
    if (adventures.length) announce(people, { done: 'PUMPKINCOACH.Import.CharactersDone', kept: 'PUMPKINCOACH.Import.CharactersKept', removed: 'PUMPKINCOACH.Import.CharactersRemoved' })
    // The Rulebook's removed is a count, never announced.
    if (book?.books) announce(book, { done: 'PUMPKINCOACH.Rulebook.Done', kept: 'PUMPKINCOACH.Rulebook.Kept' })
    // The rows as built stay in the window: a correction made in a box is what the next Build writes too.
    // The ticks stay as the GM left them, and a box not built keeps its edits for a later Build. Not
    // when the read was put aside meanwhile (a book picked or uploaded from a picker opened before the
    // Build; a Read begun before it): the window shows that instead (Foundry review #9).
    if (this.#tables !== read || this.#characters !== cast) return { ...report, characters: people, items: things, rulebook: book }
    this.#keepForm()
    for (const index of chosenIndexes) {
      this.#tables[index] = { ...this.#tables[index], rows: edited[index] }
      this.#drafts.delete(String(index))
    }
    for (const a of adventures) {
      this.#characters[a.i] = { ...this.#characters[a.i], rows: a.rows }
      this.#drafts.delete(`c${a.i}`)
    }
    // Kept just above: the render draws the built rows, not the boxes as typed.
    this.#fresh = true
    await this.render()
    return { ...report, characters: people, items: things, rulebook: book }
  }
}

/** Upload a PDF File into RULEBOOK_DIR on the server; resolves to its path, or null. */
export const uploadRulebook = async file => {
  const FP = foundry.applications.apps.FilePicker.implementation
  const note = ui.notifications.info('PUMPKINCOACH.Import.Uploading', { format: { name: file.name }, permanent: true })
  try {
    const root = await FP.browse('data', '')
    if (!root.dirs.includes(RULEBOOK_DIR)) await FP.createDirectory('data', RULEBOOK_DIR, {})
    const result = await FP.upload('data', RULEBOOK_DIR, file, {}, { notify: false })
    if (!result?.path) return null
    ui.notifications.info('PUMPKINCOACH.Import.Uploaded', { format: { name: file.name } })
    return result.path
  } catch (err) {
    console.error('Pumpkin Coach | rulebook upload failed', err)
    ui.notifications.error('PUMPKINCOACH.Import.UploadFailed', { localize: true })
    return null
  } finally {
    if (note) ui.notifications.remove(note)
  }
}
