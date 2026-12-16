/* global CONFIG, foundry, game, ui */
/**
 * The dashboard's Tables page at work (Air Bladder's Warden's Dashboard, ported): a table rolled
 * posts core's own card at the visibility the GM picked; a table shown goes to every player as a
 * read-only window of its rows, and to the chat as a public card, the record for a player who was
 * away. Only the Game Master rolls or shows from here.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { THEMED_WINDOW, UserThemed } from '../sheet/theme.mjs'

/** The flag a dashboard draw card carries: the table's name as drawn and how many rows, for each reader's flavor line. */
export const DRAW_FLAG = 'tableDraw'

/** The query that asks a player's client to show a table (CONFIG.queries; who asked is the server's word). */
export const SHOW_QUERY = 'pumpkin-coach.showTable'

const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
/** An HTML fragment's plain words: tags dropped, entities read back, spaces run together, lower case. */
const plainWords = html => String(html ?? '').replace(/<[^>]*>/g, ' ')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))
    return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : m
  })
  .replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * The kinds whose stored description is the whole row, the name inside it (row-shapes.mjs shapeRow: a
 * Gift's paragraph, and the kinds read by wholeOf). Every other kind keeps the name apart from what
 * follows it.
 */
export const WHOLE_ROW_KINDS = new Set(['gift', 'weapon', 'item', 'titled', 'run', 'magic-weapon', 'spell'])

/** Whether plain words open with a name's plain words, the name ending where a word does. */
const opensWith = (words, name) => words.startsWith(name) && !/[\p{L}\p{N}]/u.test(words.charAt(name.length))

/**
 * A row's words as core's results show them (templates/sheets/roll-table/result-details.hbs): its name
 * in bold, then its description, the name at the head of the description's first paragraph. The name
 * alone when there is no description, and the description alone when it already holds the name: by
 * the table's kind (its `rulebook.kind` flag) when the import built it, else when the description
 * opens with the name. Most of the book's tables keep the name apart from what follows it, so the
 * description alone dropped every row's name there (Foundry review #8); and the name found anywhere in
 * the description's words still dropped it from a row whose text repeats it, or holds its letters
 * inside another word (Foundry review #9).
 * @param {{ name?: string, description?: string }} r  a result's stored name (plain text) and description (HTML)
 * @param {string|null} [kind]  the table's `rulebook.kind` flag, null for a table not built from the books
 */
export const rowText = (r, kind = null) => {
  const name = String(r.name ?? '').trim()
  const description = String(r.description ?? '').trim()
  if (!description) return esc(name)
  const holdsName = kind ? WHOLE_ROW_KINDS.has(kind) : opensWith(plainWords(description), plainWords(name))
  if (!name || holdsName) return description
  const bold = `<strong>${esc(name)}</strong>`
  const first = description.match(/^<p(\s[^>]*)?>/i)
  return first ? `${first[0]}${bold} ${description.slice(first[0].length)}` : `${bold} ${description}`
}

/**
 * Roll a table and post core's own card, the table speaking for itself (no token's name), at the
 * chosen visibility (a key of CONFIG.ChatMessage.modes).
 */
export const rollTable = async (table, messageMode) => {
  if (!game.user.isGM || !table) return null
  const drawn = await table.draw({ displayChat: false })
  if (!drawn?.results?.length) return null
  const n = drawn.results.length
  return table.toMessage(drawn.results, {
    roll: drawn.roll,
    messageData: {
      speaker: { scene: null, actor: null, token: null, alias: table.name },
      flavor: game.i18n.format(`TABLE.DrawFlavor${n > 1 ? 'Plural' : ''}`, { number: n, name: esc(table.name) }),
      flags: { [FLAG_SCOPE]: { [DRAW_FLAG]: { name: table.name, n } } }
    },
    messageOptions: { messageMode }
  })
}

/**
 * A dashboard draw card's flavor line in this reader's language (the `renderChatMessageHTML` hook).
 * Only for a reader who may see the draw: to anyone else core shows a private draw as rolled
 * privately, by its author, and the table's name written over that line told which table was drawn
 * (the user's question, 2026-12-05).
 */
export const bindDrawCard = (message, html) => {
  const draw = message.getFlag?.(FLAG_SCOPE, DRAW_FLAG)
  const line = draw && message.isContentVisible && html?.querySelector?.('.flavor-text')
  if (!line) return
  line.textContent = game.i18n.format(`TABLE.DrawFlavor${draw.n > 1 ? 'Plural' : ''}`, { number: draw.n, name: draw.name })
}

/** A table's rows as HTML: the range and the row, the text enriched (core sanitizes a row's text when it is written), no secrets. */
export const tableRowsHTML = async table => {
  const enrich = foundry.applications.ux.TextEditor.implementation.enrichHTML
  const kind = table.getFlag(FLAG_SCOPE, 'rulebook')?.kind ?? null
  const rows = []
  for (const r of table.results.contents.sort((a, b) => (a.range?.[0] ?? 0) - (b.range?.[0] ?? 0))) {
    const [lo, hi] = r.range ?? []
    const range = lo === hi ? String(lo ?? '') : `${lo ?? ''}–${hi ?? ''}`
    rows.push(`<div class="pc-shown-row"><span class="pc-shown-range">${esc(range)}</span><span class="pc-shown-text">${await enrich(rowText(r, kind), { relativeTo: r, secrets: false })}</span></div>`)
  }
  return `<div class="pumpkin-coach pc-shown-table"><div class="pc-shown-title">${esc(table.name)}</div>` +
    `<div class="pc-shown-formula">${esc(table.formula ?? '')}</div>${rows.join('')}</div>`
}

/** The read-only window a shown table opens on each client: a reveal, not a sheet. */
class ShownTable extends UserThemed(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ['pumpkin-coach', 'pc-shown-window', ...THEMED_WINDOW],
    window: { icon: 'fa-solid fa-table-list', resizable: true },
    position: { width: 420, height: 'auto' }
  }

  constructor ({ table, ...options }) {
    super({ ...options, id: `pumpkin-coach-shown-${table.id}` })
    this.table = table
  }

  /**
   * The table's name as it stands, not as the window was first made: one window is kept per table and
   * shown again (Foundry review #10: a renamed table's window kept its first title). The name as typed,
   * not localized, as core's getter would.
   */
  get title () {
    return this.table.name
  }

  /** Every render puts that title on the frame, which core sets from the options alone (as a document sheet does on a rename). */
  _configureRenderOptions (options) {
    super._configureRenderOptions(options)
    if (this.hasFrame) options.window = Object.assign(options.window ?? {}, { title: this.title })
  }

  /** Listed again as its table's window when it is drawn anew (a show that came while it was closing). */
  async _onFirstRender (context, options) {
    await super._onFirstRender(context, options)
    shownWindows.set(this.table.id, this)
  }

  /** Closed, it is no longer kept (Foundry review #10): a deleted table's window was kept for good. */
  _onClose (options) {
    super._onClose(options)
    if (shownWindows.get(this.table.id) === this) shownWindows.delete(this.table.id)
  }

  async _renderHTML () {
    const div = document.createElement('div')
    div.innerHTML = await tableRowsHTML(this.table)
    return div
  }

  _replaceHTML (result, content) {
    content.replaceChildren(result)
  }
}

