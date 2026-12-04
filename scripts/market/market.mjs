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
import { plainText, strings, worldServices } from '../chargen/create.mjs'
import { TABLES, kitLine } from '../chargen/rules.mjs'
import { ITEM_TYPES, slotsOf as slotsOfSystem } from '../system-fields.mjs'
import { canUseMode, inMode } from '../sheet/chargen-mode.mjs'
import { giftRows } from '../sheet/gift-view.mjs'
import { priceInText, slugOf, tierLegend, wholePrice } from './prices.mjs'
import { MARKET_PREFIX, boughtItem, stockFromTables } from './stock.mjs'
import { stackableSource } from '../give/offer-state.mjs'
import { usesOf } from '../chargen/order.mjs'
import { whisperTo } from '../whisper.mjs'
import { postedCard } from '../sheet/roll-cards.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** The catalogue's name for the book's price tiers, which the shop shows as its legend. */
export const PRICES_TABLE = 'Gear Prices'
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

/** The GM sets, or with a blank price forgets, the price of an item by its name. */
export const setPrice = async (name, price) => {
  if (!maySetPrices()) return
  const key = slugOf(name)
  if (!key) return
  const prices = priceOverrides()
  if (price == null || String(price).trim() === '') delete prices[key]
  else prices[key] = wholePrice(price)
  await game.settings.set(SYSTEM_ID, SETTINGS.marketPrices, prices)
}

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

/** A price in an item's own cost field: its leading number, or the number before "sp"; null when none. */
const costOf = item => {
  const raw = String(item?.system?.cost ?? '').trim()
  if (!raw) return null
  const lead = raw.match(/^(\d+)/)
  return lead ? wholePrice(lead[1]) : priceInText(raw).price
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
        slots: slotsOfSystem(item.system),
        damage: null,
        armor: null,
        quantity: 1,
        price: costOf(item),
        data: item.toObject()
      })
    } else if (r.name?.trim() || plainText(r.description)) {
      rows.push({ name: r.name?.trim() || plainText(r.description), description: r.name?.trim() ? plainText(r.description) : '', range: r.range })
    }
  }
  return { id: table.id, label: table.name.slice(MARKET_PREFIX.length).trim() || table.name, rows, linked }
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
    const own = overrides
    aisle.items.push(...m.linked.map(i => ({ ...i, price: own[slugOf(i.name)] != null && own[slugOf(i.name)] !== '' ? wholePrice(own[slugOf(i.name)]) : wholePrice(i.price ?? 5) })))
  }
  return aisles
}

/** The book's price tiers from the GM's table, for the legend; [] until it is built. */
export const priceLegend = () => tierLegend(worldServices().rows(PRICES_TABLE) ?? [])

/** A price as the item's cost field says it. */
const costText = n => F('PUMPKINCOACH.Market.CostText', { n })

/** The Item data a stock item becomes in the purse: a linked item's own, else one built like the generator's. */
const purchaseData = stock => {
  if (stock.data) {
    const data = foundry.utils.deepClone(stock.data)
    delete data._id
    delete data.folder
    delete data.ownership
    // To the bottom of her list (main.mjs preCreateItem), not the place it had among the world's items.
    data.sort = 0
    data.system = { ...(data.system ?? {}), quantity: 1, cost: costText(stock.price) }
    data.flags = { ...(data.flags ?? {}), [FLAG_SCOPE]: { ...(data.flags?.[FLAG_SCOPE] ?? {}), source: 'market' } }
    // A Dropped Item Pile's "where" note never comes with a thing bought (piles/pile-rules.mjs).
    delete data.flags[FLAG_SCOPE].droppedAt
    return data
  }
  return itemData([boughtItem(stock, { cost: costText(stock.price) })], strings())[0]
}

/**
 * The item lands in her purse: one more of a thing she has by that name (bought, given or her own,
 * never a creation step's), else a new one. A consumable is never stacked: it has uses, not a
 * quantity, so each one bought is a thing of its own.
 */
const addToPurse = async (actor, stock) => {
  const data = purchaseData(stock)
  const name = data.name.trim().toLowerCase()
  const had = usesOf(data) ? null : actor.items.find(i => i.type === 'item' && !i.getFlag(FLAG_SCOPE, 'coins') && stackableSource(i.getFlag(FLAG_SCOPE, 'source')) && !usesOf(i) && i.name.trim().toLowerCase() === name)
  if (had) return had.update({ 'system.quantity': (Number(had.system.quantity) || 0) + 1 }, SILENT())
  return actor.createEmbeddedDocuments('Item', [data], SILENT())
}

/** A note to the GM and her owners, which each reader reads in their own language (sheet/roll-cards.mjs). */
const tell = async (actor, item, { free, cost }) => {
  const { html, flag } = await postedCard('market-note', { kind: free ? 'took' : 'bought', name: actor.name, item: item.name, cost })
  const Message = CONFIG.ChatMessage.documentClass
  return Message.create({
    speaker: Message.getSpeaker({ actor }),
    whisper: whisperTo(game.users.filter(u => u.isGM || actor.testUserPermission(u, 'OWNER')).map(u => u.id)),
    content: html,
    flags: { [FLAG_SCOPE]: { card: flag, market: { actorId: actor.id, item: item.name, key: item.key } } }
  })
}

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
    await addToPurse(actor, item)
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
