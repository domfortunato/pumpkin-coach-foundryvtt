#!/usr/bin/env node
/* global CONST, game, document */
// dev:changelog: the change log, between the GM's client and a player's. The player's change to her
// own Princess (Heart Points, a ticked box) posts exactly one card, from her client, whispered to her
// and the GM (not to a player who may only see the Princess, nor one who may not), its lines written
// in the reader's view;
// a thing added and taken away is told; reordering her things posts nothing, nor does a purchase in
// the market (it has its own card); with the switch off nothing is told. Counts and keys only.
import { PROBE_TAG, systemScript, probe, probeUser, rolledPrincess, scaled, sidebarTab, sweep, until } from './lib.mjs'

const p = probe('dev:changelog', { watchdogMs: 300000 })
try {
  const gm = await p.gmPage()
  p.cleanup(() => sweep(gm))
  const owner = await probeUser(p, gm, 'owner')
  const stranger = await probeUser(p, gm, 'stranger')
  const watcher = await probeUser(p, gm, 'watcher')
  const id = await rolledPrincess(p, gm, 'logged', { owner: owner.id })
  if (!id) throw new Error('the generator made no Princess to change')
  await gm.evaluate(({ id, watcher }) => game.actors.get(id).update({ [`ownership.${watcher}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }, { pcSilent: true }), { id, watcher: watcher.id })
  const was = await gm.evaluate(() => game.settings.get('pumpkin-coach', 'change-log'))
  p.cleanup(() => gm.evaluate((v) => game.settings.set('pumpkin-coach', 'change-log', v), was))
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'change-log', true))
  // Encumbrance off while the log is watched: the rolled Princess may carry more than her RESOLVE (her
  // Virtues are dice, her kit a table's), and then her load ticks Weary again after the hand untick below
  // at the next thing with weight, such as the market's purchase, each a card of its own that these counts do
  // not expect (the sheet probe has the load's Weary).
  const encumbranceWas = await gm.evaluate(() => game.settings.get('pumpkin-coach', 'encumbrance'))
  p.cleanup(() => gm.evaluate((v) => game.settings.set('pumpkin-coach', 'encumbrance', v), encumbranceWas))
  // Whether she was rolled past her RESOLVE, told with the things' check below.
  const over = await gm.evaluate((id) => Boolean(game.actors.get(id).system.load?.over), id)
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'encumbrance', false))
  const player = await p.pageAs(owner.name)
  await sidebarTab(gm, 'chat')

  /** The change log cards about her posted after `since`, with who posted, who they are whispered to, and their entries' kinds. */
  const cards = (since) => gm.evaluate(({ id, since }) => game.messages.filter(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'changeLog') && m.timestamp > since).map(m => ({
    id: m.id, author: m.author?.id, whisper: [...m.whisper], kinds: m.getFlag('pumpkin-coach', 'changeLog').entries.map(e => `${e.k}:${e.id ?? ''}`)
  })), { id, since })
  const now = () => gm.evaluate(() => Date.now())
  const settle = () => gm.waitForTimeout(scaled(1500))

  // Her Heart Points and a tick, changed by her player in one update.
  let t = await now()
  await player.evaluate((id) => {
    const a = game.actors.get(id)
    return a.update({ 'system.hp.value': Math.max(0, Number(a.system.hp.value) - 1), 'system.ailments.weary': !a.system.ailments?.weary })
  }, id)
  await until(gm, ({ id, t }) => game.messages.some(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'changeLog') && m.timestamp > t), { id, t }, { timeout: 10000 })
  await settle()
  let got = await cards(t)
  const gmId = await gm.evaluate(() => game.user.id)
  p.check(got.length === 1, 'a player\'s change posts exactly one card', got.length)
  p.check(got[0]?.author === owner.id, "the card is posted by the player's own client", got[0]?.author)
  p.check(got[0]?.whisper.includes(owner.id) && got[0]?.whisper.includes(gmId) && !got[0]?.whisper.includes(stranger.id) && !got[0]?.whisper.includes(watcher.id), 'it is whispered to her player and the GM, not to a player who may only see her nor one who may not', got[0]?.whisper.length)
  p.check(got[0]?.kinds.includes('field:hp') && got[0]?.kinds.includes('tick:ailment.weary'), 'it tells her Heart Points and the ticked box', got[0]?.kinds)
  const lines = await gm.evaluate((mid) => document.querySelectorAll(`#sidebar [data-message-id="${mid}"] .pc-change-log li`).length, got[0]?.id)
  p.check(lines === 2, "the GM's chat shows the card's two lines", lines)

  // A thing added, then taken away: told; then her things reordered: nothing.
  t = await now()
  const itemId = await player.evaluate(async ({ id, tag }) => (await game.actors.get(id).createEmbeddedDocuments('Item', [{ name: `${tag} ladle`, type: 'item' }]))[0].id, { id, tag: PROBE_TAG })
  await settle()
  await player.evaluate(({ id, itemId }) => game.actors.get(id).items.get(itemId).delete(), { id, itemId })
  await settle()
  got = await cards(t)
  p.check(got.length === 2 && got[0].kinds.includes('item:') && got[1].kinds.includes('item:'), 'a thing added and taken away is told, once each', { kinds: got.map(c => c.kinds), over })

  t = await now()
  await player.evaluate((id) => {
    const a = game.actors.get(id)
    const items = a.items.filter(i => i.type === 'item')
    return a.updateEmbeddedDocuments('Item', items.map((i, n) => ({ _id: i.id, sort: (items.length - n) * 1000 })))
  }, id)
  await settle()
  p.check((await cards(t)).length === 0, 'reordering her things posts nothing')

  // A purchase in the market has its own card: the change log stays out of it.
  t = await now()
  const bought = await gm.evaluate(async ({ id, market }) => {
    const { marketStock, buy } = await import(market)
    const item = (await marketStock()).find(a => a.items.length)?.items[0]
    return item ? buy(game.actors.get(id), item, { free: true }) : false
  }, { id, market: systemScript('market/market.mjs') })
  await settle()
  p.check(bought && (await cards(t)).length === 0, 'a purchase in the market is not told twice', bought)

  // The switch off: nothing told.
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'change-log', false))
  await settle()
  t = await now()
  await player.evaluate((id) => game.actors.get(id).update({ 'system.armor.override': Number(game.actors.get(id).system.armor.value || 0) + 1 }), id)
  await settle()
  p.check((await cards(t)).length === 0, 'with the change log off, nothing is told')
} catch (err) {
  await p.threw(err)
}
await p.finish()
