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
// after it stays done. The dialog names the Princesses it changes under its question, each once, the
// language's way and as text (a name with markup is not drawn): her for a write to her things too, both
// Princesses a damage card hit, nobody when her only write was written over, and above the changed-since
// line when there is one. An Undo of first aid that puts her back at 0 owes no Wounded roll and posts no
// prompt. Spend Pluck (chat/pluck-undo.mjs): a player's clover on any d20 roll's card, hers or a monster's
// SAVE, not the GM's; spent, the card goes with what it changed (a monster's Heart Points from her attack's
// applied damage, a combatant's initiative), her Pluck goes down 1 and a card says so; at 0 it is refused;
// no clover on a Heart Dice card nor with Pluck Points off; with two Princesses and none assigned, the one
// picked pays. Counts, keys, values and the probe's own names only.
import { PROBE_TAG, forceSetting, markMessages, probe, probeUser, rolledPrincess, scaled, sidebarTab, sweep, systemScript, until, watchWithin } from './lib.mjs'

const p = probe('dev:undo', { watchdogMs: 300000 })
try {
  const gm = await p.gmPage()
  // First, so it runs last: what a probe that died left behind, named with PROBE_TAG.
  p.cleanup(() => sweep(gm))
  const owner = await probeUser(p, gm, 'undo-owner')
  const id = await rolledPrincess(p, gm, 'undone', { owner: owner.id })
  if (!id) throw new Error('the generator made no Princess to undo on')
  for (const [key, value] of [['track-dice', true], ['damage', true], ['change-log', false]]) await forceSetting(p, gm, key, value)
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

  /** What the last Undo dialog asked: its paragraphs' text, in order, and whether it drew a `<b>` (from a name). */
  let asked = { paras: [], bold: false }
  /**
   * The GM clicks Undo on a card and answers the dialog; the dialog's text (its paragraphs kept in
   * `asked`). `meanwhile`, when given, runs while the dialog is open, before its yes (what others may do
   * while the GM is asked).
   */
  const undo = async (messageId, { meanwhile = null } = {}) => {
    await gm.locator(`.chat-log [data-message-id="${messageId}"] button.pc-undo`).first().click()
    const yes = gm.locator('.application.dialog button[data-action="yes"]').first()
    await yes.waitFor({ state: 'visible', timeout: scaled(10000) })
    const read = await gm.evaluate(() => {
      const box = document.querySelector('.application.dialog .window-content')
      return { text: box?.textContent ?? '', paras: [...(box?.querySelectorAll('p') ?? [])].map(p => p.textContent.trim()), bold: Boolean(box?.querySelector('b')) }
    })
    asked = { paras: read.paras, bold: read.bold }
    if (meanwhile) await meanwhile()
    await yes.click()
    await settle()
    return read.text
  }
  /**
   * The dialog's line naming the Princesses an Undo changes (chat/undo.mjs; docs/design.md, Undo on a
   * card), as this probe expects it: one name, or two joined the English way (the first, the word and,
   * the second) in an English world, the language's list elsewhere; the one form or the other.
   */
  const namesLine = (names) => gm.evaluate((names) => {
    const joined = names.length === 1
      ? names[0]
      : game.i18n.lang === 'en' && names.length === 2 ? `${names[0]} and ${names[1]}` : game.i18n.getListFormatter({ type: 'conjunction' }).format(names)
    return game.i18n.format(`PUMPKINCOACH.Undo.Names.${names.length === 1 ? 'one' : 'other'}`, { names: joined, n: names.length })
  }, names)
  /** The dialog's other lines: its question and one value changed since. */
  const lines = await gm.evaluate(() => ({
    ask: game.i18n.localize('PUMPKINCOACH.Undo.Ask'),
    changedOne: game.i18n.localize('PUMPKINCOACH.Undo.Changed.one'),
    // How a names line starts, in either form: no paragraph starting so means no names line.
    heads: ['one', 'other'].map(f => game.i18n.localize(`PUMPKINCOACH.Undo.Names.${f}`).split('{names}')[0].trim())
  }))
  const noNames = () => !asked.paras.some(t => lines.heads.some(h => t.startsWith(h)))
  const herName = await gm.evaluate((id) => game.actors.get(id).name, id)
  const herLine = await namesLine([herName])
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
    const seen = await watchWithin(gm, { notice: { key: 'PUMPKINCOACH.Undo.Refused' }, dialog: '.application.dialog button[data-action="yes"]' }, 3000)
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
  const restBefore = await markMessages(gm)
  await player.evaluate(async ({ id, rest }) => { (await import(rest)).restPrincess(game.actors.get(id)) }, { id, rest: systemScript('sheet/rest.mjs') })
  const ok = player.locator('.application.pc-dialog button[data-action="ok"]').first()
  await ok.waitFor({ state: 'visible', timeout: scaled(10000) })
  await ok.click()
  const restId = await until(gm, (mark) => game.messages.contents.find(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'undo'))?.id ?? null, restBefore, { timeout: 10000 })
  const rested = await state()
  p.check(Boolean(restId) && !same(rested, beforeRest), 'the Rest changed her and keeps its record', Boolean(restId))
  const restText = await undo(restId)
  const unrested = await state()
  p.check(same(unrested, beforeRest), 'undone, the Rest leaves her as she was: Heart Points, dice, meal and goodie (same id)', { was: beforeRest, now: unrested })
  // Its record writes her and her things (a meal used, a goodie spoiled): the dialog names her, once, and no thing.
  const restNamed = { line: asked.paras.filter(t => t === herLine).length, times: restText.split(herName).length - 1 }
  p.check(restNamed.line === 1 && restNamed.times === 1, "the Rest's dialog names her once, for her and her things alike, and names no thing", restNamed)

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

  // 3b. Damage applied to two Princesses at once, one of them named with markup: one record, on the first
  // one's card. Its dialog names both, once each, in the record's order, joined the English way, in the
  // Princesses form; the name with markup is shown as its text, never drawn. Undone, both are back.
  const id2 = await rolledPrincess(p, gm, '<b>Kettle</b> & Pot')
  if (id2) {
    const pair = await gm.evaluate(async (ids) => {
      for (const x of ids) {
        const a = game.actors.get(x)
        const max = Math.max(4, Number(a.system.hp.max) || 0)
        await a.update({ 'system.hp.max': max, 'system.hp.value': max }, { pcSilent: true })
      }
      return { name: game.actors.get(ids[1]).name, hp: ids.map(x => game.actors.get(x).system.hp.value) }
    }, [id, id2])
    const pairDmg = await gm.evaluate(async ({ ids, damage, tag }) => (await (await import(damage)).rollDashboardDamage({ source: `${tag} a dropped tray`, formula: '1', ids, physical: false }))?.id, { ids: [id, id2], damage: systemScript('sheet/damage.mjs'), tag: PROBE_TAG })
    if (pairDmg) p.cleanup(() => gm.evaluate((mid) => game.messages.get(mid)?.delete(), pairDmg))
    // The card whose record holds the damage card's stamp: the first Princess's.
    const pairCard = pairDmg && await until(gm, ({ ids, dmg }) => game.messages.contents.find(m => ids.includes(m.speaker?.actor) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken' &&
      (m.getFlag('pumpkin-coach', 'undo')?.ops ?? []).some(o => String(o.uuid ?? '').endsWith(`ChatMessage.${dmg}`)) && document.querySelector(`.chat-log [data-message-id="${m.id}"] button.pc-undo`))?.id ?? null, { ids: [id, id2], dmg: pairDmg }, { timeout: 10000 })
    if (pairCard) {
      const text = await undo(pairCard)
      const want = await namesLine([herName, pair.name])
      const line = asked.paras.find(t => t.startsWith(lines.heads[1])) ?? ''
      const out = {
        markup: pair.name.includes('<b>'),
        line: line === want,
        once: [herName, pair.name].map(n => line.split(n).length - 1),
        drawn: asked.bold,
        raw: text.includes(pair.name)
      }
      p.check(out.line && out.once.every(n => n === 1), 'a damage card that hit two Princesses: its dialog names both once each, in order, joined the English way, in the Princesses form', out)
      p.check(out.markup && !out.drawn && out.raw, 'a Princess named with markup is named as text: the dialog draws no <b>, and holds her name as written', out)
      const back = await gm.evaluate((ids) => ids.map(x => game.actors.get(x).system.hp.value), [id, id2])
      p.check(same(back, pair.hp), 'undone, both Princesses the card hit have their Heart Points back', { was: pair.hp, now: back })
    } else p.check(false, 'a damage card applied to two Princesses keeps its record on the first one\'s card', { dmg: Boolean(pairDmg) })
  } else p.check(false, 'the generator made a second Princess for a damage card to hit', { id2 })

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
    // Her only write was written over, so the Undo sets nothing of hers back: nobody is named.
    p.check(noNames() && !text.includes(herName), 'with her only write written over since, the dialog has no names line and names her nowhere', { paras: asked.paras.length, named: text.includes(herName) })
    const now = await valueAt(h4.spentKey)
    p.check(now === false && await cardGone(h4.hcard), 'the value written over keeps its new value, the card is gone', now)
  }

  // 5. A value written over while the GM is asked: left as it now stands, and the closing notice says so.
  const h5 = await heartCard()
  if (h5.hcard && h5.spentKey) {
    await clearNotices()
    await undo(h5.hcard, { meanwhile: () => gm.evaluate(({ id, key }) => game.actors.get(id).update({ [key]: false }, { pcSilent: true }), { id, key: h5.spentKey }) })
    // Asked before the value was written over: her player's Heart Dice card names her, under the question.
    const named = { ask: asked.paras.indexOf(lines.ask), her: asked.paras.indexOf(herLine), changed: asked.paras.includes(lines.changedOne) }
    p.check(named.ask === 0 && named.her === 1 && !named.changed, "her player's Heart Dice card: the dialog names her right under its question, in the one-Princess form", named)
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

  /**
   * One action of the player's writing to her twice, her Heart Points down one and Sapped ticked, then
   * posting a card: the card's id, or null.
   */
  const twoWrites = () => player.evaluate(async ({ id, undoUrl }) => {
    const { withUndo } = await import(undoUrl)
    const a = game.actors.get(id)
    const Message = CONFIG.ChatMessage.documentClass
    return withUndo(async () => {
      await a.update({ 'system.hp.value': a.system.hp.value - 1 }, { pcSilent: true })
      await a.update({ 'system.sapped': true }, { pcSilent: true })
      return (await Message.create({ speaker: Message.getSpeaker({ actor: a }), content: '<div class="pumpkin-coach pc-chat">probe</div>' }))?.id ?? null
    })
  }, { id, undoUrl: systemScript('chat/undo.mjs') })

  // 7. Two writes to her in one action, as damage and the Wounded roll it brings: both undone, none told as changed since.
  await gm.evaluate((id) => {
    const a = game.actors.get(id)
    return a.update({ 'system.hp.value': Math.max(1, a.system.hp.max), 'system.sapped': false }, { pcSilent: true })
  }, id)
  const twoBefore = await gm.evaluate((id) => { const a = game.actors.get(id); return { hp: a._source.system.hp.value, sapped: a._source.system.sapped } }, id)
  const twoId = await twoWrites()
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

  // 7b. Two writes to her in one action, her Heart Points written over by the GM before the click: the
  // dialog asks, names her for the write still to put back, then says one value changed since, in that
  // order. Undone, Sapped is back and her Heart Points keep the GM's number.
  const partStart = await gm.evaluate(async (id) => {
    const a = game.actors.get(id)
    const max = Math.max(4, Number(a.system.hp.max) || 0)
    await a.update({ 'system.hp.max': max, 'system.hp.value': max, 'system.sapped': false }, { pcSilent: true })
    return max
  }, id)
  const partId = await twoWrites()
  const partRecord = partId && await until(gm, (mid) => (game.messages.get(mid)?.getFlag('pumpkin-coach', 'undo')?.ops.filter(o => o.type === 'update').length ?? 0) >= 2 && Boolean(document.querySelector(`.chat-log [data-message-id="${mid}"] button.pc-undo`)), partId, { timeout: 8000 })
  if (partRecord) {
    await gm.evaluate(({ id, hp }) => game.actors.get(id).update({ 'system.hp.value': hp }, { pcSilent: true }), { id, hp: partStart - 2 })
    await undo(partId)
    const order = { ask: asked.paras.indexOf(lines.ask), her: asked.paras.indexOf(herLine), changed: asked.paras.indexOf(lines.changedOne) }
    p.check(order.ask === 0 && order.her > order.ask && order.changed > order.her, 'with one of her two writes written over, the dialog names her between its question and the changed-since line', order)
    const after = await gm.evaluate((id) => { const a = game.actors.get(id); return { hp: a._source.system.hp.value, sapped: a._source.system.sapped } }, id)
    p.check(after.hp === partStart - 2 && after.sapped === false && await cardGone(partId), 'undone, Sapped is put back and her Heart Points keep the number written over them', { after, want: partStart - 2 })
  } else p.check(false, 'one action writing to her twice keeps its record, for a value to be written over', { posted: Boolean(partId) })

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
      // Only a Game Master's record may set another character's Heart Points back (undo-rules.mjs, the kind npc).
      what: "an NPC's Heart Points",
      op: (uuid, hp) => ({ type: 'update', uuid, changes: [{ path: 'system.hp.value', before: hp + 3, after: hp }] }),
      args: async () => [npcUuid, await gm.evaluate((uuid) => foundry.utils.fromUuidSync(uuid)?._source.system.hp?.value ?? 0, npcUuid)],
      now: () => gm.evaluate((uuid) => foundry.utils.fromUuidSync(uuid)?._source.system.hp?.value ?? null, npcUuid)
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

  // 10. An Undo that puts her back at 0 is no fall (data/models.mjs #markFall, `pcUndo`; Foundry review #8:
  // it owed a new Wounded roll and posted a new prompt). At 0 with no roll owed, a healing kit's first aid
  // (no dice) brings her to 1; its Undo puts her back at 0, owes no roll and posts no prompt.
  await gm.evaluate((id) => game.actors.get(id).update({ 'system.hp.value': 0, 'flags.pumpkin-coach.wound.pending': false }, { pcSilent: true, pcNoWound: true }), id)
  const aidMark = await markMessages(gm)
  await gm.evaluate(async ({ id, js }) => { (await import(js)).firstAid(game.actors.get(id)) }, { id, js: systemScript('sheet/damage.mjs') })
  const kit = gm.locator('.application.pc-dialog input[name="kit"]').first()
  await kit.waitFor({ state: 'visible', timeout: scaled(10000) })
  await kit.check()
  await gm.locator('.application.pc-dialog button[data-action="normal"]').first().click()
  const aided = await until(gm, ({ id, mark }) => {
    const m = game.messages.find(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'first-aid' && m.getFlag('pumpkin-coach', 'undo'))
    return m && game.actors.get(id).system.hp.value === 1 && document.querySelector(`.chat-log [data-message-id="${m.id}"] button.pc-undo`) ? m.id : null
  }, { id, mark: aidMark }, { timeout: 10000 })
  if (aided) {
    const undoMark = await markMessages(gm)
    await undo(aided)
    const fell = await until(gm, (id) => game.actors.get(id).system.hp.value === 0 || null, id, { timeout: 8000 })
    // Time for a prompt to be posted, were one owed.
    await gm.waitForTimeout(scaled(1000))
    const after = await gm.evaluate(({ id, mark }) => {
      const a = game.actors.get(id)
      return {
        hp: a.system.hp.value,
        owed: a.getFlag('pumpkin-coach', 'wound')?.pending === true,
        prompts: game.messages.filter(m => !mark.includes(m.id) && [id, a.uuid].includes(m.getFlag('pumpkin-coach', 'woundPrompt'))).length
      }
    }, { id, mark: undoMark })
    p.check(Boolean(fell) && after.hp === 0 && !after.owed && after.prompts === 0,
      'an Undo of first aid puts her back at 0 Heart Points with no Wounded roll owed and no new prompt', after)
  } else p.check(false, "a healing kit's first aid at 0, with its Undo", { aided })
  await gm.evaluate((id) => { const a = game.actors.get(id); return a.update({ 'system.hp.value': a.system.hp.max, 'flags.pumpkin-coach.wound.pending': false }, { pcSilent: true }) }, id)

  /* ---- Spend Pluck to take a d20 roll back (chat/pluck-undo.mjs; the user's house rule, 2026-12-15) ---- */
  // Pluck Points on and unlocked, so the Pluck set is her ceiling too; she is the player's assigned character.
  await forceSetting(p, gm, 'self-care', true)
  await forceSetting(p, gm, 'self-care-award', true)
  const setPluck = (actorId, n) => gm.evaluate(({ actorId, n }) => game.actors.get(actorId).update({ 'system.pluck.value': n }, { pcSilent: true }), { actorId, n })
  const pluckOf = (actorId) => gm.evaluate((actorId) => game.actors.get(actorId).system.pluck?.value ?? null, actorId)
  await setPluck(id, 1)
  const wasCharacter = await gm.evaluate(({ owner, id }) => { const u = game.users.get(owner); const was = u.character?.id ?? null; return u.update({ character: id }).then(() => was) }, { owner: owner.id, id })
  p.cleanup(() => gm.evaluate(({ owner, was }) => game.users.get(owner)?.update({ character: was }), { owner: owner.id, was: wasCharacter }))
  const pluckMark = await markMessages(gm)
  /** A new card of a name, posted since `mark`, once the player's log has drawn it: its id. */
  const newCard = (name, mark) => until(player, ({ name, mark }) => {
    const m = game.messages.contents.findLast(x => !mark.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === name)
    return m && document.querySelector(`.chat-log [data-message-id="${m.id}"]`) ? m.id : null
  }, { name, mark }, { timeout: 10000 })
  /** Whether a page's chat log shows the clover on a card. */
  const clover = (page, mid) => page.evaluate((mid) => Boolean(document.querySelector(`.chat-log [data-message-id="${mid}"] button.pc-pluck`)), mid)
  /** The player's Virtue test, rolled from her sheet's dialog (Normal): its card's id. */
  const playerTest = async () => {
    const mark = await markMessages(gm)
    await player.evaluate(({ id, rolls }) => { import(rolls).then(m => m.virtueTest(game.actors.get(id), 'wits')) }, { id, rolls: systemScript('sheet/rolls.mjs') })
    await player.locator('.application.pc-dialog button[data-action="normal"]').first().click()
    return newCard('virtue-test', mark)
  }
  /** The player clicks the clover and answers Yes (choosing `payer` first when the confirm offers a choice). */
  const spend = async (mid, { payer = null } = {}) => {
    await player.locator(`.chat-log [data-message-id="${mid}"] button.pc-pluck`).first().click()
    const yes = player.locator('.application.pc-pluck-dialog button[data-action="yes"]').first()
    await yes.waitFor({ state: 'visible', timeout: scaled(10000) })
    if (payer) await player.locator('.application.pc-pluck-dialog select[name="payer"]').first().selectOption(payer)
    await yes.click()
  }
  /** The card a spend leaves: "<her name> spent Pluck…", posted since `mark`, with no Undo record. */
  const spentCard = (mark, name) => until(gm, ({ mark, name }) => {
    const want = game.i18n.format('PUMPKINCOACH.Pluck.Spent', { name })
    const m = game.messages.contents.find(x => !mark.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'pluck-spent')
    return m ? { text: m.content.includes(want) || document.querySelector(`.chat-log [data-message-id="${m.id}"]`)?.textContent.includes(want), record: Boolean(m.getFlag('pumpkin-coach', 'undo')) } : null
  }, { mark, name }, { timeout: 10000 })

  /** Wait until her Pluck is `n`: it is spent once the card is gone, so a read right after may come first. */
  const pluckAt = (actorId, n) => until(gm, ({ actorId, n }) => game.actors.get(actorId)?.system.pluck?.value === n || null, { actorId, n }, { timeout: 10000 })

  const test1 = await playerTest()
  if (test1) {
    p.check(await clover(player, test1) && !(await clover(gm, test1)), "a d20 roll's card shows the clover to her player, not to the Game Master", { player: await clover(player, test1), gm: await clover(gm, test1) })
    const mark = await markMessages(gm)
    await spend(test1)
    const gone = await until(gm, (mid) => !game.messages.has(mid) || null, test1, { timeout: 10000 })
    const left = await spentCard(mark, herName)
    await pluckAt(id, 0)
    p.check(Boolean(gone) && (await pluckOf(id)) === 0 && left?.text === true && left.record === false,
      'spent, the card is gone, her Pluck is 0, and one card says she spent Pluck to pretend that never happened, with no Undo of its own', { gone: Boolean(gone), pluck: await pluckOf(id), left })
  } else p.check(false, "the player's Virtue test card, for the clover", { test1 })

  // At 0, the click says she has none, and nothing changes.
  const test2 = await playerTest()
  if (test2) {
    await player.evaluate(() => ui.notifications.clear())
    await player.locator(`.chat-log [data-message-id="${test2}"] button.pc-pluck`).first().click()
    const told = await until(player, (name) => {
      const want = game.i18n.format('PUMPKINCOACH.Pluck.None', { name })
      return [...document.querySelectorAll('#notifications .notification')].some(n => n.textContent.includes(want)) || null
    }, herName, { timeout: 5000 })
    await settle()
    p.check(Boolean(told) && (await gm.evaluate((mid) => game.messages.has(mid), test2)) && (await pluckOf(id)) === 0, 'with no Pluck left the click says so, and the card stays', { told: Boolean(told) })
  } else p.check(false, "the player's second Virtue test card, for no Pluck left", { test2 })

  // A monster's SAVE the Game Master rolls: the player may take it back too; it keeps no record, so it is only deleted.
  const npcId = await gm.evaluate(async (tag) => (await CONFIG.Actor.documentClass.create({ name: `${tag} pluck goose`, type: 'npc', system: { save: { value: 10 }, hp: { value: 6, max: 6 } } })).id, PROBE_TAG)
  p.cleanup(() => gm.evaluate((nid) => game.actors.get(nid)?.delete(), npcId))
  await setPluck(id, 1)
  const saveMark = await markMessages(gm)
  await gm.evaluate(async ({ nid, rolls }) => (await import(rolls)).saveTest(game.actors.get(nid), { mode: 'normal' }), { nid: npcId, rolls: systemScript('sheet/rolls.mjs') })
  const save = await newCard('virtue-test', saveMark)
  if (save) {
    p.check(await clover(player, save), "the Game Master's SAVE for a monster shows the player the clover", save)
    await spend(save)
    const gone = await until(gm, (mid) => !game.messages.has(mid) || null, save, { timeout: 10000 })
    await pluckAt(id, 0)
    p.check(Boolean(gone) && (await pluckOf(id)) === 0, "spent on a monster's SAVE, its card is gone and her Pluck is spent", { gone: Boolean(gone) })
  } else p.check(false, "a monster's SAVE card", { save })

  // Her attack, its damage applied to the monster by the Game Master: spent, the monster's Heart Points are back, and both cards are gone.
  await setPluck(id, 1)
  const attackId = await player.evaluate(async ({ id, rc, undoUrl }) => {
    const { rollCard, withBadges } = await import(rc)
    const { withUndoFor } = await import(undoUrl)
    const a = game.actors.get(id)
    const attack = await new Roll('1d20').evaluate()
    const damage = await new Roll('2').evaluate()
    const { flavor, flag } = await rollCard('attack', withBadges(a, 'attack', { weapon: 'probe ladle', virtue: 'resolve', value: 20, success: true, critical: false, fumble: false, damage: 2, natural: null, actorId: a.id, helps: [] }))
    const Message = CONFIG.ChatMessage.documentClass
    const msg = new Message({ speaker: Message.getSpeaker({ actor: a }), flavor, rolls: [attack, damage], flags: { 'pumpkin-coach': { card: flag, roll: { kind: 'attack', virtue: 'resolve', success: true, critical: false, fumble: false, damage: 2 } } } })
    return (await withUndoFor(a, () => Message.create(msg)))?.id ?? null
  }, { id, rc: systemScript('sheet/roll-cards.mjs'), undoUrl: systemScript('chat/undo.mjs') })
  if (attackId) {
    const hpBefore = await gm.evaluate((nid) => game.actors.get(nid).system.hp.value, npcId)
    const hitMark = await markMessages(gm)
    await gm.evaluate(async ({ mid, nid, damage }) => (await import(damage)).applyDamageCard(game.messages.get(mid), { ids: [nid], physical: false }), { mid: attackId, nid: npcId, damage: systemScript('sheet/damage.mjs') })
    const hit = await until(gm, ({ mark, nid }) => game.messages.contents.find(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken' && m.speaker?.actor === nid)?.id ?? null, { mark: hitMark, nid: npcId }, { timeout: 10000 })
    const hurt = await gm.evaluate((nid) => game.actors.get(nid).system.hp.value, npcId)
    await newCard('attack', pluckMark)
    await spend(attackId)
    const back = await until(gm, ({ mid, hit, nid, hp }) => (!game.messages.has(mid) && !game.messages.has(hit) && game.actors.get(nid).system.hp.value === hp) || null, { mid: attackId, hit, nid: npcId, hp: hpBefore }, { timeout: 10000 })
    await pluckAt(id, 0)
    p.check(Boolean(hit) && hurt < hpBefore && Boolean(back) && (await pluckOf(id)) === 0, "spent on her attack, the monster's Heart Points come back, and the attack and its damage card are gone", { hit: Boolean(hit), hurt, hpBefore, back: Boolean(back) })
  } else p.check(false, 'her attack card', { attackId })

  // Her initiative, rolled in a combat: spent, her combatant's initiative is cleared, to be rolled again.
  await setPluck(id, 1)
  const combat = await gm.evaluate(async (id) => {
    const c = await CONFIG.Combat.documentClass.create({ scene: null })
    const [cb] = await c.createEmbeddedDocuments('Combatant', [{ actorId: id }])
    return { id: c.id, combatant: cb.id }
  }, id)
  p.cleanup(() => gm.evaluate((cid) => game.combats.get(cid)?.delete(), combat.id))
  const initMark = await markMessages(gm)
  await player.evaluate(({ cid, cb }) => game.combats.get(cid).rollInitiative([cb]), { cid: combat.id, cb: combat.combatant })
  const init = await newCard('initiative', initMark)
  if (init) {
    const rolled = await gm.evaluate(({ cid, cb }) => game.combats.get(cid).combatants.get(cb).initiative, { cid: combat.id, cb: combat.combatant })
    await spend(init)
    const cleared = await until(gm, ({ cid, cb, mid }) => (!game.messages.has(mid) && game.combats.get(cid).combatants.get(cb).initiative === null) || null, { cid: combat.id, cb: combat.combatant, mid: init }, { timeout: 10000 })
    p.check(rolled !== null && Boolean(cleared), "spent on her initiative, its card is gone and her combatant's initiative is cleared", { rolled, cleared: Boolean(cleared) })
  } else p.check(false, 'her initiative card', { init })

  // No clover on a roll that is no d20 test (a pool of d6s: her Heart Dice may all be spent by now, and
  // then nothing is rolled), nor on any card with Pluck Points off.
  await setPluck(id, 1)
  const poolMark = await markMessages(gm)
  await player.evaluate(({ id, rolls }) => { import(rolls).then(m => m.rollPool(game.actors.get(id), 'd6', { count: 1 })) }, { id, rolls: systemScript('sheet/rolls.mjs') })
  await player.locator('.application.pc-picker-dialog button[data-action="ok"]').first().click({ timeout: scaled(10000) })
  const pool = await newCard('pool', poolMark)
  p.check(Boolean(pool) && !(await clover(player, pool)), 'a pool card shows no clover', pool)

  // Owning two Princesses with none assigned, the player picks which pays.
  const id3 = await rolledPrincess(p, gm, 'pluck spare', { owner: owner.id })
  if (id3) {
    await gm.evaluate((owner) => game.users.get(owner).update({ character: null }), owner.id)
    await setPluck(id, 1)
    await setPluck(id3, 2)
    const test3 = await playerTest()
    if (test3) {
      await spend(test3, { payer: id3 })
      await until(gm, (mid) => !game.messages.has(mid) || null, test3, { timeout: 10000 })
      await pluckAt(id3, 1)
      p.check((await pluckOf(id3)) === 1 && (await pluckOf(id)) === 1, 'with two Princesses and none assigned, the one the player picks pays', { picked: await pluckOf(id3), other: await pluckOf(id) })
    } else p.check(false, "the player's test card, for a pick of who pays", { test3 })
  } else p.check(false, 'a second Princess of the player, for a pick of who pays', { id3 })

  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'self-care', false))
  const test4 = await playerTest()
  p.check(Boolean(test4) && !(await clover(player, test4)), 'with Pluck Points off, no card shows the clover', { test4 })
} catch (err) {
  await p.threw(err)
}
await p.finish()
