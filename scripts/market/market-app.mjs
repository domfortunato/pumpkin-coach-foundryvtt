/* global Hooks, foundry, game, ui */
/**
 * The marketplace window: the Princess shopping (one the user owns), her coins, a search box, the
 * book's price tiers as a legend when the GM has built them, and the aisles (stock.mjs), each item
 * with its slots, its price (the GM can set it here, by the item's name) and Buy, or Take for those
 * who take without paying (market.mjs). One purchase at a time: two quick clicks would both pass
 * the coin check.
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { openFrom } from '../sheet/host-window.mjs'
import { aisleLabel, buy, canShopFor, coinItem, coinsOf, marketStock, maySetPrices, mayShop, mayTakeFree, priceLegend, setPrice } from './market.mjs'
import { filterStock, stockArmor } from './stock.mjs'
import { armorLine } from '../system-fields.mjs'
import { dressElement } from '../sheet/theme.mjs'

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api

export const MARKET_ID = 'pumpkin-coach-market'

/**
 * The words before and after a price, as the language puts them ("{n} sp"): the GM's price is a box,
 * so the line is split around the number rather than formatted whole.
 */
const unitAround = () => {
  const [before = '', after = ''] = game.i18n.localize('PUMPKINCOACH.Market.CostText').split('{n}')
  return { unitBefore: before.trim(), unitAfter: after.trim() }
}

