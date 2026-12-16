/* global CONFIG, CSS, Hooks, canvas, document, foundry, game, ui */
/**
 * The Game Master's dashboard (the user's ask, 2026-12-01: modelled on Air Bladder's Warden's
 * Dashboard and Party sheet, no calendar): one window, its pages on the sheets' thumb rail.
 *
 * - **Party** (party.mjs): the party's table, in marching order, with the bulk buttons.
 * - **CharGen** (chargen-page.mjs): whether players create Princesses, One-Shot Character Mode and the level
 *   new Princesses start at (the user's ask, 2026-12-09).
 * - **Tables** (rows.mjs, tables.mjs): the world's roll tables on four tabs (the books' character
 *   creation tables, the Gifts' tables, the GM's Market tables, the GM's other tables), each a
 *   roll button, an eye that shows it to the players, and a link that opens it; one visibility
 *   choice for the rolls.
 * - **Damage** (sheet/damage.mjs), while Damage and Wounds is on.
 * - **The foot**, under every page: the Theme select, the GM's own theme for the window and the
 *   dialogs it opens (sheet/theme.mjs dashboardTheme).
 *
 * Game Master only: one button at the top of the left column opens it (Air Bladder's), and
 * `openDashboard` refuses anyone else. Its title names the open page, and each page opens grown to show
 * whole, up to the screen's height, the arrow saying when there is more (the user's asks, 2026-12-10);
 * a size the GM gives a page by hand is kept for the session. The window pops out with the title bar's
 * button, as the sheet does.
 */
import { FLAG_SCOPE, SYSTEM_ID, SYSTEM_PATH, SETTINGS, mayWriteWorld } from '../constants.mjs'
import { MARKET_PREFIX, marketLabel } from '../market/stock.mjs'
import { giftRows } from '../sheet/gift-view.mjs'
import { RAILED, fitDetached, isPrimaryDetached, placeRail, placeRailSoon, preferredRailSide } from '../sheet/tab-rail.mjs'
import { PartyPage, ensurePartyFolder, fileNewPrincess, partyContext } from './party.mjs'
import { chargenPageContext, setGodmother, setStartLevel, toggleOneShot, togglePlayerChargen } from './chargen-page.mjs'
import { TABLE_TABS, tableGroups } from './rows.mjs'
import { sectionLabel } from '../rulebook/world-tables.mjs'
import { rollTable, showTable } from './tables.mjs'
import { damageOn, rollDashboardDamage } from '../sheet/damage.mjs'
import { askDefend } from '../sheet/defend.mjs'
import { bindAttackerPicker, patchAttackers } from '../sheet/attacker-picker.mjs'
import { bindDamageList, countTicks, damageListHtml, damageTargetsNow, patchDamageList, tickedTargets, unlightDamageList } from '../sheet/damage-targets.mjs'
import { postCurse } from '../sheet/curses.mjs'
import { dashboardTheme, redressUserThemed } from '../sheet/theme.mjs'
import { THEMES } from '../system-fields.mjs'
import { setPageShown, showRulebookPage, worldRulebook } from '../rulebook/world-journal.mjs'
import { placeParty } from './party-tools.mjs'
import { hiddenHeight, scrollerOf, watchMore } from '../sheet/more-below.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** The rolls' visibility when the window opens: the GM alone, as Air Bladder's. */
const DEFAULT_MODE = 'gm'

/** Each Tables tab's icon, worn by its buttons too. */
const TAB_ICONS = { creation: 'fa-wand-magic-sparkles', gifts: 'fa-gift', book: 'fa-book-open', market: 'fa-store', yours: 'fa-table-list' }

/**
 * A Tables tab's lead, always at its top (the user's ask, 2026-12-06): Your tables says how a table
 * gets there, naming core's own sidebar and button in the reader's language (rows.mjs tableGroups).
 */
const TABLE_LEADS = {
  yours: () => F('PUMPKINCOACH.Dashboard.YoursHow', { sidebar: L('SIDEBAR.TabTables'), create: L('SIDEBAR.ACTIONS.CREATE.RollTable'), prefix: MARKET_PREFIX })
}

/**
 * Each page's opening size, grown to show the whole page (`fitPage`). The size the GM gives a page with
 * the resize handle is kept for the session instead, and that page is grown no more.
 */
export const PAGE_SIZE = { party: { width: 1240, height: 480 }, chargen: { width: 560, height: 560 }, tables: { width: 640, height: 680 }, damage: { width: 520, height: 720 } }
const pageSizes = {}

/** The box that scrolls inside the Party and Tables pages; the CharGen and Damage pages scroll themselves. */
const PAGE_SCROLLER = '.pc-party-scroll, .pc-tables-body'

/** A few px more than the page hides, so rounding leaves no scroll behind. */
const FIT_SLACK = 2

/** The room the rail takes beside the frame, kept free when a page is wider than the screen. */
const RAIL_ROOM = 64

const sizeOfPage = page => {
  const size = { ...(pageSizes[page] ?? PAGE_SIZE[page] ?? PAGE_SIZE.tables) }
  const room = document.documentElement.clientWidth - RAIL_ROOM
  if (room > 0 && size.width > room) {
    size.width = room
    size.left = preferredRailSide() === 'left' ? RAIL_ROOM : 0
  }
  return size
}

