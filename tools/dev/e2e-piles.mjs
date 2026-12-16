#!/usr/bin/env node
/* global CONFIG, DragEvent, canvas, game, foundry, document, ui */
// dev:piles: Item Piles and Drop (scripts/piles/). A temporary player owns a Princess with two invented
// kitchen things; from her Purse they press Drop on one, write where it was left, and confirm: the
// GM's client moves it into the Dropped Item Pile (made on that first drop, seen by everyone, with the
// note, in the Party folder), her change log names the player, and the player sees it in the pile,
// the note beside it, with no Delete, its Edit opening the thing's own sheet, read-only; deleting the
// pile says how many things go with it. Her coins
// have no Drop. Given back by the GM, the note stays behind and her change log tells it. A pile the GM makes has the stack picture
// and shows a player only its head; the player cannot take from it, nor drop its things by a forged
// ask, until the GM gives them Owner, and then a thing taken moves, not copied. Without Query Users a
// drop is refused. A forged ask to drop a spell, or any with the switch off, is refused. The switch off
// takes Drop away. A pile flag the player plants on her is taken off by the GM's client. A pile's token
// has no bar to track. The chest's unlinked token is a heap of its own: a thing dropped on it (on the
// canvas, or on the sheet the token opens) is offered for that heap and lands there. A spell in a pile
// not hers is not written into her grimoire; given Owner, it is, and leaves the pile. Last, the Game
// Master in two tabs (scripts/turn.mjs), each asked for a drop in the same instant. Item names are
// never printed.
import { PROBE_TAG, atOnce, forceSetting, probe, probeUser, rolledPrincess, sameUserPage, scaled, sidebarTab, sweep, systemScript, until } from './lib.mjs'

