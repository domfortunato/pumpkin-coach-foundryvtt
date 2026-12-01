#!/usr/bin/env node
/* global game, document, foundry */
// dev:market: the marketplace on the built tables. The shop button at the foot of the Actors sidebar
// opens it; its stock has the kit, the purse, weapons, armor and every Gift's items as aisles, all
// priced, and a "Market: …" table of the GM's joins as an aisle of its own. Buy, clicked for a rolled
// Princess, takes her coins and adds the item, flagged as bought; a second of the same stacks; the
// GM's Take costs nothing; a price the GM sets wins (and is put back). Invented rows only, for the
// GM's table: nothing from the books is printed.
import { PROBE_TAG, systemScript, probe, rolledPrincess, scaled, sidebarTab, sweep, until } from './lib.mjs'

const p = probe('dev:market', { watchdogMs: 300000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))
  const market = systemScript('market/market.mjs')

  // A Market table of the GM's, in kitchen words.
  const tableId = await page.evaluate(async (tag) => (await foundry.documents.RollTable.create({
    name: `Market: ${tag} pantry`,
    formula: '1d2',
    results: [
      { type: 'text', name: 'Copper ladle', range: [1, 1], weight: 1 },
      { type: 'text', name: 'Tin cup', range: [2, 2], weight: 1 }
    ]
  })).id, PROBE_TAG)
  p.cleanup(() => page.evaluate((id) => game.tables.get(id)?.delete(), tableId))

  const id = await rolledPrincess(p, page, 'shopper')
  if (!id) throw new Error('the generator made no Princess to shop for')

  const stock = await page.evaluate(async ({ market, tableId }) => {
    const { marketStock } = await import(market)
    const aisles = await marketStock()
    const by = Object.fromEntries(aisles.map(a => [a.id, a.items.length]))
    return {
      core: ['kit', 'purse', 'weapons', 'armor'].map(k => by[k] ?? 0),
      gifts: aisles.filter(a => /^gift-\d+$/.test(a.id) && a.items.length).length,
      mine: aisles.find(a => a.id === `market-${tableId}` || a.label?.includes('pantry'))?.items.length ?? 0,
      unpriced: aisles.flatMap(a => a.items).filter(i => !(Number(i.price) >= 0)).length
    }
  }, { market, tableId })
  p.check(stock.core.every(n => n > 0), 'the kit, purse, weapons and armor aisles are stocked', stock.core)
  p.check(stock.gifts === 11, "every Gift's items are an aisle (11)", stock.gifts)
  p.check(stock.mine === 2, "the GM's Market table is an aisle with its two rows", stock.mine)
  p.check(stock.unpriced === 0, 'every item has a price', stock.unpriced)

  // The window, from the Actors sidebar, opened on her; then Buy, clicked.
  await sidebarTab(page, 'actors')
  const opener = page.locator('#sidebar .pumpkin-coach-market-open').first()
  await opener.waitFor({ state: 'visible', timeout: scaled(15000) })
  p.check(true, 'the Actors sidebar has the shop button for the GM')
  await page.evaluate((id) => game.pumpkinCoach.openMarket(game.actors.get(id)), id)
  const win = page.locator('#pumpkin-coach-market')
  await win.waitFor({ state: 'visible', timeout: scaled(15000) })
  const purse = () => page.evaluate(async ({ id, market }) => {
    const { coinsOf } = await import(market)
    const a = game.actors.get(id)
    return { coins: coinsOf(a), items: a.items.size, bought: a.items.filter(i => i.getFlag('pumpkin-coach', 'source') === 'market').reduce((n, i) => n + Number(i.system.quantity || 1), 0) }
  }, { id, market })
  const before = await purse()
  p.check(before.coins > 0, 'she has coins from her kit to spend', before.coins)
  await page.evaluate(() => document.querySelectorAll('#pumpkin-coach-market details').forEach(d => { d.open = true }))
  const buy = win.locator('button[data-action="buy"]:not([disabled])').first()
  await buy.click({ timeout: scaled(10000) })
  // The coins go first and the item follows: wait for both.
  const after = await until(page, async ({ id, market, coins, bought }) => {
    const { coinsOf } = await import(market)
    const a = game.actors.get(id)
    const now = a.items.filter(i => i.getFlag('pumpkin-coach', 'source') === 'market').reduce((n, i) => n + Number(i.system.quantity || 1), 0)
    return coinsOf(a) < coins && now > bought ? true : null
  }, { id, market, coins: before.coins, bought: before.bought }, { timeout: 10000 })
  const bought = await purse()
  p.check(after && bought.bought === before.bought + 1, 'Buy, clicked, takes her coins and adds the item as bought', { coins: [before.coins, bought.coins], bought: bought.bought })

  // Through the API: the same thing twice stacks; the GM's Take is free; the GM's price wins.
  const api = await page.evaluate(async ({ id, market, tableId }) => {
    const { marketStock, buy, coinsOf, priceOverrides, setPrice } = await import(market)
    const a = () => game.actors.get(id)
    const cup = (await marketStock()).find(x => x.id === `market-${tableId}` || x.label?.includes('pantry')).items.find(i => i.name === 'Tin cup')
    const coins0 = coinsOf(a())
    await buy(a(), cup, { free: true })
    await buy(a(), cup, { free: true })
    const cups = a().items.filter(i => i.name === 'Tin cup')
    const out = { free: coinsOf(a()) === coins0, stacked: cups.length === 1 && Number(cups[0]?.system.quantity) === 2 }
    // The note keeps its facts, so each reader reads it in their own language (sheet/roll-cards.mjs).
    const note = game.messages.contents.slice(-3).reverse().find(m => m.getFlag('pumpkin-coach', 'card')?.name === 'market-note')
    out.noteFacts = note?.getFlag('pumpkin-coach', 'card').data?.kind === 'took' && note.getFlag('pumpkin-coach', 'card').data.item === 'Tin cup'
    const was = priceOverrides()
    try {
      await setPrice(cup.name, 3)
      const again = (await marketStock()).flatMap(x => x.items).find(i => i.name === 'Tin cup')
      out.price = again?.price
    } finally {
      await game.settings.set('pumpkin-coach', 'market-prices', was)
    }
    out.restored = JSON.stringify(priceOverrides()) === JSON.stringify(was)
    return out
  }, { id, market, tableId })
  p.check(api.free, "the GM's Take costs nothing")
  p.check(api.noteFacts, "the market's note keeps its facts (took, the item), for every reader's own language", api.noteFacts)
  p.check(api.stacked, 'a second of the same bought thing stacks onto the first')
  p.check(api.price === 3 && api.restored, "a price the GM sets wins (and the GM's prices are put back)", { price: api.price, restored: api.restored })
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-market')?.close())
} catch (err) {
  await p.threw(err)
}
await p.finish()