export class Dashboard extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'pumpkin-coach-dashboard',
    // `pc-sheet` gives it the sheet's paper, type and rail; `pc-dashboard` its own blocks.
    classes: ['pumpkin-coach', 'pc-sheet', 'pc-dashboard', RAILED],
    window: { title: 'PUMPKINCOACH.Dashboard.Title', icon: 'fa-solid fa-crown', resizable: true },
    position: { ...PAGE_SIZE.party },
    actions: {
      rollTable: Dashboard.#onRollTable,
      showTable: Dashboard.#onShowTable,
      showPage: Dashboard.#onShowPage,
      rulebookShown: Dashboard.#onRulebookShown,
      openTable: Dashboard.#onOpenTable,
      openSheet: Dashboard.#onOpenSheet,
      partyBulk: Dashboard.#onPartyBulk,
      fileParty: Dashboard.#onFileParty,
      pluck: Dashboard.#onPluck,
      playerChargen: Dashboard.#onPlayerChargen,
      oneShot: Dashboard.#onOneShot,
      placeParty: Dashboard.#onPlaceParty,
      playerMarket: Dashboard.#onPlayerMarket,
      postCurse: Dashboard.#onPostCurse,
      rollDamage: Dashboard.#onRollDamage
    }
  }

  static PARTS = {
    rail: { template: `${SYSTEM_PATH}/templates/sheet/tab-rail.hbs` },
    party: { template: `${SYSTEM_PATH}/templates/dashboard/party.hbs`, scrollable: ['.pc-party-scroll'] },
    chargen: { template: `${SYSTEM_PATH}/templates/dashboard/chargen.hbs`, scrollable: [''] },
    tables: { template: `${SYSTEM_PATH}/templates/dashboard/tables.hbs`, scrollable: ['.pc-tables-body'] },
    damage: { template: `${SYSTEM_PATH}/templates/dashboard/damage.hbs`, scrollable: [''] },
    // Under every page: the GM's own theme for the dashboard (the user's pick of a live trial, 2026-12-06).
    foot: { template: `${SYSTEM_PATH}/templates/dashboard/foot.hbs` }
  }

  /** Two groups, so core fills no `context.tabs`: `_prepareContext` prepares both. */
  static TABS = {
    page: {
      initial: 'party',
      tabs: [
        { id: 'party', icon: 'fa-solid fa-users', label: 'PUMPKINCOACH.Dashboard.Page.Party' },
        { id: 'chargen', icon: 'fa-solid fa-wand-magic-sparkles', label: 'PUMPKINCOACH.Dashboard.Page.CharGen' },
        { id: 'tables', icon: 'fa-solid fa-table-list', label: 'PUMPKINCOACH.Dashboard.Page.Tables' },
        { id: 'damage', icon: 'fa-solid fa-burst', label: 'PUMPKINCOACH.Dashboard.Page.Damage' }
      ]
    },
    // The Tables page opens on Your tables (the user's ask, 2026-12-06), with how a table gets there.
    tables: {
      initial: 'yours',
      tabs: TABLE_TABS.map(id => ({ id, label: `PUMPKINCOACH.Dashboard.Tab.${id}` }))
    }
  }

  /** The Party page's behaviour: its ticks, drags, drops and notes. */
  party = new PartyPage(this)

  /** The "more below" arrow's watch on the open page (sheet/more-below.mjs). */
  #more = null

  /** "Game Master's Dashboard: <page>", the open page's name (the user's ask, 2026-12-10). */
  get title () {
    const id = this.tabGroups?.page ?? Dashboard.TABS.page.initial
    const tab = Dashboard.TABS.page.tabs.find(t => t.id === id)
    return tab ? F('PUMPKINCOACH.Dashboard.TitleOf', { page: L(tab.label) }) : super.title
  }

  /**
   * The title bar follows a page turn, which draws nothing (core titles a window from its render options
   * on the first render only), and so does a popped-out window's own title, which core set as it left.
   */
  #retitle () {
    const title = this.title
    if (this.window?.title) this.window.title.textContent = title
    if (isPrimaryDetached(this)) this.element.ownerDocument.title = title
  }

  /**
   * Grow the window until the open page shows whole (the user's ask, 2026-12-10: "sized so that it
   * open fully expanded and everything is readable"), as it opens and each time a page is shown: its
   * height plus what the page's scroller hides. Core keeps a window on the screen, moving it up and
   * stopping it at the screen's height, where the arrow says there is more (`watchMore`). Never shrunk;
   * not while minimized or popped out (`fitDetached` sizes that window), nor a page the GM sized by hand
   * this session. `center` keeps a window just opened centred, as core placed it.
   */
  fitPage ({ center = false } = {}) {
    const page = this.tabGroups.page
    if (!this.rendered || this.minimized || isPrimaryDetached(this) || !page || pageSizes[page]) return
    const tab = this.element.querySelector(`:scope > .window-content > .pc-tab[data-tab="${page}"]`)
    const more = hiddenHeight(scrollerOf(tab, PAGE_SCROLLER))
    if (!more) return
    const grow = more + FIT_SLACK
    const position = { height: this.position.height + grow }
    if (center && Number.isFinite(this.position.top)) position.top = this.position.top - grow / 2
    this.setPosition(position)
  }

  async _prepareContext (options) {
    const context = await super._prepareContext(options)
    context.pageTabs = this._prepareTabs('page')
    context.tableTabs = this._prepareTabs('tables')
    // Each page's own context only when the render draws its part, the Tables page's here so its
    // Rulebook read ends before core marks the window as rendering (docs/design.md, The Game
    // Master's dashboard).
    if (options.parts.includes('tables')) Object.assign(context, await this.#tablesContext(context.tableTabs))
    // Who a hit may land on: the Princesses and the viewed scene's other characters, in folds (sheet/damage-targets.mjs).
    if (options.parts.includes('damage')) context.damageList = damageListHtml(damageTargetsNow())
    if (options.parts.includes('foot')) {
      const theme = dashboardTheme()
      context.themeOptions = THEMES.map(value => ({ value, label: L(`PUMPKINCOACH.Sheet.Themes.${value}`), selected: value === theme }))
    }
    return context
  }

  /**
   * The Tables page's own context: its panels, the rolls' visibility choices and the Rulebook fold.
   * Built in `_prepareContext` only when the render draws that part (`options.parts`), before core
   * marks the window as rendering, so a Party redraw neither reads the Rulebook pack nor rebuilds the
   * tables (docs/design.md, The Game Master's dashboard).
   * @param {object} tableTabs   The `tables` tab group, as `_prepareContext` prepared it.
   * @returns {Promise<{tablePanels: object[], modes: object[], rulebook: object[]}>}
   */
  async #tablesContext (tableTabs) {
    const context = {}
    const names = Object.fromEntries(giftRows().map(r => [r.n, r.name]))
    const giftName = n => names[n] ? F('PUMPKINCOACH.Import.GiftTitle', { n, gift: names[n] }) : F('PUMPKINCOACH.Import.GiftN', { n })
    const groups = tableGroups(game.tables.contents, { giftName, sectionName: section => sectionLabel(section), prefix: MARKET_PREFIX, lang: game.i18n.lang })
    const HEADS = { creation: 'PUMPKINCOACH.Dashboard.Group.creation', sheet: 'PUMPKINCOACH.Dashboard.Group.sheet', shared: 'PUMPKINCOACH.Dashboard.Group.shared' }
    context.tablePanels = TABLE_TABS.map(id => ({
      ...tableTabs[id],
      icon: TAB_ICONS[id],
      empty: !groups[id].length,
      emptyText: L(`PUMPKINCOACH.Dashboard.Empty.${id}`),
      // Always at the top of its tab, empty or not: how a table gets there (TABLE_LEADS).
      lead: TABLE_LEADS[id]?.() ?? null,
      groups: groups[id].map(g => ({
        head: g.head == null ? null : (HEADS[g.head] ? L(HEADS[g.head]) : g.head),
        tables: g.tables.map(t => ({
          id: t.id,
          label: id === 'market' ? marketLabel(t.name) : t.name,
          icon: TAB_ICONS[id],
          // A book's table shows its page of the Rulebook compendium (rulebook/world-journal.mjs).
          book: Boolean(t.flags?.[FLAG_SCOPE]?.rulebook?.source)
        }))
      }))
    }))
    context.modes = Object.entries(CONFIG.ChatMessage.modes).map(([value, cfg]) => ({ value, label: L(cfg.label), selected: value === DEFAULT_MODE }))
    // What players see of the Rulebook compendium, book by book (the maintainer's ruling, 2026-12-04):
    // each page with an eye that shows or hides it (rulebook/world-journal.mjs setPageShown).
    const pages = await worldRulebook().catch(() => [])
    const books = new Map()
    for (const p of pages) {
      if (!books.has(p.entry)) books.set(p.entry, { name: p.bookName, pages: [] })
      books.get(p.entry).pages.push({ uuid: p.uuid, name: p.name, shown: p.shown })
    }
    // The fold keeps the GM's open or shut across the part's redraws by core's data-sync (Foundry review #9).
    context.rulebook = [...books.values()]
    context.rulebookFixed = !mayWriteWorld()
    return context
  }

  async _preparePartContext (partId, context, options) {
    context = await super._preparePartContext(partId, context, options)
    if (partId === 'rail') {
      // The Damage page goes with its feature's switch.
      const tabs = Object.values(context.pageTabs).filter(tab => tab.id !== 'damage' || damageOn()).map(tab => ({ ...tab, tip: L(tab.label) }))
      return { ...context, tabs, railShown: true, editable: false }
    }
    if (partId === 'party') {
      this.party.pruneTicks()
      Object.assign(context, partyContext(this.party.picks, this.party.ailment))
    }
    if (partId === 'chargen') Object.assign(context, chargenPageContext())
    return context
  }

  /** The draws under way (`render` calls not yet settled), and the turn asked meanwhile, by tab group. */
  #drawing = 0
  #queuedTurns = new Map()

  /**
   * Each draw is counted until it settles, so a turn asked meanwhile waits for the last draw to end
   * (`changeTab`); the turns land as it ends, before its promise resolves.
   */
  async render (options, _options) {
    this.#drawing++
    try {
      return await super.render(options, _options)
    } finally {
      this.#drawing--
      if (!this.#drawing && this.#queuedTurns.size) {
        const turns = [...this.#queuedTurns]
        this.#queuedTurns.clear()
        if (this.rendered) for (const [group, turn] of turns) this.changeTab(turn.tab, group, turn.options)
      }
    }
  }

  /**
   * Turning a page hands the window that page's size, grown to show it whole (`fitPage`), and the title
   * its name; popped out, every page fills the window. A turn
   * asked while the window draws waits until its draws end (`render`), the last one asked in each
   * group winning: core queues such a turn behind its render semaphore only from 14.370, and earlier
   * builds made it at once, so a part drawn from the context read before it could come back marked
   * with the old page (docs/design.md, The Game Master's dashboard).
   * The size goes with the turn when it lands, and a turn to the Damage page that lands after Damage
   * and Wounds went off goes nowhere, since the rail has no tab for it.
   */
  changeTab (tab, group, options = {}) {
    if (this.#drawing) {
      this.#queuedTurns.set(group, { tab, options })
      return
    }
    if (group !== 'page' || !this.rendered) return super.changeTab(tab, group, options)
    if (tab === 'damage' && !damageOn()) return
    const from = this.tabGroups.page
    if (from === tab && !options.force) return
    super.changeTab(tab, group, { ...options, updatePosition: false })
    if (this.tabGroups.page !== tab) return
    this.#retitle()
    if (isPrimaryDetached(this)) fitDetached(this)
    else {
      this.setPosition(sizeOfPage(tab))
      this.fitPage()
    }
    this.#more?.update()
  }

  async _onFirstRender (context, options) {
    await super._onFirstRender(context, options)
    this.party.bindFrame(this.element)
    // A size the GM gives a page with core's resize handle is kept for the session (`fitPage`).
    const handle = this.element.querySelector(':scope > .window-resize-handle')
    handle?.addEventListener('pointerdown', () => {
      const page = this.tabGroups.page
      const { width, height } = this.position
      const settle = () => {
        handle.removeEventListener('pointerup', settle)
        handle.removeEventListener('lostpointercapture', settle)
        const now = this.position
        if (page && this.tabGroups.page === page && (now.width !== width || now.height !== height)) pageSizes[page] = { width: now.width, height: now.height }
      }
      handle.addEventListener('pointerup', settle)
      handle.addEventListener('lostpointercapture', settle)
    })
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    const el = this.element
    this.applyTheme()
    if ((options.parts ?? []).includes('party')) {
      const party = el.querySelector(':scope > .window-content > .pc-party')
      if (party) this.party.bind(party)
    }
    // The CharGen page's starting level and Fairy Godmother, each kept as it is picked (chargen-page.mjs),
    // its select off meanwhile.
    if ((options.parts ?? []).includes('chargen')) {
      const page = el.querySelector(':scope > .window-content > .pc-chargen-page')
      page?.querySelector('select[name="startLevel"]')?.addEventListener('change', event => {
        const select = event.currentTarget
        this.#whileDisabled(select, () => setStartLevel(select.value))
          .catch(err => console.warn('Pumpkin Coach | the starting level could not be kept', err))
      })
      page?.querySelector('select[name="godmother"]')?.addEventListener('change', event => {
        const select = event.currentTarget
        this.#whileDisabled(select, () => setGodmother(select.value))
          .catch(err => console.warn('Pumpkin Coach | the Fairy Godmother could not be kept', err))
      })
    }
    // The Damage page's list: its counts, the hover on a token's row, "Tick selected tokens"; its When.
    if ((options.parts ?? []).includes('damage')) {
      const page = el.querySelector(':scope > .window-content > .pc-damage')
      bindDamageList(page?.querySelector('.pc-damage-targets'))
      page?.querySelector('[name=when]')?.addEventListener('change', () => showDamageMode(page))
      showDamageMode(page)
      // Its Attacker and Attack (sheet/attacker-picker.mjs).
      bindAttackerPicker(page, damageTargetsNow())
    }
    // The arrow when the open page shows only in part (sheet/more-below.mjs): over the foot, watching the
    // box that scrolls inside the Party and Tables pages. Watched again on each render, which draws new pages.
    this.#more?.disconnect()
    this.#more = watchMore(this, { page: ':scope > .pc-tab', foot: ':scope > .pc-dashboard-foot', scroller: PAGE_SCROLLER })
    // The foot's Theme: the GM's pick worn at once, then kept (the setting's change applies it again, a no-op here).
    if ((options.parts ?? []).includes('foot')) {
      el.querySelector('.pc-dashboard-foot select[name="dashboardTheme"]')?.addEventListener('change', event => {
        const theme = THEMES.includes(event.currentTarget.value) ? event.currentTarget.value : THEMES[0]
        this.applyTheme(theme)
        game.settings.set(SYSTEM_ID, SETTINGS.dashboardTheme, theme).catch(err => console.warn('Pumpkin Coach | the dashboard theme could not be kept', err))
      })
    }
    placeRailSoon(this)
  }

  /**
   * The GM's theme for the dashboard (sheet/theme.mjs dashboardTheme) on the window, as `data-theme`,
   * the sheet's own attribute (styles/princess-sheet.css), and in the foot's select, without drawing
   * anything again: on every render, as the theme is picked, when the setting changes, and when the
   * window moves to or from a browser window of its own.
   */
  applyTheme (theme = dashboardTheme()) {
    const el = this.element
    if (!el) return
    el.dataset.theme = theme
    const select = el.querySelector('.pc-dashboard-foot select[name="dashboardTheme"]')
    if (select && select.value !== theme) select.value = theme
  }

  /** The visibility choice survives the Tables part's redraw (core restores no field's value). */
  _preSyncPartState (partId, newElement, priorElement, state) {
    super._preSyncPartState(partId, newElement, priorElement, state)
    if (partId === 'tables') state.messageMode = priorElement.querySelector('[name=messageMode]')?.value
  }

  _syncPartState (partId, newElement, priorElement, state) {
    super._syncPartState(partId, newElement, priorElement, state)
    if (partId !== 'tables') return
    const select = newElement.querySelector('[name=messageMode]')
    if (select && state.messageMode && state.messageMode in CONFIG.ChatMessage.modes) select.value = state.messageMode
  }

  /** The visibility picked for the rolls. */
  get messageMode () {
    const value = this.element?.querySelector('[name=messageMode]')?.value
    return value in CONFIG.ChatMessage.modes ? value : DEFAULT_MODE
  }

  /**
   * The Damage page's list follows the world and the Game Master's view while the window is open
   * (Foundry review #6; the folds and tokens, 2026-12-06): a Princess made, renamed, deleted or moved
   * to another folder; another character's token placed, renamed or removed on the scene viewed; another
   * scene viewed; an Actors folder renamed, moved or deleted; the combat shown in the tracker begun,
   * ended or changed, a combatant added or taken off. The list is patched in place rather than
   * the part drawn again (sheet/damage-targets.mjs patchDamageList), so what the GM typed and ticked
   * stays, focus and each fold's open state with it, and a roll under way still clears the boxes it read.
   */
  syncDamageTargets () {
    const page = this.element?.querySelector('.pc-damage')
    const list = page?.querySelector('.pc-damage-targets')
    if (!list) return
    const targets = damageTargetsNow()
    patchDamageList(list, targets)
    // The Attacker select follows the same world, its picks kept while still there (sheet/attacker-picker.mjs).
    patchAttackers(page, targets)
  }

  /** A token the Damage page lit is put back when the window closes with the pointer on its row (Foundry review #7). */
  _preClose (options) {
    unlightDamageList(this.element?.querySelector('.pc-damage .pc-damage-targets'))
    return super._preClose(options)
  }

  _onClose (options) {
    super._onClose(options)
    this.#more?.disconnect()
    this.#more = null
  }

  /** A button off while its work runs, so a double click does it once; focus put back after. */
  async #whileDisabled (button, work) {
    const doc = button.ownerDocument ?? document
    const hadFocus = doc.activeElement === button
    button.disabled = true
    try {
      return await work()
    } finally {
      button.disabled = false
      if (hadFocus) (button.isConnected ? button : (button.id ? this.element?.querySelector(`#${CSS.escape(button.id)}`) : null))?.focus()
    }
  }

  /**
   * The Damage page's Roll: what was typed, rolled to a damage card and applied to those ticked
   * (sheet/damage.mjs), or with Ask for a test first, a defend card asking them for it (sheet/defend.mjs).
   */
  static async #onRollDamage (_event, target) {
    const page = target.closest('.pc-damage')
    // Nothing while Damage and Wounds is off, should the page still be shown (Foundry review #6).
    if (!page || !damageOn()) return
    const field = name => page.querySelector(`[name="${name}"]`)
    const ticked = [...page.querySelectorAll('[name=target]:checked')]
    // Each target once: a row in two folds (In combat and its folder's) is ticked in both.
    const ids = tickedTargets(page.querySelector('.pc-damage-targets'))
    const asked = {
      source: field('source')?.value,
      formula: field('formula')?.value,
      ids,
      each: field('each')?.value === 'each',
      physical: Boolean(field('physical')?.checked),
      ignoreArmor: Boolean(field('ignoreArmor')?.checked)
    }
    const test = field('when')?.value === 'test'
    return this.#whileDisabled(target, async () => {
      const message = test
        ? await askDefend({ ...asked, virtue: field('virtue')?.value, onSuccess: field('onSuccess')?.value })
        : await rollDashboardDamage(asked)
      // Spent ticks are cleared, so the next roll is not applied to them by an oversight; the folds' counts follow.
      if (message) {
        for (const box of ticked) box.checked = false
        countTicks(page.querySelector('.pc-damage-targets'))
      }
    })
  }

  static async #onRollTable (_event, target) {
    const table = game.tables.get(target.closest('[data-table]')?.dataset.table)
    if (!table) return ui.notifications.warn('PUMPKINCOACH.Dashboard.NoTable', { localize: true })
    await this.#whileDisabled(target, () => rollTable(table, this.messageMode))
  }

  /** The eye: public by design, whatever the visibility choice says. */
  static async #onShowTable (_event, target) {
    const table = game.tables.get(target.closest('[data-table]')?.dataset.table)
    if (!table) return ui.notifications.warn('PUMPKINCOACH.Dashboard.NoTable', { localize: true })
    await this.#whileDisabled(target, () => showTable(table))
  }

  /** The book: the table's page of the Rulebook compendium, shown to the players at the table's own page. */
  static async #onShowPage (_event, target) {
    const table = game.tables.get(target.closest('[data-table]')?.dataset.table)
    if (!table) return ui.notifications.warn('PUMPKINCOACH.Dashboard.NoTable', { localize: true })
    const { source, section = null, page = null } = table.getFlag(FLAG_SCOPE, 'rulebook') ?? {}
    await this.#whileDisabled(target, () => showRulebookPage({ source, section, page }))
  }

  /** The Rulebook block's eye: show a page to the players or hide it, then draw the block again. */
  static async #onRulebookShown (_event, target) {
    const uuid = target.dataset.uuid
    if (!uuid) return
    await this.#whileDisabled(target, () => setPageShown(uuid, target.getAttribute('aria-pressed') !== 'true'))
    this.render({ parts: ['tables'] })
  }

  static #onOpenTable (_event, target) {
    const table = game.tables.get(target.closest('[data-table]')?.dataset.table)
    table?.sheet?.render({ force: true })
  }

  static #onOpenSheet (_event, target) {
    game.actors.get(target.closest('[data-actor-id]')?.dataset.actorId)?.sheet?.render({ force: true })
  }

  static async #onPartyBulk (_event, target) {
    await this.#whileDisabled(target, () => this.party.runBulk(target.dataset.bulk))
  }

  static async #onFileParty (_event, target) {
    await this.#whileDisabled(target, () => this.party.fileParty())
  }

  /** Pluck Points, Unlocked or Locked (party.mjs togglePluck). */
  static async #onPluck (_event, target) {
    await this.#whileDisabled(target, () => this.party.togglePluck())
  }

  /** The CharGen page's "Players may create Princesses" (chargen-page.mjs); the setting's change draws the page again. */
  static async #onPlayerChargen (_event, target) {
    await this.#whileDisabled(target, () => togglePlayerChargen())
  }

  /** The CharGen page's One-Shot Character Mode (chargen-page.mjs). */
  static async #onOneShot (_event, target) {
    await this.#whileDisabled(target, () => toggleOneShot())
  }

  /** The Party page's "Players may shop" (party.mjs togglePlayerMarket); the setting's change draws the page again. */
  static async #onPlayerMarket (_event, target) {
    await this.#whileDisabled(target, () => this.party.togglePlayerMarket())
  }

  /** A token for everyone in the Party folder on the scene this GM is viewing (party-tools.mjs). */
  static async #onPlaceParty (_event, target) {
    await this.#whileDisabled(target, () => placeParty())
  }

  /** A curse chip on the Party page: the curse shown in the chat (the user's ask, 2026-12-05; sheet/curses.mjs). */
  static async #onPostCurse (_event, target) {
    const actor = game.actors.get(target.closest('[data-actor-id]')?.dataset.actorId)
    await this.#whileDisabled(target, () => postCurse(actor, Number(target.dataset.curse)))
  }

  _getFrameButtons (options) {
    return [
      ...super._getFrameButtons(options),
      { action: 'detach', icon: 'fa-solid fa-arrow-up-right-from-square', label: 'PUMPKINCOACH.Dashboard.PopOut' }
    ]
  }

  _getHeaderControls () {
    return super._getHeaderControls().filter(c => c.action !== 'detach')
  }

  _onDetach (from, to) {
    super._onDetach(from, to)
    this.#syncPopOut()
    this.applyTheme()
    placeRailSoon(this)
  }

  _onAttach (from, to) {
    super._onAttach(from, to)
    this.#syncPopOut()
    this.applyTheme()
    this.setPosition(sizeOfPage(this.tabGroups.page ?? 'party'))
    this.fitPage()
    placeRailSoon(this)
  }

  _onPosition (position) {
    super._onPosition(position)
    placeRail(this, position)
  }

  #syncPopOut () {
    const button = this.element?.querySelector('.window-header button[data-action="detach"]')
    if (button) button.hidden = !this._canDetach()
  }
}

