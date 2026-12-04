#!/usr/bin/env node
/* global DragEvent, game, foundry, document */
// dev:piles: Item Piles and Drop (scripts/piles/). A temporary player owns a Princess with two invented
// kitchen things; from her Purse they press Drop on one, write where it was left, and confirm: the
// GM's client moves it into the Dropped Item Pile (made on that first drop, seen by everyone, with the
// note, in the Party folder), her change log names the player, and the player sees it in the pile,
// the note beside it, with no Delete; deleting the pile says how many things go with it. Her coins
// have no Drop. Given back by the GM, the note stays behind. A pile the GM makes has the stack picture
// and shows a player only its head; the player cannot take from it, nor drop its things by a forged
// ask, until the GM gives them Owner, and then a thing taken moves, not copied. Without Query Users a
// drop is refused. The switch off takes Drop away. A pile flag the player plants on her is taken off
// by the GM's client. Item names are never printed.
import { PROBE_TAG, probe, probeUser, rolledPrincess, scaled, sidebarTab, sweep, systemScript, until } from './lib.mjs'

const p = probe('dev:piles', { watchdogMs: 300000 })
try {
  const gm = await p.gmPage()
  p.cleanup(() => sweep(gm))
  const pileJs = systemScript('piles/pile.mjs')
  const offerJs = systemScript('give/offer.mjs')
  const partyJs = systemScript('dashboard/party.mjs')
  const relayJs = systemScript('give/relay.mjs')
  const i18nJs = systemScript('i18n.mjs')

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
  const wasOn = await gm.evaluate(() => game.settings.get('pumpkin-coach', 'piles'))
  p.cleanup(() => gm.evaluate((on) => game.settings.set('pumpkin-coach', 'piles', on), wasOn))
  if (!wasOn) await gm.evaluate(() => game.settings.set('pumpkin-coach', 'piles', true))

  const playerUser = await probeUser(p, gm, 'dropper')
  const princessId = await rolledPrincess(p, gm, 'dropping', { owner: playerUser.id })
  if (!princessId) throw new Error('the generator made no Princess to drop from')
  const ids = await gm.evaluate(async ({ id, tag }) => {
    const a = game.actors.get(id)
    const [ladle, sieve] = await a.createEmbeddedDocuments('Item', [
      { name: `Ladle ${tag}`, type: 'item', system: { quantity: 1 } },
      { name: `Sieve ${tag}`, type: 'item', system: { quantity: 2 } }
    ])
    const coins = a.items.find(i => i.getFlag('pumpkin-coach', 'coins'))
    return { ladle: ladle.id, sieve: sieve.id, coins: coins?.id ?? null }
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
  }, { sel: sheetSel, ids }, { timeout: scaled(10000) })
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
  }, { pileJs, partyJs, id: princessId, ladle: ids.ladle }, { timeout: scaled(20000) })
  if (landed?.itemId) dropped.push(landed.itemId)
  p.check(landed?.type === 'pile' && landed.observer && landed.linked && landed.party, 'the first drop made the Dropped Item Pile: a pile everyone sees, its token linked, in the Party folder', landed)
  p.check(landed?.note === 'under the stairs', 'the thing left her and is in the pile with its note of where', landed && { note: landed.note })

  const card = await until(gm, ({ fresh, by }) => {
    const m = game.messages.find(m => !fresh.includes(m.id) && m.getFlag('pumpkin-coach', 'changeLog'))
    return m ? { by: m.getFlag('pumpkin-coach', 'changeLog').user === by } : null
  }, { fresh, by: playerUser.id }, { timeout: scaled(10000) })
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
    }, { pileId: landed.pileId, itemId: landed.itemId }, { timeout: scaled(10000) })
    p.check(seen?.where === 'under the stairs' && !seen.del && !seen.add, 'the player reads the pile, the note beside the thing, and cannot delete from it or add to it', seen)
    await player.evaluate((id) => game.actors.get(id).sheet.close({ animate: false }), landed.pileId)

    // Deleting the pile says how many things go with it; No keeps it.
    const want = await gm.evaluate(async ({ i18nJs, pileId }) => {
      const { plural } = await import(i18nJs)
      const pile = game.actors.get(pileId)
      pile.deleteDialog()
      return plural('PUMPKINCOACH.Pile.DeleteWarning', pile.items.size)
    }, { i18nJs, pileId: landed.pileId })
    const warned = await until(gm, (want) => [...document.querySelectorAll('.application.dialog strong')].some(s => s.textContent.trim() === want) || null, want, { timeout: scaled(8000) })
    await gm.locator('.application.dialog button[data-action="no"]').last().click().catch(() => {})
    const kept = await gm.evaluate((id) => Boolean(game.actors.get(id)), landed.pileId)
    p.check(warned === true && kept, 'deleting the Dropped Item Pile says how many things go with it', { warned, kept })

    // The GM gives it back: the note stays behind.
    const back = await gm.evaluate(async ({ offerJs, pileId, itemId, id }) => {
      const { moveItem } = await import(offerJs)
      await moveItem(game.actors.get(pileId).items.get(itemId), game.actors.get(id))
      const it = game.actors.get(id).items.find(i => i.name.startsWith('Ladle'))
      return { home: Boolean(it), note: it?.getFlag('pumpkin-coach', 'droppedAt') ?? null, left: !game.actors.get(pileId).items.has(itemId) }
    }, { offerJs, pileId: landed.pileId, itemId: landed.itemId, id: princessId })
    p.check(back.home && back.left && back.note === null, 'given back by the GM, the thing is hers again and its note stays behind', back)
  }

  // A pile the GM makes: the stack picture, Limited, and a player sees only its head.
  const chest = await gm.evaluate(async (tag) => {
    const a = await foundry.documents.Actor.create({ name: `Chest ${tag}`, type: 'pile' })
    await a.createEmbeddedDocuments('Item', [{ name: `Teapot ${tag}`, type: 'item' }])
    return { id: a.id, img: a.img, limited: a.ownership.default === CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED } // eslint-disable-line no-undef
  }, PROBE_TAG)
  p.check(chest.img.endsWith('/art/game-icons/stack.svg') && chest.limited, 'a pile the GM makes has the stack picture, and players see it as Limited', chest)
  const reached = await until(player, (id) => Boolean(game.actors.get(id)) || null, chest.id, { timeout: scaled(15000) })
  if (!reached) {
    const why = await player.evaluate((id) => ({ actors: game.actors.size, invalid: game.actors.invalidDocumentIds?.has(id) ?? null }), chest.id)
    throw new Error(`the GM's pile never reached the player's client: ${JSON.stringify(why)}`)
  }
  await player.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), chest.id)
  const head = await until(player, (id) => {
    const root = document.querySelector(`.pc-pile-sheet[id*="${id}"]`)
    return root ? { head: Boolean(root.querySelector('.pc-doc-head')), list: Boolean(root.querySelector('.pc-npc-list')) } : null
  }, chest.id, { timeout: scaled(10000) })
  p.check(head?.head && !head.list, 'a Limited viewer sees the pile\'s head, not what it holds', head)
  await player.evaluate((id) => game.actors.get(id).sheet.close({ animate: false }), chest.id)

  // Not hers: a forged ask to drop the chest's teapot is refused, and so is taking it onto her sheet.
  const forged = await player.evaluate(async ({ relayJs, chestId }) => {
    const { QUERIES, queryUser } = await import(relayJs)
    const chest = game.actors.get(chestId)
    const teapot = chest.items.contents[0]
    const answer = await queryUser(game.users.activeGM, QUERIES.pileDrop, { actorUuid: chest.uuid, itemId: teapot?.id ?? 'x', claimId: foundry.utils.randomID() }).catch(err => ({ err: String(err) }))
    return { ok: answer?.ok === true }
  }, { relayJs, chestId: chest.id })
  const takeAs = () => player.evaluate(async ({ chestId, id }) => {
    const chest = game.actors.get(chestId)
    const teapot = chest.items.find(i => i.name.startsWith('Teapot'))
    if (teapot) await game.actors.get(id).sheet._onDropItem(new DragEvent('drop'), teapot)
    await new Promise(resolve => setTimeout(resolve, 1500))
    const n = (a) => a.items.filter(i => i.name.startsWith('Teapot')).length
    return { inChest: n(chest), onHer: n(game.actors.get(id)) }
  }, { chestId: chest.id, id: princessId })
  const refused = await takeAs()
  p.check(!forged.ok && refused.inChest === 1 && refused.onHer === 0, 'a pile not hers: a forged drop ask is refused, and taking from it copies nothing', { forged, refused })
  await gm.evaluate(({ chestId, user }) => game.actors.get(chestId).update({ [`ownership.${user}`]: 3 }), { chestId: chest.id, user: playerUser.id })
  await until(player, (chestId) => game.actors.get(chestId)?.isOwner || null, chest.id, { timeout: scaled(8000) })
  const taken = await takeAs()
  p.check(taken.inChest === 0 && taken.onHer === 1, 'given Owner, the player takes the thing: it moves, nothing doubled', taken)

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

  // The switch off: Drop goes from her Purse.
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'piles', false))
  const off = await until(player, ({ sel, sieve }) => {
    const row = document.querySelector(`${sel} [data-item-id="${sieve}"]`)
    return row && !row.querySelector('[data-action="itemDrop"]') ? true : null
  }, { sel: sheetSel, sieve: ids.sieve }, { timeout: scaled(10000) })
  p.check(off === true, 'with Item piles and Drop off, her Purse has no Drop', off)
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'piles', true))

  // A pile flag the player plants on her is taken off by the GM's client.
  await player.evaluate((id) => game.actors.get(id).setFlag('pumpkin-coach', 'droppedItemPile', true), princessId)
  const stripped = await until(gm, (id) => game.actors.get(id).getFlag('pumpkin-coach', 'droppedItemPile') ? null : true, princessId, { timeout: scaled(10000) })
  p.check(stripped === true, "a Dropped Item Pile flag a player plants is taken off by the GM's client", stripped)
} catch (err) {
  await p.threw(err)
}
await p.finish()
