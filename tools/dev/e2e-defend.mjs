#!/usr/bin/env node
/* global CONFIG, Event, game, document, foundry */
// dev:defend: a test before the damage (sheet/defend.mjs; docs/design.md, Damage and Wounds: Ask for a
// test first). The dashboard's Damage page shows the test's Virtue and what a success does only with Ask for
// a test first, its Damage roll either way, and the button's words follow. Its Attacker lists a character
// who is no Princess (none first, no Princess listed); their Attack lists their attacks with dice, a thing
// of uses left out; picking one fills Source and the damage; an attack added to them joins the list, kept
// picked; a character made while the page is open is listed, and with one attack it is picked and filled
// at once (the scene's tokens are left to the target list's checks: a probe's tab may draw no canvas).
// Ask posts one public card with a
// row for each Princess ticked, the ticks cleared. A player who owns one of them sees a Test button on her
// row alone and no Game Master's buttons; her test (a forced 15 against GRACE 13) lands on her row as failed,
// and a friend's Heart Die (a forced 3) turns it to passed before Apply. The GM's Test on the other row with
// a forced natural 20 fails it. Apply (a damage of 6 for all) leaves the first untouched (no damage on a
// success) and takes the whole 6 off the other past her Armor of 2; the dice card is stamped, and the card
// says everyone was dealt with. A second card asks a character who is no Princess and a Princess for
// RESOLVE, half on a success, a roll each: Roll the Saves fills the character's row alone (a forced 15
// against SAVE 16), Apply hits only that row (its own 6, halved to 3) and leaves the Princess waiting; her
// test (a forced natural 1) and a second Apply hit her alone (her own 6, halved). Apply at once with One roll
// for each gives each ticked Princess her own roll (forced 1 and 4), named on one damage card. With Damage
// and Wounds off a card waiting for a test shows no button, and Ask makes nothing. A defend card made by a
// player gets no GM's button, and the GM's client deals nothing from it. A player deleting her own test keeps
// her row tested; a GM deleting a test sends its row back to waiting. With one roll for all, a second Apply's
// hit joins the first Apply's dice card's stamp. A row whose token is cleared away before
// Apply is marked gone by it. A second Game Master (an Assistant, never the active GM here) and the Gamemaster
// pressing a defend card's Apply at once deal it once, on the active GM's client; likewise a damage card's
// Apply. Everything made is removed.
import { PROBE_TAG, forceSetting, messagesSince, probe, probeUser, rolledPrincess, scaled, sidebarTab, sweep, systemScript, until, withDice } from './lib.mjs'

