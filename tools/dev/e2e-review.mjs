#!/usr/bin/env node
/* global CONFIG, Hooks, Roll, document, foundry, game, getComputedStyle, ui */
// dev:review, the faults a Foundry review observed, each looked for again (Foundry review #13): every check says what
// is right, over the probe's own Princesses, monsters and player, in a scenario of its own, so one that cannot be set
// up is a failure said and the rest still run. Spend Pluck: a forged card (another's message named as its help, a
// monster's combatant as its own) takes nothing of anyone's; one Pluck takes back one card; a private roll's card is
// seen by who paid; the switch takes the clover away; a defend test already applied gives back its own hit and no
// other's, and is refused once the Apply's card is gone; a newer initiative stays. The GM's Undo of an Apply over a
// defend card with a later test on it; One roll for each applied again. Windows, focus, copies, an Adventure, the shop,
// giving, tokens one over another, the Rulebook and the world's tables. Last, one Game Master in two tabs
// (scripts/turn.mjs): two spends, two presses of an Apply or of an offer's Accept, two Heart Dice on one test, and a
// tab that closed with its turn taken (a giver's two tabs are dev:give's, and creation's dev:oneshot's). Nothing of the
// world's own is written but
// settings, the Rulebook pack's ownership and one page's heading, each put back.
import { PROBE_TAG, atOnce, forceSetting, markMessages, probe, probeUser, rolledPrincess, sameUserPage, scaled, sidebarTab, sweep, systemScript, until, withDice } from './lib.mjs'

