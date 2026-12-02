/* global foundry, game, ui */
/**
 * The import window: the GM's books (each a PDF on the server, picked there or uploaded from this
 * computer, with its page offset), a Read button, and then every table read, grouped by what it
 * is for and by Gift, with its rows in an editable box, for review before Build writes them into
 * the world (world-tables.mjs). A table from a book that has no path is shown as not read.
 */
import { SYSTEM_ID, SYSTEM_PATH, RULEBOOK_DIR, mayWriteWorld } from '../constants.mjs'
import { GIFT_FAMILIES, TABLES, giftKeyFor } from '../chargen/rules.mjs'
import { SOURCES, SOURCE_IDS, specKey } from './catalogue.mjs'
import { readRulebookTables, sourceOffset, sourcePath } from './reader.mjs'
import { listLike, parseRows, rowsToText, shapeRow } from './tables.mjs'
import { tableStatus, worldTable, writeTables } from './world-tables.mjs'
import { openFrom } from '../sheet/host-window.mjs'
import { numberList, plural } from '../i18n.mjs'

/** A Gift family's words in the user's language, by its fixed name (chargen/rules.mjs GIFT_FAMILIES). */
const FAMILY_KEYS = Object.fromEntries(Object.entries(GIFT_FAMILIES).map(([key, name]) => [name, `PUMPKINCOACH.Import.Family.${key}`]))

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api
const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const listOf = items => game.i18n.getListFormatter({ type: 'conjunction' }).format([...items].map(String))
const bookName = id => L(`PUMPKINCOACH.Settings.${SOURCES[id].lang}Book`)

export const IMPORT_ID = 'pumpkin-coach-import'