/* -------------------------------------------- */
/*  Opening it                                  */
/* -------------------------------------------- */

let dashboard = null

/** Whether the dashboard is on (its world setting). */
export const dashboardEnabled = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.dashboard))

/**
 * Open the dashboard, the one window reused, on the page asked for, else the page it was left on,
 * grown to show the page whole (`fitPage`; core places the window only once its first render's
 * `_onRender` has run, so it is grown here). Open already, it comes forward, redraws and grows if the
 * page has grown meanwhile. Game Master only.
 * @param {{page?: 'party'|'chargen'|'tables'}} [options]
 */
export const openDashboard = async ({ page } = {}) => {
  if (!game.user.isGM) {
    ui.notifications.warn('PUMPKINCOACH.Dashboard.GMOnly', { localize: true })
    return null
  }
  dashboard ??= new Dashboard()
  // Left on the Damage page while Damage and Wounds is off, it opens on Party: the rail has no tab for it.
  const stale = dashboard.tabGroups.page === 'damage' && !damageOn()
  const want = ['party', 'chargen', 'tables'].includes(page) ? page : (stale ? 'party' : null)
  if (dashboard.rendered) {
    // Brought forward and drawn again, all but the Damage page, which is patched in place instead so
    // what the GM typed and ticked there stays (syncDamageTargets; Foundry review #7).
    await dashboard.render({ force: true, parts: Object.keys(Dashboard.PARTS).filter(part => part !== 'damage') })
    dashboard.syncDamageTargets()
    if (want && want !== dashboard.tabGroups.page) dashboard.changeTab(want, 'page')
    else dashboard.fitPage()
    return dashboard
  }
  if (want) dashboard.tabGroups.page = want
  // Opened anew, its Tables page starts on Your tables: a tab picked is kept only while it stays open.
  dashboard.tabGroups.tables = Dashboard.TABS.tables.initial
  await dashboard.render({ force: true, position: sizeOfPage(dashboard.tabGroups.page ?? 'party') })
  dashboard.fitPage({ center: true })
  return dashboard
}