/**
 * Each table's one reveal window on this client, by the table's id, kept and reused as the dashboard
 * is (Foundry review #9: core lists a window only once its first render ends, so a show asked twice
 * at once made two), while it is open (ShownTable#_onClose).
 */
const shownWindows = new Map()

/** Open a table's reveal window on this client. */
export const openShownTable = async uuid => {
  const table = await foundry.utils.fromUuid(uuid)
  if (!(table instanceof foundry.documents.RollTable)) return null
  const app = shownWindows.get(table.id) ?? new ShownTable({ table })
  shownWindows.set(table.id, app)
  app.table = table
  return app.render({ force: true })
}

/**
 * Show a table to everyone: each active player's client opens its reveal window (a user query, so
 * the server says who asked and only a GM's ask is answered), the GM's own opens too, and a public
 * card in the chat keeps the record.
 */
export const showTable = async table => {
  if (!game.user.isGM || !table) return null
  for (const user of game.users.filter(u => u.active && u.id !== game.user.id)) {
    user.query(SHOW_QUERY, { uuid: table.uuid }, { timeout: 10000 }).catch(err => console.warn(`Pumpkin Coach | ${user.name} was not shown the table`, err))
  }
  await openShownTable(table.uuid)
  const card = await foundry.documents.ChatMessage.create({
    content: await tableRowsHTML(table),
    speaker: { scene: null, actor: null, token: null, alias: table.name }
  })
  ui.notifications.info('PUMPKINCOACH.Dashboard.Shown', { format: { name: table.name } })
  return card
}

/** The show query, answered only when a Game Master asked (the query context's user, the server's word). */
export const registerShowQuery = () => {
  CONFIG.queries[SHOW_QUERY] = async (data = {}, { user } = {}) => {
    if (!user?.isGM || typeof data.uuid !== 'string') return false
    await openShownTable(data.uuid)
    return true
  }
}
