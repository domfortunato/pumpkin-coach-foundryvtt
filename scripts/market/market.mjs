/* global CONFIG, foundry, game, ui */
/**
 * The marketplace on Foundry: the stock out of this world's tables (stock.mjs), priced (prices.mjs),
 * and a purchase: a Princess pays in coins from her purse (the kit's coin item), the item lands in
 * her purse, and the Game Master is told. The GM takes anything without paying, and so does a
 * Princess in creation mode, when her user may use it: she is still packing. Nothing is written for
 * a Princess the user does not own; the server enforces that too.
 */
import { FLAG_SCOPE, SYSTEM_ID, SETTINGS, mayWriteWorld } from '../constants.mjs'
import { itemData } from '../chargen/fields.mjs'
import { strings } from '../chargen/create.mjs'
import { isRealResult, plainText, rowOf, worldServices } from '../rulebook/world-rows.mjs'
import { TABLES, kitLine } from '../chargen/rules.mjs'
import { ITEM_TYPES, slotsOf } from '../system-fields.mjs'
import { canUseMode, inMode } from '../sheet/chargen-mode.mjs'
import { giftRows } from '../sheet/gift-view.mjs'
import { PRICES_TABLE, priceInCost, priceOf, slugOf, tierLegend, wholePrice } from './prices.mjs'
import { MARKET_PREFIX, boughtItem, marketLabel, stockFromTables } from './stock.mjs'
import { landingData, stackOnto } from '../give/offer-state.mjs'
import { whisperCard } from '../sheet/roll-cards.mjs'
import { serial } from '../serial.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** A purchase is told to the GM on its own card, so the change log stays out of its writes (changelog/). */
const SILENT = () => ({ pcSilent: true })

export const marketEnabled = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.market))
export const playersMayShop = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.playerMarket))
/** Who may open the shop: the GM; players when the GM lets them. */
export const mayShop = () => marketEnabled() && (game.user.isGM || playersMayShop())
/** Who may buy for a Princess: someone who may shop and owns her. */
export const canShopFor = actor => mayShop() && Boolean(actor?.isOwner)
/** Who takes without paying: the GM, and a Princess in creation mode whose user may use it. */
export const mayTakeFree = actor => game.user.isGM || (inMode(actor) && canUseMode(actor))

/** The GM's prices, by item name slug. */
export const priceOverrides = () => foundry.utils.deepClone(game.settings.get(SYSTEM_ID, SETTINGS.marketPrices) ?? {})

/** Who sets prices: a GM whose role may write the world's settings (core's SETTINGS_MODIFY), where they are kept. */
export const maySetPrices = () => mayWriteWorld()

/**
 * The GM sets, or with a blank price forgets, the price of an item by its name. One at a time
 * (serial.mjs): each reads the prices only once the one before has written them, so two prices set
 * within one round trip cannot each write a stale list, the first lost (Foundry review #9).
 */
export const setPrice = (name, price) => serial('market-prices', async () => {
  if (!maySetPrices()) return
  const key = slugOf(name)
  if (!key) return
  const prices = priceOverrides()
  if (price == null || String(price).trim() === '') delete prices[key]
  else prices[key] = wholePrice(price)
  await game.settings.set(SYSTEM_ID, SETTINGS.marketPrices, prices)
})

/** What the kit's dice line is called in the GM's table: the name of the coins. */
export const kitCoinName = () => {
  for (const r of worldServices().rows(TABLES.kit) ?? []) {
    const line = kitLine(r.name)
    if (line.formula) return line.name
  }
  return null
}

/** The Princess's coins: the kit item flagged as coins, else the item named as the kit's dice line; null when she has none. */
export const coinItem = actor => {
  const flagged = actor.items.find(i => i.getFlag(FLAG_SCOPE, 'coins'))
  if (flagged) return flagged
  const name = kitCoinName()?.toLowerCase()
  return name ? actor.items.find(i => i.type === 'item' && i.name.trim().toLowerCase() === name) ?? null : null
}

/** How many coins she has, or null when she has no coin item at all. */
export const coinsOf = actor => {
  const coin = coinItem(actor)
  return coin ? Number(coin.system.quantity) || 0 : null
}

/** The Gifts' names by number, for the Gift aisles' labels. */
const giftNames = () => {
  const names = []
  for (const r of giftRows()) names[r.n - 1] = r.name
  return names
}

/**
 * A GM's "Market: <aisle>" table as an aisle: a text row is read like a purse entry (a price named
 * in it taken out); a row that links an Item sells that item, at its cost. Only gear is sold: a
 * linked feature (a talent, an ability) is not a thing to carry, and lands in no purse.
 */
const marketAisle = async table => {
  const rows = []
  const linked = []
  for (const r of [...table.results].sort((a, b) => a.range[0] - b.range[0])) {
    if (r.documentUuid) {
      // A compendium Item is fetched whole: the synchronous lookup gives only its index entry.
      const item = await foundry.utils.fromUuid(r.documentUuid).catch(() => null)
      if (item?.documentName !== 'Item' || item.type !== ITEM_TYPES.gear) continue
      linked.push({
        key: `market:${table.id}-${r.id}`,
        aisle: 'market',
        name: item.name,
        description: plainText(item.system?.description),
        slots: slotsOf(item.system),
        damage: null,
        armor: null,
        quantity: 1,
        price: priceInCost(item.system?.cost),
        data: item.toObject()
      })
    } else if (isRealResult(r)) rows.push(rowOf(r))
  }
  return { id: table.id, label: marketLabel(table.name), rows, linked }
}

