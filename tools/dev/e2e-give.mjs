#!/usr/bin/env node
/* global game, foundry, document */
// dev:give: an offer between two players' clients, with no Game Master in the hand-over. Two
// temporary players each own a rolled Princess; the giver posts an offer of one of her things, and the
// other player's Accept, clicked on the card, moves it (one more on the receiver, as given; one fewer
// on the giver; the card settled). A second offer is declined and a third taken back, both leaving the
// giver's things as they were. A card the receiver crafts for the giver's item, which its author does
// not own, gets no Accept, even for the GM. Item names are never printed.
import { systemScript, probe, probeUser, rolledPrincess, scaled, sidebarTab, sweep, until } from './lib.mjs'

const p = probe('dev:give', { watchdogMs: 360000 })
try {
  const gm = await p.gmPage()
  p.cleanup(() => sweep(gm))
  const giverUser = await probeUser(p, gm, 'giver')
  const takerUser = await probeUser(p, gm, 'taker')
  const giverId = await rolledPrincess(p, gm, 'giving', { owner: giverUser.id })
  const takerId = await rolledPrincess(p, gm, 'taking', { owner: takerUser.id })
  if (!giverId || !takerId) throw new Error('the generator made no Princesses to give between')
  // A party sees each other's Princesses (Limited), as the offer's picker and both cards need.
  await gm.evaluate((ids) => Promise.all(ids.map(id => game.actors.get(id).update({ 'ownership.default': 1 }))), [giverId, takerId])
  const giver = await p.pageAs(giverUser.name)
  const taker = await p.pageAs(takerUser.name)
  for (const pg of [gm, giver, taker]) await sidebarTab(pg, 'chat')
  const offerJs = systemScript('give/offer.mjs')

  /** One of the giver's things to give (not her coins): its id, and how many each Princess has by its name. */
  const pickThing = () => gm.evaluate(({ giverId }) => {
    const item = game.actors.get(giverId).items.find(i => i.type === 'item' && !i.getFlag('pumpkin-coach', 'coins'))
    return item?.id ?? null
  }, { giverId })
  const counts = (itemName) => gm.evaluate(({ giverId, takerId, itemName }) => {
    const n = (id) => game.actors.get(id).items.filter(i => i.name === itemName).reduce((s, i) => s + (Number(i.system.quantity) || 1), 0)
    return { giver: n(giverId), taker: n(takerId) }
  }, { giverId, takerId, itemName })
  const post = (itemId) => giver.evaluate(async ({ offerJs, giverId, takerId, itemId }) => {
    const { createOffer } = await import(offerJs)
    const g = game.actors.get(giverId)
    const m = await createOffer(g, g.items.get(itemId), game.actors.get(takerId))
    return m.id
  }, { offerJs, giverId, takerId, itemId })
  const state = (id) => gm.evaluate((id) => game.messages.get(id)?.getFlag('pumpkin-coach', 'offer')?.state ?? null, id)
  const press = async (pg, id, icon) => {
    const b = pg.locator(`#sidebar [data-message-id="${id}"] .pc-offer-button:has(i.${icon})`).first()
    await b.waitFor({ state: 'visible', timeout: scaled(15000) })
    await b.click()
  }

  // Accepted.
  const thing = await pickThing()
  if (!thing) throw new Error('the giving Princess has nothing to give')
  const name = await gm.evaluate(({ giverId, thing }) => game.actors.get(giverId).items.get(thing).name, { giverId, thing })
  const before = await counts(name)
  const m1 = await post(thing)
  const buttons = await until(taker, (id) => {
    const card = document.querySelector(`#sidebar [data-message-id="${id}"] .pc-offer`)
    return card ? card.querySelectorAll('.pc-offer-button').length : 0
  }, m1, { timeout: 15000 })
  p.check(buttons === 2, "the receiver's player sees Accept and Decline on the card", buttons)
  const giverButtons = await giver.evaluate((id) => document.querySelectorAll(`#sidebar [data-message-id="${id}"] .pc-offer-button`).length, m1)
  p.check(giverButtons === 1, 'the giver sees only Take it back', giverButtons)
  await press(taker, m1, 'fa-check')
  const s1 = await until(gm, (id) => game.messages.get(id)?.getFlag('pumpkin-coach', 'offer')?.state === 'settled' ? 'settled' : null, m1, { timeout: 30000 })
  const after = await counts(name)
  p.check(s1 === 'settled', 'Accept, clicked by the receiver\'s player, settles the offer', await state(m1))
  p.check(after.taker === before.taker + 1 && after.giver === before.giver - 1, 'the thing moved: one more on the receiver, one fewer on the giver', { before, after })
  const given = await gm.evaluate(({ takerId, name }) => game.actors.get(takerId).items.find(i => i.name === name)?.getFlag('pumpkin-coach', 'source'), { takerId, name })
  p.check(given === 'given' || (before.taker > 0 && given !== undefined), 'what arrived is marked as given', given)

  // Declined, and taken back.
  const thing2 = await pickThing()
  if (thing2) {
    const name2 = await gm.evaluate(({ giverId, thing2 }) => game.actors.get(giverId).items.get(thing2).name, { giverId, thing2 })
    const b2 = await counts(name2)
    const m2 = await post(thing2)
    await press(taker, m2, 'fa-xmark')
    const s2 = await until(gm, (id) => game.messages.get(id)?.getFlag('pumpkin-coach', 'offer')?.state === 'declined', m2, { timeout: 20000 })
    const m3 = await post(thing2)
    await press(giver, m3, 'fa-rotate-left')
    const s3 = await until(gm, (id) => game.messages.get(id)?.getFlag('pumpkin-coach', 'offer')?.state === 'cancelled', m3, { timeout: 20000 })
    const a2 = await counts(name2)
    p.check(Boolean(s2), 'Decline, clicked by the receiver\'s player, declines it', await state(m2))
    p.check(Boolean(s3), 'Take it back, clicked by the giver, cancels it', await state(m3))
    p.check(a2.giver === b2.giver && a2.taker === b2.taker, 'neither moved anything', { before: b2, after: a2 })
  } else {
    p.check(false, 'the giving Princess still has something to offer for the decline and take-back checks')
  }

  // A crafted card: the taker posts an offer of the giver's item.
  const crafted = await taker.evaluate(async ({ giverId, takerId }) => {
    const g = game.actors.get(giverId)
    const item = g.items.find(i => i.type === 'item' && !i.getFlag('pumpkin-coach', 'coins'))
    if (!item) return null
    const offer = { state: 'open', giverUuid: g.uuid, targetUuid: game.actors.get(takerId).uuid, itemId: item.id, item: { name: item.name, img: item.img, slots: 0 }, acceptorId: null }
    const m = await foundry.documents.ChatMessage.create({
      speaker: { alias: g.name },
      content: '<div class="pumpkin-coach pc-chat pc-offer"><h3 class="pc-chat-title"></h3><p class="pc-chat-text"></p><p class="pc-offer-state"></p><div class="pc-offer-actions"></div></div>',
      flags: { 'pumpkin-coach': { offer } }
    })
    return m.id
  }, { giverId, takerId })
  if (crafted) {
    await gm.waitForTimeout(scaled(1500))
    const gmAccept = await gm.evaluate((id) => document.querySelectorAll(`#sidebar [data-message-id="${id}"] .pc-offer-button:has(i.fa-check)`).length, crafted)
    const takerAccept = await taker.evaluate((id) => document.querySelectorAll(`#sidebar [data-message-id="${id}"] .pc-offer-button:has(i.fa-check)`).length, crafted)
    p.check(gmAccept === 0 && takerAccept === 0, 'a card crafted for an item its author does not own gets no Accept, even for the GM', { gm: gmAccept, taker: takerAccept })
  } else {
    p.check(false, 'a crafted card could be posted to test the refusal')
  }
} catch (err) {
  await p.threw(err)
}
await p.finish()
