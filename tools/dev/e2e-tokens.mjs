#!/usr/bin/env node
/* global CONFIG, CONST, PIXI, canvas, foundry, game */
// dev:tokens: an actor's tokens on the canvas (documents.mjs, canvas/token.mjs; the maintainer's asks,
// 2026-12-09). A rename carries the prototype token's name while it still wore the former one, and every
// placed token still on the former name, linked or unlinked; a token named on purpose keeps its name; an
// unlinked token renamed through its own actor follows alone, the actor it came from untouched; a player
// renaming their own Princess renames her token with no Game Master's hand. A Princess's placed token
// shows her name to everyone and can see. A long name wraps onto more lines under its token, a
// Princess's broken before the joiner, so "of" and her realm stand on a line of their own and no line
// ends in "of" (canvas/name-lines.mjs; the maintainer, 2026-12-10), where balancing alone would have
// broken it elsewhere; core's text style, which the elevation tooltip draws from too, keeps its wrapping
// off. Counts, names and ids only.
import { PROBE_TAG, probe, probeUser, sweep, systemScript, until } from './lib.mjs'

const p = probe('dev:tokens', { watchdogMs: 300000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))

  // A scene with a Princess's two tokens (one named on purpose), an NPC's unlinked token and one with a
  // long name.
  const LONG = `${PROBE_TAG} Wilhelmina Marigold Featherstonehaugh of the Rattling Colander`
  const setup = await page.evaluate(async ({ tag, long }) => {
    const Actor = CONFIG.Actor.documentClass
    // `chargen.left`, so core's Create Actor dialog does not ask about her.
    const princess = await Actor.create({ name: `${tag} Plum`, type: 'character', flags: { 'pumpkin-coach': { chargen: { left: true } } } }, { renderSheet: false })
    const npc = await Actor.create({ name: `${tag} Spoon`, type: 'npc' }, { renderSheet: false })
    const tall = await Actor.create({ name: long, type: 'npc', prototypeToken: { displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS } }, { renderSheet: false })
    const short = await Actor.create({ name: `${tag} Fig`, type: 'npc', prototypeToken: { displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS } }, { renderSheet: false })
    const scene = await foundry.documents.Scene.create({ name: `${tag} larder`, width: 1600, height: 1200, tokenVision: false })
    const at = (actor, x, y, extra = {}) => ({ ...actor.prototypeToken.toObject(), actorId: actor.id, x, y, ...extra })
    const tokens = await scene.createEmbeddedDocuments('Token', [
      at(princess, 200, 200),
      at(princess, 400, 200, { name: `${tag} The Teapot` }),
      at(npc, 600, 200),
      at(tall, 400, 600),
      at(short, 800, 600),
      // A Princess-shaped name too wide for one line, on a token of its own name: one whose joiner break
      // differs from the even break alone (Foundry review #11: the first name broke the same both ways).
      at(short, 1200, 600, { name: 'Princess Fig of the Pantry' })
    ])
    const kept = canvas.scene?.id ?? null
    await scene.view()
    // Each found by where it stands: tokens made in one call may come back in another order.
    const byAt = (x, y) => tokens.find(t => t.x === x && t.y === y)?.id ?? null
    const ids = [[200, 200], [400, 200], [600, 200], [400, 600], [800, 600], [1200, 600]].map(([x, y]) => byAt(x, y))
    return { princess: princess.id, npc: npc.id, tall: tall.id, short: short.id, scene: scene.id, kept, tokens: ids }
  }, { tag: PROBE_TAG, long: LONG })
  p.cleanup(() => page.evaluate(async ({ scene, kept, princess, npc, tall, short }) => {
    if (canvas.scene?.id === scene) {
      const back = kept ? game.scenes.get(kept) : null
      if (back) await back.view()
    }
    await game.scenes.get(scene)?.delete()
    for (const id of [princess, npc, tall, short]) await game.actors.get(id)?.delete()
  }, setup))
  await until(page, (sid) => (canvas.ready && canvas.scene?.id === sid && canvas.tokens.placeables.length === 6) || null, setup.scene, { timeout: 15000 })
  const [mine, teapot, spoon, tallId, shortId, figId] = setup.tokens

  // Her placed token, from her prototype: her name shown to everyone, and sight.
  const placed = await page.evaluate(({ scene, mine }) => {
    const t = game.scenes.get(scene).tokens.get(mine)
    return { displayName: t.displayName, always: CONST.TOKEN_DISPLAY_MODES.ALWAYS, sight: t.sight.enabled, link: t.actorLink, shown: canvas.tokens.get(mine)?.nameplate?.visible ?? null }
  }, { scene: setup.scene, mine })
  p.check(placed?.displayName === placed?.always && placed.sight === true && placed.link === true && placed.shown === true,
    "a Princess's placed token is linked, can see, and shows her name to everyone", placed)

  // A rename: her prototype and her token on the former name follow, the token named on purpose stays.
  const renamed = await page.evaluate(async ({ id, scene, mine, teapot, name }) => {
    await game.actors.get(id).update({ name })
    const s = game.scenes.get(scene)
    await globalThis.__pcUntil(() => s.tokens.get(mine)?.name === name, 10000)
    return { proto: game.actors.get(id).prototypeToken.name, token: s.tokens.get(mine).name, teapot: s.tokens.get(teapot).name }
  }, { id: setup.princess, scene: setup.scene, mine, teapot, name: `${PROBE_TAG} Damson` })
  p.check(renamed?.proto === `${PROBE_TAG} Damson` && renamed.token === `${PROBE_TAG} Damson`,
    'a rename takes her prototype token and her placed token still on the former name along', renamed)
  p.check(renamed?.teapot === `${PROBE_TAG} The Teapot`, 'a token named on purpose keeps its name', renamed)

  // A prototype named on purpose keeps its name too.
  const ownProto = await page.evaluate(async ({ id, tag }) => {
    const a = game.actors.get(id)
    await a.update({ 'prototypeToken.name': `${tag} Pip` })
    await a.update({ name: `${tag} Greengage` })
    return game.actors.get(id).prototypeToken.name
  }, { id: setup.princess, tag: PROBE_TAG })
  p.check(ownProto === `${PROBE_TAG} Pip`, 'a prototype token named on purpose keeps its name through a rename', ownProto)

  // An unlinked token renamed through its own actor: that token follows, the NPC it came from does not.
  const unlinked = await page.evaluate(async ({ npc, scene, spoon, name }) => {
    const t = game.scenes.get(scene).tokens.get(spoon)
    await t.actor.update({ name })
    await globalThis.__pcUntil(() => t.name === name, 10000)
    return { token: t.name, actor: game.actors.get(npc).name, proto: game.actors.get(npc).prototypeToken.name, link: t.actorLink }
  }, { npc: setup.npc, scene: setup.scene, spoon, name: `${PROBE_TAG} Ladle` })
  p.check(unlinked?.link === false && unlinked.token === `${PROBE_TAG} Ladle` && unlinked.actor === `${PROBE_TAG} Spoon` && unlinked.proto === `${PROBE_TAG} Spoon`,
    'an unlinked token renamed through its own actor follows alone, the NPC it came from untouched', unlinked)

  // A player renaming their own Princess: her token follows from the player's own client.
  const player = await probeUser(p, page, 'Token Player')
  await page.evaluate(async ({ id, user }) => game.actors.get(id).update({ [`ownership.${user}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }), { id: setup.princess, user: player.id })
  const pl = await p.pageAs(player.name)
  const byPlayer = await pl.evaluate(async ({ id, name }) => {
    await game.actors.get(id).update({ name })
    return true
  }, { id: setup.princess, name: `${PROBE_TAG} Sloe` })
  const followed = await until(page, ({ scene, mine, name }) => game.scenes.get(scene).tokens.get(mine)?.name === name || null,
    { scene: setup.scene, mine, name: `${PROBE_TAG} Sloe` }, { timeout: 10000 }).catch(() => null)
  p.check(byPlayer === true && Boolean(followed), "a player renaming their own Princess renames her token with no Game Master's hand", { byPlayer, followed })

  // A Princess-shaped name for the fig token, picked at the token's own wrap width: two lines by the
  // joiner rule, and a different break by balancing alone, so the check below proves the rule is used.
  const FIGS = ['Princess Fig of the Pantry Shelf', 'Princess Fig of Pantry Shelves', 'Lady Fig of the Pantry Shelf', 'Princess Marmalade Fig of the Pantry',
    'Princess Fig of the Lower Pantry Shelves', 'Fig of the Pantry Shelf', 'Princess Fig of the Pantry']
  const figName = await page.evaluate(async ({ figId, lines, names }) => {
    const fig = canvas.tokens.get(figId)
    const { nameLines, realmJoiner } = await import(lines)
    const style = fig?.nameplate?.style
    if (!style) return null
    const flat = style.clone()
    flat.wordWrap = false
    const measure = text => PIXI.TextMetrics.measureText(text, flat).width
    const joiner = realmJoiner(game.i18n.localize('PUMPKINCOACH.Chargen.NameForm'))
    return names.find(n => {
      const joined = nameLines(n, measure, style.wordWrapWidth, joiner)
      return joined.split('\n').length === 2 && joined !== nameLines(n, measure, style.wordWrapWidth)
    }) ?? null
  }, { figId, lines: systemScript('canvas/name-lines.mjs'), names: FIGS })
  if (figName) {
    await page.evaluate(({ scene, figId, name }) => game.scenes.get(scene).tokens.get(figId).update({ name }), { scene: setup.scene, figId, name: figName })
    await until(page, ({ figId, name }) => (canvas.tokens.get(figId)?.document.name === name && canvas.tokens.get(figId)?.nameplate?.text.includes('\n')) || null,
      { figId, name: figName }, { timeout: 10000 }).catch(() => null)
  }

  // A long name wraps under its token: the system's Token class breaks it into lines of its own, with
  // core's text style left unwrapped (the elevation tooltip draws from it too).
  const wrap = await page.evaluate(async ({ tallId, shortId, figId, lines }) => {
    const long = canvas.tokens.get(tallId)
    const short = canvas.tokens.get(shortId)
    const fig = canvas.tokens.get(figId)
    // The fig's name broken with the joiner and without it, measured as the token measures it.
    const { nameLines, realmJoiner } = await import(lines)
    const style = fig?.nameplate?.style
    const flat = style?.clone()
    if (flat) flat.wordWrap = false
    const measure = text => PIXI.TextMetrics.measureText(text, flat).width
    const joiner = realmJoiner(game.i18n.localize('PUMPKINCOACH.Chargen.NameForm'))
    return {
      fig: fig?.nameplate?.text ?? null,
      figJoined: flat ? nameLines(fig.document.name, measure, style.wordWrapWidth, joiner) : null,
      figBalanced: flat ? nameLines(fig.document.name, measure, style.wordWrapWidth) : null,
      cls: CONFIG.Token.objectClass.name,
      core: CONFIG.Token.objectClass.prototype instanceof foundry.canvas.placeables.Token,
      coreStyle: long?._getTextStyle().wordWrap ?? null,
      tooltip: long?.tooltip?.style?.wordWrap ?? null,
      longHeight: Math.round(long?.nameplate?.height ?? 0),
      shortHeight: Math.round(short?.nameplate?.height ?? 0),
      within: Boolean(long && long.nameplate.width <= long.w * 2.5 * (long.nameplate.scale.x || 1) + 4)
    }
  }, { tallId, shortId, figId, lines: systemScript('canvas/name-lines.mjs') })
  p.check(wrap?.cls === 'PumpkinToken' && wrap.core && wrap.coreStyle === false && wrap.tooltip === false,
    "the system's token class extends core's and leaves core's text style, the elevation tooltip's too, unwrapped", wrap)
  p.check(wrap?.longHeight > wrap?.shortHeight * 1.5 && wrap.within, 'a long name runs onto more lines under its token, no wider than the wrap width', wrap)
  const figRows = wrap?.fig?.split('\n') ?? []
  p.check(Boolean(figName) && figRows.length === 2 && figRows[1].startsWith('of ') && !figRows.some(r => /(^| )of$/.test(r)) && wrap.figJoined === wrap.fig && wrap.figBalanced !== wrap.fig,
    "a Princess's long name breaks before the joiner, her title and name on top and \"of\" and her realm below, where balancing alone would not", wrap && { figName, fig: wrap.fig, joined: wrap.figJoined, balanced: wrap.figBalanced })
} catch (err) {
  await p.threw(err)
}
await p.finish()
