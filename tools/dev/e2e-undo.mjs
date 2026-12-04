#!/usr/bin/env node
/* global CONFIG, document, foundry, game, ui */
// dev:undo: the Game Master's Undo on a Princess's own cards (chat/undo.mjs). A player's Gift Dice
// roll keeps its record on its card, written by her client; the GM sees the Undo, she does not; undone,
// the die comes back and the card is gone. A Rest undone gives back her Heart Points, her spent dice,
// her meal and a goodie it spoiled (made again with its id). Damage applied from a card, undone, puts
// her Heart Points back and the card's Apply with them. A value changed since is left as it is, and
// the dialog says so. Two writes to her in one action are both undone. A value written over, or the card
// deleted, while the GM is asked: the value is left and told, or nothing is done and the GM told. A record
// the player rewrites to reach past her (a user's role, her level, an NPC) is refused whole. A Mishap's
// Ailment follow-up keeps its record on a card of its own; undone, its button is back and a follow-up used
// after it stays done. Counts, keys and values only.
import { PROBE_TAG, probe, probeUser, rolledPrincess, scaled, sidebarTab, sweep, systemScript, until } from './lib.mjs'

const p = probe('dev:undo', { watchdogMs: 300000 })
try {
  const gm = await p.gmPage()
  // First, so it runs last: what a probe that died left behind, named with PROBE_TAG.
  p.cleanup(() => sweep(gm))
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

  /**
   * The GM clicks Undo on a card and answers the dialog; the dialog's text. `meanwhile`, when given, runs
   * while the dialog is open, before its yes (what others may do while the GM is asked).
   */
  const undo = async (messageId, { meanwhile = null } = {}) => {
    await gm.locator(`.chat-log [data-message-id="${messageId}"] button.pc-undo`).first().click()
    const yes = gm.locator('.application.dialog button[data-action="yes"]').first()
    await yes.waitFor({ state: 'visible', timeout: scaled(10000) })
    const text = await gm.evaluate(() => document.querySelector('.application.dialog .window-content')?.textContent ?? '')
    if (meanwhile) await meanwhile()
    await yes.click()
    await settle()
    return text
  }
  /** The GM's notices cleared, so a notice looked for after is the one that came. */
  const clearNotices = () => gm.evaluate(() => ui.notifications.clear())
  /** Whether the GM was shown a notice of a type ('info', 'warning') whose words are the key's. */
  const noticed = (type, key) => until(gm, ({ type, key }) => {
    const want = game.i18n.localize(key)
    return [...document.querySelectorAll(`#notifications .notification.${type}`)].some(n => (n.querySelector('p')?.textContent ?? n.textContent).trim() === want) || null
  }, { type, key }, { timeout: 5000 }).then(Boolean)
  /**
   * The GM clicks Undo on a card whose record should be refused: no question within about 3 s, and the
   * refusal's notice. A dialog that came anyway is answered No.
   */
  const undoRefused = async (messageId) => {
    await clearNotices()
    await gm.locator(`.chat-log [data-message-id="${messageId}"] button.pc-undo`).first().click()
    const seen = await gm.evaluate(async ({ want, ms }) => {
      let asked = false
      let warned = false
      const end = Date.now() + ms
      while (Date.now() < end) {
        asked ||= Boolean(document.querySelector('.application.dialog button[data-action="yes"]'))
        warned ||= [...document.querySelectorAll('#notifications .notification.warning')].some(n => (n.querySelector('p')?.textContent ?? n.textContent).trim() === game.i18n.localize(want))
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      return { asked, warned }
    }, { want: 'PUMPKINCOACH.Undo.Refused', ms: scaled(3000) })
    if (seen.asked) await gm.locator('.application.dialog button[data-action="no"]').first().click().catch(() => {})
    return seen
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
  // The damage card has no speaker (neither her id nor the tag in its name): deleted however the probe ends.
  if (dmgId) p.cleanup(() => gm.evaluate((mid) => game.messages.get(mid)?.delete(), dmgId))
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

  /**
   * A Heart Dice roll by the player, every die given back first: her card's id and the path of the die
   * it spent, or nulls.
   */
  const heartCard = async () => {
    await gm.evaluate((id) => {
      const a = game.actors.get(id)
      return a.update({ 'system.heartDice': Object.fromEntries(Object.keys(a._source.system.heartDice ?? {}).map(k => [k, false])) }, { pcSilent: true })
    }, id)
    const known = await gm.evaluate(() => game.messages.contents.map(m => m.id))
    // Not awaited in the page: the count dialog waits for its OK, clicked here.
    await player.evaluate(({ id, rolls }) => { import(rolls).then(m => m.rollHeartDice(game.actors.get(id), { count: 1 })) }, { id, rolls: systemScript('sheet/rolls.mjs') })
    const pick = player.locator('.application.pc-dialog button[data-action="ok"]').first()
    await pick.waitFor({ state: 'visible', timeout: scaled(10000) })
    await pick.click()
    const hcard = await until(gm, ({ id, known }) => game.messages.contents.findLast(m => !known.includes(m.id) && m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'heart-dice' && m.getFlag('pumpkin-coach', 'undo'))?.id ?? null, { id, known }, { timeout: 10000 })
    const spentKey = hcard
      ? await gm.evaluate((mid) => {
        const op = game.messages.get(mid)?.getFlag('pumpkin-coach', 'undo')?.ops.find(o => o.type === 'update')
        return op ? op.changes.map(c => c.path).find(k => k.startsWith('system.heartDice.')) ?? null : null
      }, hcard)
      : null
    return { hcard, spentKey }
  }
  const valueAt = (key) => gm.evaluate(({ id, key }) => foundry.utils.getProperty(game.actors.get(id)._source, key), { id, key })
  const cardGone = (mid) => gm.evaluate((mid) => !game.messages.has(mid), mid)

  // 4. A value written over since is left alone, and the dialog says so.
  // The undone Rest left her Level die spent again, as it was before the Rest: heartCard gives her dice back first.
  const h4 = await heartCard()
  p.check(Boolean(h4.hcard && h4.spentKey), 'the Heart Dice card keeps the die it spent', { hcard: Boolean(h4.hcard), spentKey: h4.spentKey })
  if (h4.hcard && h4.spentKey) {
    // The GM unticks it by hand: it is no longer what the card wrote, so the Undo leaves it.
    await gm.evaluate(({ id, key }) => game.actors.get(id).update({ [key]: false }, { pcSilent: true }), { id, key: h4.spentKey })
    const text = await undo(h4.hcard)
    const said = await gm.evaluate(() => game.i18n.localize('PUMPKINCOACH.Undo.Changed.one'))
    p.check(text.includes(said), 'the dialog says one value changed since and is left as it is', text.slice(0, 120))
    const now = await valueAt(h4.spentKey)
    p.check(now === false && await cardGone(h4.hcard), 'the value written over keeps its new value, the card is gone', now)
  }

  // 5. A value written over while the GM is asked: left as it now stands, and the closing notice says so.
  const h5 = await heartCard()
  if (h5.hcard && h5.spentKey) {
    await clearNotices()
    await undo(h5.hcard, { meanwhile: () => gm.evaluate(({ id, key }) => game.actors.get(id).update({ [key]: false }, { pcSilent: true }), { id, key: h5.spentKey }) })
    const out = { value: await valueAt(h5.spentKey), gone: await cardGone(h5.hcard), told: await noticed('info', 'PUMPKINCOACH.Undo.DoneChanged.one') }
    p.check(out.value === false && out.gone && out.told, 'a value written over while the GM is asked keeps its new value, the card is gone, and the GM is told one more had changed', out)
  } else p.check(false, 'a Heart Dice card to undo while its value is written over', h5)

  // 6. The card gone while the GM is asked: nothing is done, and the GM is told.
  const h6 = await heartCard()
  if (h6.hcard) {
    const was = await state()
    await clearNotices()
    await undo(h6.hcard, { meanwhile: () => gm.evaluate((mid) => game.messages.get(mid)?.delete(), h6.hcard) })
    const out = { same: same(await state(), was), told: await noticed('warning', 'PUMPKINCOACH.Undo.Gone') }
    p.check(out.same && out.told, 'a card deleted while the GM is asked: nothing is put back, and the GM is told it is gone', out)
  } else p.check(false, 'a Heart Dice card to delete while the GM is asked', h6)

  // 7. Two writes to her in one action, as damage and the Wounded roll it brings: both undone, none told as changed since.
  await gm.evaluate((id) => {
    const a = game.actors.get(id)
    return a.update({ 'system.hp.value': Math.max(1, a.system.hp.max), 'system.sapped': false }, { pcSilent: true })
  }, id)
  const twoBefore = await gm.evaluate((id) => { const a = game.actors.get(id); return { hp: a._source.system.hp.value, sapped: a._source.system.sapped } }, id)
  const twoId = await player.evaluate(async ({ id, undoUrl }) => {
    const { withUndo } = await import(undoUrl)
    const a = game.actors.get(id)
    const Message = CONFIG.ChatMessage.documentClass
    return withUndo(async () => {
      await a.update({ 'system.hp.value': a.system.hp.value - 1 }, { pcSilent: true })
      await a.update({ 'system.sapped': true }, { pcSilent: true })
      return (await Message.create({ speaker: Message.getSpeaker({ actor: a }), content: '<div class="pumpkin-coach pc-chat">probe</div>' }))?.id ?? null
    })
  }, { id, undoUrl: systemScript('chat/undo.mjs') })
  const twoRecord = twoId && await until(gm, (mid) => game.messages.get(mid)?.getFlag('pumpkin-coach', 'undo')?.ops.filter(o => o.type === 'update').length ?? null, twoId, { timeout: 8000 })
  p.check(twoRecord >= 2, 'one action writing to her twice keeps both writes in its record', { ops: twoRecord })
  if (twoRecord) {
    const text = await undo(twoId)
    const told = await gm.evaluate(() => {
      const one = game.i18n.localize('PUMPKINCOACH.Undo.Changed.one')
      const other = game.i18n.localize('PUMPKINCOACH.Undo.Changed.other').split('{n}').map(s => s.trim()).find(Boolean) ?? ''
      return { one, other }
    })
    const after = await gm.evaluate((id) => { const a = game.actors.get(id); return { hp: a._source.system.hp.value, sapped: a._source.system.sapped } }, id)
    const out = { after, before: twoBefore, saidChanged: text.includes(told.one) || (told.other && text.includes(told.other)), gone: await cardGone(twoId) }
    p.check(after.hp === twoBefore.hp && after.sapped === false && !out.saidChanged && out.gone, 'undone, both writes are put back (her Heart Points and Sapped), and nothing is told as changed since', out)
  }

  // 8. A record the player rewrites to reach past her is refused whole: no question, a notice, nothing done.
  const npcUuid = await gm.evaluate(async (tag) => (await foundry.documents.Actor.create({ name: `${tag} undo kettle`, type: 'npc' }))?.uuid ?? null, PROBE_TAG)
  if (npcUuid) p.cleanup(() => gm.evaluate((uuid) => foundry.utils.fromUuidSync(uuid)?.delete(), npcUuid))
  const herUuid = await gm.evaluate((id) => game.actors.get(id).uuid, id)
  /** A recorded card of hers posted by the player, whose record the player then rewrites to the one op given. */
  const forged = async (op) => {
    const mid = await player.evaluate(async ({ id, undoUrl }) => {
      const { withUndo } = await import(undoUrl)
      const Message = CONFIG.ChatMessage.documentClass
      return withUndo(async () => (await Message.create({ speaker: Message.getSpeaker({ actor: game.actors.get(id) }), content: '<div class="pumpkin-coach pc-chat">probe</div>' }))?.id ?? null)
    }, { id, undoUrl: systemScript('chat/undo.mjs') })
    if (!mid) return null
    await until(player, (mid) => Boolean(game.messages.get(mid)?.getFlag('pumpkin-coach', 'undo')), mid, { timeout: 8000 })
    await player.evaluate(({ mid, op }) => game.messages.get(mid).setFlag('pumpkin-coach', 'undo', { ops: [op], messages: [mid] }), { mid, op })
    const seen = await until(gm, ({ mid, op }) => game.messages.get(mid)?.getFlag('pumpkin-coach', 'undo')?.ops?.[0]?.type === op.type && Boolean(document.querySelector(`.chat-log [data-message-id="${mid}"] button.pc-undo`)), { mid, op }, { timeout: 8000 })
    return seen ? mid : null
  }
  const forgeries = [
    {
      what: "a user's role",
      op: (uuid, role) => ({ type: 'update', uuid, changes: [{ path: 'role', before: 4, after: role }] }),
      args: () => gm.evaluate((uid) => [game.users.get(uid).uuid, game.users.get(uid).role], owner.id),
      now: () => gm.evaluate((uid) => game.users.get(uid)?.role, owner.id)
    },
    {
      what: 'her level',
      op: (uuid, level) => ({ type: 'update', uuid, changes: [{ path: 'system.level.value', before: 4, after: level }] }),
      args: async () => [herUuid, await gm.evaluate((id) => game.actors.get(id)._source.system.level?.value ?? 1, id)],
      now: () => gm.evaluate((id) => game.actors.get(id)._source.system.level?.value ?? null, id)
    },
    {
      what: 'an NPC deleted as a thing it made',
      op: (uuid) => ({ type: 'create', uuid }),
      args: async () => [npcUuid],
      now: () => gm.evaluate((uuid) => Boolean(foundry.utils.fromUuidSync(uuid)), npcUuid)
    }
  ]
  for (const f of forgeries) {
    const args = await f.args()
    const was = await f.now()
    const mid = await forged(f.op(...args))
    if (!mid) {
      p.check(false, `a card whose record the player rewrote to reach ${f.what}`, { posted: false })
      continue
    }
    const seen = await undoRefused(mid)
    const out = { asked: seen.asked, warned: seen.warned, same: same(await f.now(), was), kept: !await cardGone(mid) }
    p.check(!out.asked && out.warned && out.same && out.kept, `a record the player rewrote to reach ${f.what} is refused whole: no question, the GM is told, nothing changes, the card stays`, out)
    await gm.evaluate((mid) => game.messages.get(mid)?.delete(), mid)
  }

  // 9. A Mishap's Ailment follow-ups: each posts its own card, which keeps its record. The first undone
  // while the second stays done: her Ailment is unticked, its button is back, the second stays done.
  const ailWas = await gm.evaluate((id) => ({ ...game.actors.get(id)._source.system.ailments }), id)
  p.cleanup(() => gm.evaluate(({ id, was }) => game.actors.get(id)?.update(Object.fromEntries(Object.entries(was).map(([k, v]) => [`system.ailments.${k}`, v])), { pcSilent: true }), { id, was: ailWas }))
  await gm.evaluate((id) => game.actors.get(id).update({ 'system.ailments.weary': false, 'system.ailments.woozy': false }, { pcSilent: true }), id)
  const rollId = await player.evaluate(async (id) => {
    const a = game.actors.get(id)
    const Message = CONFIG.ChatMessage.documentClass
    const follow = [{ face: 4, name: '', kind: 'ailment', ailment: 'weary' }, { face: 4, name: '', kind: 'ailment', ailment: 'woozy' }]
    return (await Message.create({ speaker: Message.getSpeaker({ actor: a }), content: '<div class="pc-chat pc-chat-probe"></div>', flags: { 'pumpkin-coach': { follow } } }))?.id ?? null
  }, id)
  if (!rollId) throw new Error('the player posted no card with follow-ups')
  // Her cards go with her too (rolledPrincess); these are deleted sooner, however the probe ends.
  p.cleanup(() => gm.evaluate(({ id, rollId }) => {
    const cards = game.messages.filter(m => m.id === rollId || (m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'mishap-mark')).map(m => m.id)
    return cards.length ? foundry.documents.ChatMessage.deleteDocuments(cards) : null
  }, { id, rollId }))
  const followButton = player.locator(`.chat-log [data-message-id="${rollId}"] button.pc-mishap-follow`).first()
  await followButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await followButton.click()
  const first = await until(player, (mid) => Boolean(game.messages.get(mid)?.getFlag('pumpkin-coach', 'followDone0')), rollId, { timeout: 10000 })
  // The card is drawn again with the first marked done: its one button left is the second's.
  const secondButton = player.locator(`.chat-log [data-message-id="${rollId}"] button.pc-mishap-follow`)
  await until(player, (mid) => document.querySelectorAll(`.chat-log [data-message-id="${mid}"] button.pc-mishap-follow`).length === 1 || null, rollId, { timeout: 8000 })
  await secondButton.first().click()
  const second = await until(player, (mid) => Boolean(game.messages.get(mid)?.getFlag('pumpkin-coach', 'followDone1')), rollId, { timeout: 10000 })
  const mark = await until(gm, ({ id, rollId }) => {
    const card = game.messages.contents.find(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'mishap-mark' && m.getFlag('pumpkin-coach', 'card')?.data?.ailment === 'weary' && m.getFlag('pumpkin-coach', 'undo'))
    if (!card) return null
    const ops = card.getFlag('pumpkin-coach', 'undo').ops ?? []
    const at = (test, path) => ops.some(o => o.type === 'update' && test(o.uuid) && (o.changes ?? []).some(c => c.path === path))
    return {
      id: card.id,
      actor: at(u => u === game.actors.get(id).uuid, 'system.ailments.weary'),
      roll: at(u => u.endsWith(`ChatMessage.${rollId}`), 'flags.pumpkin-coach.followDone0')
    }
  }, { id, rollId }, { timeout: 10000 })
  p.check(Boolean(first && second && mark?.actor && mark?.roll), 'an Ailment follow-up posts its own card, which keeps the record (her Ailment and the roll card\'s mark)', { first, second, mark: mark && { actor: mark.actor, roll: mark.roll } })
  if (mark?.id) {
    const text = await undo(mark.id)
    const changedOne = await gm.evaluate(() => game.i18n.localize('PUMPKINCOACH.Undo.Changed.one'))
    const read = ({ id, rollId, markId }) => {
      const a = game.actors.get(id)
      const roll = game.messages.get(rollId)
      const li = document.querySelector(`.chat-log [data-message-id="${rollId}"]`)
      return {
        weary: a._source.system.ailments?.weary,
        woozy: a._source.system.ailments?.woozy,
        mark0: roll?.getFlag('pumpkin-coach', 'followDone0') ?? null,
        mark1: roll?.getFlag('pumpkin-coach', 'followDone1') ?? null,
        buttons: li?.querySelectorAll('button.pc-mishap-follow').length ?? -1,
        lines: li?.querySelectorAll('p.pc-mishap-follow').length ?? -1,
        markGone: !game.messages.has(markId)
      }
    }
    const ids = { id, rollId, markId: mark.id }
    const settled = r => r.weary === false && r.woozy === true && r.mark0 === null && r.mark1 === true && r.buttons === 1 && r.lines === 1 && r.markGone
    // Polled until the roll card is drawn again, as until() does, keeping the last read for the report.
    let out
    const end = Date.now() + scaled(8000)
    do {
      out = await gm.evaluate(read, ids)
      if (settled(out)) break
      await gm.waitForTimeout(150)
    } while (Date.now() < end)
    p.check(!text.includes(changedOne) && settled(out), 'undone, the Ailment is unticked and its button is back, while the follow-up used after it stays done', { ...out, saidChanged: text.includes(changedOne) })
  }
} catch (err) {
  await p.threw(err)
}
await p.finish()
