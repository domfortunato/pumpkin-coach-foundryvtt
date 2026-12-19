#!/usr/bin/env node
/* global CONFIG, game, foundry, document */
// dev:give: an offer between two players' clients, with no Game Master in the hand-over. Two
// temporary players each own a rolled Princess; the giver posts an offer of one of her things, and the
// other player's Accept, clicked on the card, moves it (one more on the receiver, as given; one fewer
// on the giver; the card settled). A second offer is declined and a third taken back, both leaving the
// giver's things as they were. A card the receiver crafts for the giver's item, which its author does
// not own, gets no Accept, even for the GM. Item names are never printed. Then the giver in two tabs
// (scripts/turn.mjs): one offer accepted by two at once, and one thing on two cards. Then Show to all
// between the three clients (portraits/show.mjs).
import { PROBE_TAG, atOnce, systemScript, probe, probeUser, rolledPrincess, sameUserPage, scaled, sidebarTab, sweep, until } from './lib.mjs'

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

  // The giver's player in two tabs, each the one elected for a question at the same instant: the questions the
  // receiver's client asks (give/relay.mjs), answered in both, with who asked named as the server would.
  const tab = await sameUserPage(p, giver)
  const gmId = await gm.evaluate(() => game.user.id)
  const ladle = (quantity) => gm.evaluate(async ({ giverId, name, quantity }) => {
    const [made] = await game.actors.get(giverId).createEmbeddedDocuments('Item', [{ type: 'item', name, system: { quantity } }])
    return made.id
  }, { giverId, name: `${PROBE_TAG} ladle`, quantity })
  const left = (id) => gm.evaluate(({ giverId, id }) => game.actors.get(giverId).items.get(id)?.system.quantity ?? null, { giverId, id })
  const answered = ({ relayJs, work, data, users, n }) => import(relayJs)
    .then(({ QUERIES, TAB_ID }) => CONFIG.queries[QUERIES[work]]({ ...data[n], tab: TAB_ID }, { user: game.users.get(users[n]) }))
    .then(said => (said.ok === true ? 'ok' : said.refusal ?? 'again'), err => `threw: ${err.message}`)
  const relayJs = systemScript('give/relay.mjs')
  const offered = async (id) => {
    const m = await post(id)
    for (const pg of [gm, tab]) await until(pg, (m) => game.messages.has(m) || null, m, { timeout: 8000 })
    return m
  }
  const accepts = []
  for (let i = 0; i < 4; i++) {
    const m = await offered(await ladle(1))
    const users = [takerUser.id, gmId]
    const said = await atOnce([giver, tab], answered, { relayJs, work: 'accept', data: [{ messageId: m }, { messageId: m }], users })
    const acceptor = await gm.evaluate((m) => game.messages.get(m).getFlag('pumpkin-coach', 'offer').acceptorId, m)
    accepts.push({ said: [...said].sort().join(), kept: said.filter(s => s === 'ok').length === 1 && acceptor === users[said.indexOf('ok')] })
  }
  p.check(accepts.every(a => a.said === 'answered,ok' && a.kept), 'one offer accepted by two at once, in two tabs of its giver, is given to one of them, and the other is told it was answered', accepts)
  // The same thing on two cards, both accepted, both receivers done at once: each takes one of the giver's own.
  const twice = async (quantity) => {
    const id = await ladle(quantity)
    const cards = [await offered(id), await offered(id)]
    const users = [takerUser.id, takerUser.id]
    for (const m of cards) await giver.evaluate(answered, { relayJs, work: 'accept', data: [{ messageId: m }], users, n: 0 })
    const landed = await gm.evaluate(async ({ takerId, name }) => (await game.actors.get(takerId).createEmbeddedDocuments('Item', [{ type: 'item', name }, { type: 'item', name }])).map(i => i.id), { takerId, name: `${PROBE_TAG} ladle` })
    for (const pg of [giver, tab]) {
      await until(pg, ({ takerId, landed, cards }) => (landed.every(i => game.actors.get(takerId).items.has(i)) &&
        cards.every(m => game.messages.get(m)?.getFlag('pumpkin-coach', 'offer')?.state === 'accepted')) || null, { takerId, landed, cards }, { timeout: 8000 })
    }
    const said = await atOnce([giver, tab], answered, { relayJs, work: 'done', data: cards.map((m, n) => ({ messageId: m, ok: true, createdId: landed[n] })), users })
    return { said: [...said].sort().join(), left: await left(id) }
  }
  const ofThree = [await twice(3), await twice(3), await twice(3)]
  p.check(ofThree.every(t => t.said === 'ok,ok' && t.left === 1), 'two of three given on two cards, both done at once in two tabs, leave the giver one', ofThree)
  const ofOne = [await twice(1), await twice(1), await twice(1)]
  p.check(ofOne.every(t => t.said === 'lapsed,ok' && t.left === null), 'the only one, on two cards done at once in two tabs, goes to one of them, and the other is told there is none', ofOne)
  const turnsLeft = await Promise.all([giver, tab].map(pg => pg.evaluate(() => Object.keys(game.user.flags['pumpkin-coach']?.turns ?? {}).length)))
  p.check(turnsLeft.join() === '0,0', "no turn is left standing in the giver's record once all is done", turnsLeft)

  // Show to all (portraits/show.mjs; Base Knavery's, the user's ask, 2026-12-15): a player shows her own Princess's
  // portrait; it opens on the other player's screen and the Game Master's, named for those who can see her sheet,
  // and once however often it is shown. A player has no link on a Princess not theirs, and a show they forge is
  // refused. The Game Master's show of a character the players cannot see opens without its name.
  const showJs = systemScript('portraits/show.mjs')
  const shown = (pg, src) => pg.evaluate((src) => [...foundry.applications.instances.values()]
    .filter(a => a instanceof foundry.applications.apps.ImagePopout && a.options.src === src && a.state >= 0).map(a => a.title), src)
  // Its confirm (the user's ask, 2026-12-18): "Hide the name" ticked as it opens. Whether it was ticked.
  const confirmShow = async (pg, { name = false, cancel = false } = {}) => {
    const dlg = pg.locator('.application.pc-show-ask').last()
    await dlg.waitFor({ state: 'visible', timeout: scaled(10000) })
    const ticked = await dlg.locator('input[name="hideName"]').isChecked()
    if (name) await dlg.locator('input[name="hideName"]').uncheck()
    await dlg.locator(`button[data-action="${cancel ? 'cancel' : 'show'}"]`).click()
    await dlg.waitFor({ state: 'detached', timeout: scaled(10000) })
    return ticked
  }
  const giverImg = await gm.evaluate((id) => game.actors.get(id).img, giverId)
  const giverName = await gm.evaluate((id) => game.actors.get(id).name, giverId)
  await giver.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), giverId)
  await giver.locator(`.pc-sheet[id*="${giverId}"] nav [data-tab="virtues"]`).first().click()
  const showLink = giver.locator(`.pc-sheet[id*="${giverId}"] .pc-portrait-col [data-action="showPortrait"]`).first()
  await showLink.waitFor({ state: 'visible', timeout: scaled(10000) })
  await showLink.click()
  const tickedFirst = await confirmShow(giver, { name: true })
  const onTaker = await until(taker, (src) => {
    const a = [...foundry.applications.instances.values()].find(x => x instanceof foundry.applications.apps.ImagePopout && x.options.src === src && x.rendered)
    return a ? { title: a.title } : null
  }, giverImg, { timeout: 15000 })
  const onGm = await until(gm, (src) => [...foundry.applications.instances.values()].some(x => x instanceof foundry.applications.apps.ImagePopout && x.options.src === src && x.rendered) || null, giverImg, { timeout: 15000 })
  const onGiver = await shown(giver, giverImg)
  p.check(tickedFirst && onTaker?.title === giverName && Boolean(onGm) && onGiver.length === 0,
    "a player's Show to all asks with Hide the name ticked; unticked, it opens her Princess's portrait, named, on the other player's screen and the Game Master's, not on her own", { tickedFirst, taker: onTaker, gm: Boolean(onGm), giver: onGiver.length })
  await showLink.click()
  await confirmShow(giver)
  const unnamed = await until(taker, (src) => {
    const w = [...foundry.applications.instances.values()].filter(a => a instanceof foundry.applications.apps.ImagePopout && a.options.src === src && a.rendered)
    return w.length === 1 && w[0].title === '' ? 1 : null
  }, giverImg, { timeout: 15000 })
  await showLink.click()
  await confirmShow(giver)
  await taker.waitForTimeout(scaled(2000))
  const again = await shown(taker, giverImg)
  p.check(unnamed === 1 && again.length === 1 && again[0] === '', 'shown again with the box left ticked, its one window loses the name; shown so once more, it opens no second window', { unnamed, windows: again })
  await giver.evaluate((id) => game.actors.get(id).sheet.close({ animate: false }), giverId)
  // The other player sees her sheet (Limited) with no link.
  await taker.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), giverId)
  const takerLink = await until(taker, (id) => {
    const sheet = document.querySelector(`.pc-sheet[id*="${id}"] .pc-portrait-col`)
    return sheet ? { link: Boolean(sheet.querySelector('[data-action="showPortrait"]')) } : null
  }, giverId, { timeout: 10000 })
  p.check(takerLink && !takerLink.link, 'a player has no Show to all on a Princess not theirs', takerLink)
  await taker.evaluate((id) => game.actors.get(id).sheet.close({ animate: false }), giverId)
  // A character the players cannot see: a show the taker forges for it is refused by the Game Master's client;
  // the Game Master's own show opens it on the taker's screen without its name.
  const hidden = await gm.evaluate(async ({ tag, avoid }) => {
    const img = ['Knight05', 'Knight06', 'NB02'].map(s => `systems/pumpkin-coach/art/lydia-comer/portraits/${s}.webp`).find(s => s !== avoid)
    const a = await foundry.documents.Actor.create({ name: `${tag} pantry guard`, type: 'npc', img, ownership: { default: 0 } })
    return { id: a.id, uuid: a.uuid, img }
  }, { tag: PROBE_TAG, avoid: giverImg })
  p.cleanup(() => gm.evaluate((id) => game.actors.get(id)?.delete(), hidden.id))
  const forged = await taker.evaluate(async ({ uuid, img }) => {
    const gmUser = game.users.find(u => u.isGM && u.active)
    try { return await gmUser.query('pumpkin-coach.showPortrait', { uuid, img, name: 'forged' }, { timeout: 10000 }) } catch (err) { return `threw: ${err.message}` }
  }, hidden)
  await gm.waitForTimeout(scaled(1000))
  const forgedOnGm = await shown(gm, hidden.img)
  p.check(forged === false && forgedOnGm.length === 0, "a player's forged show of a character not theirs is refused", { answer: forged, gm: forgedOnGm.length })
  await gm.evaluate(async ({ showJs, id }) => (await import(showJs)).showPortrait(game.actors.get(id)), { showJs, id: hidden.id })
  const nameless = await until(taker, (src) => {
    const a = [...foundry.applications.instances.values()].find(x => x instanceof foundry.applications.apps.ImagePopout && x.options.src === src && x.rendered)
    return a ? { title: a.title } : null
  }, hidden.img, { timeout: 15000 })
  p.check(nameless?.title === '', "the Game Master's show of a character the player cannot see opens without its name", nameless)
  // An item's picture goes by the same rules (the user's ask, 2026-12-16): the player shows a thing her Princess carries,
  // by its sheet's button, in her theme; a show the other player forges of what the hidden character carries is
  // refused; the Game Master's own show of that opens without its name.
  const things = await gm.evaluate(async ({ tag, giverId, hiddenId }) => {
    await game.actors.get(giverId).update({ 'system.princessTheme.value': 'candy' })
    const make = async (id, data) => (await game.actors.get(id).createEmbeddedDocuments('Item', [data]))[0]
    const hers = await make(giverId, { name: `${tag} whisk`, type: 'item', img: 'icons/svg/barrel.svg' })
    const theirs = await make(hiddenId, { name: `${tag} pantry charm`, type: 'spell', img: 'icons/svg/book.svg' })
    return { hers: { id: hers.id, name: hers.name, img: hers.img }, theirs: { id: theirs.id, uuid: theirs.uuid, img: theirs.img, name: theirs.name } }
  }, { tag: PROBE_TAG, giverId, hiddenId: hidden.id })
  await until(giver, ({ giverId, id }) => game.actors.get(giverId).items.has(id) || null, { giverId, id: things.hers.id }, { timeout: 8000 })
  await until(taker, ({ giverId, id }) => game.actors.get(giverId).items.has(id) || null, { giverId, id: things.hers.id }, { timeout: 8000 })
  await giver.evaluate(({ giverId, id }) => game.actors.get(giverId).items.get(id).sheet.render({ force: true }), { giverId, id: things.hers.id })
  const thingLink = giver.locator(`.pc-item-sheet[id*="${things.hers.id}"] .pc-doc-head [data-action="showPortrait"]`).first()
  await thingLink.waitFor({ state: 'visible', timeout: scaled(10000) })
  await thingLink.click()
  await confirmShow(giver, { cancel: true })
  await taker.waitForTimeout(scaled(2000))
  const cancelled = await shown(taker, things.hers.img)
  await thingLink.click()
  await confirmShow(giver)
  const opened = src => {
    const a = [...foundry.applications.instances.values()].find(x => x instanceof foundry.applications.apps.ImagePopout && x.options.src === src && x.rendered)
    return a ? { title: a.title, theme: [...a.element.classList].filter(c => c.startsWith('pc-theme-')).join() } : null
  }
  const thingOnTaker = await until(taker, opened, things.hers.img, { timeout: 15000 })
  const thingOnGm = await until(gm, opened, things.hers.img, { timeout: 15000 })
  const thingOnGiver = await shown(giver, things.hers.img)
  p.check(cancelled.length === 0 && thingOnTaker?.title === '' && thingOnTaker.theme === 'pc-theme-candy' && thingOnGm?.title === '' && thingOnGiver.length === 0,
    "a player's Show to all on a thing her Princess carries: cancelled, it shows nothing; with the box left ticked, it opens its picture, unnamed, in her theme, on the other player's screen and the Game Master's, not on her own", { cancelled: cancelled.length, taker: thingOnTaker, gm: thingOnGm, giver: thingOnGiver.length })
  await giver.evaluate(({ giverId, id }) => game.actors.get(giverId).items.get(id).sheet.close({ animate: false }), { giverId, id: things.hers.id })
  const forgedThing = await taker.evaluate(async ({ uuid, img }) => {
    const gmUser = game.users.find(u => u.isGM && u.active)
    try { return await gmUser.query('pumpkin-coach.showPortrait', { uuid, img, name: 'forged' }, { timeout: 10000 }) } catch (err) { return `threw: ${err.message}` }
  }, things.theirs)
  await gm.waitForTimeout(scaled(1000))
  const forgedThingOnGm = await shown(gm, things.theirs.img)
  p.check(forgedThing === false && forgedThingOnGm.length === 0, "a player's forged show of a spell on a character not theirs is refused", { answer: forgedThing, gm: forgedThingOnGm.length })
  await gm.evaluate(async ({ showJs, id, item }) => (await import(showJs)).showPortrait(game.actors.get(id).items.get(item), { reveal: true }), { showJs, id: hidden.id, item: things.theirs.id })
  const namedThing = await until(taker, opened, things.theirs.img, { timeout: 15000 })
  p.check(namedThing?.title === things.theirs.name, "the Game Master's show of a spell with its name revealed names it even for a player who cannot see its character's sheet", namedThing)
  for (const pg of [gm, giver, taker]) {
    await pg.evaluate(() => Promise.all([...foundry.applications.instances.values()].filter(a => a instanceof foundry.applications.apps.ImagePopout).map(a => a.close({ animate: false }))))
  }
} catch (err) {
  await p.threw(err)
}
await p.finish()