/** The open dashboard, for the probes; null when none. */
export const currentDashboard = () => dashboard?.rendered ? dashboard : null

/** Redraw the Party page soon and once. */
export const refreshParty = () => { if (dashboard?.rendered) dashboard.party.queueRender() }

/**
 * The user's dashboard theme changed (settings.mjs): an open dashboard, the toolbar button and every open
 * window in the user's own theme (sheet/theme.mjs UserThemed) wear it, nothing drawn again.
 */
export const refreshDashboardTheme = () => {
  if (dashboard?.rendered) dashboard.applyTheme()
  redressUserThemed()
  const button = document.getElementById(DASHBOARD_BUTTON_ID)
  if (button) dressDashboardButton(button)
}

/** Redraw the CharGen page soon and once: one of its settings changed, here or in another GM's tab (settings.mjs). */
export const refreshChargenPage = foundry.utils.debounce(() => { if (dashboard?.rendered) dashboard.render({ parts: ['chargen'] }) }, 150)

/** Redraw the Tables page soon and once. */
export const refreshTables = foundry.utils.debounce(() => { if (dashboard?.rendered) dashboard.render({ parts: ['tables'] }) }, 150)

/**
 * The Damage page as its When says: the test's Virtue and what a success does, and the line about a
 * test's card, only with Ask for a test first; the line about nobody ticked only without; the button's
 * words to match. Drawn hidden for Apply at once, the page's first choice.
 */
