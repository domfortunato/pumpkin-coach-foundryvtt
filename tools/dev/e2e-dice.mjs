#!/usr/bin/env node
/* global CONFIG, game, document, Event, foundry */
// dev:dice: a rolled Princess's Heart and Gift Dice, what spends them and what gives them back, apart from
// dev:sheet so that a throw there hides none of these checks (docs/design.md, Layout). With the GM's
// Self-Care award on, a count of 3 draws three Self-Care dice in their own group at the end of her pool, the
// roll offers her unspent dice and spends a Self-Care die first; off, the count is locked for a player, never
// for the GM. With spent dice kept track of, a Gift Dice roll ticks a box for each die showing 4 to 6 and a
// Heart Dice roll one for each die; Picnic heals by its roll and Rest fills her Heart Points and gives the dice
// back, each eating a meal; all ten Heart Dice in the head, the Virtues page still fits, and a Rest gives back
// only the Level dice; with the setting off nothing is ticked. The extra Heart Die is hers only when granted
// (or locked on by her Gift), the roll offers no more dice than she has left, and with none left it asks
// nothing. A Gift's own Armor counts while she carries none. Damage and Wounds: Armor off a hit, one Wounded
// card at 0, a Trauma, healing up to her maximum, the dashboard's damage applied once; with Damage and Wounds
// off the dashboard's damage does nothing. A Mishap's follow-up button does it once and posts its own card.
// With the GM's Self-Care award off, her player's sheet holds her spent Bonus and Self-Care dice (disabled,
// greyed, tipped; a click or a crafted untick changes nothing), lets them go when the award comes on and holds
// them again when it goes off, and the GM's view holds none. Heart Dice help, with a second client: a failed
// test's card offers Add Heart Die, and the GM's help or a player's posts the card again with the roll
// lowered; a success or a natural 20 takes none, and a player is offered none for their own Princess. Settings
// it changes are put back as they were found. Counts and the system's own markup only.
import { PROBE_TAG, deleteWithCards, forceSetting, markMessages, probe, probeUser, rolledPrincess, scaled, sweep, systemScript, until, withDice } from './lib.mjs'