/** The shop's stock out of this world's tables, as aisles, priced. */
export const marketStock = async () => {
  const { rows } = worldServices()
  const market = await Promise.all(game.tables.filter(t => t.name.startsWith(MARKET_PREFIX)).map(marketAisle))
  const overrides = priceOverrides()
  const aisles = stockFromTables({
    kit: rows(TABLES.kit) ?? [],
    purse: TABLES.purse.map(n => rows(n) ?? []),
    weapons: rows(TABLES.weapon) ?? [],
    armor: rows(TABLES.armor) ?? [],
    giftItems: rows(TABLES.giftItems) ?? [],
    giftNames: giftNames(),
    market
  }, overrides)
  // The linked items of the Market tables join their aisles, priced the same way.
  for (const m of market) {
    if (!m.linked.length) continue
    const id = `market-${m.id}`
    const aisle = aisles.find(a => a.id === id) ?? aisles[aisles.push({ id, label: m.label, items: [] }) - 1]
    aisle.items.push(...m.linked.map(i => ({ ...i, price: priceOf(i, overrides) })))
  }
  return aisles
}

/** The book's price tiers from the GM's table, for the legend; [] until it is built. */
export const priceLegend = () => tierLegend(worldServices().rows(PRICES_TABLE) ?? [])

/** A price as the item's cost field says it. */
const costText = n => F('PUMPKINCOACH.Market.CostText', { n })

/**
 * The Item data a stock item becomes in the purse. A linked item lands as a given one does
 * (give/offer-state.mjs landingData, flagged 'market': no id, to the bottom of her list, never the
 * coins flag, no Dropped Item Pile's "where" note), without the world's folder and ownership. A text
 * row is built like the generator's, with core's default picture written out (the one Foundry would
 * give it), so giving's stacking rule, which compares pictures, finds the same thing bought before.
 */
const purchaseData = stock => {
  if (stock.data) {
    const data = landingData(stock.data, { scope: FLAG_SCOPE, source: 'market' })
    delete data.folder
    delete data.ownership
    data.system = { ...(data.system ?? {}), quantity: 1, cost: costText(stock.price) }
    return data
  }
  const data = itemData([boughtItem(stock, { cost: costText(stock.price) })], strings())[0]
  return { ...data, img: data.img ?? CONFIG.Item.documentClass.getDefaultArtwork(data).img }
}

/**
 * The item lands in her purse: one more of the same thing she has, by giving's rule (give/offer-state.mjs
 * stackOnto: the same kind, name and picture; bought, given or her own, never a creation step's or
 * the coins; never a consumable, which has uses, not a quantity, nor a goodie), else a new one. Whether it
 * landed: a write another package stops answers with nothing, and throws nothing.
 */
const addToPurse = async (actor, stock) => {
  const data = purchaseData(stock)
  const had = stackOnto(actor.items, data, { scope: FLAG_SCOPE })
  if (had) return Boolean(await had.update({ 'system.quantity': (Number(had.system.quantity) || 0) + 1 }, SILENT()))
  return (await actor.createEmbeddedDocuments('Item', [data], SILENT())).length > 0
}

/** A note to the GM and her owners, which each reader reads in their own language (sheet/roll-cards.mjs). */
const tell = async (actor, item, { free, cost }) => whisperCard(actor, 'market-note', { kind: free ? 'took' : 'bought', name: actor.name, item: item.name, cost }, { market: { actorId: actor.id, item: item.name, key: item.key } })

/**
 * Buy a stock item for a Princess, or with `free` take it. The coins go first, so an item handed
 * over before a payment that then failed was never free; if the item cannot be added, the coins
 * come back.
 * @returns {Promise<boolean>} whether she has it now
 */
export const buy = async (actor, item, { free = false } = {}) => {
  if (!canShopFor(actor)) {
    ui.notifications.warn(mayShop() ? 'PUMPKINCOACH.Market.NotOwner' : 'PUMPKINCOACH.Market.Closed', { localize: true })
    return false
  }
  if (free && !mayTakeFree(actor)) {
    ui.notifications.warn('PUMPKINCOACH.Market.NoTake', { localize: true })
    return false
  }
  const cost = free ? 0 : wholePrice(item.price)
  const coin = coinItem(actor)
  const had = coin ? Number(coin.system.quantity) || 0 : 0
  if (cost > 0) {
    if (!coin) {
      ui.notifications.warn('PUMPKINCOACH.Market.NoCoins', { format: { name: actor.name } })
      return false
    }
    if (had < cost) {
      ui.notifications.warn('PUMPKINCOACH.Market.NotEnough', { format: { name: actor.name, have: had, item: item.name, cost } })
      return false
    }
    await coin.update({ 'system.quantity': had - cost }, SILENT())
  }
  try {
    // Stopped with no error (Foundry review #13: the coins went and nothing came), it failed all the same.
    if (!(await addToPurse(actor, item))) throw new Error(`${item.name} was not added to ${actor.name}'s Purse`)
  } catch (err) {
    if (cost > 0) await coin.update({ 'system.quantity': had }, SILENT())
    throw err
  }
  // She has it now: a note the server refuses is said in the console, never as the purchase failing.
  await tell(actor, item, { free, cost }).catch(err => console.warn('Pumpkin Coach | the market note could not be posted', err))
  return true
}

/** The aisle's name as the shop shows it. */
export const aisleLabel = aisle => {
  if (['kit', 'purse', 'weapons', 'armor'].includes(aisle.id)) return L(`PUMPKINCOACH.Market.Aisle.${aisle.id}`)
  if (aisle.id.startsWith('gift-')) return aisle.label ? F('PUMPKINCOACH.Market.GiftAisle', { gift: aisle.label }) : F('PUMPKINCOACH.Market.GiftAisleN', { n: aisle.n })
  return aisle.label ?? aisle.id
}
