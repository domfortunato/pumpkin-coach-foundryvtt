#!/usr/bin/env node
/* global CONFIG, document, foundry, game */
// dev:undo: the Game Master's Undo on a Princess's own cards (chat/undo.mjs). A player's Gift Dice
// roll keeps its record on its card, written by her client; the GM sees the Undo, she does not; undone,
// the die comes back and the card is gone. A Rest undone gives back her Heart Points, her spent dice,
// her meal and a goodie it spoiled (made again with its id). Damage applied from a card, undone, puts
// her Heart Points back and the card's Apply with them. A value changed since is left as it is, and
// the dialog says so. Counts, keys and values only.
import { PROBE_TAG, probe, probeUser, rolledPrincess, scaled, sidebarTab, systemScript, until } from './lib.mjs'

const p = probe('dev:undo', { watchdogMs: 300000 })
try {
  const gm = await p.gmPage()
  const owner = await probeUser(p, gm, 'undo-owner')
  const id = await rolledPrincess(p, gm, 'undone', { owner: owner.id })
  if (!id) throw new Error('the generator made no Princess to undo on')
  for (const [key, value] of [['track-dice', true], ['damage', true], ['change-log', false]]) {
    const was = await gm.evaluate((k) => game.settings.get('pumpkin-coach', k), key)
    p.cleanup(() => gm.evaluate(({ k, v }) => game.settings.set('pumpkin-coach', k, v), { k: key, v: was }))
    await gm.evaluate(({ k, v }) => game.settings.set('pumpkin-coach', k, v), { k: key, v: value })
  }
  // Every die back and her Heart Points at most, to start from a known place.
  await gm.evaluate((id) => {
    const a = game.actors.get(id)
    const off = o => Object.fromEntries(Object.keys(o ?? {}).map(k => [k, false]))
    return a.update({ 'system.heartDice': off(a._source.system.heartDice), 'system.giftDice': off(a._source.system.giftDice), 'system.hp.value': a.system.hp.max, 'system.sapped': false }, { pcSilent: true })
  }, id)
  const player = await p.pageAs(owner.name)
  await sidebarTab(gm, 'chat')
  await sidebarTab(player, 'chat')
  const settle = () => gm.waitForTimeout(scaled(1200))
  const state = () => gm.evaluate((id) => {
    const a = game.actors.get(id)
    return { hp: a.system.hp.value, heart: { ...a._source.system.heartDice }, gift: { ...a._source.system.giftDice }, items: a.items.map(i => `${i.id}:${JSON.stringify(i._source.system.uses ?? null)}`).sort() }
  }, id)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

  /** The GM clicks Undo on a card and answers the dialog; the dialog's text, or null when none came. */
  const undo = async (messageId) => {
    await gm.locator(`.chat-log [data-message-id="${messageId}"] button.pc-undo`).first().click()
    const yes = gm.locator('.application.dialog button[data-action="yes"]').first()
    await yes.waitFor({ state: 'visible', timeout: scaled(10000) })
    const text = await gm.evaluate(() => document.querySelector('.application.dialog .window-content')?.textContent ?? '')
    await yes.click()
    await settle()
    return text
  }

  // 1. A player's Gift Dice roll: one die forced to a 6, so it is spent.
  const before = await state()
  const giftId = await player.evaluate(async ({ id, rolls }) => {
    const was = CONFIG.Dice.randomUniform
    CONFIG.Dice.randomUniform = () => 0.001
    try {
      await (await import(rolls)).rollGiftDice(game.actors.get(id), { count: 1, ability: null })
    } finally { CONFIG.Dice.randomUniform = was }
    return game.messages.contents.at(-1)?.id
  }, { id, rolls: systemScript('sheet/rolls.mjs') })
  await settle()
  const spentGift = await state()
  const record = await gm.evaluate((mid) => game.messages.get(mid)?.getFlag('pumpkin-coach', 'undo') ?? null, giftId)
  p.check(Boolean(record) && record.by === owner.id && record.messages?.[0] === giftId && record.ops.some(o => o.type === 'update'),
    "the Gift Dice card keeps its record, written by the player's client", record && { by: record.by === owner.id, ops: record.ops.length })
  p.check(!same(spentGift.gift, before.gift), 'the roll spent a Gift Die')
  const buttons = {
    gm: await gm.evaluate((mid) => Boolean(document.querySelector(`.chat-log [data-message-id="${mid}"] button.pc-undo`)), giftId),
    player: await player.evaluate((mid) => Boolean(document.querySelector(`.chat-log [data-message-id="${mid}"] button.pc-undo`)), giftId)
  }
  p.check(buttons.gm && !buttons.player, 'the GM sees the Undo on her card, her player does not', buttons)
  await undo(giftId)
  const afterGift = await state()
  p.check(same(afterGift.gift, before.gift), 'undone, the Gift Die is back', { was: before.gift, now: afterGift.gift })
  p.check(await gm.evaluate((mid) => !game.messages.has(mid), giftId), 'undone, the card is gone')

  // 2. A Rest, with a goodie to spoil and something spent: undone, all of it comes back.
  await gm.evaluate(async ({ id, goodies }) => {
    const a = game.actors.get(id)
    await (await import(goodies)).bakeGoodie(a, { spell: { name: 'Ladle Light', range: '', save: '', text: '' }, sum: 4, dice: 1 })
    await a.update({ 'system.hp.value': Math.max(0, a.system.hp.max - 1), 'system.heartDice.heart1': true, 'system.giftDice.gift1': true }, { pcSilent: true })
  }, { id, goodies: systemScript('sheet/goodies.mjs') })
  const beforeRest = await state()
  const restBefore = await gm.evaluate(() => game.messages.contents.length)
  await player.evaluate(async ({ id, rest }) => { (await import(rest)).restPrincess(game.actors.get(id)) }, { id, rest: systemScript('sheet/rest.mjs') })
  const ok = player.locator('.application.pc-dialog button[data-action="ok"]').first()
  await ok.waitFor({ state: 'visible', timeout: scaled(10000) })
  await ok.click()
  const restId = await until(gm, (n) => game.messages.contents.length > n && game.messages.contents.at(-1)?.getFlag('pumpkin-coach', 'undo') ? game.messages.contents.at(-1).id : null, restBefore, { timeout: 10000 })
  const rested = await state()
  p.check(Boolean(restId) && !same(rested, beforeRest), 'the Rest changed her and keeps its record', Boolean(restId))
  await undo(restId)
  const unrested = await state()
  p.check(same(unrested, beforeRest), 'undone, the Rest leaves her as she was: Heart Points, dice, meal and goodie (same id)', { was: beforeRest, now: unrested })

  // 3. Damage from a card, applied by the GM: undone, her Heart Points and the card's Apply come back.
  const hpBefore = (await state()).hp
  const dmgId = await gm.evaluate(async ({ id, damage, tag }) => (await (await import(damage)).rollDashboardDamage({ source: `${tag} a falling pan`, formula: '1', ids: [id], physical: false }))?.id, { id, damage: systemScript('sheet/damage.mjs'), tag: PROBE_TAG })
  await settle()
  const taken = await gm.evaluate(({ id, dmg }) => {
    const card = game.messages.contents.find(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken' && m.getFlag('pumpkin-coach', 'undo'))
    return { takenId: card?.id ?? null, stamped: Boolean(game.messages.get(dmg)?.getFlag('pumpkin-coach', 'damageApplied')), hp: game.actors.get(id).system.hp.value }
  }, { id, dmg: dmgId })
  p.check(taken.takenId && taken.stamped && taken.hp === hpBefore - 1, 'the damage landed, the card is stamped, her card keeps the record', taken)
  await undo(taken.takenId)
  const undamaged = await gm.evaluate(({ id, dmg, took }) => ({
    hp: game.actors.get(id).system.hp.value,
    stamped: Boolean(game.messages.get(dmg)?.getFlag('pumpkin-coach', 'damageApplied')),
    apply: Boolean(document.querySelector(`.chat-log [data-message-id="${dmg}"] button.pc-damage-apply`)),
    gone: !game.messages.has(took)
  }), { id, dmg: dmgId, took: taken.takenId })
  p.check(undamaged.hp === hpBefore && !undamaged.stamped && undamaged.apply && undamaged.gone, "undone, her Heart Points are back, the damage card's Apply is back, her card is gone", undamaged)
  await gm.evaluate((mid) => game.messages.get(mid)?.delete(), dmgId)

  // 4. A value written over since is left alone, and the dialog says so.
  // The undone Rest left her Level die spent again, as it was before the Rest: give her dice back first.
  await gm.evaluate((id) => {
    const a = game.actors.get(id)
    return a.update({ 'system.heartDice': Object.fromEntries(Object.keys(a._source.system.heartDice ?? {}).map(k => [k, false])) }, { pcSilent: true })
  }, id)
  // Not awaited in the page: the count dialog waits for its OK, clicked here.
  await player.evaluate(({ id, rolls }) => { import(rolls).then(m => m.rollHeartDice(game.actors.get(id), { count: 1 })) }, { id, rolls: systemScript('sheet/rolls.mjs') })
  const pick = player.locator('.application.pc-dialog button[data-action="ok"]').first()
  await pick.waitFor({ state: 'visible', timeout: scaled(10000) })
  await pick.click()
  const hcard = await until(gm, (id) => game.messages.contents.findLast(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'heart-dice' && m.getFlag('pumpkin-coach', 'undo'))?.id ?? null, id, { timeout: 10000 })
  const spentKey = await gm.evaluate((mid) => {
    const op = game.messages.get(mid)?.getFlag('pumpkin-coach', 'undo')?.ops.find(o => o.type === 'update')
    return op ? op.changes.map(c => c.path).find(k => k.startsWith('system.heartDice.')) : null
  }, hcard)
  p.check(Boolean(hcard && spentKey), 'the Heart Dice card keeps the die it spent', { hcard: Boolean(hcard), spentKey })
  if (hcard && spentKey) {
    // The GM unticks it by hand: it is no longer what the card wrote, so the Undo leaves it.
    await gm.evaluate(({ id, key }) => game.actors.get(id).update({ [key]: false }, { pcSilent: true }), { id, key: spentKey })
    const text = await undo(hcard)
    const said = await gm.evaluate(() => game.i18n.localize('PUMPKINCOACH.Undo.Changed.one'))
    p.check(text.includes(said), 'the dialog says one value changed since and is left as it is', text.slice(0, 120))
    const now = await gm.evaluate(({ id, key }) => foundry.utils.getProperty(game.actors.get(id)._source, key), { id, key: spentKey })
    p.check(now === false && await gm.evaluate((mid) => !game.messages.has(mid), hcard), 'the value written over keeps its new value, the card is gone', now)
  }
} catch (err) {
  await p.threw(err)
}
await p.finish()