const showDamageMode = page => {
  if (!page) return
  const test = page.querySelector('[name=when]')?.value === 'test'
  for (const el of page.querySelectorAll('.pc-damage-test')) el.hidden = !test
  for (const el of page.querySelectorAll('.pc-damage-now')) el.hidden = test
  const label = page.querySelector('.pc-damage-roll-label')
  if (label) label.textContent = L(test ? 'PUMPKINCOACH.Defend.Ask' : 'PUMPKINCOACH.Damage.Roll')
}

/** Bring the Damage page's ticks up to date soon and once (Dashboard syncDamageTargets). */
export const refreshDamageTargets = foundry.utils.debounce(() => { if (dashboard?.rendered) dashboard.syncDamageTargets() }, 150)

/**
 * The Damage and Wounds switch has changed (settings.mjs; Foundry review #6): an open dashboard's rail
 * gains or loses the Damage page. Switched off while that page is shown, the window turns to Party
 * first, taking Party's size as a turn of the page does. Every client runs it; a player has no dashboard.
 */
export const refreshDamagePage = () => {
  if (!dashboard?.rendered) return
  if (!damageOn() && dashboard.tabGroups.page === 'damage') dashboard.changeTab('party', 'page')
  dashboard.render({ parts: ['rail'] })
}

/** The dashboard switch is off (settings.mjs): an open dashboard closes, as its button goes. */
export const closeDashboard = () => dashboard?.rendered ? dashboard.close() : null