export class ImportApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: IMPORT_ID,
    tag: 'form',
    classes: ['pumpkin-coach', 'pc-import'],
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

  /** The tables as last read, or null before a read; and the books read, each with its page count. */
  #tables = null
  #sources = null
  /** The boxes as the GM left them at the last Build, by table index: ticked or not, and an unbuilt box's text. */
  #ticks = new Map()
  #drafts = new Map()

  /** Keep what the GM did in the form, so a render after Build does not undo it. */
  #keepForm () {
    for (const box of this.element.querySelectorAll('input[name^="build-"]')) this.#ticks.set(Number(box.name.slice(6)), box.checked)
    for (const area of this.element.querySelectorAll('textarea[data-index]')) this.#drafts.set(Number(area.dataset.index), area.value)
  }

  /** A fresh read, or another book: what was typed or ticked belonged to the old tables. */
  #forgetForm () {
    this.#ticks.clear()
    this.#drafts.clear()
  }

  /** GM: the one import window, brought to the front; a child of `from`, the sheet it is opened from (host-window.mjs). */
  static open ({ from = null } = {}) {
    if (!game.user.isGM) return null
    return openFrom(foundry.applications.instances.get(IMPORT_ID) ?? new ImportApp(), from)
  }

  get #loaded () {
    return new Set(Object.keys(this.#sources ?? {}))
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

  #tableView (t, index, names) {
    const total = listLike(t) ? t.count : t.last - t.first + 1
    const unset = !t.rows.length && t.unread.length >= total
    const name = t.name ?? this.#giftTableName(t, names)
    const status = unset ? 'unset' : tableStatus({ key: specKey(t), name })
    const complete = !unset && !t.missing.length && !t.duplicates.length
    const loaded = this.#loaded
    const unreadBooks = [...new Set([...t.refs, ...t.append.map(a => a.ref)].filter(r => !loaded.has(r.source)).map(r => bookName(r.source)))]
    return {
      index,
      name,
      page: t.refs[0]?.page ?? null,
      count: t.rows.length,
      expected: total - t.unread.length,
      complete,
      missing: numberList(t.missing),
      doubled: numberList(t.duplicates),
      unread: t.unread.length && !unset ? plural('PUMPKINCOACH.Import.UnreadLine', unreadBooks.length, { rows: numberList(t.unread), books: listOf(unreadBooks) }) : '',
      unsetBooks: unset ? listOf(unreadBooks) : '',
      status,
      statusLabel: L(`PUMPKINCOACH.Import.Status.${status}`),
      checked: !(unset || status === 'keep' || !t.rows.length) && (this.#ticks.get(index) ?? true),
      disabled: unset || status === 'keep' || !t.rows.length,
      text: this.#drafts.get(index) ?? rowsToText(t.rows),
      lines: Math.min(12, Math.max(4, t.rows.length))
    }
  }

  /** The tables in groups: the core's character creation, the Gifts' shared tables, then each Gift. */
  #groups (views, names) {
    const creation = { title: L('PUMPKINCOACH.Import.Group.Creation'), tables: [] }
    // The tables the Princess sheet reads (the Virtue Examples, the Ailments), so they are found.
    const sheet = { title: L('PUMPKINCOACH.Import.Group.Sheet'), tables: [] }
    const gifts = { title: L('PUMPKINCOACH.Import.Group.Gifts'), tables: [] }
    const perGift = new Map()
    views.forEach((v, i) => {
      const t = this.#tables[i]
      if (t.gift) {
        if (!perGift.has(t.gift)) {
          const title = names[t.gift] ? F('PUMPKINCOACH.Import.GiftTitle', { n: t.gift, gift: names[t.gift] }) : F('PUMPKINCOACH.Import.GiftN', { n: t.gift })
          perGift.set(t.gift, { title, tables: [] })
        }
        perGift.get(t.gift).tables.push(v)
      } else if (t.group === 'sheet') sheet.tables.push(v)
      else if (t.key) gifts.tables.push(v)
      else creation.tables.push(v)
    })
    return [creation, sheet, gifts, ...[...perGift.keys()].sort((a, b) => a - b).map(n => perGift.get(n))].filter(g => g.tables.length)
  }

  async _prepareContext () {
    const sources = SOURCE_IDS.map(id => {
      const s = SOURCES[id]
      const pages = this.#sources?.[id]?.pages
      return {
        id,
        label: L(`PUMPKINCOACH.Settings.${s.lang}Pdf`),
        hint: L(`PUMPKINCOACH.Settings.${s.lang}PdfHint`),
        pdfSetting: s.settings.pdf,
        offsetSetting: s.settings.offset,
        path: sourcePath(id),
        offset: sourceOffset(id),
        otherEdition: pages && pages !== s.pdfPages ? F('PUMPKINCOACH.Import.OtherEdition', { book: bookName(id), pages, expected: s.pdfPages }) : ''
      }
    })
    const names = this.#giftNames()
    const views = (this.#tables ?? []).map((t, index) => this.#tableView(t, index, names))
    const readable = views.filter(v => v.status !== 'unset')
    return {
      sources,
      canUpload: game.user.can('FILES_UPLOAD'),
      // The books' paths and offsets are world settings: a GM whose role may not write them sees them, read-only.
      canSetBooks: mayWriteWorld(),
      canUploadBooks: mayWriteWorld() && game.user.can('FILES_UPLOAD'),
      groups: this.#tables ? this.#groups(views, names) : null,
      summary: this.#tables ? F('PUMPKINCOACH.Import.Summary', { n: readable.length, complete: readable.filter(v => v.complete).length }) : ''
    }
  }

  /** Enter in a book's path or offset reads the books; it never submits the form, which builds. */
  async _onRender (context, options) {
    await super._onRender(context, options)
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
    this.#sources = null
    this.#forgetForm()
    await this.render()
  }

  /** Core's file picker, for a PDF already on the server. */
  static #onBrowse (_event, target) {
    const id = target.dataset.source ?? 'core'
    const FP = foundry.applications.apps.FilePicker.implementation
    openFrom(new FP({ type: 'text', current: sourcePath(id) || RULEBOOK_DIR, callback: path => this.#setPath(id, path) }), this)
  }

  /** This computer's own file dialog, then an upload into RULEBOOK_DIR on the server. */
  static #onUpload (_event, target) {
    const id = target.dataset.source ?? 'core'
    if (!game.user.can('FILES_UPLOAD')) return ui.notifications.warn('PUMPKINCOACH.Import.NoUpload', { format: { permission: L('PERMISSION.FilesUpload') } })
    const input = document.createElement('input')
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
    await this.#saveSources()
    if (!SOURCE_IDS.some(id => /\.pdf$/i.test(sourcePath(id)))) return ui.notifications.warn('PUMPKINCOACH.Import.NotSet', { localize: true })
    const note = ui.notifications.info('PUMPKINCOACH.Import.Reading', { localize: true, permanent: true })
    target.disabled = true
    try {
      const { tables, sources } = await readRulebookTables()
      this.#tables = tables
      this.#sources = sources
      this.#forgetForm()
    } catch (err) {
      console.error('Pumpkin Coach | reading the books\' tables failed', err)
      ui.notifications.error('PUMPKINCOACH.Import.ReadFailed', { localize: true })
    } finally {
      if (note) ui.notifications.remove(note)
      target.disabled = false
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
    if (!this.#tables) return null
    const edited = {}
    for (const [index, t] of this.#tables.entries()) {
      const box = form.querySelector(`input[name="build-${index}"]`)
      if (!box?.checked) continue
      const area = form.querySelector(`textarea[data-index="${index}"]`)
      edited[index] = parseRows(area?.value ?? rowsToText(t.rows))
    }
    const chosenIndexes = Object.keys(edited).map(Number)
    if (!chosenIndexes.length) return ui.notifications.warn('PUMPKINCOACH.Import.NoneChosen', { localize: true })
    // The Gifts' names, from the Gifts rows as edited when ticked, else as read, else the world's.
    const giftsIndex = this.#tables.findIndex(t => t.name === TABLES.gift)
    const names = this.#giftNames(giftsIndex >= 0 ? (edited[giftsIndex] ?? this.#tables[giftsIndex].rows) : null)
    const chosen = chosenIndexes.map(index => {
      const t = this.#tables[index]
      return { ...t, name: t.name ?? this.#giftTableName(t, names), giftKey: t.gift ? giftKeyFor(names[t.gift]) : null, rows: edited[index] }
    })
    const button = form.querySelector('button[type="submit"]')
    if (button) button.disabled = true
    let report
    try {
      report = await writeTables(chosen)
    } catch (err) {
      console.error('Pumpkin Coach | building the books\' tables failed', err)
      ui.notifications.error('PUMPKINCOACH.Import.BuildFailed', { localize: true })
      return null
    } finally {
      if (button) button.disabled = false
    }
    ui.notifications.info('PUMPKINCOACH.Import.Done', {
      format: { created: report.created.length, replaced: report.replaced.length, kept: report.kept.length }
    })
    if (report.kept.length) ui.notifications.warn('PUMPKINCOACH.Import.KeptList', { format: { names: listOf(report.kept) } })
    // The rows as built stay in the window: a correction made in a box is what the next Build writes too.
    // The ticks stay as the GM left them, and a box not built keeps its edits for a later Build.
    this.#keepForm()
    for (const index of chosenIndexes) {
      this.#tables[index] = { ...this.#tables[index], rows: edited[index] }
      this.#drafts.delete(index)
    }
    await this.render()
    return report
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