const p = probe('dev:defend', { watchdogMs: 480000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))
  // Every card the probe's steps post, deleted when it ends (a defend card names nobody in the sweep's way).
  const posted = await messagesSince(page)
  p.cleanup(async () => {
    const ids = await posted()
    await page.evaluate((ids) => foundry.documents.ChatMessage.deleteDocuments(ids.filter(id => game.messages.has(id))), ids)
  })
  await forceSetting(p, page, 'damage', true)
  await forceSetting(p, page, 'dashboard', true)
  const app = systemScript('dashboard/dashboard-app.mjs')
  const defendJs = systemScript('sheet/defend.mjs')
  const damageJs = systemScript('sheet/damage.mjs')

  // The cast: A, the player's (GRACE 13, no Armor); B and D, the GM's (B wears Armor 2); C, a friend with a
  // Heart Die to give; W, a character who is no Princess (SAVE 16, no Armor). Thirty Heart Points each, so
  // no hit here reaches 0 or a Trauma.
  const player = await probeUser(p, page, 'defender')
  const a = await rolledPrincess(p, page, 'kettle', { owner: player.id })
  const b = await rolledPrincess(p, page, 'ladle')
  const d = await rolledPrincess(p, page, 'spoon')
  if (!a || !b || !d) throw new Error('the generator made no Princesses for the probe')
  const { c, w } = await page.evaluate(async (tag) => {
    const Actor = CONFIG.Actor.documentClass
    const c = await Actor.create({ name: `${tag} colander`, type: 'character', system: { virtues: { grace: { value: 8 } } } }, { pcSilent: true })
    // W's attacks for the attacker picker: two with dice, and a tonic of uses (no attack).
    const die = (diceSize, diceNum = 1, diceBonus = '') => ({ diceNum, diceSize, diceBonus })
    const w = await Actor.create({
      name: `${tag} whisk`,
      type: 'npc',
      system: { save: { value: 16 }, hp: { value: 30, max: 30 }, armor: { value: 0 } },
      items: [
        { name: `${tag} rolling pin`, type: 'feature', sort: 100, system: { roll: die('d4', 2, '1') } },
        { name: `${tag} butter knife`, type: 'item', sort: 200, system: { roll: die('d8') } },
        { name: `${tag} tonic`, type: 'item', sort: 50, system: { roll: die('d4') }, flags: { 'pumpkin-coach': { uses: { max: 3 } } } }
      ]
    })
    return { c: c.id, w: w.id }
  }, PROBE_TAG)
  await page.evaluate(async ({ a, b, d }) => {
    const set = (id, armor, grace) => game.actors.get(id).update({ 'system.hp.value': 30, 'system.hp.max': 30, 'system.armor.override': armor, 'system.virtues.grace.value': grace, 'system.ailments': Object.fromEntries(Object.keys(game.actors.get(id).system.ailments).map(k => [k, false])) }, { pcSilent: true })
    await set(a, 0, 13)
    await set(b, 2, 10)
    await set(d, 0, 10)
  }, { a, b, d })
  const hp = (ids) => page.evaluate((ids) => ids.map(id => game.actors.get(id)?.system.hp.value ?? null), ids)

  // A defend card as a page draws it: each row's state, words and Test button, the GM's buttons, the stamp.
  const cardOn = (pg, id) => pg.evaluate((id) => {
    const m = game.messages.get(id)
    const el = document.querySelector(`.chat-log [data-message-id="${id}"] .pc-chat-defend`)
    const rows = {}
    for (const li of el?.querySelectorAll('.pc-defend-row') ?? []) {
      rows[li.dataset.target] = {
        state: ['waiting', 'passed', 'failed', 'hit'].find(s => li.classList.contains(`pc-defend-${s}`)) ?? null,
        status: li.querySelector('.pc-defend-status')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
        took: li.querySelector('.pc-defend-took')?.textContent.trim() ?? null,
        test: Boolean(li.querySelector('.pc-defend-test')),
        crit: Boolean(li.querySelector('.pc-crit-chip'))
      }
    }
    // Each row with its result and its hit, kept by its number beside the rows (damage-rules.mjs defendRows).
    const kept = m?.getFlag('pumpkin-coach', 'card')?.data ?? null
    const data = kept && { ...kept, targets: kept.targets?.map((t, i) => ({ ...t, result: kept.results?.[i] ?? t.result ?? null, hit: kept.hits?.[i] ?? t.hit ?? null })) }
    return {
      drawn: Boolean(el),
      rows,
      data,
      saves: Boolean(el?.querySelector('.pc-defend-saves')),
      apply: Boolean(el?.querySelector('.pc-defend-apply')),
      done: Boolean(el?.querySelector('.pc-card-applied')),
      whisper: m?.whisper?.length ?? -1,
      blind: Boolean(m?.blind)
    }
  }, id)
  // Wait until a page's drawing of the card passes `test` (a function of what cardOn gives); returns the last seen.
  const cardWhen = async (pg, id, test, timeout = 10000) => {
    const end = Date.now() + scaled(timeout)
    let seen = await cardOn(pg, id)
    while (!test(seen) && Date.now() < end) {
      await pg.waitForTimeout(150)
      seen = await cardOn(pg, id)
    }
    return seen
  }
  const click = (pg, id, selector) => pg.locator(`.chat-log [data-message-id="${id}"] ${selector}`).first().click()
  // A Virtue test's dialog answered Normal.
  const answerNormal = async (pg) => {
    const go = pg.locator('.application button[data-action="normal"]').first()
    await go.waitFor({ state: 'visible', timeout: scaled(10000) })
    await go.click()
  }
  const newest = (pg, name, mark) => until(pg, ({ name, mark }) => game.messages.contents.findLast(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === name)?.id ?? null, { name, mark }, { timeout: 10000 })
  const mark = () => page.evaluate(() => game.messages.map(m => m.id))

  // The Damage page's choices.
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'party' }))
  const win = page.locator('#pumpkin-coach-dashboard')
  await win.waitFor({ state: 'visible', timeout: scaled(15000) })
  p.cleanup(() => page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-dashboard')?.close()))
  await page.evaluate(async (app) => (await import(app)).currentDashboard()?.changeTab('damage', 'page'), app)
  await win.locator('#pc-damage-when').waitFor({ state: 'visible', timeout: scaled(5000) })
  const pageState = () => page.evaluate(() => {
    const root = document.querySelector('#pumpkin-coach-dashboard .pc-damage')
    const shown = sel => [...root.querySelectorAll(sel)].map(el => el.closest('.form-group, p')).every(el => el && !el.hidden && el.offsetParent !== null)
    return {
      virtue: shown('[name=virtue]'),
      onSuccess: shown('[name=onSuccess]'),
      each: shown('[name=each]'),
      testHint: shown('p.pc-damage-test'),
      nobodyHint: shown('p.pc-damage-now'),
      label: root.querySelector('.pc-damage-roll-label')?.textContent.trim() ?? null
    }
  })
  const atOnce = await pageState()
  await win.locator('#pc-damage-when').selectOption('test')
  const asking = await pageState()
  const words = await page.evaluate(() => ({ roll: game.i18n.localize('PUMPKINCOACH.Damage.Roll'), ask: game.i18n.localize('PUMPKINCOACH.Defend.Ask') }))
  p.check(!atOnce.virtue && !atOnce.onSuccess && atOnce.each && atOnce.nobodyHint && !atOnce.testHint && atOnce.label === words.roll &&
    asking.virtue && asking.onSuccess && asking.each && !asking.nobodyHint && asking.testHint && asking.label === words.ask,
  "the Damage page shows the test's Virtue and what a success does only with Ask for a test first, its Damage roll either way, and the button's words follow", { atOnce, asking })

  // The attacker picker (sheet/attacker-picker.mjs).
  const pickerState = () => page.evaluate(() => {
    const root = document.querySelector('#pumpkin-coach-dashboard .pc-damage')
    const attacker = root.querySelector('[name=attacker]')
    const attack = root.querySelector('[name=attack]')
    return {
      attackers: [...attacker.options].map(o => o.value),
      attacker: attacker.value,
      attackShown: !attack.closest('.form-group').hidden,
      attacks: [...attack.options].map(o => ({ value: o.value, text: o.textContent })),
      attack: attack.value,
      source: root.querySelector('[name=source]').value,
      formula: root.querySelector('[name=formula]').value
    }
  })
  const itemIds = await page.evaluate((w) => Object.fromEntries(game.actors.get(w).items.map(i => [i.name.split(' ').slice(1).join(' '), i.id])), w)
  const listed = await pickerState()
  p.check(listed.attackers[0] === '' && listed.attackers.includes(w) && ![a, b, d].some(id => listed.attackers.includes(id)) && !listed.attackShown,
    'the Attacker select lists a character who is no Princess after a line for none, no Princess, and the Attack select waits for a pick', { listed: listed.attackers.includes(w), first: listed.attackers[0], attackShown: listed.attackShown })
  await win.locator('#pc-damage-attacker').selectOption(w)
  const picked = await pickerState()
  const pickWords = await page.evaluate(({ tag }) => ({
    pick: game.i18n.localize('PUMPKINCOACH.Damage.AttackPick'),
    pin: game.i18n.format('PUMPKINCOACH.Damage.AttackOption', { name: `${tag} rolling pin`, formula: '2d4 + 1' }),
    knife: game.i18n.format('PUMPKINCOACH.Damage.AttackOption', { name: `${tag} butter knife`, formula: '1d8' }),
    source: game.i18n.format('PUMPKINCOACH.Damage.AttackSource', { attack: `${tag} rolling pin`, attacker: `${tag} whisk` })
  }), { tag: PROBE_TAG })
  p.check(picked.attackShown && JSON.stringify(picked.attacks.map(o => o.text)) === JSON.stringify([pickWords.pick, pickWords.pin, pickWords.knife]) && picked.attack === '',
    "their Attack select lists their attacks with dice in the sheet's order, a thing of uses left out, after a line asking for one", picked.attacks)
  await win.locator('#pc-damage-attack').selectOption(itemIds['rolling pin'])
  const filled = await pickerState()
  p.check(filled.source === pickWords.source && filled.formula === '2d4 + 1', 'picking an attack fills Source with it and who makes it, and the damage with its dice', { source: filled.source, formula: filled.formula, want: pickWords.source })
  await page.evaluate(({ w, tag }) => game.actors.get(w).createEmbeddedDocuments('Item', [{ name: `${tag} sieve`, type: 'feature', sort: 300, system: { roll: { diceNum: 1, diceSize: 'd10', diceBonus: '' } } }]), { w, tag: PROBE_TAG })
  const grown = await until(page, () => {
    const attack = document.querySelector('#pumpkin-coach-dashboard .pc-damage [name=attack]')
    return attack.options.length === 4 ? { kept: attack.selectedOptions[0]?.textContent ?? null, last: attack.options[3].textContent } : null
  }, null, { timeout: 5000 })
  p.check(grown?.kept === pickWords.pin && grown.last.includes('1d10'), 'an attack added to the attacker joins the Attack select while the page is open, the one picked kept', grown)
  const v = await page.evaluate((tag) => CONFIG.Actor.documentClass.create({ name: `${tag} teapot`, type: 'npc', items: [{ name: `${tag} spout`, type: 'feature', system: { roll: { diceNum: 1, diceSize: 'd6', diceBonus: '' } } }] }).then(x => x.id), PROBE_TAG)
  const joined = await until(page, (v) => [...document.querySelectorAll('#pumpkin-coach-dashboard .pc-damage [name=attacker] option')].some(o => o.value === v) || null, v, { timeout: 5000 })
  if (joined) await win.locator('#pc-damage-attacker').selectOption(v)
  const only = await pickerState()
  const onlySource = await page.evaluate((tag) => game.i18n.format('PUMPKINCOACH.Damage.AttackSource', { attack: `${tag} spout`, attacker: `${tag} teapot` }), PROBE_TAG)
  p.check(joined && only.attack !== '' && only.source === onlySource && only.formula === '1d6',
    'a character made while the page is open joins the Attacker select, and with one attack it is picked and filled at once', { joined, attack: only.attack, source: only.source, formula: only.formula })
  await win.locator('#pc-damage-attacker').selectOption('')

  // Ask A and B for GRACE, no damage on a success, 6 for all.
  await win.locator('#pc-damage-source').fill(`${PROBE_TAG} saucepan`)
  await win.locator('#pc-damage-formula').fill('6')
  await win.locator('#pc-damage-virtue').selectOption('grace')
  await win.locator('#pc-damage-on-success').selectOption('none')
  await win.locator('#pc-damage-each').selectOption('all')
  const tick = (ids) => page.evaluate((ids) => {
    for (const box of document.querySelectorAll('#pumpkin-coach-dashboard .pc-damage-targets input[name=target]')) {
      if (!ids.includes(box.value)) continue
      box.checked = true
      box.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }, ids)
  await tick([a, b])
  const before1 = await mark()
  await win.locator('#pc-damage-roll').click()
  const one = await newest(page, 'defend', before1)
  // The ticks are cleared once the card is made, so a moment after it lands.
  const leftTicked = await until(page, () => document.querySelectorAll('#pumpkin-coach-dashboard .pc-damage-targets input[name=target]:checked').length === 0 || null, null, { timeout: 5000 })
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-dashboard')?.close())
  await sidebarTab(page, 'chat')
  const asked = one ? await cardWhen(page, one, s => s.drawn && s.rows[a] && s.rows[b]) : null
  const cards = await page.evaluate((mark) => game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'defend').length, before1)
  p.check(cards === 1 && asked?.drawn && Object.keys(asked.rows).length === 2 && asked.rows[a].state === 'waiting' && asked.rows[b].state === 'waiting' &&
    asked.rows[a].test && asked.rows[b].test && asked.whisper === 0 && !asked.blind && asked.saves === false && asked.apply === false && leftTicked === true,
  'Ask posts one public card with a waiting row for each Princess ticked, each with a Test button for the GM, nothing to apply yet, and the ticks are cleared', { cards, asked, leftTicked })
  if (!one) throw new Error('no defend card was posted')

  // The player's view, and her test.
  const pp = await p.pageAs(player.name)
  await sidebarTab(pp, 'chat')
  const seen = await cardWhen(pp, one, s => s.drawn && s.rows[a]?.test)
  p.check(seen.drawn && seen.rows[a]?.test && !seen.rows[b]?.test && !seen.saves && !seen.apply,
    "the player sees a Test button on her own Princess's row alone, and none of the Game Master's", seen)
  const beforeA = await mark()
  await withDice(pp, 0.27, async () => {
    await click(pp, one, `.pc-defend-row[data-target="${a}"] .pc-defend-test`)
    await answerNormal(pp)
    await newest(pp, 'virtue-test', beforeA)
  })
  const failedA = await cardWhen(page, one, s => s.rows[a]?.state === 'failed')
  const wantFailed = await page.evaluate(() => game.i18n.format('PUMPKINCOACH.Defend.Failed', { total: 15, value: 13 }))
  p.check(failedA.rows[a]?.state === 'failed' && failedA.rows[a].status === wantFailed && failedA.data?.targets?.find(t => t.id === a)?.result?.raw === 15 && failedA.apply,
    "her test lands on her row: failed, 15 against her GRACE 13, and the GM's Apply shows", { row: failedA.rows[a], want: wantFailed, apply: failedA.apply })

  // A friend's Heart Die turns her test: the help posts the test again, tag and all.
  const testA = failedA.data?.targets?.find(t => t.id === a)?.result?.testId
  const helped = testA
    ? await withDice(page, 0.27, async () => {
      await click(page, testA, '[data-pc-heart-help]')
      // Every click asks first (the user's ask, 2026-12-10): the Princess picked when there are several, then Roll it!.
      const ask = page.locator('.application.pc-heart-help-dialog').first()
      await ask.waitFor({ state: 'visible', timeout: scaled(8000) })
      const select = ask.locator('select[name="helper"]')
      if (await select.count()) await select.selectOption(c)
      await ask.locator('button[data-action="roll"]').click()
      return cardWhen(page, one, s => s.rows[a]?.state === 'passed', 15000)
    })
    : null
  p.check(helped?.rows[a]?.state === 'passed' && helped.data?.targets?.find(t => t.id === a)?.result?.helps === 1,
    "a friend's Heart Die that turns her failure into a success changes her row to passed before Apply", helped?.rows[a] ?? { testA })

  // The GM tests B on a forced natural 20.
  const beforeB = await mark()
  await withDice(page, 0.001, async () => {
    await click(page, one, `.pc-defend-row[data-target="${b}"] .pc-defend-test`)
    await answerNormal(page)
    await newest(page, 'virtue-test', beforeB)
  })
  const failedB = await cardWhen(page, one, s => s.rows[b]?.state === 'failed')
  p.check(failedB.rows[b]?.state === 'failed' && failedB.rows[b].crit && failedB.data?.targets?.find(t => t.id === b)?.result?.natural === 20,
    "the GM's Test on another row rolls it there: a natural 20 fails, with its chip", failedB.rows[b])

  // Apply: 6 for all; A passed (no damage), B failed on a 20 (past her Armor of 2).
  const hp1 = await hp([a, b])
  const beforeApply = await mark()
  await click(page, one, '.pc-defend-apply')
  const applied = await cardWhen(page, one, s => s.done)
  const hp2 = await hp([a, b])
  const after1 = await page.evaluate(({ mark, b }) => {
    const fresh = game.messages.filter(m => !mark.includes(m.id))
    const dice = fresh.find(m => m.getFlag('pumpkin-coach', 'card')?.name === 'damage')
    const taken = fresh.find(m => m.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken' && m.speaker?.actor === b)
    const el = dice && document.querySelector(`.chat-log [data-message-id="${dice.id}"]`)
    return {
      dice: dice?.rolls?.[0]?.total ?? null,
      stamped: dice?.getFlag('pumpkin-coach', 'damageApplied')?.applied?.map(x => `${x.id}:${x.taken}`) ?? null,
      applyOnDice: Boolean(el?.querySelector('.pc-card-control')),
      takenB: taken?.getFlag('pumpkin-coach', 'card')?.data ?? null
    }
  }, { mark: beforeApply, b })
  const wantAvoided = await page.evaluate(() => game.i18n.localize('PUMPKINCOACH.Defend.Avoided'))
  p.check(hp2[0] === hp1[0] && hp2[1] === hp1[1] - 6 && applied.rows[a]?.took === wantAvoided && applied.rows[a].state === 'hit' && applied.rows[b]?.state === 'hit' &&
    applied.data?.rolled === 6 && after1.dice === 6 && !after1.applyOnDice,
  'Apply rolls the damage once for all: her success takes no damage, the failure takes it all', { hp1, hp2, rows: applied.rows, rolled: applied.data?.rolled, after1 })
  p.check(after1.takenB?.taken === 6 && after1.takenB?.ignoreArmor === true && JSON.stringify(after1.stamped) === JSON.stringify([`${b}:6`]),
    'a natural 20 on her test lets the hit past her Armor, and the dice card is stamped with who took what', after1)
  p.check(applied.done && !applied.apply && !applied.saves, 'once every row is dealt with, the card says so and has no buttons left', applied)

  // A second card: W (no Princess) and D, RESOLVE, half on a success, a roll each.
  const before2 = await mark()
  await page.evaluate(async ({ js, ids, tag }) => (await import(js)).askDefend({ source: `${tag} colander`, formula: '1d6', ids, virtue: 'resolve', onSuccess: 'half', each: true }), { js: defendJs, ids: [w, d], tag: PROBE_TAG })
  const two = await newest(page, 'defend', before2)
  if (!two) throw new Error('no second defend card was posted')
  const asked2 = await cardWhen(page, two, s => s.drawn && s.saves)
  const wantSaveWait = await page.evaluate(() => game.i18n.format('PUMPKINCOACH.Defend.Waiting', { virtue: game.i18n.localize('PUMPKINCOACH.Npc.Save') }))
  p.check(asked2.rows[w]?.status === wantSaveWait && asked2.rows[d]?.state === 'waiting' && asked2.saves && !asked2.apply,
    "a character who is no Princess waits for a Save, and the GM's Roll the Saves shows", { rows: asked2.rows, want: wantSaveWait })
  await withDice(page, 0.27, async () => {
    await click(page, two, '.pc-defend-saves')
    await cardWhen(page, two, s => s.rows[w]?.state === 'passed')
  })
  const saved = await cardOn(page, two)
  p.check(saved.rows[w]?.state === 'passed' && saved.rows[d]?.state === 'waiting' && !saved.saves && saved.apply,
    "Roll the Saves fills every waiting row that is no Princess's, with no dialog, and leaves hers waiting", saved.rows)
  const hpW1 = await hp([w, d])
  await withDice(page, 0.001, async () => {
    await click(page, two, '.pc-defend-apply')
    await cardWhen(page, two, s => s.rows[w]?.state === 'hit')
  })
  const half1 = await cardOn(page, two)
  const hpW2 = await hp([w, d])
  const wantHalf = await page.evaluate(() => game.i18n.format('PUMPKINCOACH.Defend.TookHalf', { taken: 3 }))
  p.check(hpW2[0] === hpW1[0] - 3 && hpW2[1] === hpW1[1] && half1.rows[w]?.took === wantHalf && half1.rows[d]?.state === 'waiting' && half1.rows[d].test && !half1.apply && !half1.done,
    'Apply hits only the rows tested: the Save passed takes half of its own 6, rounded down, and the Princess still waiting keeps her Test', { hpW1, hpW2, rows: half1.rows })
  const beforeD = await mark()
  await withDice(page, 0.999, async () => {
    await click(page, two, `.pc-defend-row[data-target="${d}"] .pc-defend-test`)
    await answerNormal(page)
    await newest(page, 'virtue-test', beforeD)
  })
  const passedD = await cardWhen(page, two, s => s.rows[d]?.state === 'passed' && s.apply)
  await withDice(page, 0.001, async () => {
    await click(page, two, '.pc-defend-apply')
    await cardWhen(page, two, s => s.done)
  })
  const hpW3 = await hp([w, d])
  const done2 = await cardOn(page, two)
  const eachLines = await page.evaluate((mark) => game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage').map(m => (m.getFlag('pumpkin-coach', 'card').data.each ?? []).length), before2)
  p.check(passedD.rows[d]?.crit && hpW3[0] === hpW2[0] && hpW3[1] === hpW2[1] - 3 && done2.done && JSON.stringify(eachLines) === '[1,1]',
    'her test once in, a second Apply hits her alone, with a roll of her own, and the one hit before is not hit again', { hpW2, hpW3, eachLines, row: done2.rows[d] })

  // Apply at once with One roll for each: A and B, a d4 each, forced to 1 then 4, no Armor.
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'party' }))
  await win.waitFor({ state: 'visible', timeout: scaled(15000) })
  await page.evaluate(async (app) => (await import(app)).currentDashboard()?.changeTab('damage', 'page'), app)
  await win.locator('#pc-damage-when').waitFor({ state: 'visible', timeout: scaled(5000) })
  await win.locator('#pc-damage-when').selectOption('now')
  await win.locator('#pc-damage-each').selectOption('each')
  await win.locator('#pc-damage-source').fill(`${PROBE_TAG} whisk`)
  await win.locator('#pc-damage-formula').fill('1d4')
  await win.locator('input[name=physical]').uncheck()
  await tick([a, b])
  const hpE1 = await hp([a, b])
  const setUp = await page.evaluate((ids) => ({
    physical: document.querySelector('#pumpkin-coach-dashboard .pc-damage input[name=physical]')?.checked ?? null,
    each: document.querySelector('#pumpkin-coach-dashboard .pc-damage [name=each]')?.value ?? null,
    armor: ids.map(id => game.actors.get(id).system.armor.value)
  }), [a, b])
  const before3 = await mark()
  const rolledEach = await withDice(page, [0.999, 0.001], async () => {
    await win.locator('#pc-damage-roll').click()
    return until(page, (mark) => game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken').length >= 2 || null, before3, { timeout: 10000 })
  })
  const hpE2 = await hp([a, b])
  const eachCard = await page.evaluate(({ mark, names }) => {
    const m = game.messages.find(x => !mark.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'damage')
    const each = m?.getFlag('pumpkin-coach', 'card')?.data?.each ?? []
    const lines = document.querySelectorAll(`.chat-log [data-message-id="${m?.id}"] .pc-chat-line:not(.pc-card-applied)`).length
    const hits = game.messages.filter(x => !mark.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken').map(x => {
      const d = x.getFlag('pumpkin-coach', 'card').data
      return { who: names.indexOf(d.name), raw: d.raw, armor: d.armor, taken: d.taken }
    })
    return { each: each.map(e => ({ mine: names.indexOf(e.name), total: e.total })), lines, rolls: m?.rolls?.length ?? 0, totals: m?.rolls?.map(r => r.total), hits }
  }, { mark: before3, names: await page.evaluate((ids) => ids.map(id => game.actors.get(id).name), [a, b]) })
  const tookOf = (i) => eachCard.each.find(e => e.mine === i)?.total ?? null
  p.check(rolledEach && eachCard.each.length === 2 && eachCard.lines === 2 && eachCard.rolls === 2 && new Set(eachCard.each.map(e => e.total)).size === 2 &&
    hpE2[0] === hpE1[0] - tookOf(0) && hpE2[1] === hpE1[1] - tookOf(1),
  'Apply at once with One roll for each gives each ticked Princess her own roll, named on one damage card, and she takes her own', { hpE1, hpE2, setUp, eachCard })
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-dashboard')?.close())

  // Damage and Wounds off: a card waiting for a test shows no button, and Ask makes nothing.
  const before4 = await mark()
  await page.evaluate(async ({ js, ids, tag }) => (await import(js)).askDefend({ source: `${tag} spoon`, formula: '1d6', ids }), { js: defendJs, ids: [d], tag: PROBE_TAG })
  const three = await newest(page, 'defend', before4)
  const live = three ? await cardWhen(page, three, s => s.rows[d]?.test) : null
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', false))
  const off = three ? await cardWhen(page, three, s => s.drawn && !s.rows[d]?.test && !s.saves && !s.apply) : null
  const offAsk = await page.evaluate(async ({ js, ids }) => (await (await import(js)).askDefend({ formula: '1d6', ids })) === null, { js: defendJs, ids: [d] })
  const offPosted = await page.evaluate((mark) => game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'defend').length, before4)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', true))
  p.check(live?.rows[d]?.test && off?.drawn && !off.rows[d]?.test && !off.saves && !off.apply && offAsk && offPosted === 1,
    'with Damage and Wounds off a card waiting for a test shows no button, and Ask makes nothing', { live: live?.rows[d], off, offAsk, offPosted })

  // A defend card made by a player (defend.mjs dataOf: only a GM's card is one; Foundry review #9): her
  // page posts the card's flag and its frame, a throwaway target's row failed and W's waiting. The GM's
  // page draws no Roll the SAVEs and no Apply damage on it, and the GM's client, asked straight to roll the
  // SAVEs and to apply it, deals nothing: no card, no Heart Point lost, no row marked hit.
  const trivet = await page.evaluate((tag) => CONFIG.Actor.documentClass.create({ name: `${tag} trivet`, type: 'npc', system: { save: { value: 10 }, hp: { value: 30, max: 30 }, armor: { value: 0 } } }).then(x => x.id), PROBE_TAG)
  p.cleanup(() => page.evaluate((id) => game.actors.get(id)?.delete(), trivet))
  const hpF1 = await hp([trivet, w])
  const beforeForged = await mark()
  const forgedId = await pp.evaluate(async ({ one, trivet, w, tag }) => {
    const card = foundry.utils.deepClone(game.messages.get(one)?.getFlag('pumpkin-coach', 'card'))
    if (!card?.data) return null
    card.data = {
      ...card.data,
      formula: '6',
      // The card copied was dealt with: this one's rows stand as `targets` has them.
      results: {},
      hits: {},
      rolled: 6,
      fixed: true,
      each: false,
      onSuccess: 'none',
      ignoreArmor: true,
      targets: [
        { id: trivet, name: `${tag} trivet`, princess: false, result: { success: false, natural: 18, total: 18, raw: 18, value: 10, helps: 0, testId: null }, hit: null },
        { id: w, name: `${tag} whisk`, princess: false, result: null, hit: null }
      ]
    }
    const m = await foundry.documents.ChatMessage.create({ speaker: { alias: `${tag} forger` }, content: '<div class="pc-chat pc-chat-defend"></div>', flags: { 'pumpkin-coach': { card } } })
    return m?.id ?? null
  }, { one, trivet, w, tag: PROBE_TAG })
  if (forgedId) p.cleanup(() => page.evaluate((id) => game.messages.get(id)?.delete(), forgedId))
  const forgedSeen = forgedId ? await cardWhen(page, forgedId, s => s.drawn && s.rows[trivet]) : null
  const forgedRun = forgedId
    ? await page.evaluate(async ({ js, id, mark }) => {
      const { applyDefend, rollSaves } = await import(js)
      await rollSaves(game.messages.get(id))
      const applied = await applyDefend(game.messages.get(id))
      // Nothing is to come: the GM's client is given a moment to do anything it would.
      await globalThis.__pcSleep(1500)
      const fresh = game.messages.filter(m => !mark.includes(m.id) && ['damage', 'damage-taken', 'virtue-test'].includes(m.getFlag('pumpkin-coach', 'card')?.name))
      const kept = game.messages.get(id)?.getFlag('pumpkin-coach', 'card')?.data
      const rows = (kept?.targets ?? []).map((t, i) => ({ ...t, hit: kept.hits?.[i] ?? t.hit }))
      return { applied: applied?.length ?? -1, cards: fresh.length, hit: rows.filter(t => t.hit).length }
    }, { js: defendJs, id: forgedId, mark: beforeForged })
    : null
  const hpF2 = await hp([trivet, w])
  p.check(Boolean(forgedSeen?.drawn) && !forgedSeen.saves && !forgedSeen.apply && forgedRun?.applied === 0 && forgedRun.cards === 0 && forgedRun.hit === 0 && hpF2[0] === hpF1[0] && hpF2[1] === hpF1[1],
    "a defend card made by a player gets no Roll the SAVEs and no Apply damage on the GM's page, and the GM's client deals no damage from it", { forgedId: Boolean(forgedId), seen: forgedSeen && { drawn: forgedSeen.drawn, rows: Object.keys(forgedSeen.rows).length, saves: forgedSeen.saves, apply: forgedSeen.apply }, forgedRun, hpF1, hpF2 })
  if (forgedId) await page.evaluate((id) => game.messages.get(id)?.delete(), forgedId)

  // A test taken away (defend.mjs onDefendTestGone; Foundry review #9). A and D asked for GRACE: her test (a
  // forced 15 against 13) fails, and her player deleting it is no reroll, her row kept; the GM's test of D (a
  // forced 15 against 10) fails, and the GM deleting it sends the row back to waiting, its Test back.
  const before5 = await mark()
  await page.evaluate(async ({ js, ids, tag }) => (await import(js)).askDefend({ source: `${tag} toast rack`, formula: '1', ids, virtue: 'grace' }), { js: defendJs, ids: [a, d], tag: PROBE_TAG })
  const five = await newest(page, 'defend', before5)
  if (!five) throw new Error('no defend card was posted for the deleted tests')
  await cardWhen(pp, five, s => s.drawn && s.rows[a]?.test)
  const beforeA5 = await mark()
  await withDice(pp, 0.27, async () => {
    await click(pp, five, `.pc-defend-row[data-target="${a}"] .pc-defend-test`)
    await answerNormal(pp)
    await newest(pp, 'virtue-test', beforeA5)
  })
  const testedA = await cardWhen(page, five, s => s.rows[a]?.state === 'failed')
  const testA5 = testedA.data?.targets?.find(t => t.id === a)?.result?.testId ?? null
  if (testA5) await pp.evaluate((id) => game.messages.get(id)?.delete(), testA5)
  const goneA5 = testA5 ? await until(page, (id) => !game.messages.has(id) || null, testA5, { timeout: 8000 }) : null
  // Nothing is to change: the GM's client is given a moment to do anything it would.
  await page.evaluate(() => globalThis.__pcSleep(1000))
  const keptA = await cardOn(page, five)
  p.check(Boolean(testA5) && goneA5 === true && keptA.rows[a]?.state === 'failed' && keptA.data?.targets?.find(t => t.id === a)?.result?.testId === testA5,
    'a player deleting her own test is no reroll: her row keeps it', { testA5: Boolean(testA5), goneA5, row: keptA.rows[a] })
  const beforeD5 = await mark()
  await withDice(page, 0.27, async () => {
    await click(page, five, `.pc-defend-row[data-target="${d}"] .pc-defend-test`)
    await answerNormal(page)
    await newest(page, 'virtue-test', beforeD5)
  })
  const testedD = await cardWhen(page, five, s => s.rows[d]?.state === 'failed')
  const testD5 = testedD.data?.targets?.find(t => t.id === d)?.result?.testId ?? null
  if (testD5) await page.evaluate((id) => game.messages.get(id)?.delete(), testD5)
  const reopened = testD5 ? await cardWhen(page, five, s => s.rows[d]?.state === 'waiting' && s.rows[d].test) : null
  p.check(Boolean(testD5) && reopened?.rows[d]?.state === 'waiting' && reopened.rows[d].test && !reopened.data?.targets?.find(t => t.id === d)?.result,
    'a Game Master deleting a test sends its row back to waiting, its Test button back', { testD5: Boolean(testD5), row: reopened?.rows[d] })

  // One roll for all, kept (defend.mjs keptDice; Foundry review #10): an Apply rolls the 1 and hits A, whose
  // failed test stood; D, tested again (a forced 15), is hit by a second Apply, and the one dice card's stamp
  // names them both.
  const beforeK = await mark()
  await click(page, five, '.pc-defend-apply')
  const firstK = await cardWhen(page, five, s => s.rows[a]?.state === 'hit' && s.rows[d]?.state === 'waiting')
  const beforeD6 = await mark()
  await withDice(page, 0.27, async () => {
    await click(page, five, `.pc-defend-row[data-target="${d}"] .pc-defend-test`)
    await answerNormal(page)
    await newest(page, 'virtue-test', beforeD6)
  })
  await cardWhen(page, five, s => s.rows[d]?.state === 'failed' && s.apply)
  await click(page, five, '.pc-defend-apply')
  const doneK = await cardWhen(page, five, s => s.done)
  const keptDice = await page.evaluate(({ mark, a, d }) => {
    const dice = game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage')
    const stamp = dice[0]?.getFlag('pumpkin-coach', 'damageApplied')?.applied ?? []
    return { cards: dice.length, who: stamp.map(x => x.id === a ? 'a' : x.id === d ? 'd' : '?').join(), line: Boolean(dice[0] && document.querySelector(`.chat-log [data-message-id="${dice[0].id}"] .pc-card-applied`)) }
  }, { mark: beforeK, a, d })
  p.check(firstK.rows[a]?.state === 'hit' && doneK.done && keptDice.cards === 1 && keptDice.who === 'a,d' && keptDice.line,
    "with one roll for all, a later Apply's hit joins the stamp of the dice card the first Apply posted", { rows: doneK.rows, keptDice })

  // A row whose token is cleared away before Apply (Foundry review #9): a throwaway scene holds an unlinked
  // token of W (read from the scene, so no canvas is needed); asked, then the token deleted, the Apply marks
  // the row gone, deals nothing, and the card is done.
  const pantry = await page.evaluate(async ({ w, tag }) => {
    const scene = await foundry.documents.Scene.create({ name: `${tag} pantry`, width: 1000, height: 800 })
    const data = { ...(await game.actors.get(w).getTokenDocument({ x: 100, y: 100 })).toObject(), actorLink: false }
    const [token] = await scene.createEmbeddedDocuments('Token', [data])
    return { scene: scene.id, token: token.id, uuid: token.uuid }
  }, { w, tag: PROBE_TAG })
  p.cleanup(() => page.evaluate((id) => game.scenes.get(id)?.delete(), pantry.scene))
  const before6 = await mark()
  await page.evaluate(async ({ js, ids, tag }) => (await import(js)).askDefend({ source: `${tag} bread bin`, formula: '1', ids }), { js: defendJs, ids: [pantry.uuid], tag: PROBE_TAG })
  const six = await newest(page, 'defend', before6)
  const listed6 = six ? await cardWhen(page, six, s => s.drawn && s.rows[pantry.uuid]?.state === 'waiting') : null
  await page.evaluate(({ scene, token }) => game.scenes.get(scene)?.deleteEmbeddedDocuments('Token', [token]), pantry)
  const goneRun = six ? await page.evaluate(async ({ js, id }) => (await (await import(js)).applyDefend(game.messages.get(id)))?.length ?? -1, { js: defendJs, id: six }) : null
  const gone6 = six ? await cardWhen(page, six, s => s.rows[pantry.uuid]?.state === 'hit' && s.done) : null
  const wantGone = await page.evaluate(() => game.i18n.localize('PUMPKINCOACH.Defend.Gone'))
  p.check(Boolean(listed6?.rows[pantry.uuid]) && goneRun === 0 && gone6?.rows[pantry.uuid]?.took === wantGone && gone6.done && gone6.data?.targets?.[0]?.hit?.gone === true,
    'a row whose token is cleared away before Apply is marked gone by it, and the card is done', { listed: Boolean(listed6?.rows[pantry.uuid]), goneRun, row: gone6?.rows[pantry.uuid] })

  // Two Game Masters (defend.mjs defendApply; Foundry review #9, and damage.mjs applyCardHere, #10): an
  // Assistant, never the active GM while the Gamemaster is here, and the Gamemaster press a defend card's
  // Apply at once (W's SAVE failed on a forced natural 20, 2 already rolled): it is dealt once, its hit's card
  // the active GM's. Then a damage card's Apply on W, both at once: 3 lands once, by the active GM's client.
  const chef = `${PROBE_TAG} sous chef`
  const assistant = await page.evaluate(async (name) => (await foundry.documents.User.create({ name, role: 3 })).id, chef)
  // Not while it still shows as connected (lib.mjs pageAs logs it out first): the next run's sweep takes it then.
  p.cleanup(() => page.evaluate((id) => { const u = game.users.get(id); return u && !u.active ? u.delete() : null }, assistant))
  const ag = await p.pageAs(chef)
  await sidebarTab(ag, 'chat')
  const gmId = await page.evaluate(() => game.user.id)
  const roles = await ag.evaluate(() => ({ gm: game.user.isGM, active: game.users.activeGM?.isSelf === true }))
  const before7 = await mark()
  await page.evaluate(async ({ js, ids, tag }) => (await import(js)).askDefend({ source: `${tag} grater`, amount: 2, ids }), { js: defendJs, ids: [w], tag: PROBE_TAG })
  const seven = await newest(page, 'defend', before7)
  if (!seven) throw new Error('no defend card was posted for the two Game Masters')
  const failedW = await withDice(page, 0.001, async () => {
    await page.evaluate(async ({ js, id }) => (await import(js)).rollSaves(game.messages.get(id)), { js: defendJs, id: seven })
    return cardWhen(page, seven, s => s.rows[w]?.state === 'failed')
  })
  await until(ag, (id) => game.messages.get(id)?.getFlag('pumpkin-coach', 'card')?.data?.results?.[0] ? true : null, seven, { timeout: 8000 })
  const hits = (mark) => page.evaluate(({ mark, w, gmId }) => game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken').map(m => ({ w: m.speaker?.actor === w, gm: m.author?.id === gmId })), { mark, w, gmId })
  const hpG1 = await hp([w])
  const before8 = await mark()
  const applyOn = (pg) => pg.evaluate(async ({ js, id }) => (await (await import(js)).applyDefend(game.messages.get(id)))?.length ?? -1, { js: defendJs, id: seven })
  const [defByGm, defByAssistant] = await Promise.all([applyOn(page), applyOn(ag)])
  const both = await cardWhen(page, seven, s => s.done)
  const hpG2 = await hp([w])
  const defHits = await hits(before8)
  p.check(roles.gm && !roles.active && failedW.rows[w]?.state === 'failed' && both.done && hpG2[0] === hpG1[0] - 2 && defHits.length === 1 && defHits[0].gm && defByGm + defByAssistant === 1,
    "two Game Masters pressing a defend card's Apply at once deal it once, on the active GM's client", { roles, defByGm, defByAssistant, hpG1, hpG2, defHits })
  const card9 = await page.evaluate(async ({ js, tag }) => (await (await import(js)).rollDashboardDamage({ source: `${tag} grater`, formula: '3', physical: false }))?.id ?? null, { js: damageJs, tag: PROBE_TAG })
  const seen9 = card9 ? await until(ag, (id) => game.messages.has(id) || null, card9, { timeout: 8000 }) : null
  const before9 = await mark()
  const applyCard = (pg) => pg.evaluate(async ({ js, id, w }) => (await (await import(js)).applyDamageCard(game.messages.get(id), { ids: [w], physical: false }))?.length ?? -1, { js: damageJs, id: card9, w })
  const [cardByGm, cardByAssistant] = seen9 ? await Promise.all([applyCard(page), applyCard(ag)]) : [-1, -1]
  const hpG3 = await hp([w])
  const cardHits = await hits(before9)
  const stamped9 = await page.evaluate((id) => game.messages.get(id)?.getFlag('pumpkin-coach', 'damageApplied')?.applied?.length ?? 0, card9)
  p.check(Boolean(seen9) && hpG3[0] === hpG2[0] - 3 && cardHits.length === 1 && cardHits[0].gm && cardByGm + cardByAssistant === 1 && stamped9 === 1,
    "two Game Masters pressing a damage card's Apply at once deal it once, on the active GM's client, and it is stamped once", { seen9: Boolean(seen9), cardByGm, cardByAssistant, hpG2, hpG3, cardHits, stamped9 })
} catch (err) {
  await p.threw(err)
}
await p.finish()
