/* global foundry, game, ui */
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
import { filterStock } from './stock.mjs'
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

  /** The one shop window, for `actor` when given, a child of the sheet it was opened from (host-window.mjs). */
  static open (actor = null, { from = null } = {}) {
    if (!mayShop()) {
      ui.notifications.warn('PUMPKINCOACH.Market.Closed', { localize: true })
      return null
    }
    const app = foundry.applications.instances.get(MARKET_ID) ?? new MarketApp()
    if (actor) app.#actorId = actor.id
    return openFrom(app, from)
  }

  /** The Princess shopping, when the user still owns her. */
  get actor () {
    const actor = this.#actorId ? game.actors.get(this.#actorId) : null
    return actor && canShopFor(actor) ? actor : null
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
        return { ...i, search: `${i.name} ${i.description}`.toLowerCase(), buyDisabled: this.#busy || !actor || !affordable, takeDisabled: this.#busy || !actor }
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
      // The setting's onChange draws every open shop again (main.mjs), this one too; the box keeps focus by its name.
      input.addEventListener('change', () => setPrice(input.dataset.name, input.value))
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
