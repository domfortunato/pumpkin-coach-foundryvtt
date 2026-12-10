#!/usr/bin/env node
/* global Node, game, document, foundry */
// dev:market: the marketplace on the built tables. The shop button at the foot of the Actors sidebar
// opens it; its stock has the kit, the purse, weapons, armor and every Gift's items as aisles, all
// priced, and a "Market: …" table of the GM's joins as an aisle of its own. Buy, clicked for a rolled
// Princess, takes her coins and adds the item, flagged as bought; a second of the same stacks; the
// GM's Take costs nothing; a price the GM sets wins (and is put back). The open shop is drawn again
// for her coins changed elsewhere and a row added to the GM's table, but not under the search box's
// focus. Invented rows only, for the GM's table: nothing from the books is printed.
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
      mine: aisles.find(a => a.id === `market-${tableId}`)?.items.length ?? 0,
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
  // At the top of the tab: the system's row stands before core's own header (main.mjs directoryActions).
  const atTop = await page.evaluate((cls) => {
    const b = document.querySelector(`#sidebar .${cls}`)
    const row = b?.closest('header.pc-directory-actions')
    const core = row?.parentElement?.querySelector('.directory-header:not(.pc-directory-actions)')
    return Boolean(row && core && (row.compareDocumentPosition(core) & Node.DOCUMENT_POSITION_FOLLOWING))
  }, 'pumpkin-coach-market-open')
  p.check(atTop, 'the Actors sidebar has the shop button for the GM, at the top above core\'s own buttons')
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
  // The armor aisle's rows end with the Armor each gives (the user's ask and pick, 2026-12-10; docs/design.md,
  // The Armor line): heavy armor 2, light armor and the shield 1, as the book has them; the weapons say none.
  const armorRows = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#pumpkin-coach-market details[data-sync="aisle-armor"] .pc-market-row')]
    const line = n => game.i18n.format('PUMPKINCOACH.Sheet.ArmorLine', { n })
    return {
      lines: rows.map(r => { const l = r.querySelector('.pc-market-name > .pc-armor-line:last-child'); return l ? l.textContent.trim() : null }),
      ones: line(1),
      twos: line(2),
      weapons: document.querySelectorAll('#pumpkin-coach-market details[data-sync="aisle-weapons"] .pc-armor-line').length
    }
  })
  p.check(armorRows.lines.length > 0 && armorRows.lines.every(l => l === armorRows.ones || l === armorRows.twos) && armorRows.lines.includes(armorRows.twos) && armorRows.weapons === 0,
    "each armor and shield in the Marketplace ends its row with the Armor it gives, and no weapon's does", armorRows)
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
    const cup = (await marketStock()).find(x => x.id === `market-${tableId}`).items.find(i => i.name === 'Tin cup')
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

  // The open shop is drawn again for a change made elsewhere (market-app.mjs registerMarketHooks): her
  // coins changed through the document, a row added to the GM's table. Not while the search box has the
  // focus: what is typed there stays, and so does the focus.
  const coinWas = await page.evaluate(async ({ id, market }) => {
    const { coinItem } = await import(market)
    const coin = coinItem(game.actors.get(id))
    return coin ? { id: coin.id, quantity: coin._source.system.quantity } : null
  }, { id, market })
  p.check(Boolean(coinWas), 'she has a coin item to count from', Boolean(coinWas))
  if (coinWas) {
    p.cleanup(() => page.evaluate(({ id, coin }) => game.actors.get(id)?.items.get(coin.id)?.update({ 'system.quantity': coin.quantity }), { id, coin: coinWas }))
    const coinsText = () => page.evaluate(() => document.querySelector('#pumpkin-coach-market .pc-market-coins')?.textContent.trim() ?? null)
    const shown = await coinsText()
    await page.evaluate(({ id, coin }) => game.actors.get(id).items.get(coin.id).update({ 'system.quantity': Number(coin.quantity || 0) + 5 }), { id, coin: coinWas })
    await page.waitForTimeout(scaled(600))
    const redrawn = await until(page, async ({ id, market }) => {
      const { coinsOf } = await import(market)
      const want = game.i18n.format('PUMPKINCOACH.Market.Coins', { n: coinsOf(game.actors.get(id)) })
      return document.querySelector('#pumpkin-coach-market .pc-market-coins')?.textContent.trim() === want || null
    }, { id, market }, { timeout: 3000 })
    p.check(Boolean(redrawn) && shown !== await coinsText(), 'the open shop shows her coins changed through the document, not only by its own Buy', { redrawn: Boolean(redrawn) })
  }

  const rowId = await page.evaluate(async ({ tableId, tag }) => (await game.tables.get(tableId).createEmbeddedDocuments('TableResult', [{ type: 'text', name: `${tag} whisk`, range: [9, 9], weight: 1 }]))[0]?.id ?? null, { tableId, tag: PROBE_TAG })
  if (rowId) p.cleanup(() => page.evaluate(({ tableId, rowId }) => game.tables.get(tableId)?.results.get(rowId)?.delete(), { tableId, rowId }))
  await page.waitForTimeout(scaled(600))
  const newRow = await until(page, () => [...document.querySelectorAll('#pumpkin-coach-market .pc-market-row')].some(r => (r.dataset.search ?? '').includes('whisk')) || null, null, { timeout: 3000 })
  p.check(Boolean(rowId) && Boolean(newRow), "a row added to the GM's Market table shows in the open shop", { row: Boolean(rowId), shown: Boolean(newRow) })

  if (coinWas) {
    const search = win.locator('input.pc-market-search')
    await search.fill('zz')
    await page.evaluate(({ id, coin }) => game.actors.get(id).items.get(coin.id).update({ 'system.quantity': Number(coin.quantity || 0) + 6 }), { id, coin: coinWas })
    await page.waitForTimeout(scaled(600))
    const typing = await page.evaluate(() => {
      const box = document.querySelector('#pumpkin-coach-market input.pc-market-search')
      return { focused: Boolean(box) && document.activeElement === box, value: box?.value ?? null }
    })
    p.check(typing.focused && typing.value === 'zz', 'a change made elsewhere while the search box has the focus leaves the typing and the focus as they were', typing)
    await search.fill('')
    await page.evaluate(() => document.activeElement?.blur())
  }
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-market')?.close())
} catch (err) {
  await p.threw(err)
}
await p.finish()