const p = probe('dev:piles', { watchdogMs: 300000 })
try {
  const gm = await p.gmPage()
  p.cleanup(() => sweep(gm))
  const pileJs = systemScript('piles/pile.mjs')
  const offerJs = systemScript('give/offer.mjs')
  const partyJs = systemScript('dashboard/party.mjs')
  const relayJs = systemScript('give/relay.mjs')
  const i18nJs = systemScript('i18n.mjs')
  const magicJs = systemScript('sheet/magic.mjs')

  // A Dropped Item Pile already in the world is kept; one this run makes goes when it ends, and the
  // things this run dropped into a kept one go too.
  const hadPile = await gm.evaluate(async (pileJs) => (await import(pileJs)).findDroppedPile()?.id ?? null, pileJs)
  const dropped = []
  p.cleanup(() => gm.evaluate(async ({ pileJs, hadPile, dropped }) => {
    const pile = (await import(pileJs)).findDroppedPile()
    if (!pile) return
    if (!hadPile) return pile.delete()
    const ids = dropped.filter(id => pile.items.has(id))
    if (ids.length) await pile.deleteEmbeddedDocuments('Item', ids)
  }, { pileJs, hadPile, dropped }))
  await forceSetting(p, gm, 'piles', true)

  const playerUser = await probeUser(p, gm, 'dropper')
  const princessId = await rolledPrincess(p, gm, 'dropping', { owner: playerUser.id })
  if (!princessId) throw new Error('the generator made no Princess to drop from')
  const ids = await gm.evaluate(async ({ id, tag }) => {
    const a = game.actors.get(id)
    const made = await a.createEmbeddedDocuments('Item', [
      { name: `Ladle ${tag}`, type: 'item', system: { quantity: 1 } },
      { name: `Sieve ${tag}`, type: 'item', system: { quantity: 2 } }
    ])
    // Read by name: the order core hands the made things back in is its own, not the batch's.
    const named = (word) => made.find(i => i.name === `${word} ${tag}`)
    const coins = a.items.find(i => i.getFlag('pumpkin-coach', 'coins'))
    return { ladle: named('Ladle').id, sieve: named('Sieve').id, coins: coins?.id ?? null }
  }, { id: princessId, tag: PROBE_TAG })

  const player = await p.pageAs(playerUser.name)
  await sidebarTab(gm, 'chat')
  const sheetSel = `.pc-sheet[id*="${princessId}"]`
  await player.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), princessId)
  const sheet = player.locator(sheetSel)
  await sheet.locator('[data-action="tab"][data-tab="purse"]').click()
  const buttons = await until(player, ({ sel, ids }) => {
    const root = document.querySelector(`${sel} .pc-tab-purse`)
    if (!root?.querySelector(`[data-item-id="${ids.ladle}"]`)) return null
    const has = (id) => Boolean(id && root.querySelector(`[data-item-id="${id}"] [data-action="itemDrop"]`))
    return { ladle: has(ids.ladle), sieve: has(ids.sieve), coins: ids.coins ? has(ids.coins) : false }
  }, { sel: sheetSel, ids }, { timeout: 10000 })
  p.check(buttons?.ladle && buttons.sieve && !buttons.coins, 'her things have a Drop button on the Purse, her coins none', buttons)

  // The player drops the ladle, with a note of where.
  const fresh = await gm.evaluate(() => game.messages.map(m => m.id))
  await sheet.locator(`[data-item-id="${ids.ladle}"] [data-action="itemDrop"]`).click()
  const dialog = player.locator('.application.pc-drop-dialog').last()
  await dialog.locator('input[name="place"]').fill('under the stairs')
  await dialog.locator('button[data-action="drop"]').click()
  const landed = await until(gm, async ({ pileJs, partyJs, id, ladle }) => {
    const pile = (await import(pileJs)).findDroppedPile()
    const party = (await import(partyJs)).partyFolder()
    const there = pile?.items.find(i => i.name.startsWith('Ladle'))
    if (!there || game.actors.get(id).items.has(ladle)) return null
    return {
      pileId: pile.id,
      itemId: there.id,
      type: pile.type,
      observer: pile.ownership.default === CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER, // eslint-disable-line no-undef
      linked: pile.prototypeToken.actorLink,
      party: Boolean(party) && pile.folder?.id === party.id,
      note: there.getFlag('pumpkin-coach', 'droppedAt') ?? null,
      source: there.getFlag('pumpkin-coach', 'source') ?? null
    }
  }, { pileJs, partyJs, id: princessId, ladle: ids.ladle }, { timeout: 20000 })
  if (landed?.itemId) dropped.push(landed.itemId)
  p.check(landed?.type === 'pile' && landed.observer && landed.linked && landed.party, 'the first drop made the Dropped Item Pile: a pile everyone sees, its token linked, in the Party folder', landed)
  p.check(landed?.note === 'under the stairs', 'the thing left her and is in the pile with its note of where', landed && { note: landed.note })

  const card = await until(gm, ({ fresh, by }) => {
    const m = game.messages.find(m => !fresh.includes(m.id) && m.getFlag('pumpkin-coach', 'changeLog'))
    return m ? { by: m.getFlag('pumpkin-coach', 'changeLog').user === by } : null
  }, { fresh, by: playerUser.id }, { timeout: 10000 })
  const logOn = await gm.evaluate(() => game.settings.get('pumpkin-coach', 'change-log'))
  p.check(!logOn || card?.by === true, "her change log card names the player who dropped it, not the GM's client that moved it", { logOn, card })

  // The player opens the pile: the thing, its note, no Delete, no Add.
  if (landed?.pileId) {
    await player.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), landed.pileId)
    const seen = await until(player, ({ pileId, itemId }) => {
      const root = document.querySelector(`.pc-pile-sheet[id*="${pileId}"]`)
      const row = root?.querySelector(`[data-item-id="${itemId}"]`)
      if (!row) return null
      return {
        where: row.querySelector('.pc-drop-where-tag')?.textContent.trim() ?? null,
        del: Boolean(row.querySelector('[data-action="itemDelete"]')),
        add: Boolean(root.querySelector('[data-action="itemCreate"]'))
      }
    }, { pileId: landed.pileId, itemId: landed.itemId }, { timeout: 10000 })
    p.check(seen?.where === 'under the stairs' && !seen.del && !seen.add, 'the player reads the pile, the note beside the thing, and cannot delete from it or add to it', seen)
    // Their Edit on its row still opens the thing's own sheet, read-only (plain-sheet.mjs: Edit is no owner's
    // act, and the render enables it again after core disables every button of a sheet its viewer cannot edit).
    await player.evaluate((id) => game.actors.get(id).sheet.bringToFront(), landed.pileId)
    const editClicked = await player.locator(`.pc-pile-sheet[id*="${landed.pileId}"] [data-item-id="${landed.itemId}"] [data-action="itemEdit"]`)
      .click({ timeout: scaled(10000) }).then(() => true, () => false)
    const thingSheet = editClicked && await until(player, ({ pileId, itemId }) => {
      const item = game.actors.get(pileId)?.items.get(itemId)
      const name = document.querySelector(`.pc-item-sheet[id*="${itemId}"] input[name="name"]`)
      return item?.sheet?.rendered && name && (item.sheet.isEditable || name.disabled) ? { editable: item.sheet.isEditable, disabled: name.disabled } : null
    }, { pileId: landed.pileId, itemId: landed.itemId }, { timeout: 10000 })
    p.check(Boolean(thingSheet) && !thingSheet.editable && thingSheet.disabled, "the player's Edit on the pile's row opens the thing's own sheet, read-only", { editClicked, thingSheet })
    await player.evaluate(({ pileId, itemId }) => game.actors.get(pileId)?.items.get(itemId)?.sheet.close({ animate: false }), { pileId: landed.pileId, itemId: landed.itemId })
    await player.evaluate((id) => game.actors.get(id).sheet.close({ animate: false }), landed.pileId)

    // Deleting the pile says how many things go with it; No keeps it.
    const want = await gm.evaluate(async ({ i18nJs, pileId }) => {
      const { plural } = await import(i18nJs)
      const pile = game.actors.get(pileId)
      pile.deleteDialog()
      return plural('PUMPKINCOACH.Pile.DeleteWarning', pile.items.size)
    }, { i18nJs, pileId: landed.pileId })
    const warned = await until(gm, (want) => [...document.querySelectorAll('.application.dialog strong')].some(s => s.textContent.trim() === want) || null, want, { timeout: 8000 })
    await gm.locator('.application.dialog button[data-action="no"]').last().click().catch(() => {})
    const kept = await gm.evaluate((id) => Boolean(game.actors.get(id)), landed.pileId)
    p.check(warned === true && kept, 'deleting the Dropped Item Pile says how many things go with it', { warned, kept })

    // The GM gives it back: the note stays behind, and her change log tells it (Foundry review #10: the
    // move posts no card of its own, and it had been silent on her side too).
    const back = await gm.evaluate(async ({ offerJs, pileId, itemId, id }) => {
      const added = () => game.messages.filter(m => m.speaker?.actor === id && (m.getFlag('pumpkin-coach', 'changeLog')?.entries ?? []).some(e => e.k === 'item' && e.added)).map(m => m.id)
      const before = added()
      const { moveItem } = await import(offerJs)
      await moveItem(game.actors.get(pileId).items.get(itemId), game.actors.get(id))
      const it = game.actors.get(id).items.find(i => i.name.startsWith('Ladle'))
      const told = await globalThis.__pcUntil(() => added().some(m => !before.includes(m)) || null, 8000)
      return { home: Boolean(it), note: it?.getFlag('pumpkin-coach', 'droppedAt') ?? null, left: !game.actors.get(pileId).items.has(itemId), told: Boolean(told) }
    }, { offerJs, pileId: landed.pileId, itemId: landed.itemId, id: princessId })
    p.check(back.home && back.left && back.note === null, 'given back by the GM, the thing is hers again and its note stays behind', back)
    p.check(back.told || !logOn, "...and her change log tells it came to her (the pile's side stays silent)", back)
  }

  // A pile's token has no bar or value to track (main.mjs, trackableAttributes); a Princess's bar is her Heart Points.
  const tracked = await gm.evaluate(() => {
    const T = foundry.documents.TokenDocument.implementation
    const pile = T.getTrackedAttributes('pile')
    return { pile: [pile.bar.length, pile.value.length], character: JSON.stringify(T.getTrackedAttributes('character').bar) }
  })
  p.check(tracked.pile[0] === 0 && tracked.pile[1] === 0 && tracked.character === JSON.stringify([['hp']]), "a pile's token offers no bar or value to track; a Princess's bar is her Heart Points", tracked)

  // A pile the GM makes: the stack picture, Limited, and a player sees only its head.
  const chest = await gm.evaluate(async (tag) => {
    const a = await foundry.documents.Actor.create({ name: `Chest ${tag}`, type: 'pile' })
    await a.createEmbeddedDocuments('Item', [{ name: `Teapot ${tag}`, type: 'item' }, { name: `Whisk Charm ${tag}`, type: 'spell', system: { scroll: false } }])
    return { id: a.id, img: a.img, limited: a.ownership.default === CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED } // eslint-disable-line no-undef
  }, PROBE_TAG)
  p.check(chest.img.endsWith('/art/game-icons/stack.svg') && chest.limited, 'a pile the GM makes has the stack picture, and players see it as Limited', chest)
  const reached = await until(player, (id) => Boolean(game.actors.get(id)) || null, chest.id, { timeout: 15000 })
  if (!reached) {
    const why = await player.evaluate((id) => ({ actors: game.actors.size, invalid: game.actors.invalidDocumentIds?.has(id) ?? null }), chest.id)
    throw new Error(`the GM's pile never reached the player's client: ${JSON.stringify(why)}`)
  }
  await player.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), chest.id)
  const head = await until(player, (id) => {
    const root = document.querySelector(`.pc-pile-sheet[id*="${id}"]`)
    return root ? { head: Boolean(root.querySelector('.pc-doc-head')), list: Boolean(root.querySelector('.pc-npc-list')) } : null
  }, chest.id, { timeout: 10000 })
  p.check(head?.head && !head.list, 'a Limited viewer sees the pile\'s head, not what it holds', head)
  await player.evaluate((id) => game.actors.get(id).sheet.close({ animate: false }), chest.id)

  // Her things for the chest's token, and a grimoire for the chest's spell, none of them printed.
  const more = await gm.evaluate(async ({ id, tag }) => {
    const made = await game.actors.get(id).createEmbeddedDocuments('Item', [
      { name: `Kettle ${tag}`, type: 'item', system: { quantity: 1 } },
      { name: `Spoon ${tag}`, type: 'item', system: { quantity: 1 } },
      { name: `Cookbook ${tag}`, type: 'item', system: { grimoire: true, spells: [] } }
    ])
    // By name, as the ladle and the sieve above: core's order is not the batch's.
    const named = (word) => made.find(i => i.name === `${word} ${tag}`)
    return { kettle: named('Kettle').uuid, spoon: named('Spoon').uuid, book: named('Cookbook').id }
  }, { id: princessId, tag: PROBE_TAG })
  /** The player's Yes on the confirm a drop asks; whether one came. */
  const confirmYes = async () => {
    const yes = player.locator('.application.dialog button[data-action="yes"]').last()
    const came = await yes.waitFor({ state: 'visible', timeout: scaled(10000) }).then(() => true, () => false)
    if (came) await yes.click()
    return came
  }
  /** The first offer card posted since `known` (message ids), with the heap it names; or null. */
  const offerSince = (known) => until(gm, (known) => {
    const m = game.messages.contents.find(m => !known.includes(m.id) && m.getFlag('pumpkin-coach', 'offer'))
    return m ? { id: m.id, target: m.getFlag('pumpkin-coach', 'offer').targetUuid } : null
  }, known, { timeout: 10000 })

  // Its token's own heap (#14): a hand-made pile's token is unlinked, so the heap standing in a scene is
  // the token's actor. A thing dropped on it is offered for that heap, and accepted lands there, not in
  // the world's chest. A scene of the probe's own, where every token is seen (no token vision); only the
  // player views it, and it is deleted after.
  const heap = await gm.evaluate(async ({ tag, chestId }) => {
    const scene = await foundry.documents.Scene.create({ name: `${tag} pantry`, width: 1200, height: 900, tokenVision: false, ownership: { default: foundry.CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER } })
    const size = scene.grid.size
    const data = (await game.actors.get(chestId).getTokenDocument({ x: size * 3, y: size * 3, actorLink: false })).toObject()
    const [token] = await scene.createEmbeddedDocuments('Token', [data])
    return { scene: scene.id, token: token?.id ?? null, uuid: token?.actor?.uuid ?? null }
  }, { tag: PROBE_TAG, chestId: chest.id })
  p.cleanup(() => gm.evaluate((sid) => game.scenes.get(sid)?.delete(), heap.scene))
  p.check(Boolean(heap.token) && String(heap.uuid).includes('.Token.') && String(heap.uuid).endsWith(`.Actor.${chest.id}`), "the chest's unlinked token stands in a scene, an actor of its own", { token: Boolean(heap.token), uuid: heap.uuid })

  // (a) On the canvas. Without one in the player's tab (switched off, or none drawn) this part is left out, and said.
  const drawn = await player.evaluate(async (sid) => {
    if (game.settings.get('core', 'noCanvas') || !canvas?.initialized) return false
    await game.scenes.get(sid)?.view()
    return true
  }, heap.scene)
  if (drawn) p.cleanup(() => player.evaluate((sid) => canvas?.scene?.id === sid ? game.scenes.get(sid).unview() : null, heap.scene))
  // Asked again while the tab shows another scene: a view asked for while an earlier draw is under way is lost.
  const standing = drawn && heap.token && await until(player, ({ sid, tid }) => {
    if (canvas.ready && !canvas.loading && canvas.scene?.id !== sid) game.scenes.get(sid)?.view()
    const t = canvas.ready ? canvas.tokens?.get(tid) : null
    return t?.visible && t.center ? { x: t.center.x, y: t.center.y } : null
  }, { sid: heap.scene, tid: heap.token }, { timeout: 15000 })
  if (!standing) {
    const why = drawn && await player.evaluate(({ sid, tid }) => {
      const t = canvas.tokens?.get(tid)
      return { ready: canvas.ready, loading: canvas.loading, scene: canvas.scene?.id === sid, token: Boolean(t), visible: t?.visible ?? null, doc: Boolean(game.scenes.get(sid)?.tokens.get(tid)), hidden: document.hidden }
    }, { sid: heap.scene, tid: heap.token })
    console.log(`  note  the player's tab drew ${drawn ? `no token in the probe scene (${JSON.stringify(why)})` : 'no canvas'}: the canvas drop onto the chest's token is left out`)
  }
  if (standing) {
    const known = await gm.evaluate(() => game.messages.map(m => m.id))
    await player.evaluate(() => ui.notifications.clear())
    await player.evaluate(async ({ pileJs, uuid, at }) => { (await import(pileJs)).onCanvasDropPile(canvas, { type: 'Item', uuid, x: at.x, y: at.y }) }, { pileJs, uuid: more.kettle, at: standing })
    const asked = await confirmYes()
    const offer = asked ? await offerSince(known) : null
    const cannot = await player.evaluate(() => {
      const no = game.i18n.localize('PUMPKINCOACH.Offer.CannotGive')
      return [...document.querySelectorAll('#notifications .notification')].some(n => n.textContent.includes(no))
    })
    p.check(offer?.target === heap.uuid && !cannot, "a thing dropped on the chest's token on the canvas is offered for that token's heap, not refused", { asked, offer: Boolean(offer), sameHeap: offer?.target === heap.uuid, cannot })
    if (offer) {
      const accept = await gm.evaluate(() => game.i18n.localize('PUMPKINCOACH.Offer.Accept'))
      await gm.locator(`.chat-log [data-message-id="${offer.id}"] .pc-offer-button`).filter({ hasText: accept }).first().click({ timeout: scaled(10000) })
      const count = ({ sid, tid, chestId, id }) => {
        const n = (a) => a ? a.items.filter(i => i.name.startsWith('Kettle')).length : -1
        return { heap: n(game.scenes.get(sid)?.tokens.get(tid)?.actor), world: n(game.actors.get(chestId)), her: n(game.actors.get(id)) }
      }
      const where = { sid: heap.scene, tid: heap.token, chestId: chest.id, id: princessId }
      // The hand-over writes the heap's one first and takes hers after: wait for both, or a count
      // between the two writes reads her as still holding it (a fleet run caught that once).
      await until(gm, (where) => {
        const has = (a) => Boolean(a?.items.some(i => i.name.startsWith('Kettle')))
        return (has(game.scenes.get(where.sid)?.tokens.get(where.tid)?.actor) && !has(game.actors.get(where.id))) || null
      }, where, { timeout: 10000 })
      const landedHeap = await gm.evaluate(count, where)
      p.check(landedHeap.heap === 1 && landedHeap.world === 0 && landedHeap.her === 0, "accepted by the GM, the thing lands in the token's heap, not the world's chest, and leaves her", landedHeap)
    }
  }

  // (b) On the sheet the token opens: offered for the same heap.
  if (heap.token) {
    const known = await gm.evaluate(() => game.messages.map(m => m.id))
    await player.evaluate(async ({ sid, tid, uuid }) => {
      const actor = game.scenes.get(sid)?.tokens.get(tid)?.actor
      if (!actor) return
      await actor.sheet.render({ force: true })
      actor.sheet._onDropItem(new DragEvent('drop'), foundry.utils.fromUuidSync(uuid))
    }, { sid: heap.scene, tid: heap.token, uuid: more.spoon })
    const asked = await confirmYes()
    const offer = asked ? await offerSince(known) : null
    p.check(offer?.target === heap.uuid, "a thing dropped on the sheet the chest's token opens is offered for that token's heap", { asked, offer: Boolean(offer), sameHeap: offer?.target === heap.uuid })
    await player.evaluate(({ sid, tid }) => game.scenes.get(sid)?.tokens.get(tid)?.actor?.sheet.close({ animate: false }), { sid: heap.scene, tid: heap.token })
  }

  // Not hers: a forged ask to drop the chest's teapot is refused, and so is taking it onto her sheet.
  const forged = await player.evaluate(async ({ relayJs, chestId }) => {
    const { QUERIES, queryUser } = await import(relayJs)
    const chest = game.actors.get(chestId)
    const teapot = chest.items.find(i => i.name.startsWith('Teapot'))
    const answer = await queryUser(game.users.activeGM, QUERIES.pileDrop, { actorUuid: chest.uuid, itemId: teapot?.id ?? 'x', claimId: foundry.utils.randomID() }).catch(err => ({ err: String(err) }))
    return { ok: answer?.ok === true }
  }, { relayJs, chestId: chest.id })
  const takeAs = () => player.evaluate(async ({ chestId, id }) => {
    const chest = game.actors.get(chestId)
    const teapot = chest.items.find(i => i.name.startsWith('Teapot'))
    if (teapot) await game.actors.get(id).sheet._onDropItem(new DragEvent('drop'), teapot)
    await globalThis.__pcSleep(1500)
    const n = (a) => a.items.filter(i => i.name.startsWith('Teapot')).length
    return { inChest: n(chest), onHer: n(game.actors.get(id)) }
  }, { chestId: chest.id, id: princessId })
  const refused = await takeAs()
  p.check(!forged.ok && refused.inChest === 1 && refused.onHer === 0, 'a pile not hers: a forged drop ask is refused, and taking from it copies nothing', { forged, refused })
  // A spell in it, written into her grimoire (magic.mjs writeIn): refused while the pile is not hers.
  const writeAs = () => player.evaluate(async ({ magicJs, chestId, id, book }) => {
    const { writeIn } = await import(magicJs)
    const chest = game.actors.get(chestId)
    const charms = () => chest.items.filter(i => i.type === 'spell' && i.name.startsWith('Whisk Charm'))
    const spell = charms()[0]
    const grimoire = game.actors.get(id).items.get(book)
    const name = spell?.name
    const out = spell && grimoire ? await writeIn(grimoire, spell) : null
    const pages = grimoire?.system.spells ?? []
    return { written: Boolean(out), pages: pages.length, named: pages.length === 1 && pages[0]?.name === name, inChest: charms().length }
  }, { magicJs, chestId: chest.id, id: princessId, book: more.book })
  const notWritten = await writeAs()
  p.check(!notWritten.written && notWritten.pages === 0 && notWritten.inChest === 1, 'a pile not hers: a spell from it is refused, not written into her grimoire', notWritten)
  await gm.evaluate(({ chestId, user }) => game.actors.get(chestId).update({ [`ownership.${user}`]: 3 }), { chestId: chest.id, user: playerUser.id })
  await until(player, (chestId) => game.actors.get(chestId)?.isOwner || null, chest.id, { timeout: 8000 })
  const taken = await takeAs()
  p.check(taken.inChest === 0 && taken.onHer === 1, 'given Owner, the player takes the thing: it moves, nothing doubled', taken)
  const written = await writeAs()
  p.check(written.written && written.named && written.inChest === 0, 'given Owner, a spell from the pile written into her grimoire leaves the pile', written)

  // Without Query Users (stubbed in the player's tab only), a drop is refused and nothing moves.
  const noQuery = await player.evaluate(async ({ pileJs, id, sieve }) => {
    const { dropItemToPile } = await import(pileJs)
    const user = game.user
    const own = user.hasPermission
    user.hasPermission = function (perm) { return perm === 'QUERY_USER' ? false : own.call(this, perm) }
    try {
      const ok = await dropItemToPile(game.actors.get(id), sieve)
      return { ok, still: game.actors.get(id).items.has(sieve) }
    } finally {
      user.hasPermission = own
    }
  }, { pileJs, id: princessId, sieve: ids.sieve })
  p.check(noQuery.ok === false && noQuery.still, 'without Query Users the drop is refused and the thing stays', noQuery)

  // Forged asks the GM's client refuses (#19/#32): to drop a spell (Drop is for things), and any with
  // Item piles and Drop off. Nothing moves, and nothing lands in the pile under the claim.
  const recipe = await gm.evaluate(async ({ id, tag }) => (await game.actors.get(id).createEmbeddedDocuments('Item', [{ name: `Recipe ${tag}`, type: 'spell' }]))[0]?.id ?? null, { id: princessId, tag: PROBE_TAG })
  const forgeDrop = (itemId) => player.evaluate(async ({ relayJs, pileJs, id, itemId }) => {
    const { QUERIES, queryUser } = await import(relayJs)
    const claimId = foundry.utils.randomID()
    const answer = await queryUser(game.users.activeGM, QUERIES.pileDrop, { actorUuid: game.actors.get(id).uuid, itemId, claimId }).catch(err => ({ err: String(err) }))
    await globalThis.__pcSleep(500)
    return { ok: answer?.ok === true, still: game.actors.get(id).items.has(itemId), claimed: Boolean((await import(pileJs)).findDroppedPile()?.items.has(claimId)) }
  }, { relayJs, pileJs, id: princessId, itemId })
  const spellAsk = recipe ? await forgeDrop(recipe) : null
  p.check(Boolean(spellAsk) && !spellAsk.ok && spellAsk.still && !spellAsk.claimed, 'a forged ask to drop a spell is refused: it stays on her, nothing lands in the pile', spellAsk)
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'piles', false))
  const offAsk = await forgeDrop(ids.sieve)
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'piles', true))
  p.check(!offAsk.ok && offAsk.still && !offAsk.claimed, 'with Item piles and Drop off, a forged drop ask is refused: the thing stays on her', offAsk)
  // Drop back on her Purse, so the switch below is seen taking it away.
  await until(player, ({ sel, sieve }) => Boolean(document.querySelector(`${sel} [data-item-id="${sieve}"] [data-action="itemDrop"]`)) || null, { sel: sheetSel, sieve: ids.sieve }, { timeout: 10000 })

  // The switch off: Drop goes from her Purse.
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'piles', false))
  const off = await until(player, ({ sel, sieve }) => {
    const row = document.querySelector(`${sel} [data-item-id="${sieve}"]`)
    return row && !row.querySelector('[data-action="itemDrop"]') ? true : null
  }, { sel: sheetSel, sieve: ids.sieve }, { timeout: 10000 })
  p.check(off === true, 'with Item piles and Drop off, her Purse has no Drop', off)
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'piles', true))

  // A pile flag the player plants on her is taken off by the GM's client.
  await player.evaluate((id) => game.actors.get(id).setFlag('pumpkin-coach', 'droppedItemPile', true), princessId)
  const stripped = await until(gm, (id) => game.actors.get(id).getFlag('pumpkin-coach', 'droppedItemPile') ? null : true, princessId, { timeout: 10000 })
  p.check(stripped === true, "a Dropped Item Pile flag a player plants is taken off by the GM's client", stripped)

  // The Game Master in two tabs, each the one elected for a drop at the same instant: two things with no pile
  // made yet (left out, and said, in a world that keeps one of its own), and one thing asked for twice.
  const tab = await sameUserPage(p, gm)
  const dropTwice = async (words) => {
    const things = await gm.evaluate(async ({ id, words, tag }) => (await game.actors.get(id).createEmbeddedDocuments('Item', words.map(w => ({ name: `${w} ${tag}`, type: 'item', system: { quantity: 1 } })), { pcSilent: true })).map(i => i.id), { id: princessId, words, tag: PROBE_TAG })
    await until(tab, ({ id, things }) => things.every(i => game.actors.get(id).items.has(i)) || null, { id: princessId, things }, { timeout: 8000 })
    const claims = await gm.evaluate(() => [foundry.utils.randomID(), foundry.utils.randomID()])
    dropped.push(...claims)
    await atOnce([gm, tab], async ({ relayJs, id, things, claims, user, n }) => {
      const { QUERIES, TAB_ID } = await import(relayJs)
      return CONFIG.queries[QUERIES.pileDrop]({ tab: TAB_ID, actorUuid: `Actor.${id}`, itemId: things[n] ?? things[0], claimId: claims[n] }, { user: game.users.get(user) }).catch(() => null)
    }, { relayJs, id: princessId, things, claims, user: playerUser.id })
    await gm.waitForTimeout(scaled(1500))
    return gm.evaluate(({ id, things, claims }) => {
      const piles = game.actors.filter(a => a.type === 'pile' && a.getFlag('pumpkin-coach', 'droppedItemPile'))
      return { piles: piles.length, landed: piles.reduce((n, a) => n + claims.filter(c => a.items.has(c)).length, 0), hers: things.filter(i => game.actors.get(id).items.has(i)).length }
    }, { id: princessId, things, claims })
  }
  if (hadPile) console.log('  note  the world keeps a Dropped Item Pile of its own: two first drops at once are left out')
  else {
    const firsts = []
    for (let i = 0; i < 6; i++) {
      await gm.evaluate(async (pileJs) => (await import(pileJs)).findDroppedPile()?.delete(), pileJs)
      await until(tab, async (pileJs) => !(await import(pileJs)).findDroppedPile() || null, pileJs, { timeout: 8000 })
      firsts.push(await dropTwice(['Whisk', 'Grater']))
    }
    p.check(firsts.every(f => f.piles === 1 && f.landed === 2 && f.hers === 0), "a world's first two drops, asked of two tabs of the Game Master at once, both land in the one pile", firsts)
  }
  const sames = []
  for (let i = 0; i < 3; i++) sames.push(await dropTwice(['Spatula']))
  p.check(sames.every(s => s.piles === 1 && s.landed === 1 && s.hers === 0), 'one thing dropped twice, asked of two tabs at once, is one thing in the pile', sames)
} catch (err) {
  await p.threw(err)
}
await p.finish()
