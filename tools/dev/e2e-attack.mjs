#!/usr/bin/env node
/* global CONFIG, CONST, Event, canvas, game, document, foundry, getComputedStyle */
// dev:attack: a Princess's Attack window (sheet/attack-window.mjs; docs/design.md, Damage and Wounds: A
// Princess's Attack window). The player's sheet has a red burst under the dice; it opens the window,
// titled Attack, on two closed folds, each head saying its pick: her weapons with dice (a thing of uses
// left out), then Improvised, its dice typed in its row (1d4 to start), and Unarmed; then the Virtue.
// There is no Target fold, and the plain roll, the default, is filled with the accent. Where the tabs draw
// a canvas, a throwaway scene holds her token, a friend's (a Princess of the GM's, Armor 2) and four
// unlinked tokens of a character who is no Princess (Armor 1), the third hidden and the fourth secret. Her
// Foundry targets, her own token, the friend and three of those (not the second), aim a forced hit (a d20 15 against RESOLVE 16, a 5 on
// her d6): one card names the friend and the first token only, with one damage roll; the GM's Apply asks
// nothing and hits both, each less their own Armor (4 and 3), the second token untouched; on a card naming
// its targets otherwise, the Apply's tip still names them as the world does. The Apply's tip names the
// amount it deals. A player's card claiming a hit for 3 over a roll of 60 is drawn as 60, its Apply's tip
// saying 60; a damage card that names targets still has its Apply ask. The Purse's d20 opens the window on
// its weapon; typing Improvised's dice picks it, and it rolls them (a 6 on a d8), the card saying just an
// improvised attack and, with no Foundry target, naming no one; Unarmed on a natural 1 does 2. The window
// then opens on the weapon last used. An Ailment on the Virtue picked makes disadvantage the default,
// glowing, and the default and its mark follow the Virtue. The cast dialog keeps the Target fold: it lists
// the friend and the first two tokens, numbered as the GM's list numbers them, not her own nor the hidden
// or secret ones, her Foundry target ticked. With Damage and Wounds off a hit's card has no Apply.
// Everything made is removed, the GM's view put back.
import { PROBE_TAG, forceSetting, markMessages, messagesSince, probe, probeUser, rolledPrincess, scaled, sidebarTab, sweep, systemScript, until, withDice } from './lib.mjs'