const p = probe('dev:review', { watchdogMs: 560000 })
const js = {
  print: systemScript('sheet/print.mjs'),
  rolls: systemScript('sheet/rolls.mjs'),
  cards: systemScript('sheet/roll-cards.mjs'),
  defend: systemScript('sheet/defend.mjs'),
  damage: systemScript('sheet/damage.mjs'),
  undo: systemScript('chat/undo.mjs'),
  pluck: systemScript('chat/pluck-undo.mjs'),
  wj: systemScript('rulebook/world-journal.mjs'),
  attack: systemScript('sheet/attack-window.mjs'),
  gift: systemScript('sheet/gift-picker.mjs')
}
/** One scenario: a throw in it is said, and the next goes on. */
const step = async (name, fn) => {
  try {
    await fn()
  } catch (err) {
    p.check(false, `${name}: the scenario could not be run`, String(err?.message ?? err).split('\n')[0])
  }
}
try {
  const gm = await p.gmPage()
  p.cleanup(() => sweep(gm))
  const owner = await probeUser(p, gm, 'observer')
  const id = await rolledPrincess(p, gm, 'kettle', { owner: owner.id })
  const id2 = await rolledPrincess(p, gm, 'ladle')
  for (const [key, value] of [['track-dice', true], ['damage', true], ['change-log', false], ['self-care', true], ['self-care-award', true]]) await forceSetting(p, gm, key, value)
  await gm.evaluate(async ({ ids }) => {
    for (const id of ids) {
      const a = game.actors.get(id)
      await a.update({ 'system.hp.max': 60, 'system.hp.value': 60, 'system.armor.override': 0, 'system.virtues.grace.value': 1, 'system.ailments': Object.fromEntries(Object.keys(a.system.ailments).map(k => [k, false])) }, { pcSilent: true })
    }
  }, { ids: [id, id2] })
  await gm.evaluate(({ owner, id }) => game.users.get(owner).update({ character: id }), { owner: owner.id, id })
  const npcs = await gm.evaluate(async (tag) => {
    const made = []
    for (const name of ['whisk', 'colander']) made.push((await CONFIG.Actor.documentClass.create({ name: `${tag} ${name}`, type: 'npc', system: { save: { value: 1 }, hp: { value: 90, max: 90 }, armor: { value: 0 } } })).id)
    return made
  }, PROBE_TAG)
  p.cleanup(() => gm.evaluate(async (ids) => { for (const i of ids) await game.actors.get(i)?.delete() }, npcs))
  const player = await p.pageAs(owner.name)
  await sidebarTab(gm, 'chat')
  await sidebarTab(player, 'chat')
  const wait = (ms = 1500) => gm.waitForTimeout(scaled(ms))
  const setPluck = (n) => gm.evaluate(({ id, n }) => game.actors.get(id).update({ 'system.pluck.value': n }, { pcSilent: true }), { id, n })
  const pluck = () => gm.evaluate((id) => game.actors.get(id).system.pluck?.value ?? null, id)
  const hp = (i) => gm.evaluate((i) => game.actors.get(i).system.hp.value, i)
  const has = (mid) => gm.evaluate((mid) => game.messages.has(mid), mid)
  const drawn = (page, mid, sel = '') => until(page, ({ mid, sel }) => document.querySelector(`.chat-log [data-message-id="${mid}"] ${sel}`) ? true : null, { mid, sel }, { timeout: 10000 })
  const newCard = (page, name, mark) => until(page, ({ name, mark }) => game.messages.contents.findLast(x => !mark.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === name)?.id ?? null, { name, mark }, { timeout: 10000 })
  /** The player presses the clover on a card and says Yes. */
  const spend = async (mid) => {
    await drawn(player, mid, 'button.pc-pluck')
    await player.locator(`.chat-log [data-message-id="${mid}"] button.pc-pluck`).first().click()
    const yes = player.locator('.application.pc-pluck-dialog button[data-action="yes"]').first()
    await yes.waitFor({ state: 'visible', timeout: scaled(10000) })
    await yes.click()
  }
  /** A d20 card the player posts, with any card data and flags of their own. */
  const post = (name, { data = {}, flags = {}, whisper = false } = {}) => player.evaluate(async ({ name, data, flags, whisper, id }) => {
    const a = game.actors.get(id)
    const roll = await new Roll('1d20').evaluate()
    const Message = CONFIG.ChatMessage.documentClass
    const m = await Message.create({ speaker: Message.getSpeaker({ actor: a }), content: '<div class="pc-chat">probe</div>', rolls: [roll], whisper: whisper ? game.users.filter(u => u.isGM).map(u => u.id) : [], flags: { 'pumpkin-coach': { card: { name, data }, ...flags } } })
    return m.id
  }, { name, data, flags, whisper, id })

  await step('print', async () => {
    const slots = await gm.evaluate(async ({ id, url, tag }) => {
      const a = game.actors.get(id)
      const [made] = await a.createEmbeddedDocuments('Item', [{ name: `${tag} cookbook`, type: 'item', system: { spells: [{ key: 'probe', name: 'probe page' }] } }], { pcSilent: true })
      const out = { pages: made.system.spells?.length ?? null, slots: (await (await import(url)).printContext(a)).slots }
      await made.delete({ pcSilent: true })
      return out
    }, { id, url: js.print, tag: PROBE_TAG })
    p.check(slots.pages === 1 && !/NaN/.test(slots.slots), 'the print page counts the slots of a Princess whose book holds a page', slots)
  })

  await step('forged help', async () => {
    await setPluck(3)
    const victim = await gm.evaluate(async () => (await CONFIG.ChatMessage.documentClass.create({ content: 'the GM\'s own note about soup' })).id)
    const forged = await post('d20', { data: { helps: [{ messageId: victim }] } })
    await drawn(gm, forged)
    await spend(forged)
    await until(gm, (mid) => !game.messages.has(mid) || null, forged, { timeout: 8000 })
    await wait()
    p.check(await has(victim), "a player's card naming another message as its help leaves the Game Master's message alone", { victimKept: await has(victim), forgedGone: !(await has(forged)) })
  })

  await step('forged combatant', async () => {
    await setPluck(3)
    const c = await gm.evaluate(async (npc) => {
      const c = await CONFIG.Combat.documentClass.create({ scene: null })
      const [cb] = await c.createEmbeddedDocuments('Combatant', [{ actorId: npc, initiative: 17 }])
      return { id: c.id, uuid: cb.uuid }
    }, npcs[0])
    p.cleanup(() => gm.evaluate((i) => game.combats.get(i)?.delete(), c.id))
    const forged = await post('initiative', { flags: { combatant: c.uuid } })
    await spend(forged)
    await until(gm, (mid) => !game.messages.has(mid) || null, forged, { timeout: 8000 })
    await wait()
    const now = await gm.evaluate((u) => foundry.utils.fromUuidSync(u)?.initiative ?? null, c.uuid)
    p.check(now === 17, "a player's card naming a monster's combatant leaves that monster's initiative alone", { initiative: now, forgedGone: !(await has(forged)) })
  })

  await step('two for one', async () => {
    await setPluck(1)
    const one = await post('d20')
    const two = await post('d20')
    await drawn(player, one, 'button.pc-pluck')
    await drawn(player, two, 'button.pc-pluck')
    const mark = await markMessages(gm)
    const asked = await player.evaluate(async ({ one, two }) => {
      for (const mid of [one, two]) document.querySelector(`.chat-log [data-message-id="${mid}"] button.pc-pluck`).click()
      const until = Date.now() + 8000
      while (document.querySelectorAll('.application.pc-pluck-dialog button[data-action="yes"]').length < 2 && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 100))
      const all = [...document.querySelectorAll('.application.pc-pluck-dialog button[data-action="yes"]')]
      for (const b of all) b.click()
      return all.length
    }, { one, two })
    await wait(4000)
    const out = { asked, one: await has(one), two: await has(two), pluck: await pluck(), spentCards: await gm.evaluate((mark) => game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'pluck-spent').length, mark) }
    p.check(asked === 2 && out.spentCards === 1, 'one Pluck takes back one card of two confirmed together', out)
  })

  await step('private roll', async () => {
    await setPluck(1)
    const mark = await markMessages(gm)
    const mid = await post('d20', { whisper: true })
    await spend(mid)
    const spent = await newCard(gm, 'pluck-spent', mark)
    await wait()
    const seen = await player.evaluate((s) => { const m = game.messages.get(s); return { there: Boolean(m), visible: m?.visible ?? null, drawn: Boolean(document.querySelector(`.chat-log [data-message-id="${s}"]`)) } }, spent)
    p.check(Boolean(spent) && seen.drawn, 'the player who spent Pluck on a private roll of their own sees the card that says so', { spent: Boolean(spent), ...seen })
  })

  await step('switch', async () => {
    await setPluck(1)
    const mid = await post('d20')
    await drawn(player, mid, 'button.pc-pluck')
    await gm.evaluate(() => game.settings.set('pumpkin-coach', 'self-care', false))
    await wait(2500)
    const off = await player.evaluate((m) => Boolean(document.querySelector(`.chat-log [data-message-id="${m}"] button.pc-pluck`)), mid)
    await gm.evaluate(() => game.settings.set('pumpkin-coach', 'self-care', true))
    p.check(!off, 'Pluck Points turned off, the clover leaves the cards already in the log', { cloverStill: off })
  })

  /** The Game Master's Undo pressed on a card and answered Yes, its card gone or, on a card it only changed, its record. */
  const undo = async (mid) => {
    await drawn(gm, mid, 'button.pc-undo')
    await gm.locator(`.chat-log [data-message-id="${mid}"] button.pc-undo`).first().click()
    await gm.locator('.application.dialog button[data-action="yes"]').first().click()
    await until(gm, (mid) => !game.messages.has(mid) || null, mid, { timeout: 8000 })
    await wait()
  }
  /** A defend card for `ids`, and each row tested by `testers` ([row, page]) with her dialog answered Normal. */
  const ask = async (ids) => {
    const mark = await markMessages(gm)
    await gm.evaluate(async ({ url, ids, tag }) => (await import(url)).askDefend({ source: `${tag} saucepan`, formula: '3', ids, virtue: 'grace' }), { url: js.defend, ids, tag: PROBE_TAG })
    return newCard(gm, 'defend', mark)
  }
  /** A row of a defend card with its result and its hit, kept by its number (damage-rules.mjs defendRows). */
  const rowOf = (card, row) => gm.evaluate(({ card, row }) => {
    const d = game.messages.get(card)?.getFlag('pumpkin-coach', 'card')?.data
    const i = d?.targets?.findIndex(t => t.id === row) ?? -1
    return i < 0 ? null : { ...d.targets[i], result: d.results?.[i] ?? null, hit: d.hits?.[i] ?? null }
  }, { card, row })
  const testRow = async (page, card, row) => {
    await drawn(page, card, `.pc-defend-row[data-target="${row}"] .pc-defend-test`)
    // A 15 on the d20: a failure against 1.
    return withDice(page, 0.27, async () => {
      await page.locator(`.chat-log [data-message-id="${card}"] .pc-defend-row[data-target="${row}"] .pc-defend-test`).first().click()
      await page.locator('.application.pc-dialog button[data-action="normal"]').first().click()
      return until(gm, ({ card, row }) => { const d = game.messages.get(card)?.getFlag('pumpkin-coach', 'card')?.data; return d?.results?.[d.targets.findIndex(t => t.id === row)] ?? null }, { card, row }, { timeout: 10000 })
    })
  }
  const apply = (card) => gm.evaluate(async ({ url, card }) => (await (await import(url)).applyDefend(game.messages.get(card))).length, { url: js.defend, card })

  await step('defend after Apply', async () => {
    await setPluck(1)
    const card = await ask([id])
    const result = await testRow(player, card, id)
    const before = await hp(id)
    const hits = await apply(card)
    const hurt = await hp(id)
    await spend(result.testId)
    await until(gm, (mid) => !game.messages.has(mid) || null, result.testId, { timeout: 8000 })
    await wait()
    const out = { success: result.success, hits, before, hurt, after: await hp(id), pluck: await pluck(), testGone: !(await has(result.testId)), row: await rowOf(card, id) }
    p.check(result.success === false && hurt < before && out.after === before && out.pluck === 0 && out.testGone && !out.row.hit && !out.row.result, 'Pluck spent on a failed defend test already applied gives the damage back, and her row waits for a new test', out)
  })

  await step('defend undo', async () => {
    const card = await ask([id, npcs[0]])
    await testRow(player, card, id)
    const before = await hp(id)
    const mark = await markMessages(gm)
    await apply(card)
    const hurt = await hp(id)
    const record = await gm.evaluate((mark) => game.messages.find(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'undo'))?.id ?? null, mark)
    await testRow(gm, card, npcs[0])
    await undo(record)
    const out = { before, hurt, after: await hp(id), record: Boolean(record), hit: (await rowOf(card, id))?.hit ?? null }
    p.check(hurt < before && out.after === before && !out.hit, "an Apply undone after another row's test gives her row back with her Heart Points, to be applied again", out)
  })

  await step('each', async () => {
    const mark = await markMessages(gm)
    await gm.evaluate(async ({ url, ids, tag }) => (await import(url)).rollDashboardDamage({ source: `${tag} rolling pin`, formula: '1d20', ids, each: true }), { url: js.damage, ids: [id, id2, npcs[0], npcs[1]], tag: PROBE_TAG })
    const card = await newCard(gm, 'damage', mark)
    const totals = await gm.evaluate((c) => game.messages.get(c).rolls.map(r => r.total), card)
    const record = await gm.evaluate((mark) => game.messages.find(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'undo'))?.id ?? null, mark)
    await drawn(gm, record, 'button.pc-undo')
    await gm.locator(`.chat-log [data-message-id="${record}"] button.pc-undo`).first().click()
    await gm.locator('.application.dialog button[data-action="yes"]').first().click()
    await until(gm, (c) => (game.messages.get(c) && !game.messages.get(c).getFlag('pumpkin-coach', 'damageApplied')) || null, card, { timeout: 8000 })
    await wait()
    const all = [id, id2, ...npcs]
    const before = []
    for (const i of all) before.push(await hp(i))
    const button = gm.locator(`.chat-log [data-message-id="${card}"] .pc-damage-apply`).first()
    const tip = await button.getAttribute('data-tooltip-text', { timeout: scaled(8000) })
    await button.click()
    const stamped = await until(gm, (c) => game.messages.get(c)?.getFlag('pumpkin-coach', 'damageApplied')?.applied?.length || null, card, { timeout: 10000 })
    const took = []
    for (const [n, i] of all.entries()) took.push(before[n] - await hp(i))
    p.check(stamped === 4 && took.join() === totals.join() && totals.every(n => tip.includes(`(${n})`)), 'a card of one roll for each, its Apply undone and pressed again, asks nothing and deals each target their own roll, its tip saying each', { totals, took, tip, stamped })
  })

  await step('locked pack', async () => {
    const out = await gm.evaluate(async ({ npc, tag }) => {
      const pack = await foundry.documents.collections.CompendiumCollection.createCompendium({ type: 'Actor', label: `${tag} larder`, name: 'pc-probe-larder' })
      try {
        const made = await CONFIG.Actor.documentClass.create({ name: `${tag} tin`, type: 'npc', img: 'icons/svg/barrel.svg' }, { pack: pack.collection })
        await pack.configure({ locked: true })
        const doc = await pack.getDocument(made.id)
        await doc.sheet.render({ force: true })
        await new Promise(resolve => setTimeout(resolve, 800))
        const b = doc.sheet.element.querySelector('[data-action="showPortrait"]')
        const out = { editable: doc.sheet.isEditable, button: Boolean(b), disabled: b?.disabled ?? null }
        await doc.sheet.close()
        return out
      } finally {
        await pack.configure({ locked: false })
        await pack.deleteCompendium()
      }
    }, { npc: npcs[0], tag: PROBE_TAG })
    p.check(!out.button || !out.disabled, 'Show to all works on the sheet of a character in a locked compendium', out)
  })

  await step('picker theme', async () => {
    await forceSetting(p, gm, 'dashboard-theme', 'goth')
    const cls = await gm.evaluate(async (url) => {
      const { promptGift } = await import(url)
      const done = promptGift({ from: null })
      const end = Date.now() + 8000
      let el = null
      while (!(el = document.querySelector('.application.pc-gift-pick-dialog')) && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 100))
      const cls = [...(el?.classList ?? [])].filter(c => c.startsWith('pc-theme-') || c.startsWith('theme-'))
      el?.querySelector('[data-action="close"]')?.click()
      await Promise.race([done, new Promise(resolve => setTimeout(resolve, 2000))])
      return cls
    }, js.gift)
    p.check(cls.includes('pc-theme-goth'), "the Gift picker Create a Princess opens wears the Game Master's theme", cls)
  })

  await step('settings pop-out', async () => {
    const wasOwn = await gm.evaluate(() => foundry.utils.deepClone(game.packs.get('world.pumpkin-coach-rulebook').ownership))
    await player.evaluate(async () => { await ui.settings.renderPopout() })
    await player.waitForTimeout(scaled(1000))
    await gm.evaluate(() => { const rb = game.packs.get('world.pumpkin-coach-rulebook'); return rb.configure({ ownership: { ...rb.ownership, PLAYER: 'NONE' } }) })
    await wait(2500)
    const out = await player.evaluate(() => {
      const main = document.querySelector('#settings .pumpkin-coach-sidebar-tools [data-pc-tool="rulebook"]')
      const pop = document.querySelector('#settings-popout .pumpkin-coach-sidebar-tools [data-pc-tool="rulebook"]')
      const gap = s => { const el = document.querySelector(s); return el ? getComputedStyle(el).rowGap : null }
      return { main: main?.disabled ?? null, pop: pop?.disabled ?? null, gaps: [gap('#settings .pumpkin-coach-sidebar-tools'), gap('#settings-popout .pumpkin-coach-sidebar-tools')] }
    })
    await gm.evaluate((o) => game.packs.get('world.pumpkin-coach-rulebook').configure({ ownership: o }), wasOwn)
    await player.evaluate(() => ui.settings.popout?.close())
    p.check(out.main === true && out.pop === true, 'the popped-out Settings tab follows the Rulebook as the sidebar does', out)
  })

  await step('pluck focus', async () => {
    await setPluck(1)
    await gm.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), id)
    const down = gm.locator(`.pc-sheet[id*="${id}"] button.pc-pluck-step[data-step="-1"]`).first()
    await down.waitFor({ state: 'visible', timeout: scaled(8000) })
    await down.focus()
    await gm.keyboard.press('Enter')
    await wait()
    const out = await gm.evaluate(() => ({ tag: document.activeElement?.tagName, cls: document.activeElement?.className ?? null }))
    out.pluck = await pluck()
    await gm.evaluate((id) => game.actors.get(id).sheet.close(), id)
    p.check(out.pluck === 0 && String(out.cls).includes('pc-pluck-step'), 'a Pluck step pressed with the keyboard keeps the focus', out)
  })

  await step('improvised focus', async () => {
    await gm.evaluate(async ({ id, tag }) => { await game.actors.get(id).createEmbeddedDocuments('Item', [{ name: `${tag} rolling pin`, type: 'item', system: { roll: { diceNum: 1, diceSize: 'd8', diceBonus: '' } } }], { pcSilent: true }) }, { id, tag: PROBE_TAG })
    await gm.evaluate(({ url, id }) => { import(url).then(m => m.askAttack(game.actors.get(id), {})) }, { url: js.attack, id })
    await gm.locator('.application.pc-attack-dialog').first().waitFor({ state: 'visible', timeout: scaled(8000) })
    const out = await gm.evaluate(async () => {
      const root = document.querySelector('.application.pc-attack-dialog')
      const fold = root.querySelector('.pc-attack-fold[data-fold="weapon"]') ?? root.querySelector('input[name="weapon"]')?.closest('details')
      if (fold && 'open' in fold) fold.open = true
      const r = [...root.querySelectorAll('input[name="weapon"]')].find(x => !['improvised', 'unarmed'].includes(x.value))
      r.click()
      r.focus()
      return { first: root.querySelector('input[name="weapon"]:checked')?.value, active: document.activeElement === r }
    })
    await gm.keyboard.press('Tab')
    await gm.waitForTimeout(400)
    const after = await gm.evaluate(() => ({ weapon: document.querySelector('.application.pc-attack-dialog input[name="weapon"]:checked')?.value, on: document.activeElement?.name ?? document.activeElement?.className }))
    await gm.evaluate(() => document.querySelector('.application.pc-attack-dialog [data-action="close"]')?.click())
    p.check(out.active && after.weapon === out.first, 'Tab past the weapons leaves the weapon picked as it was', { ...out, after })
  })

  await step('copy', async () => {
    await forceSetting(p, gm, 'chargen', true)
    await forceSetting(p, gm, 'one-shot', false)
    await forceSetting(p, gm, 'start-level', 1)
    const plain = await gm.evaluate(async (tag) => (await CONFIG.Actor.documentClass.create({ name: `${tag} teapot`, type: 'character', flags: { 'pumpkin-coach': { chargen: { left: true } } } }, { pcSilent: true })).id, PROBE_TAG)
    p.cleanup(() => gm.evaluate((i) => game.actors.get(i)?.delete(), plain))
    await gm.evaluate(() => game.settings.set('pumpkin-coach', 'start-level', 3))
    const out = await gm.evaluate(async ({ i, tag }) => {
      const a = game.actors.get(i)
      const copy = await a.clone({ name: `${tag} teapot copy` }, { save: true, addSource: true })
      const out = { was: a.system.level.value, copy: copy.system.level.value, pending: copy.getFlag('pumpkin-coach', 'levelUp')?.pending ?? null, source: Boolean(copy._stats.duplicateSource) }
      await copy.delete()
      return out
    }, { i: plain, tag: PROBE_TAG })
    await gm.evaluate(() => game.settings.set('pumpkin-coach', 'start-level', 1))
    p.check(out.copy === out.was, 'copied at 1 with the start set to 3, she stays at 1', out)
  })

  await step('adventure', async () => {
    await forceSetting(p, gm, 'chargen', true)
    const out = await gm.evaluate(async ({ tag }) => {
      const pack = await foundry.documents.collections.CompendiumCollection.createCompendium({ type: 'Adventure', label: `${tag} hamper`, name: 'pc-probe-hamper' })
      try {
        const _id = foundry.utils.randomID()
        const adv = await foundry.documents.Adventure.create({ name: `${tag} picnic`, actors: [{ _id, name: `${tag} thimble`, type: 'character', system: { virtues: { wits: { value: 11 } } } }] }, { pack: pack.collection })
        const doc = await pack.getDocument(adv.id)
        const held = doc.actors?.size ?? doc.actors?.length ?? null
        await doc.import({ dialog: false })
        const end = Date.now() + 7000
        let asked = null
        const title = game.i18n.localize('PUMPKINCOACH.Chargen.HowTitle')
        while (!asked && Date.now() < end) {
          asked = [...document.querySelectorAll('.application.dialog')].find(d => d.querySelector('.window-title')?.textContent.trim() === title) ?? null
          await new Promise(resolve => setTimeout(resolve, 150))
        }
        const made = game.actors.get(_id)
        const out = { held, made: Boolean(made), asked: Boolean(asked), stats: made ? { dup: made._stats.duplicateSource, comp: made._stats.compendiumSource } : null }
        asked?.querySelector('[data-action="close"]')?.click()
        await new Promise(resolve => setTimeout(resolve, 800))
        await made?.delete()
        return out
      } finally { await pack.deleteCompendium() }
    }, { tag: PROBE_TAG })
    p.check(out.made && !out.asked, 'one imported with an Adventure is not asked how to be made', out)
  })

  await step('vetoed purchase', async () => {
    await forceSetting(p, gm, 'market', true)
    const out = await gm.evaluate(async ({ id, url, tag }) => {
      const { buy } = await import(url)
      const a = game.actors.get(id)
      let coin = a.items.find(i => i.getFlag('pumpkin-coach', 'coins'))
      if (!coin) [coin] = await a.createEmbeddedDocuments('Item', [{ name: `${tag} coins`, type: 'item', flags: { 'pumpkin-coach': { coins: true } } }], { pcSilent: true })
      await coin.update({ 'system.quantity': 50 }, { pcSilent: true })
      const before = a.items.size
      const veto = Hooks.on('preCreateItem', () => false)
      let bought = null
      try {
        bought = await buy(a, { key: 'probe', name: `${tag} biscuit tin`, price: 5, data: { name: `${tag} biscuit tin`, type: 'item', system: {} } })
      } catch (err) { bought = String(err?.message ?? err) } finally { Hooks.off('preCreateItem', veto) }
      return { bought, coins: coin.system.quantity, got: a.items.size - before }
    }, { id, url: systemScript('market/market.mjs'), tag: PROBE_TAG })
    p.check(out.got > 0 || out.coins === 50, 'a purchase that creates nothing gives the coins back', out)
  })

  await step('one thing, two cards', async () => {
    await forceSetting(p, gm, 'give', true)
    const id3 = await rolledPrincess(p, gm, 'teaspoon')
    const ids = await gm.evaluate(async ({ from, to, url, tag }) => {
      const { createOffer } = await import(url)
      const a = game.actors.get(from)
      const [item] = await a.createEmbeddedDocuments('Item', [{ name: `${tag} jam jar`, type: 'item', system: { quantity: 1 } }], { pcSilent: true })
      const made = []
      for (const t of to) made.push((await createOffer(a, item, game.actors.get(t))).id)
      return made
    }, { from: id, to: [id2, id3], url: systemScript('give/offer.mjs'), tag: PROBE_TAG })
    for (const m of ids) await drawn(gm, m, '[data-pc-offer="accept"], .pc-offer-accept, button')
    const pressed = await gm.evaluate((ids) => ids.map(m => {
      const word = game.i18n.localize('PUMPKINCOACH.Offer.Accept')
      const b = [...document.querySelectorAll(`.chat-log [data-message-id="${m}"] button`)].find(x => x.textContent.trim() === word || x.dataset.action === 'accept' || x.className.includes('accept'))
      b?.click()
      return b ? b.className || b.textContent.trim() : null
    }), ids)
    await wait(4000)
    const out = await gm.evaluate(({ all, tag }) => all.map(i => game.actors.get(i).items.filter(x => x.name === `${tag} jam jar`).reduce((n, x) => n + x.system.quantity, 0)), { all: [id, id2, id3], tag: PROBE_TAG })
    p.check(out.reduce((a, b) => a + b, 0) === 1, 'one thing offered on two cards accepted together is still one thing', { pressed, out })
  })

  await step('a card with two hit', async () => {
    await setPluck(1)
    const card = await ask([id, npcs[0]])
    const result = await testRow(player, card, id)
    await testRow(gm, card, npcs[0])
    const before = [await hp(id), await hp(npcs[0])]
    const mark = await markMessages(gm)
    await apply(card)
    const hurt = [await hp(id), await hp(npcs[0])]
    await spend(result.testId)
    await until(gm, ({ mid, id }) => (!game.messages.has(mid) && game.actors.get(id).system.pluck.value === 0) || null, { mid: result.testId, id }, { timeout: 10000 })
    await wait()
    const mine = { hp: await hp(id), row: await rowOf(card, id) }
    const theirs = { hp: await hp(npcs[0]), hit: Boolean((await rowOf(card, npcs[0]))?.hit) }
    p.check(hurt[0] < before[0] && hurt[1] < before[1] && mine.hp === before[0] && !mine.row.hit && !mine.row.result && theirs.hp === hurt[1] && theirs.hit,
      "Pluck spent on one test of a card that hit two gives that one's damage back and lets her test again, and the other's hit stays", { before, hurt, mine, theirs })
    // What is left of the Apply is still the Game Master's to undo.
    const record = await gm.evaluate((mark) => game.messages.find(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'undo')?.ops?.some(op => op.uuid?.startsWith('ChatMessage.')))?.id ?? null, mark)
    await undo(record)
    const after = { hp: await hp(npcs[0]), hers: await hp(id), hit: Boolean((await rowOf(card, npcs[0]))?.hit) }
    p.check(Boolean(record) && after.hp === before[1] && after.hers === before[0] && !after.hit, "the Apply's Undo then puts the other's hit back too, and hers is left as it is", after)
  })

  await step('an Apply whose card is gone', async () => {
    await setPluck(1)
    const card = await ask([id])
    const result = await testRow(player, card, id)
    const mark = await markMessages(gm)
    await apply(card)
    const hurt = await hp(id)
    await gm.evaluate(async (mark) => { for (const m of game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'undo'))) await m.delete() }, mark)
    await player.evaluate(() => ui.notifications.clear())
    await spend(result.testId)
    const told = await until(player, () => [...document.querySelectorAll('#notifications .notification')].some(n => n.textContent.includes(game.i18n.localize('PUMPKINCOACH.Pluck.Refusal.applied'))) || null, null, { timeout: 15000 })
    const out = { told: Boolean(told), pluck: await pluck(), test: await has(result.testId), hurt, now: await hp(id) }
    p.check(out.told && out.pluck === 1 && out.test && out.now === hurt, "with the Apply's own card gone its damage can't be put back: no Pluck is spent, nothing changes, and the player is told", out)
  })

  await step('a newer initiative', async () => {
    await setPluck(1)
    const c = await gm.evaluate(async (id) => {
      const c = await CONFIG.Combat.documentClass.create({ scene: null })
      const [cb] = await c.createEmbeddedDocuments('Combatant', [{ actorId: id }])
      return { id: c.id, cb: cb.id }
    }, id)
    p.cleanup(() => gm.evaluate((i) => game.combats.get(i)?.delete(), c.id))
    const mark = await markMessages(gm)
    await player.evaluate(({ id, cb }) => game.combats.get(id).rollInitiative([cb]), c)
    const card = await newCard(player, 'initiative', mark)
    await gm.evaluate(({ id, cb }) => game.combats.get(id).combatants.get(cb).update({ initiative: 7 }), c)
    await spend(card)
    await until(gm, ({ mid, id }) => (!game.messages.has(mid) && game.actors.get(id).system.pluck.value === 0) || null, { mid: card, id }, { timeout: 10000 })
    const now = await gm.evaluate(({ id, cb }) => game.combats.get(id).combatants.get(cb).initiative, c)
    p.check(Boolean(card) && now === 7, 'a number the Game Master set after the roll stays when the roll is taken back', { card, now })
  })

  await step('the Rulebook without the permission', async () => {
    const out = await gm.evaluate(async ({ url, dash }) => {
      const { setPageShown, worldRulebook, writeRulebook } = await import(url)
      const page = (await worldRulebook())[0]
      const can = game.user.can
      try {
        Object.defineProperty(game.user, 'can', { configurable: true, value: function (action) { return action === 'SETTINGS_MODIFY' ? false : can.call(this, action) } })
        const shown = await setPageShown(page.uuid, !page.shown)
        const built = await writeRulebook()
        await (await import(dash)).openDashboard({ page: 'tables' })
        const app = foundry.applications.instances.get('pumpkin-coach-dashboard')
        await app.render({ parts: ['tables'] })
        const eyes = [...app.element.querySelectorAll('.pc-rulebook-page')]
        const words = ['ShownFixed', 'HiddenFixed'].map(k => game.i18n.localize(`PUMPKINCOACH.Dashboard.Rulebook.${k}`))
        return { shown, books: built.books, same: (await worldRulebook())[0].shown === page.shown, eyes: eyes.length, off: eyes.every(e => e.disabled && words.includes(e.dataset.tooltipText)), plain: eyes.every(e => getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)'), locked: game.packs.get('world.pumpkin-coach-rulebook').locked }
      } finally {
        delete game.user.can
        await foundry.applications.instances.get('pumpkin-coach-dashboard')?.close({ animate: false })
      }
    }, { url: js.wj, dash: systemScript('dashboard/dashboard-app.mjs') })
    p.check(out.shown === null && out.books === 0 && out.same && out.eyes > 0 && out.off && out.plain && out.locked, "a Game Master who may not change the world's settings finds the Rulebook's eyes plain words with no button, their tip saying why, and no Build of it half done", out)
  })

  await step('a page the Game Master set', async () => {
    const out = await gm.evaluate(async (url) => {
      const { worldRulebook, writeRulebook } = await import(url)
      const uuid = (await worldRulebook())[0].uuid
      const pack = game.packs.get('world.pumpkin-coach-rulebook')
      const write = async data => {
        await pack.configure({ locked: false })
        await (await foundry.utils.fromUuid(uuid)).update(data)
        await pack.configure({ locked: true })
      }
      const was = await foundry.utils.fromUuid(uuid)
      const prior = { 'title.show': was.title.show, sort: was.sort }
      try {
        await write({ 'title.show': false, sort: prior.sort + 5 })
        await writeRulebook()
        const now = await foundry.utils.fromUuid(uuid)
        return { show: now.title.show, moved: now.sort - prior.sort }
      } finally {
        await write(prior)
      }
    }, js.wj)
    p.check(out.show === false && out.moved === 5, 'a Build leaves a Rulebook page where the Game Master moved it, its name hidden as they set it', out)
  })

  await step('a book not read', async () => {
    const out = await gm.evaluate(async ({ url, tag }) => {
      const { tableFate, writeTables } = await import(url)
      const row = (n, text) => ({ range: [n, n], text })
      const t = { name: `${tag} pantry`, key: 'pc-probe-pantry', formula: null, section: 'sheet', refs: [], unread: [], rows: [row(1, 'Copper ladle'), row(2, 'Tin sieve'), row(3, 'Butter churn')] }
      const found = () => game.tables.filter(x => x.name === t.name)
      try {
        await writeTables([t])
        const part = { ...t, rows: [row(1, 'Copper ladle, dented'), row(2, 'Tin sieve')], unread: [3] }
        const fate = tableFate(part)
        await writeTables([part])
        const table = found()[0]
        const rows = [...table.results].sort((a, b) => a.range[0] - b.range[0]).map(r => `${r.range[0]} ${r.name || r.description}`)
        return { tables: found().length, fate, then: tableFate(part), formula: table.formula, rows }
      } finally {
        for (const x of found()) await x.delete()
      }
    }, { url: systemScript('rulebook/world-tables.mjs'), tag: PROBE_TAG })
    p.check(out.tables === 1 && out.fate === 'change' && out.then === 'same' && out.formula === '1d3' && out.rows.length === 3 && out.rows[0].includes('dented') && out.rows[2].includes('churn'),
      'a table built again with one of its books not read keeps that book\'s rows, and its die', out)
  })

  await step("the Armor line's words", async () => {
    const out = await gm.evaluate(async ({ id, url, tag }) => {
      const a = game.actors.get(id)
      const [made] = await a.createEmbeddedDocuments('Item', [{ name: `${tag} pot lid`, type: 'item', system: { armor: 1 } }], { pcSilent: true })
      try {
        const m = await (await import(url)).postItem(a, made)
        // As another language's reader would have left it.
        await m.update({ content: m.content.replace(/(<p class="pc-armor-line"[^>]*>)[^<]*/, '$1Topfdeckel') })
        const html = await m.renderHTML()
        return { text: html.querySelector('.pc-armor-line')?.textContent ?? null, want: game.i18n.format('PUMPKINCOACH.Sheet.ArmorLine', { n: 1 }) }
      } finally {
        await made.delete({ pcSilent: true })
      }
    }, { id, url: js.rolls, tag: PROBE_TAG })
    p.check(out.text === out.want, "a thing's card says the Armor it gives in its reader's language, whoever posted it", out)
  })

  await step('tokens one over another', async () => {
    const out = await gm.evaluate(async ({ id, id2, npc, url }) => {
      const { takerAt } = await import(url)
      const token = (actor, visible = true) => ({ visible, bounds: { contains: () => true }, actor })
      const [mine, hers, them] = [id, id2, npc].map(i => game.actors.get(i))
      const at = (...placeables) => takerAt({ tokens: { placeables } }, { x: 1, y: 1 }, { actor: mine }, ['character'])?.id ?? null
      return { under: at(token(hers), token(them)), own: at(token(hers), token(mine)), top: at(token(them), token(hers)), hidden: at(token(hers, false)), none: at(token(them), token(mine)) }
    }, { id, id2, npc: npcs[0], url: systemScript('give/offer.mjs') })
    p.check(out.under === id2 && out.own === id2 && out.top === id2 && out.hidden === null && out.none === null, 'a thing dropped where tokens lie one over another goes to the one that can take it, never to her own nor to one unseen', out)
  })

  await step('a player renamed', async () => {
    const out = await gm.evaluate(async ({ dash, userId, id }) => {
      await (await import(dash)).openDashboard({ page: 'party' })
      const user = game.users.get(userId)
      const was = user.name
      const folder = game.actors.get(id).folder?.id ?? null
      const party = game.folders.find(f => f.type === 'Actor' && f.getFlag('pumpkin-coach', 'party'))
      if (party && folder !== party.id) await game.actors.get(id).update({ folder: party.id }, { pcSilent: true })
      const said = async (text) => {
        const end = Date.now() + 8000
        while (Date.now() < end) {
          if (document.querySelector(`#pumpkin-coach-dashboard tr[data-actor-id="${id}"]`)?.textContent.includes(text)) return true
          await new Promise(resolve => setTimeout(resolve, 100))
        }
        return false
      }
      try {
        const before = await said(was)
        await user.update({ name: `${was} teacosy` })
        return { party: Boolean(party), before, after: await said(`${was} teacosy`) }
      } finally {
        await user.update({ name: was })
        await foundry.applications.instances.get('pumpkin-coach-dashboard')?.close({ animate: false })
      }
    }, { dash: systemScript('dashboard/dashboard-app.mjs'), userId: owner.id, id })
    p.check(out.before && out.after, 'a player renamed is renamed on the Party page at once', out)
  })

  // One Game Master in two tabs, each doing its part at the same instant. Last: the second tab disturbs no check above.
  await step('two tabs', async () => {
    const tab = await sameUserPage(p, gm)
    const urls = { pluck: js.pluck, damage: js.damage, defend: js.defend }
    const both = (run, args) => atOnce([gm, tab], run, { ...args, urls })
    const lines = () => Promise.all([gm, tab].map(page => page.evaluate(() => Object.keys(game.user.flags['pumpkin-coach']?.turns ?? {}).length)))
    const takenCards = (mark) => gm.evaluate((mark) => game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken').length, mark)

    const spends = []
    for (let i = 0; i < 4; i++) {
      await setPluck(1)
      const cards = [await post('d20'), await post('d20')]
      await until(tab, (cards) => cards.every(c => game.messages.has(c)) || null, cards, { timeout: 8000 })
      const said = await both(async ({ urls, cards, n, id, owner }) => (await import(urls.pluck)).servePluckUndo({ messageId: cards[n], actorId: id }, { user: game.users.get(owner) }), { cards, id, owner: owner.id })
      spends.push({ said: said.map(s => s.ok ? 'ok' : s.refusal).sort().join(), left: [await has(cards[0]), await has(cards[1])].filter(Boolean).length, pluck: await pluck() })
    }
    p.check(spends.every(s => s.said === 'none,ok' && s.left === 1 && s.pluck === 0), 'two spends of one Pluck served by two tabs of the Game Master at once take back one card, and the other is told none is left', spends)

    const deals = []
    for (let i = 0; i < 3; i++) {
      const mark = await markMessages(gm)
      await gm.evaluate(async ({ url, tag }) => { await (await import(url)).rollDashboardDamage({ source: `${tag} skillet`, formula: '1d4 + 1' }) }, { url: js.damage, tag: PROBE_TAG })
      const card = await newCard(gm, 'damage', mark)
      await until(tab, (c) => game.messages.has(c) || null, card, { timeout: 8000 })
      const total = await gm.evaluate((c) => game.messages.get(c).rolls[0].total, card)
      const before = await hp(npcs[0])
      const landed = await both(async ({ urls, card, npc }) => (await (await import(urls.damage)).applyDamageCard(game.messages.get(card), { ids: [npc] })).length, { card, npc: npcs[0] })
      await wait()
      deals.push({ total, took: before - await hp(npcs[0]), landed: landed.reduce((a, b) => a + b, 0), cards: await takenCards(mark) })
    }
    p.check(deals.every(d => d.took === d.total && d.landed === 1 && d.cards === 1), 'Apply damage pressed in two tabs at once deals the damage once', deals)

    const defends = []
    for (let i = 0; i < 3; i++) {
      const card = await ask([npcs[1]])
      await testRow(gm, card, npcs[1])
      await until(tab, (c) => game.messages.get(c)?.getFlag('pumpkin-coach', 'card')?.data?.results?.[0] || null, card, { timeout: 8000 })
      const mark = await markMessages(gm)
      const before = await hp(npcs[1])
      const landed = await both(async ({ urls, card }) => (await (await import(urls.defend)).applyDefend(game.messages.get(card))).length, { card })
      await wait()
      defends.push({ dealt: (await rowOf(card, npcs[1]))?.hit?.taken ?? null, took: before - await hp(npcs[1]), landed: landed.reduce((a, b) => a + b, 0), cards: await takenCards(mark) })
    }
    p.check(defends.every(d => d.took > 0 && d.took === d.dealt && d.landed === 1 && d.cards === 1), "a defend card's Apply pressed in two tabs at once deals each row once", defends)

    // The Game Master's own Accept on one card, pressed in both tabs: three of a thing, one of them given once.
    const gives = []
    for (let i = 0; i < 3; i++) {
      const name = `${PROBE_TAG} egg cup ${i}`
      const offer = await gm.evaluate(async ({ url, from, to, name }) => {
        const a = game.actors.get(from)
        const [item] = await a.createEmbeddedDocuments('Item', [{ name, type: 'item', system: { quantity: 3 } }], { pcSilent: true })
        return (await (await import(url)).createOffer(a, item, game.actors.get(to))).id
      }, { url: systemScript('give/offer.mjs'), from: id, to: id2, name })
      for (const page of [gm, tab]) await drawn(page, offer, '.pc-offer-button .fa-check')
      const pressed = await both(({ offer }) => {
        const b = document.querySelector(`.chat-log [data-message-id="${offer}"] .pc-offer-button:has(.fa-check)`)
        b?.click()
        return Boolean(b)
      }, { offer })
      await until(gm, (offer) => game.messages.get(offer)?.getFlag('pumpkin-coach', 'offer')?.state === 'settled' || null, offer, { timeout: 10000 }).catch(() => null)
      await wait()
      const held = await gm.evaluate(({ ids, name }) => ids.map(i => game.actors.get(i).items.filter(x => x.name === name).reduce((n, x) => n + x.system.quantity, 0)), { ids: [id, id2], name })
      gives.push({ pressed: pressed.every(Boolean), held: held.join() })
    }
    p.check(gives.every(g => g.pressed && g.held === '2,1'), "an offer's Accept pressed in two tabs at once gives the thing once", gives)

    // Two friends' Heart Dice on one failed test of the Game Master's, each written by another of their tabs: both
    // name the card as it was, and the one written second finds the card the first put in its place.
    const friends = await gm.evaluate(async (tag) => {
      const ids = []
      for (const name of ['Tansy', 'Fern', 'Clover']) ids.push((await CONFIG.Actor.documentClass.create({ name: `${tag} ${name}`, type: 'character', system: { virtues: { wits: { value: 8 } } } }, { pcSilent: true })).id)
      return ids
    }, PROBE_TAG)
    const helped = []
    for (let i = 0; i < 4; i++) {
      const mark = await markMessages(gm)
      // 0.15 is a 17 on the d20: failed by more than two d4s can mend, so a die never finds the test passed.
      const test = await withDice(gm, 0.15, async () => {
        await gm.evaluate(async ({ url, id }) => { (await import(url)).virtueTest(game.actors.get(id), 'wits') }, { url: js.rolls, id: friends[0] })
        await gm.locator('.application button[data-action="normal"]').first().click({ timeout: scaled(10000) })
        return newCard(gm, 'virtue-test', mark)
      })
      const helps = await gm.evaluate(async ({ url, test, helpers }) => {
        const { postRollCard } = await import(url)
        const ids = []
        for (const id of helpers) {
          const roll = await new Roll('1d4').evaluate()
          const helper = game.actors.get(id)
          ids.push((await postRollCard(helper, roll, 'heart-help', { helper: helper.name, target: '', face: roll.total }, { roll: { kind: 'heartHelp', of: test, actorId: id, face: roll.total } })).id)
        }
        return ids
      }, { url: js.cards, test, helpers: friends.slice(1) })
      await until(tab, (ids) => ids.every(m => game.messages.has(m)) || null, [test, ...helps], { timeout: 8000 })
      const said = await both(async ({ relay, test, helps, n }) => {
        const { QUERIES, TAB_ID } = await import(relay)
        return CONFIG.queries[QUERIES.heartHelp]({ tab: TAB_ID, messageId: test, helpId: helps[n] }, { user: game.user })
          .then(s => (s?.ok ? 'ok' : s?.refusal ?? null), err => `threw: ${err.message}`)
      }, { relay: systemScript('give/relay.mjs'), test, helps })
      await wait()
      const dice = await gm.evaluate((mark) => game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test').map(m => m.getFlag('pumpkin-coach', 'card').data.helps?.length ?? 0), mark)
      helped.push({ said: said.join(), dice: dice.join() })
    }
    p.check(helped.every(h => h.said === 'ok,ok' && h.dice === '2'), 'two Heart Dice written onto one test by two tabs at once both land, on one card', helped)
    p.check((await lines()).join() === '0,0', 'no turn is left standing once all is done', await lines())

    // A tab that closed with its turn taken: its line never changes, so the next one waits it out and goes on.
    await tab.evaluate(() => game.user.update({ 'flags.pumpkin-coach.turns.probeClosedTab00': { key: 'cards', at: game.time.serverTime } }))
    const before = await hp(npcs[0])
    const out = await gm.evaluate(async ({ url, npc, tag }) => {
      const from = Date.now()
      await (await import(url)).rollDashboardDamage({ source: `${tag} skillet`, formula: '1d4 + 1', ids: [npc] })
      return { ms: Date.now() - from }
    }, { url: js.damage, npc: npcs[0], tag: PROBE_TAG })
    out.took = before - await hp(npcs[0])
    out.lines = await lines()
    p.check(out.took > 0 && out.ms > 10000 && out.ms < 25000 && out.lines.join() === '0,0', 'a turn left by a tab that closed holds the next Apply up for a few seconds, not for good, and is cleared', out)
  })
} catch (err) {
  await p.threw(err)
}
await p.finish()