const p = probe('dev:dice', { watchdogMs: 300000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))
  const viewer = await probeUser(p, page, 'player')
  const id = await rolledPrincess(p, page, 'dice')
  if (!id) throw new Error('the generator made no Princess to open')

  await page.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), id)
  const sheet = page.locator('.pc-sheet').first()
  await sheet.waitFor({ state: 'visible', timeout: scaled(15000) })

  // The GM's Self-Care award (the maintainer's ruling, 2026-12-04): while it is on, the count box sets
  // her Self-Care Heart Dice, drawn after her Level dice in a group of their own, spent first, and the
  // roll offers them with the rest of her pool. Off, the count is locked for a player, never for a GM.
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  await forceSetting(p, page, 'self-care-award', true)
  const careInput = await until(page, () => Boolean(document.querySelector('.pc-sheet input[name="system.selfCare"]:not([readonly])')), null, { timeout: 8000 })
  await page.evaluate(() => {
    const input = document.querySelector('.pc-sheet input[name="system.selfCare"]')
    input.value = '3'
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const care = await until(page, async ({ id, diceTrack }) => {
    const a = game.actors.get(id)
    if (a.system.selfCare !== 3) return null
    const { heartKeys } = await import(diceTrack)
    const keys = heartKeys(a)
    const drawn = document.querySelectorAll('.pc-sheet .pc-heart-die').length
    if (drawn !== keys.length) return null
    return {
      drawn,
      careDrawn: document.querySelectorAll('.pc-sheet .pc-heart-care .pc-heart-die').length,
      lastThree: keys.slice(-3).join(','),
      want: keys.filter(k => !a.system.heartDice?.[k]).length,
      levelLabel: Boolean(document.querySelector('.pc-sheet .pc-heart-level .pc-heart-glabel'))
    }
  }, { id, diceTrack: systemScript('sheet/dice-track.mjs') }, { timeout: 8000 })
  p.check(careInput && Boolean(care) && care.careDrawn === 3 && care.lastThree === 'care1,care2,care3' && care.levelLabel,
    'with the Self-Care award on, a count of 3 draws three Self-Care dice in their own group at the end of her pool', care)
  // The dice an earlier roll spent stay spent: only the die this roll spends counts.
  const spentBefore = await page.evaluate((id) => Object.entries(game.actors.get(id).system.heartDice).filter(([, v]) => v).map(([k]) => k), id)
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  await page.locator('.application.pc-dialog .pc-dice-picker').first().waitFor({ state: 'visible', timeout: scaled(10000) })
  const offered = await page.evaluate(() => {
    const picker = document.querySelector('.application.pc-dialog .pc-dice-picker')
    return { dice: picker.querySelectorAll('.pc-pick-die[data-n]').length, picked: Number(picker.querySelector('input:checked')?.value), glyph: Boolean(picker.querySelector('.fa-dice-d4')) }
  })
  await page.locator('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]').first().click()
  p.check(Boolean(care) && offered.dice === care.want && offered.picked === 1 && offered.glyph, 'the Heart Dice roll draws her unspent dice of the whole pool as d4s, one picked at first', { ...offered, want: care?.want })
  await until(page, () => !document.querySelector('.application.pc-dialog .pc-dice-picker'), null, { timeout: 8000 })
  // With spent dice kept track of (on at first), the die rolled is a Self-Care one: they go first.
  const careFirst = await until(page, ({ id, was }) => {
    const h = game.actors.get(id).system.heartDice
    const now = Object.keys(h).filter(k => h[k] && !was.includes(k))
    return now.length === 1 ? { spent: now[0] } : null
  }, { id, was: spentBefore }, { timeout: 8000 })
  p.check(careFirst?.spent === 'care3', 'a Heart Dice roll spends a Self-Care die first, from the end of the row', careFirst)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care-award', false))
  const locked = await until(page, async (rolls) => {
    const { selfCareSettable } = await import(rolls)
    const gmBox = document.querySelector('.pc-sheet input[name="system.selfCare"]')
    return { player: selfCareSettable({ isGM: false }), gm: selfCareSettable(game.user), gmBox: Boolean(gmBox) && !gmBox.readOnly }
  }, systemScript('sheet/rolls.mjs'), { timeout: 8000 })
  p.check(locked && !locked.player && locked.gm && locked.gmBox, 'the award off, the count is locked for a player and never for the GM', locked)

  // Spent dice kept track of (the track-dice setting, on by default): a Gift Dice roll ticks a box for each
  // face of 4 to 6, a Heart Dice roll one for each die; Picnic heals by its roll, ticks those dice and eats a
  // meal; Rest fills her Heart Points, gives every die back and eats a meal; of the Heart Dice a Rest gives
  // back only the Level dice. Every box of her Heart and Gift Dice unticked, read off her own data (as
  // e2e-undo.mjs does), so a box the model gains is given back too.
  const DICE_OFF = await page.evaluate((id) => {
    const s = game.actors.get(id)._source.system
    return Object.fromEntries(['heartDice', 'giftDice'].flatMap(row => Object.keys(s[row]).map(k => [`system.${row}.${k}`, false])))
  }, id)
  // On for these checks (its own default), and put back as it was found however the probe ends.
  await forceSetting(p, page, 'track-dice', true)
  await page.evaluate(async ({ id, off }) => {
    const a = game.actors.get(id)
    // No Self-Care dice here (the count stays after the award goes off): a Rest gives back only Level dice, checked below.
    await a.update({ ...off, 'system.selfCare': 0, 'system.level.value': 2, 'system.hp.max': 9, 'system.hp.value': 4 })
    // Her kit's own food would be eaten first (her list's order): only the probe's food is left to eat.
    const kitFood = a.items.filter(i => /\b(rations?|food|meals?|provisions?|snacks?)\b/i.test(i.name)).map(i => i.id)
    if (kitFood.length) await a.deleteEmbeddedDocuments('Item', kitFood)
    await a.createEmbeddedDocuments('Item', [{ name: 'Jam toast meals', type: 'item', system: { quantity: 1 }, flags: { 'pumpkin-coach': { uses: { value: 3, max: 3 } } } }])
  }, { id, off: DICE_OFF })
  const ticks = (row) => page.evaluate(({ id, row }) => Object.values(game.actors.get(id).system[row] ?? {}).filter(Boolean).length, { id, row })
  const okButton = page.locator('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]').first()

  // A Gift Dice roll: one tick for each face of 4 to 6, and a line on its card.
  await sheet.locator('nav [data-tab="gifts"]').first().click()
  const giftBefore = await markMessages(page)
  await sheet.locator('[data-action="rollGiftDice"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  const gRoll = await until(page, (before) => {
    const m = game.messages.contents.find(x => !before.includes(x.id) && `${x.flavor}${x.content}`.includes('pc-chat-gift-dice'))
    if (!m) return null
    const faces = (m.rolls ?? []).flatMap(r => r.dice.flatMap(d => d.results.map(x => x.result)))
    // A double 3 may sap this very roll (her Gift's Mishap): then its 3s are used up too.
    return { faces, spentLine: `${m.flavor}${m.content}`.includes('pc-chat-spent'), sapped: Boolean(m.getFlag('pumpkin-coach', 'card')?.data?.sapped) }
  }, giftBefore, { timeout: 10000 })
  const gHigh = gRoll ? gRoll.faces.filter(f => f >= (gRoll.sapped ? 3 : 4)).length : -1
  const gTicked = await until(page, ({ id, want }) => Object.values(game.actors.get(id).system.giftDice).filter(Boolean).length === want, { id, want: gHigh }, { timeout: 8000 })
  p.check(Boolean(gRoll?.spentLine) && gTicked, 'a Gift Dice roll ticks a box for each die showing 4 to 6, and its card says so', { gRoll, gHigh, ticked: await ticks('giftDice') })

  // A Heart Dice roll: one tick for each die rolled.
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  const heartBefore = await markMessages(page)
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  const hRolled = await until(page, (before) => {
    const m = game.messages.contents.find(x => !before.includes(x.id) && `${x.flavor}${x.content}`.includes('pc-chat-heart-dice'))
    return m?.rolls?.[0]?.dice?.[0]?.results?.length ?? null
  }, heartBefore, { timeout: 10000 })
  const hTicked = await until(page, ({ id, want }) => Object.values(game.actors.get(id).system.heartDice).filter(Boolean).length === want, { id, want: hRolled }, { timeout: 8000 })
  p.check(hRolled > 0 && hTicked, 'a Heart Dice roll ticks a box for each die rolled', { hRolled, ticked: await ticks('heartDice') })

  // Picnic: one Heart Die spent and rolled, healed by its roll, a meal eaten.
  await page.evaluate(({ id, off }) => game.actors.get(id).update({ ...off, 'system.hp.value': 4 }), { id, off: DICE_OFF })
  const picnicButton = await until(page, () => Boolean(document.querySelector('.pc-sheet .pc-rest-buttons button[data-action="picnic"]')), null, { timeout: 8000 })
  const picnicBefore = await markMessages(page)
  await sheet.locator('.pc-rest-buttons button[data-action="picnic"]').first().click()
  const oneDie = page.locator('.application.pc-dialog .pc-dice-picker .pc-pick-die[data-n="1"]').first()
  await oneDie.waitFor({ state: 'visible', timeout: scaled(10000) })
  // A click on the only lit die clears the Picnic's picker: click it only when another is picked.
  if (!(await page.evaluate(() => document.querySelector('.application.pc-dialog .pc-pick-die[data-n="1"] input')?.checked))) await oneDie.click()
  await okButton.click()
  const picnic = await until(page, ({ id, before }) => {
    const a = game.actors.get(id)
    const m = game.messages.contents.findLast(x => !before.includes(x.id) && `${x.flavor}${x.content}`.includes('pc-chat-picnic'))
    const meal = a.items.find(i => i.name === 'Jam toast meals')?.getFlag('pumpkin-coach', 'uses')?.value
    if (!m || meal !== 2) return null
    return { hp: a.system.hp.value, roll: m.rolls?.[0]?.total ?? null, ticked: Object.values(a.system.heartDice).filter(Boolean).length, meal }
  }, { id, before: picnicBefore }, { timeout: 10000 })
  p.check(Boolean(picnicButton && picnic) && picnic.hp === Math.min(9, 4 + picnic.roll) && picnic.ticked === 1, 'Picnic heals by its roll, ticks the die spent and eats a meal', picnic)

  // Rest: Heart Points full, every die back, another meal eaten.
  await page.evaluate((id) => game.actors.get(id).update({ 'system.giftDice.gift1': true, 'system.heartDice.heart2': true }), id)
  const fullRestBefore = await markMessages(page)
  await sheet.locator('.pc-rest-buttons button[data-action="rest"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  const rest = await until(page, ({ id, before }) => {
    const a = game.actors.get(id)
    const meal = a.items.find(i => i.name === 'Jam toast meals')?.getFlag('pumpkin-coach', 'uses')?.value
    const card = game.messages.contents.some(x => !before.includes(x.id) && `${x.flavor}${x.content}`.includes('pc-chat-rest'))
    if (!card || meal !== 1) return null
    return { hp: a.system.hp.value, spent: [...Object.values(a.system.heartDice), ...Object.values(a.system.giftDice)].filter(Boolean).length, meal }
  }, { id, before: fullRestBefore }, { timeout: 10000 })
  p.check(Boolean(rest) && rest.hp === 9 && rest.spent === 0, 'Rest fills her Heart Points, gives every die back and eats a meal', rest)

  // Her pool at its largest, ten dice (four Level, the Bonus Die, five Self-Care), all spent: a Rest gives
  // back only the four Level dice and its card says the other six stay spent. With all ten in the head, the
  // Virtues page still fits the sheet's opening size whole.
  await page.evaluate(async (id) => {
    await game.actors.get(id).update({
      'system.level.value': 4,
      'system.giftChoice.value': 'kitchmag',
      'system.extraDice.heart': true,
      'system.selfCare': 5,
      ...Object.fromEntries(['heart1', 'heart2', 'heart3', 'heart4', 'bonusHeart', 'care1', 'care2', 'care3', 'care4', 'care5'].map(k => [`system.heartDice.${k}`, true]))
    })
  }, id)
  await until(page, () => document.querySelectorAll('.pc-sheet .pc-heart-die').length === 10, null, { timeout: 8000 })
  // With the count's row in the head, the Virtues page still fits the sheet's opening size whole. Measured
  // with no chip on the line of states: the rolled Princess may carry more than her RESOLVE (her Virtues are
  // dice, her kit a table's), and the Encumbered chip that puts there is a line of its own, a case this check
  // is not about. So the encumbrance setting is off while it measures (no Weary changes: nothing is done when
  // it is turned on again), and the chips she wore are kept in the detail.
  const fitsWhole = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const sheet = a.sheet
    const tab = () => sheet.element?.querySelector('.pc-tab-virtues')
    const chips = () => [...(tab()?.querySelectorAll('.pc-states .pc-cursed-chip') ?? [])].map(c => c.classList.contains('pc-load-chip') ? 'load' : 'cursed')
    const wore = { chips: chips(), load: a.system.load ? { load: a.system.load.load, limit: a.system.load.limit } : null }
    const was = game.settings.get('pumpkin-coach', 'encumbrance')
    try {
      if (was) {
        await game.settings.set('pumpkin-coach', 'encumbrance', false)
        await globalThis.__pcUntil(() => tab() && !chips().includes('load'), 5000)
      }
      sheet.setPosition({ height: sheet.options.position.height })
      await new Promise(resolve => setTimeout(resolve, 300))
      const el = tab()
      return { height: Math.round(sheet.position.height), want: sheet.options.position.height, scroll: el?.scrollHeight ?? -1, client: el?.clientHeight ?? -1, chips: chips(), wore }
    } finally {
      if (was) {
        await game.settings.set('pumpkin-coach', 'encumbrance', true)
        // Its redraw done before the next click: the load chip back if she wore it.
        await globalThis.__pcUntil(() => tab() && chips().includes('load') === wore.chips.includes('load'), 5000)
        await new Promise(resolve => setTimeout(resolve, 300))
      }
    }
  }, id)
  p.check(fitsWhole.client > 0 && (fitsWhole.height < fitsWhole.want || fitsWhole.scroll <= fitsWhole.client + 1), "with all ten Heart Dice in the head, the Virtues page fits the sheet's opening size without scrolling", fitsWhole)
  const restBefore = await markMessages(page)
  await sheet.locator('.pc-rest-buttons button[data-action="rest"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  const levelOnly = await until(page, ({ id, before }) => {
    const h = game.actors.get(id).system.heartDice
    const card = game.messages.contents.find(x => !before.includes(x.id) && `${x.flavor}${x.content}`.includes('pc-chat-rest'))
    if (!card) return null
    return {
      level: ['heart1', 'heart2', 'heart3', 'heart4'].every(k => !h[k]),
      kept: ['bonusHeart', 'care1', 'care2', 'care3', 'care4', 'care5'].every(k => h[k]),
      keptLine: card.getFlag('pumpkin-coach', 'card')?.data?.kept
    }
  }, { id, before: restBefore }, { timeout: 10000 })
  p.check(Boolean(levelOnly) && levelOnly.level && levelOnly.kept && levelOnly.keptLine === 6, 'a Rest gives back only her Level Heart Dice; the Bonus and Self-Care dice stay spent, and the card says so', levelOnly)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.extraDice.heart': false, 'system.selfCare': 0, 'system.level.value': 2 }), id)

  // Off: no ticks and no buttons.
  await page.evaluate(({ id, off }) => Promise.all([game.settings.set('pumpkin-coach', 'track-dice', false), game.actors.get(id).update(off)]), { id, off: DICE_OFF })
  const noButtons = await until(page, () => !document.querySelector('.pc-sheet .pc-rest-buttons'), null, { timeout: 8000 })
  const offBefore = await markMessages(page)
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  await until(page, (before) => game.messages.contents.some(x => !before.includes(x.id) && `${x.flavor}${x.content}`.includes('pc-chat-heart-dice')), offBefore, { timeout: 10000 })
  const offTicks = await ticks('heartDice')
  p.check(noButtons && offTicks === 0, 'with the setting off, a roll ticks nothing and Rest and Picnic are gone', { noButtons, offTicks })
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'track-dice', true))

  // The extra die is hers only when granted: not drawn until the "+" after the row gives it; her Gift's own
  // is locked on. The roll offers no more dice than she has left, and none left rolls nothing.
  const giftWas = await page.evaluate((id) => game.actors.get(id).system.giftChoice?.value ?? '', id)
  p.cleanup(() => page.evaluate(({ id, gift }) => game.actors.get(id)?.update({ 'system.giftChoice.value': gift, 'system.extraDice.heart': false, 'system.extraDice.gift': false }), { id, gift: giftWas }))
  await page.evaluate(({ id, off }) => game.actors.get(id).update({ ...off, 'system.level.value': 2, 'system.giftChoice.value': 'kitchmag', 'system.extraDice.heart': false }), { id, off: DICE_OFF })
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  const extraHidden = await until(page, () => document.querySelectorAll('.pc-sheet .pc-heart-die').length === 2 &&
    Boolean(document.querySelector('.pc-sheet .pc-heart-dice .pc-extra-add')), null, { timeout: 8000 })
  await sheet.locator('.pc-heart-dice button.pc-extra-add').first().click()
  const extraGiven = await until(page, (id) => game.actors.get(id).system.extraDice?.heart === true &&
    document.querySelectorAll('.pc-sheet .pc-heart-die').length === 3 && !document.querySelector('.pc-sheet .pc-heart-dice .pc-extra-add'), id, { timeout: 8000 })
  p.check(extraHidden && extraGiven, 'at level 2 only two Heart Dice are drawn; the "+" after them gives her the extra one', { extraHidden, extraGiven })
  await page.evaluate((id) => game.actors.get(id).update({ 'system.extraDice.heart': false, 'system.giftChoice.value': 'healtouch' }), id)
  const fromGift = await until(page, () => document.querySelectorAll('.pc-sheet .pc-heart-die').length === 3 &&
    Boolean(document.querySelector('.pc-sheet .pc-heart-dice .pc-extra-locked')), null, { timeout: 8000 })
  p.check(fromGift, 'a Gift whose own ability grants the extra Heart Die has it, locked on', fromGift)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.giftChoice.value': 'kitchmag', 'system.heartDice.heart1': true }), id)
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  await page.locator('.application.pc-dialog .pc-dice-picker').first().waitFor({ state: 'visible', timeout: scaled(10000) })
  const cap = String(await page.evaluate(() => document.querySelectorAll('.application.pc-dialog .pc-dice-picker .pc-pick-die[data-n]').length))
  await page.evaluate(async () => {
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) await app.close()
  })
  p.check(cap === '1', 'the Heart Dice roll offers no more dice than she has left', { cap })
  await page.evaluate((id) => game.actors.get(id).update({ 'system.heartDice.heart2': true }), id)
  const noneBefore = await markMessages(page)
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  await page.waitForTimeout(scaled(1500))
  // Only roll cards count: the change log may post its own card for the ticks just made.
  const none = await page.evaluate((before) => ({
    dialog: Boolean(document.querySelector('.application.pc-dialog .pc-dice-picker')),
    posted: game.messages.contents.filter(m => !before.includes(m.id) && `${m.flavor}${m.content}`.includes('pc-chat-heart-dice')).length
  }), noneBefore)
  p.check(!none.dialog && none.posted === 0, 'with no Heart Dice left, the roll asks nothing and rolls nothing', none)

  // A Gift's own Armor while she carries no body armor: 1, and 2 from level 4 (the agile Gift's
  // ability). Everything she carries counts as worn, so her armor is set to Armor 0 and given back.
  const unarmored = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const worn = a.items.filter(i => (Number(i.system.armor) || 0) > 0).map(i => ({ _id: i.id, 'system.armor': i.system.armor }))
    if (worn.length) await a.updateEmbeddedDocuments('Item', worn.map(w => ({ _id: w._id, 'system.armor': 0 })))
    await a.update({ 'system.giftChoice.value': 'spriteag', 'system.level.value': 2, 'system.armor.override': null })
    const low = a.system.armor.value
    await a.update({ 'system.level.value': 4 })
    const high = a.system.armor.value
    await a.update({ 'system.level.value': 2 })
    if (worn.length) await a.updateEmbeddedDocuments('Item', worn)
    return { low, high }
  }, id)
  p.check(unarmored.low === 1 && unarmored.high === 2, "her Gift's Armor counts while she carries no armor: 1, then 2 from level 4", unarmored)
  await page.evaluate(({ id, gift, off }) => game.actors.get(id).update({ ...off, 'system.giftChoice.value': gift }), { id, gift: giftWas, off: DICE_OFF })

  // Damage and Wounds (sheet/damage.mjs): Armor off a hit, a fall to 0 rolls Wounded, a hit of double her
  // maximum marks a Trauma, healing stops at her maximum, the dashboard's roll is applied once, and an
  // Ailment makes disadvantage the default. Her state is put back after. The dashboard's roll card has no
  // speaker (neither her id nor PROBE_TAG): it is deleted by its flag and time when the probe ends.
  await forceSetting(p, page, 'damage', true)
  const damageSince = await page.evaluate(() => Date.now())
  p.cleanup(() => page.evaluate(async (since) => {
    const cards = game.messages.filter(m => m.timestamp >= since && m.getFlag('pumpkin-coach', 'card')?.name === 'damage' && !m.speaker?.actor).map(m => m.id)
    if (cards.length) await foundry.documents.ChatMessage.deleteDocuments(cards)
  }, damageSince))
  const hurt = await page.evaluate(async ({ id, damageJs }) => {
    const { applyDamage, applyHeal, rollDashboardDamage, applyDamageCard, ailmentHint } = await import(damageJs)
    const a = game.actors.get(id)
    const was = { hp: a.system.hp.value, max: a.system.hp.max, ailments: { ...a._source.system.ailments }, trauma: { ...a._source.system.trauma }, override: a._source.system.armor?.override ?? null }
    const cards = name => game.messages.filter(m => m.getFlag('pumpkin-coach', 'card')?.name === name && m.speaker?.actor === id).length
    const clear = { 'system.ailments.weary': false, 'system.ailments.woozy': false, 'system.ailments.befuddled': false, 'system.trauma.box1': false, 'system.trauma.box2': false, 'system.trauma.box3': false }
    await a.update({ ...clear, 'system.hp.max': 6, 'system.hp.value': 6, 'system.armor.override': 1 })
    const armored = await applyDamage(a, { amount: 3 })
    const ignored = await applyDamage(a, { amount: 1, ignoreArmor: true })
    const woundsBefore = cards('wounded')
    const fell = await applyDamage(a, { amount: 4, physical: false })
    const wounds = cards('wounded') - woundsBefore
    const healed = await applyHeal(a, 99)
    const big = await applyDamage(a, { amount: 12, physical: false })
    const traumaMarked = Object.values(a.system.trauma).filter(Boolean).length
    await a.update({ ...clear, 'system.hp.value': 6, 'system.ailments.woozy': true })
    const hint = ailmentHint(a, ['resolve', 'grace', 'wits'])
    const message = await rollDashboardDamage({ source: 'probe', formula: '2', ids: [id], physical: false })
    const applied = message?.getFlag('pumpkin-coach', 'damageApplied')?.applied ?? []
    const again = message ? await applyDamageCard(message, { ids: [id] }) : null
    const hpAfter = a.system.hp.value
    await a.update({ ...clear, 'system.hp.max': was.max, 'system.hp.value': was.hp, 'system.armor.override': was.override, ...Object.fromEntries(Object.entries(was.ailments).map(([k, v]) => [`system.ailments.${k}`, v])), ...Object.fromEntries(Object.entries(was.trauma).map(([k, v]) => [`system.trauma.${k}`, v])) })
    return { armored, ignored, fell, wounds, healed, big, traumaMarked, hint: hint.keys, applied, again: again?.length, hpAfter }
  }, { id, damageJs: systemScript('sheet/damage.mjs') })
  p.check(hurt.armored?.taken === 2 && hurt.armored.hp === 4 && hurt.ignored?.taken === 1 && hurt.ignored.hp === 3, 'Armor comes off a physical hit, and not off one that ignores it', hurt)
  p.check(hurt.fell?.hp === 0 && hurt.fell.wounded && !hurt.fell.trauma && hurt.wounds === 1, 'a fall to 0 Heart Points posts one Wounded card', hurt)
  p.check(hurt.healed?.hp === 6 && hurt.big?.trauma && hurt.traumaMarked >= 1, 'healing stops at her maximum; a hit of double it marks a Trauma', hurt)
  p.check(hurt.applied.length === 1 && hurt.applied[0].taken === 2 && hurt.again === 0 && hurt.hpAfter === 4, "the dashboard's damage is applied to the Princess ticked, once", hurt)
  p.check(hurt.hint.length === 1 && hurt.hint[0] === 'grace', 'an Ailment makes disadvantage the default for its Virtue alone', hurt)
  // Switched off, the dashboard's damage (a dashboard left open, or a caller of the export) rolls nothing.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', false))
  const damageOff = await page.evaluate(async ({ id, damageJs }) => {
    const { rollDashboardDamage } = await import(damageJs)
    const hp = game.actors.get(id).system.hp.value
    const size = game.messages.size
    const message = await rollDashboardDamage({ source: 'probe', formula: '2', ids: [id], physical: false })
    await new Promise(resolve => setTimeout(resolve, 500))
    return { none: message === null, posted: game.messages.size - size, hpKept: game.actors.get(id).system.hp.value === hp }
  }, { id, damageJs: systemScript('sheet/damage.mjs') })
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', true))
  p.check(damageOff.none && damageOff.posted === 0 && damageOff.hpKept, "with Damage and Wounds off, the dashboard's damage rolls and applies nothing", damageOff)

  // A Mishap's follow-up (sheet/mishap-card.mjs): its button on the card does it once, marks it done in a
  // flag of its own (followDone0), posts a card of its own carrying the Undo record, then reads as done.
  // A card from before the flat marks (one followDone object) keeps its follow-up done.
  const followed = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
    const was = a._source.system.ailments.weary
    await a.update({ 'system.ailments.weary': false })
    const Message = foundry.utils.getDocumentClass('ChatMessage')
    const made = []
    try {
      const m = await Message.create({ speaker: Message.getSpeaker({ actor: a }), content: '<div class="pc-chat pc-chat-probe"></div>', flags: { 'pumpkin-coach': { follow: [{ face: 4, name: '', kind: 'ailment', ailment: 'weary' }] } } })
      made.push(m)
      const li = () => document.querySelector(`.chat-log [data-message-id="${m.id}"]`)
      await globalThis.__pcUntil(() => li()?.querySelector('button.pc-mishap-follow'), 4000)
      const button = Boolean(li()?.querySelector('button.pc-mishap-follow'))
      li()?.querySelector('button.pc-mishap-follow')?.click()
      await globalThis.__pcUntil(() => m.getFlag('pumpkin-coach', 'followDone0'), 4000)
      await wait(300)
      const markOf = () => game.messages.contents.find(x => x.id !== m.id && x.speaker?.actor === id && x.getFlag('pumpkin-coach', 'card')?.name === 'mishap-mark')
      await globalThis.__pcUntil(() => document.querySelector(`.chat-log [data-message-id="${markOf()?.id}"] .pc-chat.pc-chat-mishap-mark`), 2000)
      const mark = markOf()
      if (mark) made.push(mark)
      const flag = mark?.getFlag('pumpkin-coach', 'card')
      const out = {
        button,
        ticked: a.system.ailments.weary,
        done: Boolean(m.getFlag('pumpkin-coach', 'followDone0')),
        gone: !li()?.querySelector('button.pc-mishap-follow'),
        line: Boolean(li()?.querySelector('p.pc-mishap-follow')),
        card: flag?.data?.ailment === 'weary' && flag.data.had === false,
        drawn: Boolean(document.querySelector(`.chat-log [data-message-id="${mark?.id}"] .pc-chat.pc-chat-mishap-mark`)),
        record: Boolean(mark?.getFlag('pumpkin-coach', 'undo'))
      }
      // A card from before: its follow-up marked done in the old object.
      const old = await Message.create({ speaker: Message.getSpeaker({ actor: a }), content: '<div class="pc-chat pc-chat-probe"></div>', flags: { 'pumpkin-coach': { follow: [{ face: 4, name: '', kind: 'ailment', ailment: 'weary' }], followDone: { 0: true } } } })
      made.push(old)
      const oldLi = () => document.querySelector(`.chat-log [data-message-id="${old.id}"]`)
      await globalThis.__pcUntil(() => oldLi()?.querySelector('.pc-mishap-follow'), 4000)
      out.oldDone = Boolean(oldLi()?.querySelector('p.pc-mishap-follow')) && !oldLi()?.querySelector('button.pc-mishap-follow')
      return out
    } finally {
      // The mark card first, then the cards it stands beside: the probe leaves none behind.
      for (const x of made.reverse()) await x.delete().catch(() => {})
      await a.update({ 'system.ailments.weary': was })
    }
  }, id)
  p.check(followed.button && followed.ticked && followed.done && followed.gone && followed.line && followed.card && followed.drawn && followed.record,
    "a Mishap's follow-up button ticks her Ailment once, posts its own card carrying the Undo record, and then reads as done", followed)
  p.check(followed.oldDone, 'a card from before keeps its follow-up done', { oldDone: followed.oldDone })

  // Her player's client joins here, not before: everything above runs with the GM's client alone, and the
  // held dice and the help below need a second one.
  const other = await p.pageAs(viewer.name)

  // A spent Bonus or Self-Care die held for a player while the GM's Self-Care award is off (the
  // maintainer's ruling, 2026-12-04; docs/design.md, Heart Dice from three sources), on a throwaway at
  // level 2 that player owns: the Bonus Die and the first Self-Care die spent, the second not, and a Level
  // die spent. The two held boxes are disabled, greyed and tipped; the others are not; a click on one
  // changes nothing, and a crafted untick is still refused. The award turned on (the setting itself, never
  // the dashboard's switch, which would reset every Princess's Self-Care) redraws her sheet with nothing
  // held; off again, the Bonus Die is held again. The GM's own view holds nothing. She is deleted after.
  await forceSetting(p, page, 'self-care-award', false)
  const heldId = await page.evaluate(async (tag) => {
    const a = await CONFIG.Actor.documentClass.create({ name: `${tag} held`, type: 'character', system: { level: { value: 2 }, extraDice: { heart: true }, selfCare: 2, heartDice: { heart1: true, bonusHeart: true, care1: true } } }, { pcSilent: true })
    return a?.id ?? null
  }, PROBE_TAG)
  if (heldId) {
    p.cleanup(() => deleteWithCards(page, heldId))
    await page.evaluate(({ id, user }) => game.actors.get(id).update({ [`ownership.${user}`]: 3 }), { id: heldId, user: viewer.id })
    /**
     * Put in a page: `globalThis.__pcHeldView(id)`, her head's Heart Dice as that client draws them, each
     * box's state as booleans (polled with until on either client, then taken out).
     */
    const defineHeldView = () => {
      globalThis.__pcHeldView = (id) => {
        const el = document.querySelector(`.pc-sheet[id*="${id}"]`)
        if (!el) return null
        const want = game.i18n.localize('PUMPKINCOACH.Tip.heartSpentHeld')
        const tips = game.settings.get('pumpkin-coach', 'sheet-tooltips') !== false
        const read = (k) => {
          const input = el.querySelector(`.pc-head input[name="system.heartDice.${k}"]`)
          const label = input?.closest('label')
          if (!input) return null
          return { disabled: input.disabled, checked: input.checked, held: Boolean(label?.classList.contains('pc-die-held')), tip: label?.dataset.pcTip === 'heartSpentHeld' && (tips ? label.dataset.tooltipText === want : !label.dataset.tooltipText) }
        }
        const boxes = [...el.querySelectorAll('.pc-head input[name^="system.heartDice."]')]
        return {
          bonus: read('bonusHeart'),
          care1: read('care1'),
          care2: read('care2'),
          level: ['heart1', 'heart2'].map(read),
          boxes: boxes.length,
          wrappers: el.querySelectorAll('.pc-head .pc-heart-dice .pc-extra-die').length,
          held: el.querySelectorAll('.pc-head .pc-die-held').length,
          disabled: boxes.filter(i => i.disabled).length
        }
      }
    }
    for (const pg of [page, other]) {
      await pg.evaluate(defineHeldView)
      p.cleanup(() => pg.evaluate(() => { delete globalThis.__pcHeldView }).catch(() => {}))
    }
    const isHeld = b => Boolean(b) && b.disabled && b.checked && b.held && b.tip
    const isFree = b => Boolean(b) && !b.disabled && !b.held
    // Her player's client opens her sheet once it knows she is theirs.
    await until(other, (id) => game.actors.get(id)?.isOwner || null, heldId, { timeout: 10000 })
    await other.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), heldId)
    const heldSheet = other.locator(`.pc-sheet[id*="${heldId}"]`)
    await heldSheet.waitFor({ state: 'visible', timeout: scaled(15000) })
    const held = await until(other, (id) => {
      const v = globalThis.__pcHeldView(id)
      return v?.bonus && v.care2 ? v : null
    }, heldId, { timeout: 10000 })
    p.check(isHeld(held?.bonus) && isHeld(held?.care1) && isFree(held?.care2) && held.level.every(isFree) && held.held === 2 && held.disabled === 2,
      "the award off, her player's sheet holds her spent Bonus and Self-Care dice: disabled, greyed and tipped; the unspent one and the Level dice, spent or not, are free", held)
    // The held boxes add no wrapper: two Level dice, the Bonus Die in its own, two Self-Care dice.
    p.check(held?.boxes === 5 && held.wrappers === 1, 'held dice drawn, her head still has a box for each die she has and no wrapper besides the Bonus Die\'s', held && { boxes: held.boxes, wrappers: held.wrappers })
    const heartOf = () => page.evaluate((id) => JSON.stringify(game.actors.get(id)._source.system.heartDice), heldId)
    const heartWas = await heartOf()
    await heldSheet.locator('.pc-head label.pc-die-held').first().click({ force: true, timeout: scaled(5000) })
    await other.waitForTimeout(scaled(1200))
    const clicked = (await heartOf()) === heartWas
    // A crafted untick: the box made enabled and unticked by hand, then the form's change.
    await other.evaluate((id) => {
      const input = document.querySelector(`.pc-sheet[id*="${id}"] .pc-head input[name="system.heartDice.bonusHeart"]`)
      if (!input) return
      input.disabled = false
      input.checked = false
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }, heldId)
    const crafted = await until(other, (id) => {
      const v = globalThis.__pcHeldView(id)
      return v?.bonus?.disabled && v.bonus.checked ? v.bonus : null
    }, heldId, { timeout: 8000 })
    p.check(clicked && Boolean(crafted) && (await heartOf()) === heartWas, 'a click on a held die changes nothing, and a crafted untick of it is refused, the box drawn held again', { clicked, crafted })
    // The award on: her player's sheet redraws by itself with nothing held; off again, the Bonus Die is held again.
    await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care-award', true))
    const freed = await until(other, (id) => {
      const v = globalThis.__pcHeldView(id)
      return v && v.held === 0 && v.disabled === 0 ? v : null
    }, heldId, { timeout: 10000 })
    await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care-award', false))
    const heldAgain = await until(other, (id) => {
      const v = globalThis.__pcHeldView(id)
      return v && v.held > 0 ? v : null
    }, heldId, { timeout: 10000 })
    p.check(Boolean(freed) && isHeld(heldAgain?.bonus), 'the award turned on redraws her player\'s sheet with no die held; turned off again, the spent Bonus Die is held again', { freed: Boolean(freed), bonus: heldAgain?.bonus })
    // The GM's own view, award off: nothing held.
    await page.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), heldId)
    const gmView = await until(page, (id) => {
      const v = globalThis.__pcHeldView(id)
      return v?.bonus ? v : null
    }, heldId, { timeout: 10000 })
    p.check(Boolean(gmView) && gmView.held === 0 && gmView.disabled === 0 && gmView.bonus.checked, "the GM's own view of her, the award off, holds no die", gmView && { held: gmView.held, disabled: gmView.disabled })
    await page.evaluate((id) => game.actors.get(id)?.sheet.close({ animate: false }), heldId)
    await other.evaluate((id) => game.actors.get(id)?.sheet.close({ animate: false }), heldId)
    await deleteWithCards(page, heldId)
  } else p.check(false, 'a throwaway Princess for the held Heart Dice', { heldId })

  // Heart Dice help (heart-help-card.mjs) on throwaways: A (WITS 10) fails a test on a forced 15; as GM,
  // B adds a Heart Die (a forced 3): its own card, B's die ticked, A's card posted again after it (the old
  // one deleted) showing the lowered roll and still failing, its button still there but B and A no longer
  // offered; C adds another and the test succeeds, the button gone. A failed card says how many points
  // it is short (a number only is checked: 5, then 2 after B's help). A forced 20 and a success take no help. Then a second client, a player who
  // owns D, helps a test the GM rolled: the GM's client writes it. The dice are forced by core's random
  // source (lib.mjs withDice: 0.27 is a 15 on the d20 and a 3 on the d4) and put back at once.
  const helpIds = await page.evaluate(async (tag) => {
    const make = (name, wits) => CONFIG.Actor.documentClass.create({ name: `${tag} ${name}`, type: 'character', system: { virtues: { wits: { value: wits } } } }, { pcSilent: true })
    const made = [await make('Tansy', 10), await make('Fern', 8), await make('Clover', 8), await make('Bramble', 8)]
    return made.map(a => a.id)
  }, PROBE_TAG)
  for (const i of helpIds ?? []) p.cleanup(() => page.evaluate((x) => game.actors.get(x)?.delete(), i))
  const [helpA, helpB, helpC, helpD] = helpIds
  // A Virtue test of A's on a forced d20: the message id, once its card is drawn.
  const testOn = async (uniform, actorId = helpA) => {
    const before = await markMessages(page)
    try {
      return await withDice(page, uniform, async () => {
        await page.evaluate(async ({ actorId, rolls }) => {
          const { virtueTest } = await import(rolls)
          globalThis.__pcTest = virtueTest(game.actors.get(actorId), 'wits')
        }, { actorId, rolls: systemScript('sheet/rolls.mjs') })
        const go = page.locator('.application button[data-action="normal"]').first()
        await go.waitFor({ state: 'visible', timeout: scaled(10000) })
        await go.click()
        return until(page, (before) => {
          const m = game.messages.contents.find(x => !before.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test')
          return m && document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-virtue`) ? m.id : null
        }, before, { timeout: 10000 })
      })
    } finally {
      await page.evaluate(() => { delete globalThis.__pcTest })
    }
  }
  const cardState = (pg, testId, ids) => pg.evaluate(async ({ testId, ids, helpJs }) => {
    const m = game.messages.get(testId)
    const el = document.querySelector(`.chat-log [data-message-id="${testId}"]`)
    const { candidatesFor } = await import(helpJs)
    const data = m?.getFlag('pumpkin-coach', 'card')?.data
    const offered = data ? candidatesFor(data).map(a => a.id) : []
    return {
      helps: data?.helps?.length ?? -1,
      button: Boolean(el?.querySelector('[data-pc-heart-help]')),
      now: Boolean(el?.querySelector('.pc-heart-help-now')),
      lines: el?.querySelectorAll('.pc-heart-help-line').length ?? 0,
      short: Number(el?.querySelector('.pc-chat-short')?.textContent.match(/\d+/)?.[0] ?? 0),
      success: Boolean(el?.querySelector('.pc-chat-result.pc-success')),
      offersA: offered.includes(ids.a),
      offersB: offered.includes(ids.b),
      offersC: offered.includes(ids.c)
    }
  }, { testId, ids, helpJs: systemScript('sheet/heart-help-card.mjs') })
  // A click on the card's button, the Princess picked in the dialog, the d4 forced to 3: the id of the
  // test card posted again with the help on it, once the old one is gone and the new one drawn.
  const helpWith = (pg, testId, helperId) => withDice(pg, 0.27, async () => {
    await pg.locator(`.chat-log [data-message-id="${testId}"] [data-pc-heart-help]`).first().click()
    const select = pg.locator('.application.pc-dialog select[name="helper"]').first()
    const asked = await select.waitFor({ state: 'visible', timeout: scaled(4000) }).then(() => true, () => false)
    if (asked) {
      await select.selectOption(helperId)
      await pg.locator('.application.pc-dialog button[data-action="ok"]').first().click()
    }
    return until(pg, ({ testId, helperId }) => {
      if (game.messages.get(testId)) return null
      const m = game.messages.contents.findLast(x => x.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test' && x.getFlag('pumpkin-coach', 'card').data?.helps?.some(h => h.actorId === helperId))
      return m && m === game.messages.contents.at(-1) && document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-virtue`) ? m.id : null
    }, { testId, helperId }, { timeout: 15000 })
  })
  const ids = { a: helpA, b: helpB, c: helpC }
  const failed = await testOn(0.27)
  const fresh0 = failed ? await cardState(page, failed, ids) : null
  p.check(fresh0?.button && !fresh0.offersA && fresh0.offersB && fresh0.helps === 0 && fresh0.short === 5, "a failed Virtue test's card offers Add Heart Die, never with the roller herself, and says it is 5 points short", fresh0)
  // The player who will own C owns her before B's help posts the card again: each client draws the
  // card's button as it renders the card, so a Princess given later shows none on a card already there.
  await page.evaluate(({ c, user }) => game.actors.get(c).update({ [`ownership.${user}`]: 3 }), { c: helpC, user: viewer.id })
  const byB = failed ? await helpWith(page, failed, helpB) : null
  const afterB = byB ? await cardState(page, byB, ids) : null
  const bHelp = await page.evaluate(({ testId, b }) => {
    const m = game.messages.contents.find(x => x.getFlag('pumpkin-coach', 'roll')?.kind === 'heartHelp' && x.getFlag('pumpkin-coach', 'roll')?.of === testId)
    const actor = game.actors.get(b)
    return { card: Boolean(m && document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-heart-help`)), face: m?.rolls?.[0]?.total ?? null, speaker: m?.speaker?.actor === b, ticked: Object.values(actor.system.heartDice).filter(Boolean).length }
  }, { testId: failed, b: helpB })
  p.check(byB && bHelp.card && bHelp.face === 3 && bHelp.speaker && bHelp.ticked === 1, "B's Heart Die is its own card, spoken by B, and ticks one of B's dice", bHelp)
  // The GM helps once with each Princess (the maintainer's ask, 2026-12-04): B has helped, C still may.
  p.check(afterB?.helps === 1 && afterB.now && afterB.lines === 1 && !afterB.success && afterB.short === 2 && afterB.button && !afterB.offersB && afterB.offersC, 'the old card is gone and a new one, the newest message, shows the roll lowered by 3, still failing (2 short), and offers the GM C but not B again', afterB)
  // Core gives a roll message without a sound the dice sound; the card posted again sets none (review #5).
  const reSound = byB ? await page.evaluate((id) => game.messages.get(id)?.sound ?? null, byB) : 'no card'
  p.check(reSound === null, 'the card posted again plays no sound: nothing new was rolled', { sound: reSound })
  // Another player, who owns C, still may: their Heart Die brings it to her WITS.
  const seenC = byB ? await until(other, (id) => document.querySelector(`.chat-log [data-message-id="${id}"] [data-pc-heart-help]`) ? true : null, byB, { timeout: 10000 }) : null
  const byC = seenC ? await helpWith(other, byB, helpC) : null
  const afterC = byC ? await cardState(page, byC, ids) : null
  p.check(byC && afterC?.helps === 2 && afterC.lines === 2 && afterC.success && !afterC.short && !afterC.button, "another player's Heart Die (C's) brings it to her WITS: the card posted again is a success, no points short, and the button goes", { seenC, afterC })
  const twenty = await testOn(0.001)
  const success = await testOn(0.999)
  const noHelp = { twenty: twenty ? (await cardState(page, twenty, ids)).button : null, success: success ? (await cardState(page, success, ids)).button : null }
  p.check(noHelp.twenty === false && noHelp.success === false, 'a natural 20 and a success take no help: no button', noHelp)
  // The second client: a player who owns D (and C) clicks the button on a test the GM rolled for A.
  await page.evaluate(({ d, user }) => game.actors.get(d).update({ [`ownership.${user}`]: 3 }), { d: helpD, user: viewer.id })
  // A player adds no die to a roll of a Princess of their own: D's failed test offers them nothing.
  const ownTest = await testOn(0.27, helpD)
  const ownSeen = ownTest ? await until(other, (id) => document.querySelector(`.chat-log [data-message-id="${id}"] .pc-chat-virtue`) ? true : null, ownTest, { timeout: 10000 }) : null
  const ownButton = ownSeen ? await other.evaluate((id) => Boolean(document.querySelector(`.chat-log [data-message-id="${id}"] [data-pc-heart-help]`)), ownTest) : null
  p.check(ownSeen && ownButton === false, "a player is offered no Heart Die for a roll of their own Princess's", { ownSeen, ownButton })
  const relayed = await testOn(0.27)
  const seen = relayed ? await until(other, (id) => document.querySelector(`.chat-log [data-message-id="${id}"] [data-pc-heart-help]`) ? true : null, relayed, { timeout: 10000 }) : null
  const byD = seen ? await helpWith(other, relayed, helpD) : null
  const onGM = byD ? await cardState(page, byD, ids) : null
  p.check(seen && byD && onGM?.helps === 1 && onGM.now, "a player's Heart Die on a test the GM rolled is put on a new card by the GM's client, the old one deleted", { seen, byD, onGM })
} catch (err) {
  await p.threw(err)
}
await p.finish()