export class MarketApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: MARKET_ID,
    classes: ['pumpkin-coach', 'pc-market', 'themed', 'theme-light'],
    window: { title: 'PUMPKINCOACH.Market.Title', icon: 'fa-solid fa-store', resizable: true },
    position: { width: 680, height: 720 },
    actions: {
      buy: MarketApp.#onBuy,
      take: MarketApp.#onTake
    }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/market.hbs`, scrollable: ['.pc-market-list'] }
  }

  #actorId = null
  #query = ''
  #busy = false
  /** The stock as last shown, flat, by key. */
  #stock = new Map()

  /**
   * The one shop window, kept and reused as the dashboard is (Foundry review #9: core lists a window
   * only once its first render ends, so two quick opens made two), for `actor` when given, a child of
   * the sheet it was opened from (host-window.mjs).
   */
  static #instance = null

  static open (actor = null, { from = null } = {}) {
    if (!mayShop()) {
      ui.notifications.warn('PUMPKINCOACH.Market.Closed', { localize: true })
      return null
    }
    MarketApp.#instance ??= new MarketApp()
    const app = MarketApp.#instance
    if (actor) app.#actorId = actor.id
    return openFrom(app, from)
  }

  /** Closed, it forgets its search: opened again, it starts empty, as a new window's did. */
  _onClose (options) {
    super._onClose(options)
    this.#query = ''
  }

  /** The Princess shopping, when the user still owns her. */
  get actor () {
    const actor = this.#actorId ? game.actors.get(this.#actorId) : null
    return actor && canShopFor(actor) ? actor : null
  }

  /** The id of the Princess the shop was last drawn for, for the hooks that draw it again (registerMarketHooks). */
  get shopperId () {
    return this.#actorId
  }

  #renderOnBlur = false

  /**
   * Draw again soon and once, for a change made elsewhere (Foundry review #6). Not during a purchase,
   * whose own render follows it; not while the user is typing in the search or a price box, whose
   * focus and half-typed price a redraw would lose: then it runs when the focus leaves, as the
   * dashboard's Party page waits for a note.
   */
  queueRender = foundry.utils.debounce(() => {
    if (!this.rendered || this.#busy) return
    const active = this.element.ownerDocument?.activeElement
    if (active?.matches?.('input, select') && this.element.contains(active)) {
      this.#renderOnBlur = true
      return
    }
    this.#renderOnBlur = false
    this.render()
  }, 150)

  async _onFirstRender (context, options) {
    await super._onFirstRender(context, options)
    this.element.addEventListener('focusout', () => { if (this.#renderOnBlur) this.queueRender() })
  }

  /** The Princesses this user may shop for, by name. */
  #shoppers () {
    return game.actors.filter(a => a.type === 'character' && canShopFor(a)).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
  }

  async _prepareContext () {
    const shoppers = this.#shoppers()
    const actor = this.actor ?? shoppers[0] ?? null
    this.#actorId = actor?.id ?? null
    const coins = actor ? coinsOf(actor) : null
    const canTake = actor ? mayTakeFree(actor) : false
    this.#stock = new Map()
    const aisles = filterStock(await marketStock(), this.#query).map(a => ({
      id: a.id,
      label: aisleLabel(a),
      items: a.items.map(i => {
        this.#stock.set(i.key, i)
        const affordable = coins != null && coins >= i.price
        // An armor's or a shield's row ends with the Armor it gives (docs/design.md, The Armor line).
        const armorText = armorLine(stockArmor(i), (k, d) => game.i18n.format(k, d))
        return { ...i, armorText, search: `${i.name} ${i.description}`.toLowerCase(), buyDisabled: this.#busy || !actor || !affordable, takeDisabled: this.#busy || !actor }
      })
    }))
    return {
      actors: shoppers.map(a => ({ id: a.id, name: a.name, selected: a.id === actor?.id })),
      actor: actor ? { id: actor.id, name: actor.name } : null,
      coins,
      hasCoins: coins != null,
      coinName: actor ? coinItem(actor)?.name ?? '' : '',
      aisles,
      empty: !aisles.length,
      canTake,
      canPrice: maySetPrices(),
      ...unitAround(),
      legend: priceLegend(),
      query: this.#query,
      busy: this.#busy
    }
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    // The shop wears the theme of the Princess it is shopping for (sheet/theme.mjs).
    dressElement(this.element, this.actor)
    const el = this.element
    el.querySelector('select.pc-market-actor')?.addEventListener('change', event => {
      this.#actorId = event.target.value
      this.render()
    })
    // The search box filters the rows shown, without a render; a render keeps the query.
    const search = el.querySelector('input.pc-market-search')
    search?.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault() })
    search?.addEventListener('input', () => {
      this.#query = search.value
      this.#filterRows()
    })
    for (const input of el.querySelectorAll('input.pc-market-price-input')) {
      // The setting's onChange queues every open shop's redraw (settings.mjs), this one's too, which waits
      // while a box has the focus; a box keeps its focus across a redraw by its name. A price that could
      // not be written is told by core; it is logged here, not left a rejection nobody heard.
      input.addEventListener('change', () => {
        setPrice(input.dataset.name, input.value).catch(err => console.error('Pumpkin Coach | the price was not saved', err))
      })
    }
  }

  #filterRows () {
    const q = this.#query.trim().toLowerCase()
    for (const aisle of this.element.querySelectorAll('details.pc-aisle')) {
      let any = false
      for (const row of aisle.querySelectorAll('.pc-market-row')) {
        row.hidden = Boolean(q) && !row.dataset.search.includes(q)
        any ||= !row.hidden
      }
      aisle.hidden = !any
    }
  }

  static #onBuy (_event, target) {
    return this.#acquire(target, false)
  }

  static #onTake (_event, target) {
    return this.#acquire(target, true)
  }

  async #acquire (target, free) {
    if (this.#busy) return
    const actor = this.actor
    const item = this.#stock.get(target.closest('[data-key]')?.dataset.key)
    if (!actor || !item) return
    this.#busy = true
    await this.render()
    try {
      await buy(actor, item, { free })
    } catch (err) {
      console.error('Pumpkin Coach | the purchase failed', err)
      ui.notifications.error('PUMPKINCOACH.Market.Failed', { localize: true })
    } finally {
      this.#busy = false
      await this.render()
    }
  }
}

/**
 * The hooks that keep an open shop current (Foundry review #6; it showed the coins and stock it opened
 * with): the shopper's things (her coins), the Princesses this user may shop for (made, renamed, given
 * or taken away, deleted), and the world's roll tables the stock is read from. Registered once; each
 * draws only a shop already open, never opens one, and costs a lookup where none is.
 */
export const registerMarketHooks = () => {
  const shop = () => {
    const app = foundry.applications.instances.get(MARKET_ID)
    return app?.rendered ? app : null
  }
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) {
    Hooks.on(hook, item => {
      const app = shop()
      if (app && item.parent && item.parent === app.actor) app.queueRender()
    })
  }
  const princess = actor => actor?.type === 'character'
  Hooks.on('createActor', actor => { if (princess(actor)) shop()?.queueRender() })
  Hooks.on('deleteActor', actor => { if (princess(actor)) shop()?.queueRender() })
  // Her own changes may be her theme or her creation mode (Take); another's, only who may shop for her.
  Hooks.on('updateActor', (actor, changes) => {
    const app = shop()
    if (!app || !princess(actor)) return
    if (actor.id === app.shopperId || 'name' in (changes ?? {}) || 'ownership' in (changes ?? {})) app.queueRender()
  })
  const worldTable = table => Boolean(table) && !table.pack
  for (const hook of ['createRollTable', 'updateRollTable', 'deleteRollTable']) {
    Hooks.on(hook, table => { if (worldTable(table)) shop()?.queueRender() })
  }
  // A table's rows are documents of their own: adding, editing or removing one fires these, not updateRollTable.
  for (const hook of ['createTableResult', 'updateTableResult', 'deleteTableResult']) {
    Hooks.on(hook, result => { if (worldTable(result?.parent)) shop()?.queueRender() })
  }
}