export const DASHBOARD_BUTTON_ID = 'pumpkin-coach-dashboard-button'

/** The button's colours: the GM's own dashboard theme (sheet/theme.mjs), on every change of it. */
const dressDashboardButton = button => {
  button.className = `pc-dashboard-button pc-themed pc-theme-${dashboardTheme()}`
}

/**
 * The one button that opens it (docs/design.md, "The dashboard's button"): Base Knavery's, ported whole
 * with the crown, a square at the top of core's left toolbar, in the column's own flow before the scene
 * controls, so they move down for it rather than being covered. The controls draw only their own
 * element again, so it stays. It has no label, so its name is its tooltip, to the right. For a Game
 * Master, while the dashboard is on.
 */
export const placeDashboardButton = () => {
  const existing = document.getElementById(DASHBOARD_BUTTON_ID)
  if (!game.user?.isGM || !dashboardEnabled()) {
    existing?.remove()
    return
  }
  const column = document.getElementById('ui-left-column-1')
  if (!column || existing) return
  const button = document.createElement('button')
  button.type = 'button'
  button.id = DASHBOARD_BUTTON_ID
  dressDashboardButton(button)
  const title = L('PUMPKINCOACH.Dashboard.Title')
  button.setAttribute('aria-label', title)
  button.dataset.tooltipText = title
  button.dataset.tooltipDirection = 'RIGHT'
  const icon = document.createElement('i')
  icon.className = 'fa-solid fa-crown'
  icon.setAttribute('inert', '')
  button.append(icon)
  button.addEventListener('click', () => {
    openDashboard().catch(err => {
      console.error('Pumpkin Coach | the dashboard could not open', err)
      ui.notifications.error('PUMPKINCOACH.Dashboard.Failed', { localize: true })
    })
  })
  column.prepend(button)
}

