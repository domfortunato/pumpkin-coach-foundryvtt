#!/usr/bin/env node
/* global CONST, canvas, document, foundry, game, getComputedStyle, ui */
// dev:party: the party at the table (dashboard/party-tools.mjs). The Party page's Place the party on
// this scene puts a token for everyone in the Party folder on the scene viewed: the Princesses in
// marching order, then the folder's others, the leader in the cell at the top right of the view, left of
// the sidebar, everyone on screen (the user's ask, 2026-12-10), each on a cell of its own, a Princess's token linked; pressed again it places nobody and says so; a token taken away is
// placed again on a free cell, the others left where they are, and on a gridless scene on a square no
// token overlaps. The Party page's switch letting players
// create Princesses, turned on, turns a logged-in player's sidebar, collapsed on the chat, to the Actors
// tab with the Party folder unfolded; the Game Master's own sidebar stays where it was, and turning the
// switch off opens nothing; a player's popped-out Actors directory is brought forward in its stead, the
// sidebar left alone. The switches and Place share one row, what each does its tooltip, upright (the
// user's ask, 2026-12-09). The Party page's Players may shop switch (the user's ask, 2026-12-10), in the
// CharGen page's style: turned on, the setting is written and a player's Actors tab opens on the
// Marketplace button; off, the button goes and nothing opens; greyed while the Marketplace is off.
// Counts and ids only.
import { PROBE_TAG, forceSetting, probe, probeUser, rolledPrincess, sweep, until } from './lib.mjs'