const p = probe('dev:attack', { watchdogMs: 300000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))
  const posted = await messagesSince(page)
  p.cleanup(async () => {
    const ids = await posted()
    await page.evaluate((ids) => foundry.documents.ChatMessage.deleteDocuments(ids.filter(id => game.messages.has(id))), ids)
  })
  await forceSetting(p, page, 'damage', true)

  // The cast: A, the player's (RESOLVE 16, GRACE 10), with a rolling pin (d6) and a tonic of uses; B, a
  // friend of the GM's, Armor 2; W, a character who is no Princess, Armor 1. Thirty Heart Points each.
  const player = await probeUser(p, page, 'attacker')
  const a = await rolledPrincess(p, page, 'kettle', { owner: player.id })
  const b = await rolledPrincess(p, page, 'ladle')
  if (!a || !b) throw new Error('the generator made no Princesses for the probe')
  const made = await page.evaluate(async ({ a, b, tag }) => {
    const reset = (id, armor) => game.actors.get(id).update({ 'system.hp.value': 30, 'system.hp.max': 30, 'system.armor.override': armor, 'system.virtues.resolve.value': 16, 'system.virtues.grace.value': 10, 'system.ailments': Object.fromEntries(Object.keys(game.actors.get(id).system.ailments).map(k => [k, false])) }, { pcSilent: true })
    await reset(a, 0)
    await reset(b, 2)
    const die = (diceSize) => ({ diceNum: 1, diceSize, diceBonus: '' })
    const created = await game.actors.get(a).createEmbeddedDocuments('Item', [
      { name: `${tag} rolling pin`, type: 'item', sort: -100000, system: { roll: die('d6') } },
      { name: `${tag} tonic`, type: 'item', system: { roll: die('d4') }, flags: { 'pumpkin-coach': { uses: { max: 3 } } } }
    ], { pcSilent: true })
    // Found by name: the server may answer a create of several in another order than asked.
    const named = (name) => created.find(i => i.name === `${tag} ${name}`)?.id ?? null
    const w = await CONFIG.Actor.documentClass.create({ name: `${tag} whisk`, type: 'npc', system: { save: { value: 16 }, hp: { value: 30, max: 30 }, armor: { value: 1 } } })
    return { pin: named('rolling pin'), tonic: named('tonic'), w: w.id }
  }, { a, b, tag: PROBE_TAG })
  p.cleanup(() => page.evaluate((w) => game.actors.get(w)?.delete(), made.w))
  const hpOf = (pg, value) => pg.evaluate((value) => {
    const actor = game.actors.get(value) ?? foundry.utils.fromUuidSync(value, { strict: false })?.actor
    return actor?.system.hp.value ?? null
  }, value)

  // The player, on her sheet.
  const pp = await p.pageAs(player.name)
  await sidebarTab(pp, 'chat')
  const canvasOn = (pg) => pg.evaluate(() => !game.settings.get('core', 'noCanvas') && Boolean(canvas?.initialized))
  const drawn = (await canvasOn(page)) && (await canvasOn(pp))
  let scene = null
  if (!drawn) console.log("  note  a tab draws no canvas: the Target fold's tokens are left out")
  else {
    const keptView = await page.evaluate(() => canvas.scene?.id ?? null)
    scene = await page.evaluate(async ({ a, b, w, tag }) => {
      const s = await foundry.documents.Scene.create({ name: `${tag} scullery`, width: 1600, height: 900, tokenVision: false, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER } })
      const size = s.grid.size
      const place = async (actor, x, extra) => {
        const data = { ...(await actor.getTokenDocument({ x: size * x, y: size * 3 })).toObject(), ...extra }
        const [t] = await s.createEmbeddedDocuments('Token', [data])
        return { id: t.id, uuid: t.uuid }
      }
      const npc = game.actors.get(w)
      // One at a time, so their order on the scene is the order made (a copy's number).
      const own = await place(game.actors.get(a), 1, { actorLink: true })
      const friend = await place(game.actors.get(b), 2, { actorLink: true })
      const ws = []
      for (const [x, extra] of [[4, {}], [6, {}], [8, { hidden: true }], [10, { disposition: CONST.TOKEN_DISPOSITIONS.SECRET }]]) ws.push(await place(npc, x, { actorLink: false, ...extra }))
      return { id: s.id, own, friend, ws }
    }, { a, b, w: made.w, tag: PROBE_TAG })
    p.cleanup(() => page.evaluate((id) => game.scenes.get(id)?.delete(), scene.id))
    p.cleanup(() => page.evaluate(async ({ kept, id }) => {
      if (canvas?.scene?.id !== id) return
      const back = kept ? game.scenes.get(kept) : null
      if (back) await back.view()
      else await game.scenes.get(id)?.unview()
    }, { kept: keptView, id: scene.id }))
    await page.evaluate((id) => game.scenes.get(id)?.view(), scene.id)
    await pp.evaluate((id) => game.scenes.get(id)?.view(), scene.id)
    const viewing = await until(pp, ({ id, t }) => canvas?.scene?.id === id && canvas.tokens?.get(t) ? true : null, { id: scene.id, t: scene.ws[0].id }, { timeout: 20000 })
    if (!viewing) throw new Error("the player's tab never showed the probe's scene")
    await pp.evaluate((t) => canvas.tokens.get(t)?.setTarget(true, { releaseOthers: true }), scene.ws[0].id)
  }
  const names = await page.evaluate(({ b, w }) => ({
    title: game.i18n.localize('PUMPKINCOACH.Attack.Title'),
    friend: game.actors.get(b).name,
    w1: game.i18n.format('PUMPKINCOACH.Damage.Copy', { name: game.actors.get(w).prototypeToken.name, n: 1 }),
    w2: game.i18n.format('PUMPKINCOACH.Damage.Copy', { name: game.actors.get(w).prototypeToken.name, n: 2 }),
    nobody: game.i18n.localize('PUMPKINCOACH.Attack.NoTarget'),
    // The card's title by the weapon's kind (roll-cards.mjs attackTitle): a new Improvised one names nothing more.
    improvised: game.i18n.localize('PUMPKINCOACH.Sheet.Roll.AttackTitleImprovised'),
    unarmed: game.i18n.localize('PUMPKINCOACH.Sheet.Roll.AttackTitleUnarmed')
  }), { b, w: made.w })

  await pp.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), a)
  const sheet = pp.locator('.pc-sheet').first()
  await sheet.waitFor({ state: 'visible', timeout: scaled(15000) })
  const dialog = pp.locator('.application.pc-attack-dialog').first()
  // The window as drawn: its title, folds, their heads, the choices and the footer's default and marks.
  const windowState = () => pp.evaluate(() => {
    const root = document.querySelector('.application.pc-attack-dialog')
    if (!root) return null
    const folds = [...root.querySelectorAll('.pc-attack-fold')]
    const buttons = [...root.querySelectorAll('footer button[data-action]')]
    const submit = buttons.find(b => b.type === 'submit')
    const improvised = root.querySelector('input[name="weapon"][value="improvised"]')?.closest('label')
    return {
      title: root.querySelector('.window-title')?.textContent.trim() ?? null,
      folds: folds.map(f => f.dataset.fold),
      open: folds.map(f => f.open),
      heads: Object.fromEntries(folds.map(f => [f.dataset.fold, f.querySelector('.pc-attack-fold-head')?.textContent.trim() ?? ''])),
      weapons: [...root.querySelectorAll('input[name="weapon"]')].map(r => r.value),
      weapon: root.querySelector('input[name="weapon"]:checked')?.value ?? null,
      virtue: root.querySelector('input[name="virtue"]:checked')?.value ?? null,
      // Improvised's dice field, in its own row.
      formula: improvised?.querySelector('input[name="formula"]')?.value ?? null,
      whatWith: Boolean(root.querySelector('input[name="what"]')),
      submit: submit?.dataset.action ?? null,
      glow: Boolean(submit?.classList.contains('pc-ailing-default')),
      // The accent's fill marks the default only (attack.mjs modeButtons pc-d20-default).
      marked: buttons.filter(b => b.classList.contains('pc-d20-default')).map(b => b.dataset.action),
      fill: submit ? getComputedStyle(submit).backgroundColor : null,
      plainFill: buttons.find(b => b !== submit) ? getComputedStyle(buttons.find(b => b !== submit)).backgroundColor : null
    }
  })
  // Her Foundry targets, set on her page (the window reads them as a button is pressed).
  const targetOn = (ids) => pp.evaluate((ids) => {
    canvas.tokens.setTargets(ids, { mode: 'replace' })
    return [...game.user.targets].map(t => t.id)
  }, ids)
  const pick = (selector) => pp.evaluate((selector) => {
    const el = document.querySelector(`.application.pc-attack-dialog ${selector}`)
    if (!el) return false
    el.checked = true
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }, selector)
  const newestAttack = (pg, mark) => until(pg, (mark) => game.messages.contents.findLast(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'attack')?.id ?? null, mark, { timeout: 10000 })
  const attackOf = (pg, id) => pg.evaluate((id) => {
    const m = game.messages.get(id)
    const data = m?.getFlag('pumpkin-coach', 'card')?.data ?? {}
    const el = document.querySelector(`.chat-log [data-message-id="${id}"] .pc-chat-attack`)
    return {
      data,
      rolls: m?.rolls.map(r => ({ formula: r.formula, total: r.total })) ?? [],
      title: el?.querySelector('.pc-chat-title')?.textContent.trim() ?? null,
      against: el?.querySelector('.pc-chat-against')?.textContent.trim() ?? null
    }
  }, id)
  const roll = async (values, mode = 'normal') => {
    const mark = await markMessages(pp)
    const id = await withDice(pp, values, async () => {
      await dialog.locator(`footer button[data-action="${mode}"]`).click()
      return newestAttack(pp, mark)
    })
    await dialog.waitFor({ state: 'detached', timeout: scaled(5000) }).catch(() => {})
    return id
  }

  // The rail's burst.
  const rail = await pp.evaluate(() => {
    const button = document.querySelector('.pc-sheet nav.pc-dice-rail button[data-action="attack"]')
    const dice = [...document.querySelectorAll('.pc-sheet nav.pc-dice-rail button')]
    return button ? { last: dice.at(-1) === button, icon: button.querySelector('i')?.className ?? '' } : null
  })
  await sheet.locator('nav.pc-dice-rail button[data-action="attack"]').click()
  await dialog.waitFor({ state: 'visible', timeout: scaled(10000) })
  const opened = await windowState()
  p.check(Boolean(rail) && rail.last && rail.icon.includes('fa-burst') && Boolean(opened) && opened.title === names.title && opened.open.every(o => !o) &&
    opened.folds.join() === 'weapon,virtue' &&
    Object.values(opened.heads).every(Boolean) && opened.weapons.includes(made.pin) && !opened.weapons.includes(made.tonic) &&
    opened.weapons.slice(-2).join() === 'improvised,unarmed' && opened.formula === '1d4' && !opened.whatWith,
  'the red burst, last on the dice rail, opens the window titled Attack on two closed folds, Weapon and Virtue, each head saying its pick, and no Target fold; her weapons with dice are listed, a thing of uses left out, then Improvised, its dice (1d4) typed in its own row with no What with, and Unarmed', { rail, opened, want: names.title })

  await pick(`input[name="weapon"][value="${made.pin}"]`)
  const ready = await windowState()
  p.check(ready?.weapon === made.pin && ready.virtue === 'resolve' && ready.submit === 'normal' && ready.marked.join() === 'normal' && !ready.glow && ready.fill !== ready.plainFill,
    'the rolling pin picked sets RESOLVE; Enter rolls plain, and the plain roll, the default, alone is filled with the accent', ready)
  // Aimed at her Foundry targets: her own token, her friend's and three of the four, the hidden and secret
  // ones too, are targeted on her page; the card names only the friend and the token she may be told about.
  const aimed = drawn ? await targetOn([scene.own.id, scene.friend.id, ...scene.ws.filter((_, i) => i !== 1).map(t => t.id)]) : []
  const hpBefore = drawn ? { w1: await hpOf(page, scene.ws[0].uuid), w2: await hpOf(page, scene.ws[1].uuid), b: await hpOf(page, b) } : null
  const hitId = await roll(0.27)
  const hit = hitId ? await until(pp, ({ id }) => document.querySelector(`.chat-log [data-message-id="${id}"] .pc-chat-attack`) ? true : null, { id: hitId }, { timeout: 8000 }).then(() => attackOf(pp, hitId)) : null
  const named = hit?.data?.targets?.map(t => t.value).sort() ?? []
  p.check(Boolean(hit) && hit.data.success === true && hit.rolls.length === 2 && hit.rolls[1].total === 5 && hit.data.damage === 5 &&
    (!drawn || (named.join() === [b, scene.ws[0].uuid].sort().join() && hit.against?.includes(names.friend) && hit.against.includes(names.w1))),
  'a forced hit (a d20 15 against RESOLVE 16) rolls the damage once, a 5, on one card naming her Foundry targets, her friend and the first token, not a hidden or secret one', { hit, named, aimed })

  // The GM's Apply: no picker, both hit, each less their own Armor.
  await sidebarTab(page, 'chat')
  const applyButton = page.locator(`.chat-log [data-message-id="${hitId}"] .pc-damage-apply`).first()
  const shown = hitId ? await applyButton.waitFor({ state: 'visible', timeout: scaled(10000) }).then(() => true, () => false) : false
  if (drawn && shown) {
    const tip = await applyButton.getAttribute('data-tooltip-text')
    // The tip names the amount the Apply deals (Foundry review #10), the two names in either order.
    const tips = await page.evaluate(({ f, w }) => {
      const list = game.i18n.getListFormatter({ type: 'conjunction' })
      return [list.format([f, w]), list.format([w, f])].map(names => game.i18n.format('PUMPKINCOACH.Damage.ApplyToTip', { names, amount: 5 }))
    }, { f: names.friend, w: names.w1 })
    const mark = await markMessages(page)
    await applyButton.click()
    const landed = await until(page, (mark) => {
      const cards = game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken')
      return cards.length >= 2 ? cards.map(m => m.getFlag('pumpkin-coach', 'card').data).map(d => ({ name: d.name, raw: d.raw, armor: d.armor, taken: d.taken })) : null
    }, mark, { timeout: 10000 })
    const picker = await page.evaluate(() => Boolean(document.querySelector('.application.pc-damage-dialog')))
    const after = { w1: await hpOf(page, scene.ws[0].uuid), w2: await hpOf(page, scene.ws[1].uuid), b: await hpOf(page, b) }
    const stamped = await page.evaluate((id) => game.messages.get(id)?.getFlag('pumpkin-coach', 'damageApplied')?.applied?.length ?? 0, hitId)
    p.check(Boolean(landed) && !picker && after.w1 === hpBefore.w1 - 4 && after.b === hpBefore.b - 3 && after.w2 === hpBefore.w2 && stamped === 2 &&
      tips.includes(tip),
    "the GM's Apply, its tip naming both and the 5 it deals, asks nothing and hits both, each less their own Armor (4 and 3), the second token untouched, and the card is stamped", { tip, tips, landed, picker, hpBefore, after, stamped })
  } else {
    p.check(shown, "a hit's card shows the GM's Apply", { hitId, shown })
  }

  // The same hit as a card whose targets carry other names than who their values are (a card's names are
  // its author's word): the GM's Apply tip names each by the value it hits, as the world names it (damage.mjs
  // bindDamageCard, damage-targets.mjs worldTargetName; Foundry review #9). The card is removed after.
  if (hitId) {
    const values = drawn ? [b, scene.ws[0].uuid] : [b]
    const misnamed = await page.evaluate(async ({ id, values, tag }) => {
      const src = game.messages.get(id).toObject()
      const flags = foundry.utils.deepClone(src.flags)
      delete flags['pumpkin-coach'].damageApplied
      const wrong = values.map((value, i) => ({ value, name: `${tag} Wrong Spoon ${i + 1}` }))
      flags['pumpkin-coach'].card.data.targets = wrong
      // An attack card is drawn in its message's flavor (rolls.mjs weaponAttack): without it the copy has no
      // card for its Apply to sit on.
      const m = await foundry.documents.ChatMessage.create({ speaker: src.speaker, flavor: src.flavor, content: src.content, rolls: [...src.rolls], flags })
      return { id: m.id, wrong: wrong.map(t => t.name) }
    }, { id: hitId, values, tag: PROBE_TAG })
    const misTip = await until(page, (id) => document.querySelector(`.chat-log [data-message-id="${id}"] .pc-damage-apply`)?.dataset.tooltipText ?? null, misnamed.id, { timeout: 8000 })
    await page.evaluate((id) => game.messages.get(id)?.delete(), misnamed.id)
    p.check(typeof misTip === 'string' && misTip.includes(names.friend) && (!drawn || misTip.includes(names.w1)) && !misnamed.wrong.some(n => misTip.includes(n)),
      "the GM's Apply tip names each target as the world names it, not by the name the card carries", { tip: misTip, wrong: misnamed.wrong, want: drawn ? [names.friend, names.w1] : [names.friend] })
  }

  // A player's card made to look like an attack (Foundry review #10): its frame alone as content, so core
  // draws no dice, its card saying a hit for 3 (1d4) over a second roll of 60, naming her friend. The GM's
  // page draws it from its roll: a hit for 60, the roll's own dice, and the Apply's tip says 60. A damage card
  // that names a target is no attack: its Apply asks, and its tip says the 7 it deals. Not applied; removed.
  const forged = await pp.evaluate(async ({ a, b, tag }) => {
    const Message = foundry.documents.ChatMessage
    const speaker = Message.getSpeaker({ actor: game.actors.get(a) })
    const roll = async f => (await new foundry.dice.Roll(f).evaluate()).toJSON()
    const attack = await Message.create({
      speaker,
      content: '<div class="pc-chat pc-chat-attack"></div>',
      rolls: [await roll('15'), await roll('60')],
      flags: { 'pumpkin-coach': { card: { name: 'attack', data: { weapon: `${tag} spoon`, virtue: 'resolve', value: 16, success: true, critical: false, damage: 3, damageFormula: '1d4', mode: 'normal', targets: [{ value: b, name: '' }] } }, roll: { kind: 'attack', success: true, critical: false, fumble: false, damage: 3 } } }
    })
    const damage = await Message.create({
      speaker: { alias: `${tag} forger` },
      flavor: '<div class="pc-chat pc-chat-damage"></div>',
      rolls: [await roll('7')],
      flags: { 'pumpkin-coach': { card: { name: 'damage', data: { source: `${tag} spoon`, targets: [{ value: b, name: '' }] } }, roll: { kind: 'damage' } } }
    })
    return { attack: attack?.id ?? null, damage: damage?.id ?? null }
  }, { a, b, tag: PROBE_TAG })
  for (const id of [forged.attack, forged.damage]) if (id) p.cleanup(() => page.evaluate((id) => game.messages.get(id)?.delete(), id))
  const forgedSeen = forged.attack && forged.damage
    ? await until(page, ({ attack, damage }) => {
      const at = id => document.querySelector(`.chat-log [data-message-id="${id}"]`)
      const line = at(attack)?.querySelector('.pc-chat-attack .pc-chat-damage')?.textContent.trim()
      const attackTip = at(attack)?.querySelector('.pc-damage-apply')?.dataset.tooltipText
      const damageTip = at(damage)?.querySelector('.pc-damage-apply')?.dataset.tooltipText
      return line && attackTip && damageTip ? { line, attackTip, damageTip } : null
    }, forged, { timeout: 8000 })
    : null
  const forgedWant = await page.evaluate(({ b }) => ({
    line: game.i18n.format('PUMPKINCOACH.Sheet.Roll.Damage', { total: 60, formula: '60' }),
    attackTip: game.i18n.format('PUMPKINCOACH.Damage.ApplyToTip', { names: game.i18n.getListFormatter({ type: 'conjunction' }).format([game.actors.get(b).name]), amount: 60 }),
    damageTip: game.i18n.format('PUMPKINCOACH.Damage.ApplyTip', { amount: 7 })
  }), { b })
  await page.evaluate((ids) => foundry.documents.ChatMessage.deleteDocuments(ids.filter(id => id && game.messages.has(id))), [forged.attack, forged.damage])
  p.check(Boolean(forgedSeen) && forgedSeen.line === forgedWant.line && forgedSeen.attackTip === forgedWant.attackTip && forgedSeen.damageTip === forgedWant.damageTip,
    "a card claiming a hit for 3 over a roll of 60 is drawn as 60, its Apply's tip saying 60; a damage card naming a target still asks, its tip saying the 7 it deals", { seen: forgedSeen, want: forgedWant })

  // The Purse's d20 opens the window on its weapon; Improvised rolls the die typed.
  await sheet.locator('nav [data-tab="purse"]').first().click()
  await sheet.locator(`.pc-item[data-item-id="${made.pin}"] .pc-attack`).first().click()
  await dialog.waitFor({ state: 'visible', timeout: scaled(10000) })
  const fromPurse = await windowState()
  // Typed into Improvised's dice, with the rolling pin still picked: the typing picks Improvised.
  await pp.evaluate(() => {
    const input = document.querySelector('.application.pc-attack-dialog input[name="formula"]')
    input.focus()
    input.value = '1d8'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const typed = await windowState()
  // No Foundry target: the card names no one.
  const unaimed = drawn ? await targetOn([]) : []
  const impId = await roll(0.27)
  const imp = impId ? await attackOf(pp, impId) : null
  p.check(fromPurse?.weapon === made.pin && typed?.weapon === 'improvised' && Boolean(imp) && imp.data.weaponKind === 'improvised' && !imp.data.weapon && imp.data.damageFormula === '1d8' &&
    imp.rolls[1]?.total === 6 && imp.title === names.improvised && typed.heads.weapon?.includes('1d8') && !imp.data.targets && unaimed.length === 0,
  "the Purse's d20 opens the window on its weapon; typing Improvised's dice picks it, and it rolls them (a 6 on a d8), the card saying just an improvised attack, and with no Foundry target it names no one", { fromPurse: fromPurse?.weapon, typed, imp, want: names.improvised })
  // Her one target again, for the Gift Dice and the cast below.
  if (drawn) await targetOn([scene.ws[0].id])

  // The rail opens on the weapon last used; Unarmed on a natural 1 does 2.
  await sheet.locator('nav.pc-dice-rail button[data-action="attack"]').click()
  await dialog.waitFor({ state: 'visible', timeout: scaled(10000) })
  const reopened = await windowState()
  await pick('input[name="weapon"][value="unarmed"]')
  const unId = await roll(0.999)
  const un = unId ? await attackOf(pp, unId) : null
  p.check(reopened?.weapon === 'improvised' && Boolean(un) && un.data.weaponKind === 'unarmed' && un.data.critical === true && un.rolls[1]?.total === 2 && un.title === names.unarmed,
    'the rail opens on the weapon last used; Unarmed on a natural 1 is a critical hit for 2, the card titled an attack with bare hands', { reopened: reopened?.weapon, un, want: names.unarmed })

  // An Ailment on the Virtue picked makes disadvantage the default, glowing; the default follows the Virtue.
  await page.evaluate((a) => game.actors.get(a).update({ 'system.ailments.weary': true }, { pcSilent: true }), a)
  await until(pp, (a) => game.actors.get(a).system.ailments.weary || null, a, { timeout: 5000 })
  await sheet.locator('nav.pc-dice-rail button[data-action="attack"]').click()
  await dialog.waitFor({ state: 'visible', timeout: scaled(10000) })
  const ailing = await windowState()
  await pick('input[name="virtue"][value="grace"]')
  const graceNow = await windowState()
  await dialog.locator('header [data-action="close"]').first().click()
  await dialog.waitFor({ state: 'detached', timeout: scaled(5000) }).catch(() => {})
  await page.evaluate((a) => game.actors.get(a).update({ 'system.ailments.weary': false }, { pcSilent: true }), a)
  p.check(ailing?.virtue === 'resolve' && ailing.submit === 'disadvantage' && ailing.glow && ailing.marked.length === 0 && graceNow?.submit === 'normal' && !graceNow.glow && graceNow.marked.join() === 'normal',
    "Weary makes disadvantage the default on RESOLVE, glowing, and the plain roll loses the accent's fill; GRACE picked, plain is the default again, filled", { ailing, graceNow })

  // A friend's Heart Die on a miss (the user's ask, 2026-12-10): an 18 against her RESOLVE 16 misses; the
  // GM helps with B (a 3), which makes it a hit, and the card's writer (her player's client) rolls the
  // rolling pin's d6 for it (a 5): the card posted again reads Hit with that damage, and the GM's Apply shows.
  await sheet.locator('nav.pc-dice-rail button[data-action="attack"]').click()
  await dialog.waitFor({ state: 'visible', timeout: scaled(10000) })
  await pick(`input[name="weapon"][value="${made.pin}"]`)
  await pick('input[name="virtue"][value="resolve"]')
  const missId = await roll(0.12)
  const missOn = (pg, id) => until(pg, (id) => {
    const el = document.querySelector(`.chat-log [data-message-id="${id}"] .pc-chat-attack`)
    return el ? { miss: Boolean(el.querySelector('.pc-chat-result.pc-failure')), button: Boolean(el.querySelector('[data-pc-heart-help]')), words: el.querySelector('[data-pc-heart-help]')?.textContent.trim() ?? '' } : null
  }, id, { timeout: 10000 }).catch(() => null)
  const missGM = missId ? await missOn(page, missId) : null
  const missOwn = missId ? await missOn(pp, missId) : null
  p.check(missGM?.miss && missGM.button && missGM.words === 'Use Heart Die to help!' && missOwn?.miss && !missOwn.button,
    'a miss (an 18 against RESOLVE 16) offers the GM Use Heart Die to help!, and offers her own player none', { missGM, missOwn })
  const helpedId = missGM?.button
    ? await withDice(pp, 0.27, () => withDice(page, 0.27, async () => {
      const mark = await markMessages(page)
      await page.locator(`.chat-log [data-message-id="${missId}"] [data-pc-heart-help]`).first().click()
      const ask = page.locator('.application.pc-heart-help-dialog').first()
      await ask.waitFor({ state: 'visible', timeout: scaled(8000) })
      const select = ask.locator('select[name="helper"]')
      if (await select.count()) await select.selectOption(b)
      await ask.locator('button[data-action="roll"]').click()
      return until(page, ({ missId, mark }) => {
        if (game.messages.get(missId)) return null
        const m = game.messages.contents.findLast(x => !mark.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'attack')
        return m && document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-attack`) ? m.id : null
      }, { missId, mark }, { timeout: 15000 }).catch(() => null)
    }))
    : null
  const helpedHit = helpedId
    ? await until(page, (id) => {
      const m = game.messages.get(id)
      const el = document.querySelector(`.chat-log [data-message-id="${id}"]`)
      if (!m || !el?.querySelector('.pc-damage-apply')) return null
      return {
        hit: Boolean(el.querySelector('.pc-chat-attack .pc-chat-result.pc-success')),
        lines: el.querySelectorAll('.pc-heart-help-line').length,
        damageLine: Boolean(el.querySelector('.pc-chat-damage')),
        rolls: m.rolls.map(r => r.total),
        success: m.getFlag('pumpkin-coach', 'roll')?.success ?? null,
        damage: m.getFlag('pumpkin-coach', 'card')?.data?.damage ?? null,
        button: Boolean(el.querySelector('[data-pc-heart-help]'))
      }
    }, helpedId, { timeout: 10000 }).catch(() => null)
    : null
  p.check(helpedHit?.hit && helpedHit.lines === 1 && helpedHit.damageLine && helpedHit.rolls.length === 2 && helpedHit.rolls[1] === 5 && helpedHit.damage === 5 && helpedHit.success === true && !helpedHit.button,
    "B's Heart Die (a 3) makes the miss a hit: the card posted again reads Hit with the rolling pin's 5 as its second roll, shows the GM's Apply, and takes no more help", { helpedId, helpedHit })

  // A Gift ability's and a spell's card whose words mention damage get the GM's Apply (area-damage.mjs).
  await forceSetting(p, page, 'track-dice', false)
  const rollsJs = systemScript('sheet/rolls.mjs')
  const magicJs = systemScript('sheet/magic.mjs')
  const newestCard = (pg, name, mark) => until(pg, ({ name, mark }) => game.messages.contents.findLast(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === name)?.id ?? null, { name, mark }, { timeout: 10000 })
  const areaOn = (id) => page.evaluate((id) => {
    const el = document.querySelector(`.chat-log [data-message-id="${id}"] .pc-chat`)
    const data = game.messages.get(id)?.getFlag('pumpkin-coach', 'card')?.data
    return el ? { apply: Boolean(el.querySelector('.pc-area-apply')), applied: el.querySelector('.pc-area-applied')?.textContent.trim() ?? null, targets: (data?.targets ?? []).map(t => t.value) } : null
  }, id)
  const areaWhen = async (id, test) => {
    const end = Date.now() + scaled(10000)
    let seen = await areaOn(id)
    while (!(seen && test(seen)) && Date.now() < end) {
      await page.waitForTimeout(150)
      seen = await areaOn(id)
    }
    return seen
  }
  // One die, a forced 5 (no doubles, so no Mishap): an ability whose words mention damage, and one whose words do not.
  const giftRoll = async (name, text) => {
    const mark = await markMessages(pp)
    await withDice(pp, 0.27, () => pp.evaluate(async ({ js, a, name, text }) => { await (await import(js)).rollGiftDice(game.actors.get(a), { count: 1, ability: { name, text } }) }, { js: rollsJs, a, name, text }))
    return newestCard(pp, 'gift-dice', mark)
  }
  const giftId = await giftRoll(`${PROBE_TAG} Kettle Whistle`, 'A jet of steam scalds the room for [SUM] damage.')
  const quietId = await giftRoll(`${PROBE_TAG} Tea Leaves`, 'Read the leaves for [SUM] minutes.')
  const gift = giftId ? await areaWhen(giftId, s => s.apply) : null
  const quiet = quietId ? await areaWhen(quietId, () => true) : null
  p.check(Boolean(gift?.apply) && quiet?.apply === false && (!drawn || gift.targets.join() === scene.ws[0].uuid),
    "a Gift Dice card for an ability whose words mention damage shows the GM's Apply, aimed at her Foundry target; one whose words do not shows none", { gift, quiet })

  // Apply with no test: the one ticked takes the sum, Armor not counting (magic).
  const who = drawn ? scene.ws[0].uuid : b
  const areaDialog = page.locator('.application.pc-area-dialog').first()
  const areaState = () => page.evaluate(() => {
    const root = document.querySelector('.application.pc-area-dialog')
    return root
      ? { ticked: [...root.querySelectorAll('input[name="target"]:checked')].map(x => x.value), amount: root.querySelector('input[name="amount"]')?.value, test: root.querySelector('input[name="test"]')?.checked, half: root.querySelector('input[name="half"]')?.checked, virtue: root.querySelector('select[name="virtue"]')?.value, physical: root.querySelector('input[name="physical"]')?.checked }
      : null
  })
  const setBox = (selector, on) => page.evaluate(({ selector, on }) => {
    const box = document.querySelector(`.application.pc-area-dialog ${selector}`)
    if (!box || box.checked === on) return
    box.checked = on
    box.dispatchEvent(new Event('change', { bubbles: true }))
  }, { selector, on })
  let applied = null
  if (gift?.apply) {
    const before = await hpOf(page, who)
    await page.locator(`.chat-log [data-message-id="${giftId}"] .pc-area-apply`).click()
    await areaDialog.waitFor({ state: 'visible', timeout: scaled(10000) })
    const asked = await areaState()
    await setBox(`input[name="target"][value="${who}"]`, true)
    await setBox('input[name="test"]', false)
    await areaDialog.locator('footer button[data-action="ok"]').click()
    const stamped = await areaWhen(giftId, s => s.applied)
    applied = { asked, before, after: await hpOf(page, who), stamped }
  }
  p.check(Boolean(applied) && applied.asked.amount === '5' && applied.asked.test && applied.asked.half && applied.asked.virtue === 'grace' && applied.asked.physical === false &&
    (!drawn || applied.asked.ticked.includes(who)) && applied.after === applied.before - 5 && Boolean(applied.stamped?.applied) && !applied.stamped.apply,
  'its Apply opens on the sum, a test asked for with half on a pass, GRACE, Armor not counting, the target ticked; with no test the one ticked takes all 5, and the card is stamped', applied)

  // A spell: the cast dialog keeps the Target fold (the one window that does), listing the tokens she may be
  // told about; Apply with the test posts a defend card holding the sum.
  const spell = await page.evaluate(async ({ a, tag }) => (await game.actors.get(a).createEmbeddedDocuments('Item', [{ name: `${tag} Saucepan Storm`, type: 'spell', system: { save: 'WITS', range: 'Nearby', description: '<p>Pans rain down on everyone near for [SUM] damage.</p>' } }], { pcSilent: true }))[0].id, { a, tag: PROBE_TAG })
  let mark = await markMessages(pp)
  await pp.evaluate(async ({ js, a, spell }) => { (await import(js)).castFrom(game.actors.get(a), game.actors.get(a).items.get(spell)) }, { js: magicJs, a, spell })
  const castDialog = pp.locator('.application.pc-picker-dialog').filter({ has: pp.locator('button[data-action="cast"]') }).first()
  await castDialog.waitFor({ state: 'visible', timeout: scaled(10000) })
  const castFold = await pp.evaluate(() => {
    const fold = document.querySelector('.application.pc-picker-dialog .pc-attack-fold[data-fold="target"]')
    return fold
      ? {
          open: fold.open,
          ticked: [...fold.querySelectorAll('input[name="target"]:checked')].map(x => x.value),
          rows: [...fold.querySelectorAll('input[name="target"]')].map(x => ({ value: x.value, name: x.closest('label')?.textContent.trim() })),
          head: fold.querySelector('.pc-attack-fold-head')?.textContent.trim() ?? '',
          noScene: Boolean(fold.querySelector('.pc-hint'))
        }
      : null
  })
  const listed = castFold?.rows.map(r => r.value).sort() ?? []
  const spellId = await withDice(pp, 0.27, async () => {
    await castDialog.locator('footer button[data-action="cast"]').click()
    return newestCard(pp, 'spell', mark)
  })
  const cast = spellId ? await areaWhen(spellId, s => s.apply) : null
  p.check(Boolean(castFold) && !castFold.open && Boolean(cast?.apply) &&
    (drawn
      ? castFold.ticked.join() === scene.ws[0].uuid && cast.targets.join() === scene.ws[0].uuid && castFold.head === names.w1 &&
        listed.join() === [b, scene.ws[0].uuid, scene.ws[1].uuid].sort().join() && castFold.rows.find(r => r.value === scene.ws[0].uuid)?.name === names.w1 &&
        castFold.rows.find(r => r.value === b)?.name === names.friend
      : castFold.noScene && castFold.head === names.nobody),
  drawn
    ? "the cast dialog keeps the Target fold, closed: it lists her friend and the tokens she may see, numbered as the GM's list numbers them, not her own nor a hidden or secret one, her Foundry target ticked and heading it; the spell's card, whose words mention damage, shows the GM's Apply aimed at it"
    : "the cast dialog keeps the Target fold, closed, saying no scene is drawn and naming no one; the spell's card, whose words mention damage, shows the GM's Apply", { castFold, cast })

  let asked = null
  if (cast?.apply) {
    await page.locator(`.chat-log [data-message-id="${spellId}"] .pc-area-apply`).click()
    await areaDialog.waitFor({ state: 'visible', timeout: scaled(10000) })
    const state = await areaState()
    await setBox(`input[name="target"][value="${b}"]`, true)
    mark = await markMessages(page)
    await areaDialog.locator('footer button[data-action="ok"]').click()
    const defendId = await newestCard(page, 'defend', mark)
    const data = defendId ? await page.evaluate((id) => game.messages.get(id)?.getFlag('pumpkin-coach', 'card')?.data, defendId) : null
    asked = { state, defendId, data, stamped: await areaWhen(spellId, s => s.applied) }
  }
  p.check(Boolean(asked?.data) && asked.state.virtue === 'wits' && asked.data.fixed === true && asked.data.rolled === 5 && asked.data.virtue === 'wits' && asked.data.onSuccess === 'half' &&
    asked.data.physical === false && asked.data.targets.some(t => t.id === b && t.princess) && Boolean(asked.stamped?.applied) && !asked.stamped.apply,
  "with the test, Apply posts a defend card holding the sum already rolled, half on a pass, a Princess testing the spell's WITS, Armor not counting; the spell's card says it went to a test", asked)

  if (drawn && asked?.defendId) {
    // The token's SAVE (a forced 15 against 16) passes: Apply deals half of 5, rolling no dice.
    const before = await hpOf(page, scene.ws[0].uuid)
    await withDice(page, 0.27, async () => {
      await page.locator(`.chat-log [data-message-id="${asked.defendId}"] .pc-defend-saves`).click()
      await until(page, ({ id, t }) => { const d = game.messages.get(id)?.getFlag('pumpkin-coach', 'card')?.data; return d?.results?.[d.targets.findIndex(x => x.id === t)] || null }, { id: asked.defendId, t: scene.ws[0].uuid }, { timeout: 10000 })
    })
    mark = await markMessages(page)
    await page.locator(`.chat-log [data-message-id="${asked.defendId}"] .pc-defend-apply`).click()
    const row = await until(page, ({ id, t }) => { const d = game.messages.get(id)?.getFlag('pumpkin-coach', 'card')?.data; return d?.hits?.[d.targets.findIndex(x => x.id === t)] || null }, { id: asked.defendId, t: scene.ws[0].uuid }, { timeout: 10000 })
    const dice = await page.evaluate((mark) => game.messages.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage').length, mark)
    const after = await hpOf(page, scene.ws[0].uuid)
    p.check(Boolean(row) && row.half && row.dealt === 2 && after === before - 2 && dice === 0,
      "the token's SAVE passes and the defend card's Apply deals half the sum, 2, rolling no dice", { row, before, after, dice })
  }

  // With Damage and Wounds off, a hit's card has no Apply.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', false))
  await until(pp, () => game.settings.get('pumpkin-coach', 'damage') === false || null, null, { timeout: 5000 })
  await sheet.locator('nav.pc-dice-rail button[data-action="attack"]').click()
  await dialog.waitFor({ state: 'visible', timeout: scaled(10000) })
  const off = await windowState()
  await pick(`input[name="weapon"][value="${made.pin}"]`)
  const offId = await roll(0.27)
  const offApply = offId
    ? await until(page, (id) => document.querySelector(`.chat-log [data-message-id="${id}"] .pc-chat`) ? { apply: Boolean(document.querySelector(`.chat-log [data-message-id="${id}"] .pc-damage-apply`)) } : null, offId, { timeout: 8000 })
    : null
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', true))
  p.check(Boolean(off) && off.folds.join() === 'weapon,virtue' && Boolean(offApply) && offApply.apply === false,
    'with Damage and Wounds off the window is the same, and a hit has no Apply', { folds: off?.folds, offApply })
} catch (err) {
  await p.threw(err)
}
await p.finish()