/**
 * The button on the scene controls' render and at `ready`, and the hooks that keep an open
 * dashboard current. They fire on every client and cost a property read where no dashboard is open.
 */
export const registerDashboard = () => {
  // The Tables page lists the world's tables; the CharGen page's choices and the Party's Gifts, Fairy
  // Godmothers and curses are named from their rows (Foundry review #13: those two kept the old names).
  const worldTable = doc => !doc?.pack
  const namesChanged = () => { refreshChargenPage(); refreshParty() }
  for (const hook of ['createRollTable', 'deleteRollTable']) Hooks.on(hook, doc => { if (worldTable(doc)) { refreshTables(); namesChanged() } })
  Hooks.on('updateRollTable', (doc, changes) => { if (worldTable(doc) && ('name' in (changes ?? {}) || 'flags' in (changes ?? {}))) { refreshTables(); namesChanged() } })
  for (const hook of ['createTableResult', 'updateTableResult', 'deleteTableResult']) Hooks.on(hook, result => { if (worldTable(result)) namesChanged() })
  const princess = actor => actor?.type === 'character'
  // The Damage page's list follows a Princess made, renamed, moved or deleted, and another character's
  // sidebar actor made, renamed, moved or deleted (its tokens' fold, the Attacker select); not every change, since its own hits change
  // Heart Points. A token's own actor never names a row: its token does.
  const listed = actor => ['character', 'npc'].includes(actor?.type) && !actor.isToken
  Hooks.on('createActor', actor => {
    // Another character made joins the Attacker select (sheet/attacker-picker.mjs).
    if (listed(actor)) refreshDamageTargets()
    if (princess(actor)) refreshParty()
  })
  // ...and the Attack select, a character's attacks: a thing or feature of theirs made, changed or deleted.
  const attackOf = item => item?.parent?.documentName === 'Actor' && item.parent.type === 'npc'
  Hooks.on('createItem', item => { if (attackOf(item)) refreshDamageTargets() })
  Hooks.on('updateItem', (item, changes) => { if (attackOf(item) && ['name', 'system', 'sort', 'flags'].some(k => k in (changes ?? {}))) refreshDamageTargets() })
  Hooks.on('deleteItem', item => { if (attackOf(item)) refreshDamageTargets() })
  Hooks.on('updateActor', (actor, changes) => {
    if (listed(actor) && ('name' in (changes ?? {}) || 'folder' in (changes ?? {}))) refreshDamageTargets()
    if (princess(actor)) refreshParty()
  })
  Hooks.on('deleteActor', actor => {
    if (listed(actor)) refreshDamageTargets()
    if (princess(actor)) refreshParty()
  })
  // ...and the tokens on the scene the GM views: one placed, renamed, relinked or removed; another scene viewed.
  const onView = token => Boolean(token?.parent) && token.parent === canvas?.scene
  Hooks.on('createToken', token => { if (onView(token)) refreshDamageTargets() })
  Hooks.on('updateToken', (token, changes) => { if (onView(token) && ['name', 'actorId', 'actorLink'].some(k => k in (changes ?? {}))) refreshDamageTargets() })
  Hooks.on('deleteToken', token => { if (onView(token)) refreshDamageTargets() })
  for (const hook of ['canvasReady', 'canvasTearDown']) Hooks.on(hook, () => refreshDamageTargets())
  // ...and the In combat fold: a combat begun, ended or changed, a combatant added or taken off, and
  // another combat shown in the tracker (its render; the patch changes nothing when nothing changed).
  for (const hook of ['createCombat', 'updateCombat', 'deleteCombat', 'createCombatant', 'updateCombatant', 'deleteCombatant', 'renderCombatTracker']) Hooks.on(hook, () => refreshDamageTargets())
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(hook, item => { if (princess(item.parent)) refreshParty() })
  for (const hook of ['createFolder', 'updateFolder', 'deleteFolder']) Hooks.on(hook, folder => { if (folder?.type === 'Actor') { refreshParty(); refreshDamageTargets() } })
  // Who plays whom: a player assigned, renamed, given another role, added or deleted.
  Hooks.on('updateUser', (_user, changes) => { if (['character', 'name', 'role'].some(k => k in (changes ?? {}))) refreshParty() })
  for (const hook of ['createUser', 'deleteUser']) Hooks.on(hook, () => refreshParty())
  Hooks.on('renderSceneControls', placeDashboardButton)
  Hooks.once('ready', placeDashboardButton)
  // The Party folder by default, and a new Princess filed into it (party.mjs).
  Hooks.once('ready', () => ensurePartyFolder().catch(err => console.warn('Pumpkin Coach | the Party folder could not be made', err)))
  Hooks.on('preCreateActor', (actor, data, options) => fileNewPrincess(actor, data, options))
}