const p = probe('dev:party', { watchdogMs: 300000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))

  // Two Princesses and an ally in the Party folder; others made by earlier probes moved out while this runs.
  const ids = [await rolledPrincess(p, page, 'party first'), await rolledPrincess(p, page, 'party second')]
  if (ids.some(id => !id)) throw new Error('the generator made no Princesses for the party')
  const setup = await page.evaluate(async ({ ids, tag }) => {
    let folder = game.folders.find(x => x.type === 'Actor' && x.getFlag('pumpkin-coach', 'party'))
    const made = !folder
    folder ??= await foundry.documents.Folder.create({ name: 'Party', type: 'Actor', flags: { 'pumpkin-coach': { party: true } } })
    const others = folder.contents.filter(a => !ids.includes(a.id)).map(a => a.id)
    if (others.length) await foundry.documents.Actor.updateDocuments(others.map(id => ({ _id: id, folder: null })))
    await foundry.documents.Actor.updateDocuments(ids.map(id => ({ _id: id, folder: folder.id })))
    const ally = await foundry.documents.Actor.create({ name: `${tag} Teapot Knight`, type: 'npc', folder: folder.id })
    const scene = await foundry.documents.Scene.create({ name: `${tag} pantry`, width: 1600, height: 1200, tokenVision: false })
    return { folderId: made ? folder.id : null, folder: folder.id, others, ally: ally.id, scene: scene.id, kept: canvas.scene?.id ?? null }
  }, { ids, tag: PROBE_TAG })
  p.cleanup(() => page.evaluate(async ({ folderId, folder, others, ally, scene, kept }) => {
    if (canvas.scene?.id === scene) {
      const back = kept ? game.scenes.get(kept) : null
      if (back) await back.view()
    }
    await game.scenes.get(scene)?.delete()
    await game.actors.get(ally)?.delete()
    const back = others.filter(id => game.actors.get(id)).map(id => ({ _id: id, folder }))
    if (back.length) await foundry.documents.Actor.updateDocuments(back)
    if (folderId) await game.folders.get(folderId)?.delete()
  }, setup))
  // The second Princess leads.
  await forceSetting(p, page, 'party-marching-order', [ids[1], ids[0]])
  await page.evaluate(async (sid) => {
    await game.scenes.get(sid).view()
    // Every notice this page shows, for the checks to read.
    globalThis.__pcNotes = []
    for (const kind of ['info', 'warn']) {
      const was = ui.notifications[kind].bind(ui.notifications)
      ui.notifications[kind] = (message, options) => {
        globalThis.__pcNotes.push(options?.localize ? game.i18n.localize(message) : String(message))
        return was(message, options)
      }
    }
  }, setup.scene)
  await until(page, (sid) => (canvas.ready && canvas.scene?.id === sid) || null, setup.scene, { timeout: 15000 })
  // The generator on and players' creation off. Its switch is on the CharGen page now (the user's ask,
  // 2026-12-09), so the Party page's row holds Place alone of the two.
  await forceSetting(p, page, 'chargen', true)
  await forceSetting(p, page, 'player-chargen', false)
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'party' }))
  p.cleanup(() => page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-dashboard')?.close()))
  const row = await until(page, () => {
    const place = document.querySelector('#pumpkin-coach-dashboard #pc-party-place')
    if (!place) return null
    return {
      label: place.textContent.trim(),
      oneRow: place.parentElement.matches('.pc-party-session'),
      switchHere: Boolean(place.closest('.pc-party')?.querySelector('[data-action="playerChargen"]')),
      lines: place.closest('.pc-party')?.querySelectorAll('.pc-party-session .pc-hint').length ?? -1,
      tips: [place.dataset.tooltipText],
      want: [game.i18n.localize('PUMPKINCOACH.Dashboard.Party.PlaceTip')]
    }
  }, null, { timeout: 15000 })
  p.check(row?.label === 'Place the party on this scene', 'the Party page has the Place button', row?.label)
  p.check(row?.oneRow && !row.switchHere && row.lines === 0, "Place stands in the Party page's row, with no line of words under it, and the players switch is no longer there", row)
  p.check(row && row.tips[0] === row.want[0], 'what Place does is its tooltip', row?.tips)
  // Hovered, core's tooltip shows those words, upright.
  await page.locator('#pc-party-place').hover()
  const shown = await until(page, (want) => {
    const tip = game.tooltip?.tooltip
    if (!tip?.classList.contains('active') || tip.textContent.trim() !== want) return null
    const italic = [tip, ...tip.querySelectorAll('*')].some(el => getComputedStyle(el).fontStyle === 'italic')
    return { text: tip.textContent.trim(), italic }
  }, row?.want[0], { timeout: 10000 }).catch(() => null)
  await page.mouse.move(0, 0)
  p.check(shown && !shown.italic, 'hovered, Place shows its tooltip, not in italics', shown)

  /* ---- Place the party on this scene ---- */
  const clickAndRead = async (selector, ready, arg = setup) => {
    await page.evaluate(() => { globalThis.__pcNotes.length = 0 })
    await page.locator(selector).click()
    return until(page, ready, arg, { timeout: 15000 })
  }
  const order = [ids[1], ids[0], setup.ally]
  const placed = await clickAndRead('#pc-party-place', ({ scene, ids }) => {
    const s = game.scenes.get(scene)
    if (s.tokens.size < 3 || !globalThis.__pcNotes.length) return null
    const tokens = [...s.tokens]
    // The view's top right, left of the sidebar, 24 pixels in, held inside the scene (party-tools.mjs
    // viewCorner, cluster.mjs cornerAnchor): the leader's cell is the one whose token's top-right
    // corner stands there or just inside it.
    const board = document.getElementById('board').getBoundingClientRect()
    const side = ui.sidebar.element.getBoundingClientRect()
    const right = side.width ? Math.min(board.right, side.left) : board.right
    const size = s.grid.size
    const view = canvas.canvasCoordinatesFromClient({ x: right - 24, y: board.top + 24 })
    const r = canvas.dimensions.sceneRect
    const corner = canvas.grid.getTopLeftPoint({
      x: Math.max(r.x, Math.min(r.x + r.width - size, view.x - size)),
      y: Math.max(r.y, Math.min(r.y + r.height - size, view.y + size - 1))
    })
    const box = t => {
      const a = canvas.clientCoordinatesFromCanvas({ x: t.x, y: t.y })
      const b = canvas.clientCoordinatesFromCanvas({ x: t.x + t.width * size, y: t.y + t.height * size })
      return { left: a.x, top: a.y, right: b.x, bottom: b.y }
    }
    const lead = tokens.find(t => t.actorId === ids[1])
    const mid = canvas.stage.pivot
    return {
      actors: tokens.map(t => t.actorId),
      cells: tokens.map(t => `${t.x},${t.y}`),
      linked: tokens.filter(t => t.actor?.type === 'character').every(t => t.actorLink),
      corner: `${corner.x},${corner.y}`,
      onScreen: tokens.map(box).every(q => q.left >= board.left - 0.5 && q.right <= right + 0.5 && q.top >= board.top - 0.5 && q.bottom <= board.bottom + 0.5),
      upperRight: Boolean(lead) && lead.x + size / 2 > mid.x && lead.y + size / 2 < mid.y,
      at: Object.fromEntries(tokens.map(t => [t.actorId, `${t.x},${t.y}`])),
      notes: [...globalThis.__pcNotes],
      want: game.i18n.format('PUMPKINCOACH.Dashboard.Party.Placed.other', { n: 3, scene: s.name })
    }
  }, { ...setup, ids })
  p.check(placed && order.every(id => placed.actors.includes(id)) && placed.actors.length === 3, 'Place puts a token for everyone in the Party folder, the ally too, on the scene viewed', placed?.actors)
  p.check(placed?.at[ids[1]] === placed?.corner && placed.upperRight, "the marching leader stands in the cell at the top right of the view, left of the sidebar, right of and above the view's middle", placed && { leader: placed.at[ids[1]], corner: placed.corner, upperRight: placed.upperRight })
  p.check(placed?.onScreen, 'everyone placed is on the screen, left of the sidebar', placed?.onScreen)
  p.check(placed && new Set(placed.cells).size === 3 && placed.linked, "each on a cell of its own, a Princess's token linked to her", placed && { cells: placed.cells, linked: placed.linked })
  p.check(placed?.notes.at(-1) === placed?.want, 'and it says how many it placed, and where', placed?.notes)

  const again = await clickAndRead('#pc-party-place', ({ scene }) => {
    if (!globalThis.__pcNotes.length) return null
    const s = game.scenes.get(scene)
    return { tokens: s.tokens.size, notes: [...globalThis.__pcNotes], want: game.i18n.format('PUMPKINCOACH.Dashboard.Party.PlaceAllThere', { scene: s.name }) }
  })
  p.check(again?.tokens === 3 && again.notes.at(-1) === again.want, 'pressed again, it places nobody and says everyone is there already', again)

  // The ally's token taken away: placed again, on a free cell, the Princesses left where they stood.
  await page.evaluate(async ({ scene, ally }) => {
    const s = game.scenes.get(scene)
    await s.deleteEmbeddedDocuments('Token', s.tokens.filter(t => t.actorId === ally).map(t => t.id))
  }, setup)
  const refill = await clickAndRead('#pc-party-place', ({ scene }) => {
    const s = game.scenes.get(scene)
    if (s.tokens.size < 3 || !globalThis.__pcNotes.length) return null
    const tokens = [...s.tokens]
    return {
      cells: tokens.map(t => `${t.x},${t.y}`),
      at: Object.fromEntries(tokens.map(t => [t.actorId, `${t.x},${t.y}`])),
      notes: [...globalThis.__pcNotes],
      want: [game.i18n.format('PUMPKINCOACH.Dashboard.Party.Placed.one', { n: 1, scene: s.name }), game.i18n.format('PUMPKINCOACH.Dashboard.Party.PlacedThere.other', { n: 2 })].join(' ')
    }
  })
  p.check(refill && new Set(refill.cells).size === 3 && refill.at[ids[0]] === placed?.at[ids[0]] && refill.at[ids[1]] === placed?.at[ids[1]],
    'a token taken away is placed again on a free cell, the others left where they stood', refill && { cells: refill.cells })
  p.check(refill?.notes.at(-1) === refill?.want, 'and it says one was placed and two were there already', refill?.notes)

  // The scene made gridless, the ally's token taken away again and placed: on a square no token overlaps
  // (Foundry review #10: a gridless grid's offset is the pixel itself, so no cell was ever seen taken).
  await page.evaluate(async ({ scene, ally }) => {
    const s = game.scenes.get(scene)
    await s.deleteEmbeddedDocuments('Token', s.tokens.filter(t => t.actorId === ally).map(t => t.id))
    await s.update({ 'grid.type': CONST.GRID_TYPES.GRIDLESS })
  }, setup)
  await until(page, (sid) => (canvas.ready && canvas.scene?.id === sid && canvas.grid.isGridless && game.scenes.get(sid).tokens.size === 2) || null, setup.scene, { timeout: 15000 })
  const loose = await clickAndRead('#pc-party-place', ({ scene }) => {
    const s = game.scenes.get(scene)
    if (s.tokens.size < 3 || !globalThis.__pcNotes.length) return null
    const size = s.grid.size
    const boxes = [...s.tokens].map(t => ({ x: t.x, y: t.y, w: t.width * size, h: t.height * size }))
    const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
    return { gridless: canvas.grid.isGridless, tokens: boxes.length, overlapping: boxes.flatMap((a, i) => boxes.slice(i + 1).filter(b => overlap(a, b))).length }
  })
  p.check(loose?.gridless && loose.tokens === 3 && loose.overlapping === 0, 'on a gridless scene, the token placed again overlaps none of those there', loose)

  /* ---- Players may create Princesses, turned on from the CharGen page: each player's Actors tab, the Party folder unfolded ---- */
  const player = await probeUser(p, page, 'Party Player')
  // The player owns the first Princess, so the Party folder is in their Actors tab.
  await page.evaluate(({ id, user }) => game.actors.get(id).update({ [`ownership.${user}`]: 3 }), { id: ids[0], user: player.id })
  const pl = await p.pageAs(player.name)
  const parked = () => {
    ui.sidebar.changeTab('chat', 'primary')
    ui.sidebar.collapse()
  }
  await pl.evaluate(parked)
  await page.evaluate(() => ui.sidebar.changeTab('chat', 'primary'))
  const before = await until(pl, () => (ui.sidebar.tabGroups.primary === 'chat' && !ui.sidebar.expanded) ? true : null, null, { timeout: 10000 })
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'chargen' }))
  const flip = (pressed) => until(page, (was) => {
    const b = document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page #pc-chargen-players')
    if (!b || b.disabled || b.getAttribute('aria-checked') !== was) return null
    b.click()
    return true
  }, pressed, { timeout: 10000 })
  await flip('false')
  const opened = await until(pl, (folder) => {
    if (ui.sidebar.tabGroups.primary !== 'actors' || !ui.sidebar.expanded) return null
    const uuid = game.folders.get(folder)?.uuid
    const el = ui.actors.element?.querySelector(`.directory-item.folder[data-uuid="${uuid}"]`)
    return el ? { tab: ui.sidebar.tabGroups.primary, expanded: ui.sidebar.expanded, folderOpen: el.classList.contains('expanded'), recorded: game.folders._expanded[uuid] === true } : null
  }, setup.folder, { timeout: 15000 }).catch(() => null)
  p.check(before && opened?.folderOpen && opened.recorded, "turned on, the player's sidebar, collapsed on the chat, turns to the Actors tab with the Party folder unfolded", opened)
  const gmTab = await page.evaluate(() => ui.sidebar.tabGroups.primary)
  p.check(gmTab === 'chat', "the Game Master's own sidebar stays where it was", gmTab)
  // Turned off, nothing opens.
  await pl.evaluate(parked)
  await flip('true')
  // The change reached the player's Foundry (its onChange runs there as it lands), then a scaled moment
  // for a sidebar that should not move (Foundry review #10: an unscaled sleep stood before this read).
  const offThere = await until(pl, () => game.settings.get('pumpkin-coach', 'player-chargen') === false || null, null, { timeout: 10000 })
  await pl.evaluate(() => globalThis.__pcSleep(1000))
  const off = await pl.evaluate(() => ({ tab: ui.sidebar.tabGroups.primary, expanded: ui.sidebar.expanded }))
  p.check(offThere && off.tab === 'chat' && !off.expanded, 'turned off, the player is left where they are', { ...off, reached: Boolean(offThere) })

  // The player's Actors directory popped out, under her sheet: turned on, that window comes forward
  // with the Party folder unfolded, and the sidebar is left on the chat (Foundry review #10: core's
  // activate on the sidebar's directory never raised its popout).
  await pl.evaluate(async (id) => {
    ui.sidebar.changeTab('chat', 'primary')
    ui.sidebar.collapse()
    await ui.actors.renderPopout()
    await game.actors.get(id).sheet.render({ force: true })
  }, ids[0])
  const covered = await until(pl, (id) => {
    const sheet = game.actors.get(id).sheet
    return (ui.actors.popout?.rendered && sheet.rendered && ui.activeWindow === sheet) || null
  }, ids[0], { timeout: 10000 })
  await flip('false')
  const raised = await until(pl, (folder) => {
    const pop = ui.actors.popout
    if (!pop?.rendered || ui.activeWindow !== pop) return null
    const uuid = game.folders.get(folder)?.uuid
    const el = pop.element?.querySelector(`.directory-item.folder[data-uuid="${uuid}"]`)
    if (!el?.classList.contains('expanded')) return null
    return { tab: ui.sidebar.tabGroups.primary, expanded: ui.sidebar.expanded, folderOpen: true }
  }, setup.folder, { timeout: 15000 }).catch(() => null)
  p.check(covered && raised?.folderOpen && raised.tab === 'chat' && !raised.expanded, "with the player's Actors directory popped out, turned on brings that window forward with the Party folder unfolded, the sidebar left on the chat", { covered: Boolean(covered), raised })
  await flip('true')
  await until(pl, () => game.settings.get('pumpkin-coach', 'player-chargen') === false || null, null, { timeout: 10000 })
  await pl.evaluate(async (id) => {
    await game.actors.get(id).sheet.close()
    await ui.actors.popout?.close()
  }, ids[0])

  /* ---- Players may shop, on the Party page (the user's ask, 2026-12-10): the CharGen page's switch ---- */
  await forceSetting(p, page, 'market', true)
  await forceSetting(p, page, 'player-market', false)
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'party' }))
  const shopLook = await until(page, () => {
    const b = document.querySelector('#pumpkin-coach-dashboard .pc-party-session #pc-party-market')
    if (!b || b.disabled || b.getAttribute('aria-checked') !== 'false') return null
    return {
      role: b.getAttribute('role'),
      word: b.querySelector('.pc-switch-word')?.textContent.trim(),
      track: Boolean(b.querySelector('.pc-switch-track')),
      title: document.getElementById(b.getAttribute('aria-labelledby'))?.textContent.trim(),
      tip: b.closest('.pc-party-switch')?.dataset.tooltipText,
      want: { title: game.i18n.localize('PUMPKINCOACH.Settings.PlayerMarket'), tip: game.i18n.localize('PUMPKINCOACH.Settings.PlayerMarketHint') }
    }
  }, null, { timeout: 15000 }).catch(() => null)
  p.check(shopLook?.role === 'switch' && shopLook.track && shopLook.word === 'Off' && shopLook.title === shopLook.want.title && shopLook.tip === shopLook.want.tip,
    "the Party page's row has the Players may shop switch in the CharGen page's style, off, what it does its tooltip", shopLook)
  const shopFlip = (was) => until(page, (was) => {
    const b = document.querySelector('#pumpkin-coach-dashboard #pc-party-market')
    if (!b || b.disabled || b.getAttribute('aria-checked') !== was) return null
    b.click()
    return true
  }, was, { timeout: 10000 })
  // Turned on: the setting written, the switch drawn on, and the player's Actors tab opened with the
  // Marketplace button at its top.
  await pl.evaluate(parked)
  await shopFlip('false')
  const shopOn = await until(pl, () => {
    if (game.settings.get('pumpkin-coach', 'player-market') !== true) return null
    if (ui.sidebar.tabGroups.primary !== 'actors' || !ui.sidebar.expanded) return null
    return ui.actors.element?.querySelector('.pumpkin-coach-market-open') ? true : null
  }, null, { timeout: 15000 }).catch(() => null)
  const drawnOn = await until(page, () => document.querySelector('#pumpkin-coach-dashboard #pc-party-market')?.getAttribute('aria-checked') === 'true' || null, null, { timeout: 10000 }).catch(() => null)
  p.check(shopOn && drawnOn, "turned on, the setting is written, the switch shows On, and the player's sidebar turns to the Actors tab with the Marketplace button", { opened: Boolean(shopOn), drawnOn: Boolean(drawnOn) })
  // Turned off: the button goes, and the player is left where they are.
  await pl.evaluate(parked)
  await shopFlip('true')
  const shopOff = await until(pl, () => (game.settings.get('pumpkin-coach', 'player-market') === false && !ui.actors.element?.querySelector('.pumpkin-coach-market-open')) || null, null, { timeout: 10000 }).catch(() => null)
  await pl.evaluate(() => globalThis.__pcSleep(1000))
  const shopStay = await pl.evaluate(() => ({ tab: ui.sidebar.tabGroups.primary, expanded: ui.sidebar.expanded }))
  p.check(shopOff && shopStay.tab === 'chat' && !shopStay.expanded, "turned off, the player's Marketplace button goes and the player is left where they are", { off: Boolean(shopOff), ...shopStay })
  // The Marketplace off: the switch greyed, its tip saying why.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'market', false))
  const shopGrey = await until(page, () => {
    const b = document.querySelector('#pumpkin-coach-dashboard #pc-party-market')
    if (!b?.disabled) return null
    return { tip: b.closest('.pc-party-switch')?.dataset.tooltipText, want: game.i18n.localize('PUMPKINCOACH.Dashboard.Party.MarketOffTip') }
  }, null, { timeout: 10000 }).catch(() => null)
  p.check(shopGrey && shopGrey.tip === shopGrey.want, 'with the Marketplace off, the switch is greyed and its tooltip says why', shopGrey)
} catch (err) {
  await p.threw(err)
}
await p.finish()
