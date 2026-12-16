#!/usr/bin/env node
/* global CONFIG, game, document, foundry, getComputedStyle */
// dev:dice: a rolled Princess's Heart and Gift Dice, what spends them and what gives them back, apart from
// dev:sheet so that a throw there hides none of these checks (docs/design.md, Layout). Her Heart Dice are of
// two sources, Level and Bonus; the roll offers her unspent dice and spends from the end of the row. Pluck
// Points: after her Level on its line, its steps setting her Pluck and ceiling while unlocked, and while locked
// stopping at the ceiling and at 0, the GM held too; the setting off, it goes. With spent dice kept track of, a Gift Dice roll ticks a box for each die showing 4 to 6 and a
// Heart Dice roll one for each die; Picnic heals by its roll and Rest fills her Heart Points and gives the dice
// back, each eating a meal; all six Heart Dice and her Pluck in the head, the Virtues page still fits, and a
// Rest gives back only the Level dice; with the setting off nothing is ticked. The extra Heart Die is hers only when granted
// (or locked on by her Gift), the roll offers no more dice than she has left, and with none left it asks
// nothing. A Gift's own Armor counts while she carries none. Damage and Wounds: Armor off a hit, one Wounded
// prompt at 0 (no roll by itself), a Trauma and no prompt at double her maximum, healing up to her maximum,
// the dashboard's damage applied once; with Damage and Wounds off the dashboard's damage does nothing.
// A Mishap's follow-up button does it once and posts its own card.
// The sheet's d20 asks the three ways (Advantage 2d20kl, Disadvantage 2d20kh) and, in core's GM-only message
// mode, whispers its card to the GMs; the rail's d6 and d4 show six dice and a dropdown up to 12, kept in
// step (a die clicked past the dice brings the count back to it), its count the one rolled; first aid at 0 Heart Points, by a friend's WITS test or a kit, brings
// her back to 1; a Gift Dice roll's forced doubles bring their hurt, healing and random spell as buttons,
// each done once. With Pluck Points locked, her player's steps move her Pluck between 0 and her ceiling and a
// crafted write past it is held, every Heart Die stays hers to tick and untick, and with the setting off her
// player's sheet has no Pluck. Heart Dice help, with a second client: a failed
// test's card offers Add Heart Die, and the GM's help or a player's posts the card again with the roll
// lowered; a success or a natural 20 takes none, a player is offered none for their own Princess, and one whose
// Princesses have spent every Heart Die is still offered it, told at the click that none is left. Settings
// it changes are put back as they were found. Counts and the system's own markup only.
import { PROBE_TAG, deleteWithCards, forceSetting, markMessages, probe, probeUser, rolledPrincess, scaled, sweep, systemScript, until, withDice } from './lib.mjs'

const p = probe('dev:dice', { watchdogMs: 360000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))
  const viewer = await probeUser(p, page, 'player')
  const id = await rolledPrincess(p, page, 'dice')
  if (!id) throw new Error('the generator made no Princess to open')

  await page.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), id)
  const sheet = page.locator('.pc-sheet').first()
  await sheet.waitFor({ state: 'visible', timeout: scaled(15000) })

  // The Heart Dice roll offers her unspent dice, as d4s, and spends from the end of the row: the Bonus Die
  // first when she has it, then her Level dice (docs/design.md, Heart Dice from two sources).
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  const pool = await page.evaluate(async ({ id, diceTrack }) => {
    const { heartKeys } = await import(diceTrack)
    const a = game.actors.get(id)
    const keys = heartKeys(a)
    return { keys, want: keys.filter(k => !a.system.heartDice?.[k]).length, last: keys.filter(k => !a.system.heartDice?.[k]).at(-1) ?? null }
  }, { id, diceTrack: systemScript('sheet/dice-track.mjs') })
  const drawn = await until(page, (n) => document.querySelectorAll('.pc-sheet .pc-heart-die').length === n || null, pool.keys.length, { timeout: 8000 })
  p.check(Boolean(drawn) && pool.keys.every(k => !k.startsWith('care')), 'her sheet draws her Heart Dice of two sources, Level and Bonus, and nothing else', pool)
  // The dice an earlier roll spent stay spent: only the die this roll spends counts.
  const spentBefore = await page.evaluate((id) => Object.entries(game.actors.get(id).system.heartDice).filter(([, v]) => v).map(([k]) => k), id)
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  await page.locator('.application.pc-dialog .pc-dice-picker').first().waitFor({ state: 'visible', timeout: scaled(10000) })
  const offered = await page.evaluate(() => {
    const picker = document.querySelector('.application.pc-dialog .pc-dice-picker')
    return { dice: picker.querySelectorAll('.pc-pick-die[data-n]').length, picked: Number(picker.querySelector('input:checked')?.value), glyph: Boolean(picker.querySelector('.fa-dice-d4')) }
  })
  await page.locator('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]').first().click()
  p.check(offered.dice === pool.want && offered.picked === 1 && offered.glyph, 'the Heart Dice roll draws her unspent dice of the whole pool as d4s, one picked at first', { ...offered, want: pool.want })
  await until(page, () => !document.querySelector('.application.pc-dialog .pc-dice-picker'), null, { timeout: 8000 })
  // With spent dice kept track of (on at first), the die rolled is the last of the row she has left.
  const lastFirst = await until(page, ({ id, was }) => {
    const h = game.actors.get(id).system.heartDice
    const now = Object.keys(h).filter(k => h[k] && !was.includes(k))
    return now.length === 1 ? { spent: now[0] } : null
  }, { id, was: spentBefore }, { timeout: 8000 })
  p.check(Boolean(pool.last) && lastFirst?.spent === pool.last, 'a Heart Dice roll spends from the end of the row', { lastFirst, last: pool.last })
  const dieTips = await page.evaluate(() => {
    const spent = document.querySelector('.pc-sheet .pc-heart-die input:checked')
    const free = document.querySelector('.pc-sheet .pc-heart-die input:not(:checked)')
    return {
      spentTip: spent?.closest('label')?.dataset.pcTip ?? null,
      spentText: spent?.closest('label')?.dataset.tooltipText ?? null,
      freeTip: free?.closest('label')?.dataset.pcTip ?? null,
      freeText: free?.closest('label')?.dataset.tooltipText ?? null
    }
  })
  // Each die says what a click does, by its state (the user's words, 2026-12-10).
  p.check(dieTips.spentTip === 'dieSpent' && dieTips.spentText === 'Spent: Untick to mark this die as available. Ask your GM first.' &&
    (pool.keys.length < 2 || (dieTips.freeTip === 'dieAvailable' && dieTips.freeText === 'Available: Tick to mark this die as spent.')),
  'a spent Heart Die says Spent: untick it, ask your GM first; an available one says Available: tick it', dieTips)
  // Each row's count of free and spent dice (the user's ask, 2026-12-10), read against its own boxes:
  // "{n} available", and ", {m} spent" only when some are; a group with no dice shows none.
  const countsOf = (selector, rows) => page.evaluate(({ selector, rows }) => [...document.querySelectorAll(rows)].map(row => {
    const boxes = [...row.querySelectorAll('input[type="checkbox"][name*="Dice."]')]
    const spent = boxes.filter(b => b.checked).length
    const available = boxes.length - spent
    const count = row.querySelector(selector)
    return {
      row: row.className,
      count: count?.textContent.replace(/^:\s*/, '').trim() ?? null,
      want: !boxes.length ? null : game.i18n.format(spent ? 'PUMPKINCOACH.Sheet.DiceCountSpent' : 'PUMPKINCOACH.Sheet.DiceCount', { available, spent }),
      capitals: count ? getComputedStyle(count).textTransform !== 'none' : false
    }
  }), { selector, rows })
  const heartCounts = await countsOf('.pc-heart-glabel .pc-dice-count', '.pc-sheet .pc-heart-group')
  p.check(heartCounts.length > 0 && heartCounts.every(c => c.count === c.want && !c.capitals) && heartCounts.some(c => /,/.test(c.count ?? '')),
    "each Heart Dice group's name runs on into its count, not in capitals: so many available, and so many spent once some are (the one just rolled); a group with no dice shows none", heartCounts)

  // Pluck Points (the user's ask, 2026-12-10; sheet/pluck.mjs), off at first: on for these checks. After her
  // Level on its line, 0 to 5 with a − and a +, its one tip the user's words. Unlocked, what is set is her ceiling too;
  // locked, + stops at the ceiling and − at 0, the GM held too (the user's pick); the setting off, it goes.
  await forceSetting(p, page, 'self-care', true)
  await forceSetting(p, page, 'self-care-award', true)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.pluck.value': 0 }), id)
  const pluckRead = () => page.evaluate((id) => {
    const el = document.querySelector('.pc-sheet .pc-head .pc-pluck')
    const s = game.actors.get(id).system.pluck
    return el
      ? {
          value: el.querySelector('.pc-pluck-value')?.textContent.trim(),
          down: el.querySelector('.pc-pluck-step[data-step="-1"]')?.matches('[aria-disabled="true"]') ?? null,
          up: el.querySelector('.pc-pluck-step[data-step="1"]')?.matches('[aria-disabled="true"]') ?? null,
          lock: Boolean(el.querySelector('.pc-pluck-lock')),
          tip: el.dataset.tooltipText ?? null,
          label: el.querySelector('.pc-label')?.textContent.trim(),
          // After her Level on the Pronouns and Level line (the user's pick, 2026-12-10), on that line's height.
          afterLevel: (() => {
            const level = document.querySelector('.pc-sheet .pc-head .pc-id-line > .pc-level-field')
            if (!level || el.parentElement !== level.parentElement || level.nextElementSibling !== el) return false
            const a = level.getBoundingClientRect()
            const b = el.getBoundingClientRect()
            return b.left >= a.right - 1 && b.top < a.bottom && b.bottom > a.top
          })(),
          stored: { value: s.value, max: s.max }
        }
      : null
  }, id)
  const pluckAt = (want) => until(page, ({ id, want }) => {
    const el = document.querySelector('.pc-sheet .pc-head .pc-pluck')
    const s = game.actors.get(id).system.pluck
    return el && el.querySelector('.pc-pluck-value')?.textContent.trim() === String(want.value) && s.value === want.value && s.max === want.max ? true : null
  }, { id, want }, { timeout: 8000 })
  await pluckAt({ value: 0, max: 0 })
  const fresh = await pluckRead()
  // The user's words, and since 2026-12-15 the clover's spend after them (Spend Pluck on a d20 card).
  const pluckTipWant = await page.evaluate(() => game.i18n.localize('PUMPKINCOACH.Tip.pluck'))
  p.check(fresh?.value === '0' && fresh.down === true && fresh.up === false && !fresh.lock && fresh.tip === pluckTipWant && fresh.label === 'Pluck' && fresh.afterLevel,
    'Pluck sits after her Level on its line, labelled Pluck, its tip the user\'s words; at 0, unlocked, − is off and + on', fresh)
  const pluckStep = sign => sheet.locator(`.pc-pluck .pc-pluck-step[data-step="${sign}"]`).first().click()
  let three = true
  for (let n = 1; n <= 3; n++) {
    await pluckStep(1)
    three = three && Boolean(await pluckAt({ value: n, max: n }))
  }
  await pluckStep(-1)
  const two = await pluckAt({ value: 2, max: 2 })
  p.check(Boolean(three) && Boolean(two), 'unlocked, three presses of + set her Pluck to 3 and her ceiling with it, and − brings both to 2', await pluckRead())
  await pluckStep(1)
  await pluckAt({ value: 3, max: 3 })
  // Locked: a lock beside the number, + off at her ceiling; − takes her down and + back up to it, no higher.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care-award', false))
  const lockedTop = await until(page, () => document.querySelector('.pc-sheet .pc-pluck .pc-pluck-lock') ? true : null, null, { timeout: 8000 }).then(() => pluckRead())
  await pluckStep(-1)
  await pluckAt({ value: 2, max: 3 })
  const lockedMid = await pluckRead()
  await pluckStep(1)
  await pluckAt({ value: 3, max: 3 })
  p.check(lockedTop?.lock && lockedTop.up === true && lockedTop.down === false && lockedMid?.up === false && lockedMid.stored.max === 3,
    'locked, a lock shows; at her ceiling + is off, − takes her to 2 with her ceiling kept, and + brings her back to 3', { lockedTop, lockedMid })
  // The GM's crafted write past the ceiling is held at it (the user's pick: the ceiling holds the GM too).
  const gmHeld = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    await a.update({ 'system.pluck.value': 5, 'system.pluck.max': 5 })
    return { value: a.system.pluck.value, max: a.system.pluck.max }
  }, id)
  p.check(gmHeld.value === 3 && gmHeld.max === 3, "locked, the GM's write of 5 is held at her ceiling of 3", gmHeld)
  // Through a data operator too (Foundry review #12): core's _replace around her Pluck, and a
  // ForcedReplacement made with new around her whole system data, are held alike, the rest of her kept.
  const opHeld = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const { ForcedReplacement } = foundry.data.operators
    await a.update({ system: { pluck: ForcedReplacement.create({ value: 5, max: 5 }) } })
    const replaced = { value: a.system.pluck.value, max: a.system.pluck.max }
    const whole = foundry.utils.deepClone(a._source.system)
    const level = whole.level.value
    const hp = whole.hp.max
    whole.pluck = { value: 5, max: 5 }
    await a.update({ system: new ForcedReplacement(whole) })
    return { replaced, forced: { value: a.system.pluck.value, max: a.system.pluck.max }, kept: a.system.level.value === level && a.system.hp.max === hp }
  }, id)
  p.check(opHeld.replaced.value === 3 && opHeld.replaced.max === 3 && opHeld.forced.value === 3 && opHeld.forced.max === 3 && opHeld.kept,
    "and written through core's _replace, or with her whole system data replaced, it is held at 3 too, the rest of her kept", opHeld)
  // The Pluck Points setting off: no Pluck on her sheet, the GM's included; her Pluck is kept, and on again it is back.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care', false))
  const pluckOff = await until(page, (id) => !document.querySelector('.pc-sheet .pc-pluck') && document.querySelector('.pc-sheet .pc-heart-dice') ? { value: game.actors.get(id).system.pluck.value } : null, id, { timeout: 8000 })
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care', true))
  const pluckBack = await until(page, () => document.querySelector('.pc-sheet .pc-pluck .pc-pluck-value')?.textContent.trim() === '3' || null, null, { timeout: 8000 })
  p.check(pluckOff?.value === 3 && Boolean(pluckBack), 'with the Pluck Points setting off her sheet has no Pluck, hers kept; on again, it is back', { pluckOff, pluckBack })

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
    // No Bonus Die here: a Rest gives back only Level dice, checked below.
    await a.update({ ...off, 'system.extraDice.heart': false, 'system.level.value': 2, 'system.hp.max': 9, 'system.hp.value': 4 })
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
  // Roll waits for a choice (rolls.mjs askGiftDice): Other.
  await page.locator('.application.pc-dialog select[name="ability"]').first().selectOption('other')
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
  // The Gift Dice' count beside the title follows the ticks, redrawn with the sheet.
  const giftCount = await until(page, async (want) => {
    const rows = document.querySelectorAll('.pc-sheet .pc-gift-dice input[name^="system.giftDice."]')
    const spent = [...rows].filter(b => b.checked).length
    if (spent !== want) return null
    const count = document.querySelector('.pc-sheet .pc-gift-dice .pc-dice-row > .pc-gift-count')
    const words = game.i18n.format(spent ? 'PUMPKINCOACH.Sheet.DiceCountSpent' : 'PUMPKINCOACH.Sheet.DiceCount', { available: rows.length - spent, spent })
    return count?.textContent.trim() === words ? { count: words, besideTitle: count.previousElementSibling?.classList.contains('pc-dice-title') } : null
  }, gHigh, { timeout: 8000 }).catch(() => null)
  p.check(Boolean(giftCount?.besideTitle), "the Gift Dice' count beside the title follows the roll's ticks", giftCount)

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

  // Her pool at its largest, six dice (four Level, her Gift's extra one, the Bonus Die), all spent, and her
  // Pluck under them (Pluck Points on since its checks above): a Rest gives back the five Level dice and its
  // card says the Bonus Die stays spent. With all six and her Pluck in the head, the Virtues page still fits
  // the sheet's opening size whole.
  await page.evaluate(async (id) => {
    await game.actors.get(id).update({
      'system.level.value': 4,
      'system.giftChoice.value': 'healtouch',
      'system.extraDice.heart': true,
      ...Object.fromEntries(['heart1', 'heart2', 'heart3', 'heart4', 'extraHeart', 'bonusHeart'].map(k => [`system.heartDice.${k}`, true]))
    })
  }, id)
  await until(page, () => document.querySelectorAll('.pc-sheet .pc-heart-die').length === 6 && document.querySelector('.pc-sheet .pc-head .pc-pluck'), null, { timeout: 8000 })
  // With her Pluck in the head, the Virtues page still fits the sheet's opening size whole. Measured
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
      await globalThis.__pcSleep(300)
      const el = tab()
      return { height: Math.round(sheet.position.height), want: sheet.options.position.height, scroll: el?.scrollHeight ?? -1, client: el?.clientHeight ?? -1, chips: chips(), wore }
    } finally {
      if (was) {
        await game.settings.set('pumpkin-coach', 'encumbrance', true)
        // Its redraw done before the next click: the load chip back if she wore it.
        await globalThis.__pcUntil(() => tab() && chips().includes('load') === wore.chips.includes('load'), 5000)
        await globalThis.__pcSleep(300)
      }
    }
  }, id)
  p.check(fitsWhole.client > 0 && (fitsWhole.height < fitsWhole.want || fitsWhole.scroll <= fitsWhole.client + 1), "with all six Heart Dice and her Pluck in the head, the Virtues page fits the sheet's opening size without scrolling", fitsWhole)
  const restBefore = await markMessages(page)
  await sheet.locator('.pc-rest-buttons button[data-action="rest"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  const levelOnly = await until(page, ({ id, before }) => {
    const h = game.actors.get(id).system.heartDice
    const card = game.messages.contents.find(x => !before.includes(x.id) && `${x.flavor}${x.content}`.includes('pc-chat-rest'))
    if (!card) return null
    return {
      level: ['heart1', 'heart2', 'heart3', 'heart4', 'extraHeart'].every(k => !h[k]),
      kept: h.bonusHeart === true,
      keptLine: card.getFlag('pumpkin-coach', 'card')?.data?.kept
    }
  }, { id, before: restBefore }, { timeout: 10000 })
  p.check(Boolean(levelOnly) && levelOnly.level && levelOnly.kept && levelOnly.keptLine === 1, "a Rest gives back only her Level Heart Dice, her Gift's extra among them; the Bonus Die stays spent, and the card says so", levelOnly)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.extraDice.heart': false, 'system.giftChoice.value': 'kitchmag', 'system.level.value': 2 }), id)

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

  // Damage and Wounds (sheet/damage.mjs): Armor off a hit, a fall to 0 owes a Wounded roll and posts its
  // prompt (rolling nothing by itself), a hit of double her maximum marks a Trauma and owes nothing, healing stops at her maximum, the dashboard's roll is applied once, and an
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
    const promptsBefore = cards('wound-prompt')
    const fell = await applyDamage(a, { amount: 4, physical: false })
    const wounds = cards('wounded') - woundsBefore
    const prompts = cards('wound-prompt') - promptsBefore
    const owed = a.getFlag('pumpkin-coach', 'wound')?.pending === true
    const healed = await applyHeal(a, 99)
    await a.update({ 'flags.pumpkin-coach.wound.pending': false })
    const big = await applyDamage(a, { amount: 12, physical: false })
    const bigPrompts = cards('wound-prompt') - promptsBefore - prompts
    const bigOwed = a.getFlag('pumpkin-coach', 'wound')?.pending === true
    const traumaMarked = Object.values(a.system.trauma).filter(Boolean).length
    await a.update({ ...clear, 'system.hp.value': 6, 'system.ailments.woozy': true })
    const hint = ailmentHint(a, ['resolve', 'grace', 'wits'])
    const message = await rollDashboardDamage({ source: 'probe', formula: '2', ids: [id], physical: false })
    const applied = message?.getFlag('pumpkin-coach', 'damageApplied')?.applied ?? []
    const again = message ? await applyDamageCard(message, { ids: [id] }) : null
    const hpAfter = a.system.hp.value
    await a.update({ ...clear, 'flags.pumpkin-coach.wound.pending': false, 'system.hp.max': was.max, 'system.hp.value': was.hp, 'system.armor.override': was.override, ...Object.fromEntries(Object.entries(was.ailments).map(([k, v]) => [`system.ailments.${k}`, v])), ...Object.fromEntries(Object.entries(was.trauma).map(([k, v]) => [`system.trauma.${k}`, v])) })
    return { armored, ignored, fell, wounds, prompts, owed, healed, big, bigPrompts, bigOwed, traumaMarked, hint: hint.keys, applied, again: again?.length, hpAfter }
  }, { id, damageJs: systemScript('sheet/damage.mjs') })
  p.check(hurt.armored?.taken === 2 && hurt.armored.hp === 4 && hurt.ignored?.taken === 1 && hurt.ignored.hp === 3, 'Armor comes off a physical hit, and not off one that ignores it', hurt)
  p.check(hurt.fell?.hp === 0 && hurt.fell.wounded && !hurt.fell.trauma && hurt.wounds === 0 && hurt.prompts === 1 && hurt.owed, 'a fall to 0 Heart Points owes a Wounded roll and posts one prompt for it, rolling nothing by itself', hurt)
  p.check(hurt.healed?.hp === 6 && hurt.big?.trauma && hurt.traumaMarked >= 1 && hurt.bigPrompts === 0 && !hurt.bigOwed, 'healing stops at her maximum; a hit of double it marks a Trauma and owes no Wounded roll', hurt)
  p.check(hurt.applied.length === 1 && hurt.applied[0].taken === 2 && hurt.again === 0 && hurt.hpAfter === 4, "the dashboard's damage is applied to the Princess ticked, once", hurt)
  p.check(hurt.hint.length === 1 && hurt.hint[0] === 'grace', 'an Ailment makes disadvantage the default for its Virtue alone', hurt)
  // Switched off, the dashboard's damage (a dashboard left open, or a caller of the export) rolls nothing.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', false))
  const damageOff = await page.evaluate(async ({ id, damageJs }) => {
    const { rollDashboardDamage } = await import(damageJs)
    const hp = game.actors.get(id).system.hp.value
    const size = game.messages.size
    const message = await rollDashboardDamage({ source: 'probe', formula: '2', ids: [id], physical: false })
    await globalThis.__pcSleep(500)
    return { none: message === null, posted: game.messages.size - size, hpKept: game.actors.get(id).system.hp.value === hp }
  }, { id, damageJs: systemScript('sheet/damage.mjs') })
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', true))
  p.check(damageOff.none && damageOff.posted === 0 && damageOff.hpKept, "with Damage and Wounds off, the dashboard's damage rolls and applies nothing", damageOff)

  // A Mishap's follow-up (sheet/mishap-card.mjs): its button on the card does it once, marks it done in a
  // flag of its own (followDone0) before it runs (Foundry review #10), so its card is waited for after the
  // mark, posts a card of its own carrying the Undo record, then reads as done.
  // A card from before the flat marks (one followDone object) keeps its follow-up done.
  const followed = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const wait = globalThis.__pcSleep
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
      await globalThis.__pcUntil(() => document.querySelector(`.chat-log [data-message-id="${markOf()?.id}"] .pc-chat.pc-chat-mishap-mark`), 6000)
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

  // A dialog of the system's gone before the next is opened: a closing one's buttons would take the click.
  const dialogGone = () => until(page, () => !document.querySelector('.application.pc-dialog'), null, { timeout: 8000 })
  const closeDialogs = () => page.evaluate(async () => {
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) await app.close()
  })
  const herWas = await page.evaluate((id) => {
    const s = game.actors.get(id)._source.system
    return { hp: s.hp?.value ?? 0, max: s.hp?.max ?? 0, override: s.armor?.override ?? null }
  }, id)

  // The sheet's plain d20 (sheet-actions.mjs rollD20, rolls.mjs; attack.mjs D20 and modeButtons): its dialog
  // asks Advantage, Normal or Disadvantage, Normal the default (the only submit button, so Enter takes it).
  // Normal posts one card spoken as her with one d20; a roll at or under succeeds, so Advantage rolls 2d20kl
  // and Disadvantage 2d20kh. The dice are forced (withDice): 0.27 is a 15 and 0.999 a 1, so the pair 15, 1
  // shows which die was kept. Core's message mode (a setting of this browser's) is public for the first
  // three and GM-only for the last, whose card goes to the GM users alone; it is put back as it was found.
  const readD20 = ({ before, id }) => {
    const fresh = game.messages.contents.filter(x => !before.includes(x.id))
    const m = fresh.find(x => x.getFlag('pumpkin-coach', 'card')?.name === 'd20')
    if (!m || !document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-d20`)) return null
    const r = m.rolls?.[0]
    const gms = game.users.filter(u => u.isGM).map(u => u.id).sort()
    const whisper = [...(m.whisper ?? [])].sort()
    return {
      speaker: m.speaker?.actor === id,
      rolls: m.rolls?.length ?? 0,
      formula: r?.formula ?? null,
      faces: (r?.dice ?? []).flatMap(d => d.results.map(x => x.result)).join(','),
      total: r?.total ?? null,
      mode: m.getFlag('pumpkin-coach', 'card')?.data?.mode ?? null,
      whispers: whisper.length,
      toGms: gms.length > 0 && whisper.join(',') === gms.join(','),
      blind: Boolean(m.blind)
    }
  }
  // One press of the sheet's d20 under forced dice: the dialog's buttons as it asked, and her new card, read.
  const d20With = async (press, uniform) => {
    await dialogGone()
    const before = await markMessages(page)
    await sheet.locator('.pc-dice-rail button[data-action="rollD20"]').first().click()
    await page.locator('.application.pc-dialog button[data-action="normal"]').first().waitFor({ state: 'visible', timeout: scaled(10000) })
    const asked = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.application.pc-dialog .form-footer button[data-action]')]
      return {
        order: buttons.map(b => b.dataset.action).join(','),
        worded: buttons.length > 0 && buttons.every(b => b.textContent.trim() === game.i18n.localize(`PUMPKINCOACH.Sheet.Roll.${b.dataset.action}`)),
        preset: buttons.find(b => b.hasAttribute('autofocus'))?.dataset.action ?? null,
        submits: buttons.filter(b => b.type === 'submit').map(b => b.dataset.action).join(','),
        // No Ailment weighs on a plain d20: none of its ways glows.
        glowing: buttons.filter(b => b.classList.contains('pc-ailing-default')).length,
        lead: document.querySelector('.application.pc-dialog .dialog-content > .pc-callout')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.Roll.D20Ask')
      }
    })
    const card = await withDice(page, uniform, async () => {
      await page.locator(`.application.pc-dialog button[data-action="${press}"]`).first().click()
      return until(page, readD20, { before, id }, { timeout: 10000 })
    })
    if (!card) await closeDialogs()
    return { asked, card, before }
  }
  const pickD20 = c => c && { formula: c.formula, faces: c.faces, total: c.total, mode: c.mode }
  const modeWas = await page.evaluate(() => game.settings.get('core', 'messageMode'))
  p.cleanup(() => page.evaluate((mode) => game.settings.set('core', 'messageMode', mode), modeWas))
  let plain, plainHers, adv, dis, gmOnly
  try {
    await page.evaluate(() => game.settings.set('core', 'messageMode', 'public'))
    plain = await d20With('normal', 0.27)
    // Exactly one: a moment for anything else the press might post, then her cards since the mark counted.
    await page.waitForTimeout(scaled(600))
    plainHers = await page.evaluate(({ before, id }) => game.messages.contents.filter(x => !before.includes(x.id) && x.speaker?.actor === id).length, { before: plain.before, id })
    adv = await d20With('advantage', [0.27, 0.999])
    dis = await d20With('disadvantage', [0.27, 0.999])
    await page.evaluate(() => game.settings.set('core', 'messageMode', 'gm'))
    gmOnly = await d20With('normal', 0.27)
  } finally {
    await page.evaluate((mode) => game.settings.set('core', 'messageMode', mode), modeWas)
  }
  p.check(plain.asked.order === 'advantage,normal,disadvantage' && plain.asked.worded && plain.asked.preset === 'normal' && plain.asked.submits === 'normal' &&
    plain.asked.glowing === 0 && plain.asked.lead &&
    plain.card?.speaker && plain.card.rolls === 1 && plain.card.formula === '1d20' && plain.card.faces === '15' && plain.card.total === 15 && plain.card.mode === 'normal' &&
    plain.card.whispers === 0 && plainHers === 1,
  "the sheet's d20 asks Advantage, Normal or Disadvantage under its message in a callout, Normal the default and no way glowing; Normal posts one card, spoken as her, with one d20 for all to see",
  { asked: plain.asked, card: plain.card, hers: plainHers })
  p.check(adv.card?.formula === '2d20kl' && adv.card.faces === '15,1' && adv.card.total === 1 && adv.card.mode === 'advantage' &&
    dis.card?.formula === '2d20kh' && dis.card.faces === '15,1' && dis.card.total === 15 && dis.card.mode === 'disadvantage',
  "the d20's Advantage rolls 2d20kl and keeps the lower die, its Disadvantage 2d20kh and keeps the higher", { advantage: pickD20(adv.card), disadvantage: pickD20(dis.card) })
  p.check(gmOnly.card?.speaker && gmOnly.card.toGms && gmOnly.card.whispers > 0 && !gmOnly.card.blind,
    "with core's message mode set to GM-only, the d20's card is whispered to the GM users alone", gmOnly.card && { whispers: gmOnly.card.whispers, toGms: gmOnly.card.toGms, blind: gmOnly.card.blind })

  // The rail's d6 and d4 (rolls.mjs rollPool; the user's ask, 2026-12-08): six dice, one picked, and a
  // dropdown of 1 to 12 at 1, kept in step (dice-picker.mjs `more`): a die picked sets the dropdown, a
  // count past the dice lights them all, a count within them picks its die; the dropdown's count is rolled.
  const poolWindow = async die => {
    await dialogGone()
    await sheet.locator(`.pc-dice-rail button[data-action="rollPool"][data-die="${die}"]`).first().click()
    await page.locator('.application.pc-dialog .pc-dice-pick select[name="more"]').first().waitFor({ state: 'visible', timeout: scaled(10000) })
  }
  const readPool = () => page.evaluate(() => {
    const root = document.querySelector('.application.pc-dialog .pc-dice-pick')
    const select = root?.querySelector('select[name="more"]')
    return {
      dice: root?.querySelectorAll('.pc-pick-die[data-n]').length ?? 0,
      picked: Number(root?.querySelector('.pc-dice-picker input:checked')?.value ?? 0),
      options: select ? [...select.options].map(o => o.value).join(',') : '',
      more: Number(select?.value ?? 0),
      d4: Boolean(root?.querySelector('.fa-dice-d4')),
      d6: Boolean(root?.querySelector('.fa-dice-d6'))
    }
  })
  const poolSelect = () => page.locator('.application.pc-dialog .pc-dice-pick select[name="more"]').first()
  const poolDie = n => page.locator(`.application.pc-dialog .pc-dice-picker .pc-pick-die[data-n="${n}"]`).first()
  // Roll pressed: the pool card it posts, its formula and its count of dice.
  const rollPoolCard = async () => {
    const before = await markMessages(page)
    await page.locator('.application.pc-dialog button[data-action="ok"]').first().click()
    return until(page, ({ before, id }) => {
      const m = game.messages.contents.find(x => !before.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'pool')
      const r = m?.rolls?.[0]
      return r ? { formula: r.formula, dice: (r.dice ?? []).reduce((n, d) => n + d.results.length, 0), speaker: m.speaker?.actor === id } : null
    }, { before, id }, { timeout: 10000 })
  }
  let poolOpen, poolFour, poolNine, poolThree, poolCard, poolSixth, poolSixCard, poolD4
  try {
    await poolWindow('d6')
    poolOpen = await readPool()
    await poolDie(4).click()
    poolFour = await readPool()
    await poolSelect().selectOption('9')
    poolNine = await readPool()
    await poolSelect().selectOption('3')
    poolThree = await readPool()
    await poolSelect().selectOption('9')
    poolCard = await rollPoolCard()
    // Past the dice, then the sixth die, lit already, clicked: the count comes back to 6 (Foundry review #9).
    await poolWindow('d6')
    await poolSelect().selectOption('9')
    await poolDie(6).click()
    poolSixth = await readPool()
    poolSixCard = await rollPoolCard()
    await poolWindow('d4')
    poolD4 = await readPool()
  } finally {
    await closeDialogs()
  }
  p.check(poolOpen?.dice === 6 && poolOpen.picked === 1 && poolOpen.options === '1,2,3,4,5,6,7,8,9,10,11,12' && poolOpen.more === 1 && poolOpen.d6 && !poolOpen.d4,
    "the rail's d6 window shows six d6s, one picked, and a dropdown of 1 to 12 at 1", poolOpen)
  p.check(poolFour?.more === 4 && poolNine?.picked === 6 && poolNine.more === 9 && poolThree?.picked === 3 && poolThree.more === 3,
    'the dice and the dropdown keep in step: die 4 sets it to 4, 9 lights all six, 3 picks die 3', { four: poolFour, nine: poolNine, three: poolThree })
  p.check(poolCard?.formula === '9d6' && poolCard.dice === 9 && poolCard.speaker,
    "the dropdown's count is what is rolled: 9 posts her card for 9d6", poolCard)
  p.check(poolSixth?.more === 6 && poolSixth.picked === 6 && poolSixCard?.formula === '6d6' && poolSixCard.dice === 6,
    'with 9 chosen in the dropdown, a click on the sixth die sets it to 6, and Roll posts her card for 6d6', { sixth: poolSixth, card: poolSixCard })
  p.check(poolD4?.dice === 6 && poolD4.picked === 1 && poolD4.more === 1 && poolD4.d4 && !poolD4.d6,
    "the rail's d4 window draws six d4s, one picked, with the same dropdown", poolD4)

  // An ailing, cursed test (the user's asks, 2026-12-05, and picks of a live trial, 2026-12-06; docs/design.md,
  // Damage and Wounds and Curses): Woozy (GRACE) and her Curses table's first row ticked, her GRACE test's
  // dialog opens with its message in a callout and offers all three ways, Disadvantage the default and the
  // one glowing, with a line under the shield saying why; its card carries a row of badges, Woozy (solid,
  // no glyph) and the curse (dashed, the evil eye), each with what it does as its tip, and no fold. With
  // the curse gone and Woozy put back, a d20's card has no curse badge, and an Ailment badge only for one
  // she still has. From the curse fold of her Special page, the ticked curse's button shows it in the
  // chat, spoken as her. Her state is put back after; the cards go with her.
  const ailWas = await page.evaluate((id) => {
    const s = game.actors.get(id)._source.system
    return { woozy: s.ailments.woozy, curses: [...(s.curses ?? [])] }
  }, id)
  p.cleanup(() => page.evaluate(({ id, was }) => game.actors.get(id)?.update({ 'system.ailments.woozy': was.woozy, 'system.curses': was.curses }), { id, was: ailWas }))
  await forceSetting(p, page, 'damage', true)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.ailments.woozy': true, 'system.curses': [1] }), id)
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  await until(page, (id) => game.actors.get(id).system.ailments.woozy && document.querySelector('.pc-sheet .pc-cursed-chip') ? true : null, id, { timeout: 8000 })
  await dialogGone()
  const ailBefore = await markMessages(page)
  await sheet.locator('[data-action="rollVirtue"][data-virtue="grace"]').first().click()
  await page.locator('.application.pc-dialog button[data-action="disadvantage"]').first().waitFor({ state: 'visible', timeout: scaled(10000) })
  const ailAsked = await page.evaluate((id) => {
    const buttons = [...document.querySelectorAll('.application.pc-dialog .form-footer button[data-action]')]
    const grace = game.i18n.localize('PUMPKINCOACH.Sheet.Virtue.grace')
    const want = game.i18n.format('PUMPKINCOACH.Sheet.Roll.Ailing', { ailment: game.i18n.localize('PUMPKINCOACH.Sheet.Ailment.woozy'), virtue: grace })
    const askLead = game.i18n.format('PUMPKINCOACH.Sheet.Roll.VirtueAskLead', { virtue: grace, value: Number(game.actors.get(id).system.virtues.grace.value) || 0 })
    const ask = `${askLead} ${game.i18n.localize('PUMPKINCOACH.Sheet.Roll.VirtueAskRules')}`
    const line = document.querySelector('.application.pc-dialog .pc-ailing')
    const lead = document.querySelector('.application.pc-dialog .dialog-content > .pc-callout')
    return {
      order: buttons.map(b => b.dataset.action).join(','),
      preset: buttons.find(b => b.hasAttribute('autofocus'))?.dataset.action ?? null,
      reason: line?.textContent.trim() === want,
      // The picked looks: the shield, upright; only the way the Ailment made the default glowing; the message a callout under the d20.
      shield: Boolean(line?.querySelector(':scope > i.fa-shield-exclamation')) && !line.querySelector('.fa-face-dizzy'),
      upright: Boolean(line) && globalThis.getComputedStyle(line).fontStyle === 'normal',
      glowing: buttons.filter(b => b.classList.contains('pc-ailing-default')).map(b => b.dataset.action).join(','),
      lead: Boolean(lead?.querySelector(':scope > i.fa-dice-d20')) && lead.textContent.trim() === ask,
      // "Testing GRACE against …:" opens it in bold (the user's ask and pick, 2026-12-10), the rules after it plain.
      bold: (() => {
        const strong = lead?.querySelector(':scope > span > strong')
        return Boolean(strong) && strong.textContent === askLead && Number(globalThis.getComputedStyle(strong).fontWeight) >= 600 &&
          Number(globalThis.getComputedStyle(strong.parentElement).fontWeight) < 600
      })()
    }
  }, id)
  const cursedCard = await withDice(page, 0.27, async () => {
    await page.locator('.application.pc-dialog button[data-action="disadvantage"]').first().click()
    return until(page, ({ before, id }) => {
      const m = game.messages.contents.find(x => !before.includes(x.id) && x.speaker?.actor === id && x.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test')
      const card = m && document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-virtue`)
      const row = card?.querySelector('.pc-chat-badges')
      if (!row) return null
      const ill = row.querySelector('.pc-chat-badge-ailment[data-ailment="woozy"]')
      const curses = [...row.querySelectorAll('.pc-chat-badge-curse')]
      const data = m.getFlag('pumpkin-coach', 'card')?.data ?? {}
      return {
        // Woozy: her name for it, solid, no glyph, what it does as its tip.
        woozy: Boolean(ill) && ill.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.Ailment.woozy') && !ill.querySelector('i') &&
          globalThis.getComputedStyle(ill).borderTopStyle === 'solid' && Boolean(ill.dataset.tooltipText),
        // The curse: dashed, the evil eye, named, what it does as its tip when the table says.
        curses: curses.length,
        curse: curses.length === 1 && Boolean(curses[0].querySelector('i.fa-eye-evil')) && curses[0].textContent.trim().length > 0 &&
          globalThis.getComputedStyle(curses[0]).borderTopStyle === 'dashed' && (!data.cursed?.[0]?.tip || curses[0].dataset.tooltipText === data.cursed[0].tip),
        // Kept at the roll on the card's facts, beside her curses.
        kept: Array.isArray(data.ailing) && data.ailing.some(a => a.key === 'woozy') && Array.isArray(data.cursed) && data.cursed.length === 1,
        fold: Boolean(card.querySelector('details')),
        mode: data.mode
      }
    }, { before: ailBefore, id }, { timeout: 10000 })
  })
  if (!cursedCard) await closeDialogs()
  p.check(ailAsked.order === 'advantage,normal,disadvantage' && ailAsked.preset === 'disadvantage' && ailAsked.reason,
    'a Woozy Princess\'s GRACE test offers all three ways, Disadvantage the default, and says why', ailAsked)
  p.check(ailAsked.shield && ailAsked.upright && ailAsked.glowing === 'disadvantage' && ailAsked.lead,
    'its dialog opens with its message in a callout under the d20, the reason upright under the shield, and only Disadvantage, the way her Ailment made the default, glowing', ailAsked)
  p.check(ailAsked.bold, 'the callout opens with "Testing GRACE against …:" in bold, the rules after it plain', ailAsked)
  p.check(Boolean(cursedCard) && cursedCard.woozy && cursedCard.curse && cursedCard.kept && !cursedCard.fold && cursedCard.mode === 'disadvantage',
    'an ailing, cursed Princess\'s test card wears a badge for Woozy and one for the curse under the evil eye, each with what it does, kept at the roll, and no fold', cursedCard)
  // From the curse fold of her Special page, the ticked curse's button.
  await sheet.locator('nav [data-tab="special"]').first().click()
  await page.evaluate(() => { const d = document.querySelector('.pc-sheet details.pc-curses-fold'); if (d) d.open = true })
  const shareBefore = await markMessages(page)
  await sheet.locator('.pc-curses-fold button.pc-curse-share[data-row="1"]').first().click({ timeout: scaled(8000) }).catch(() => {})
  const shared = await until(page, ({ before, id }) => {
    const m = game.messages.contents.find(x => !before.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'curse-shared')
    if (!m) return null
    const box = document.createElement('div')
    box.innerHTML = m.content
    return { speaker: m.speaker?.actor === id, named: Boolean(box.querySelector('.pc-chat-curse-shared strong')?.textContent.trim()), oneButton: document.querySelectorAll('.pc-sheet .pc-curse-share').length === 1 }
  }, { before: shareBefore, id }, { timeout: 10000 })
  p.check(shared?.speaker && shared.named && shared.oneButton, 'a ticked curse\'s button in her curse fold shows it in the chat, spoken as her; only a ticked curse has one', shared)
  // The curse gone and Woozy put back, a d20's card wears no curse badge, and an Ailment badge only for one she still has.
  await page.evaluate(({ id, was }) => game.actors.get(id).update({ 'system.ailments.woozy': was.woozy, 'system.curses': was.curses }), { id, was: ailWas })
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  const uncursed = await d20With('normal', 0.27)
  const noFold = await page.evaluate(({ before, id }) => {
    const m = game.messages.contents.find(x => !before.includes(x.id) && x.speaker?.actor === id && x.getFlag('pumpkin-coach', 'card')?.name === 'd20')
    const el = m && document.querySelector(`.chat-log [data-message-id="${m.id}"]`)
    if (!el) return null
    const has = Object.entries(game.actors.get(id).system.ailments ?? {}).filter(([, on]) => on).map(([k]) => k).sort().join(',')
    const shown = [...el.querySelectorAll('.pc-chat-badge-ailment')].map(b => b.dataset.ailment).sort().join(',')
    return {
      card: Boolean(el.querySelector('.pc-chat-d20')),
      curses: el.querySelectorAll('.pc-chat-badge-curse').length,
      fold: Boolean(el.querySelector('details')),
      stamped: Boolean(m.getFlag('pumpkin-coach', 'card')?.data?.cursed),
      ailments: shown === has
    }
  }, { before: uncursed.before, id })
  p.check(noFold?.card && noFold.curses === 0 && !noFold.fold && !noFold.stamped && noFold.ailments,
    'with no curse on her and Woozy put back, a d20\'s card wears no curse badge and no fold, and a badge for each Ailment she still has, no other', noFold)

  // First aid (sheet/damage.mjs firstAid; docs/design.md, Damage and Wounds): while she is at 0 Heart Points
  // her bar's step down gives way to its button, which asks which friend helps and how. The friend tests
  // WITS: with Advantage on 2d20kl (forced 15 and 1: the 1 kept, a success), the card spoken as the friend,
  // and she is back at 1; Enter takes Normal, one d20 (a forced 15 over WITS 10, a failure) leaving her at 0;
  // a healing kit rolls nothing, its card spoken as her, and she is back at 1. The friend is a throwaway with
  // WITS 10, deleted after with her cards; her Heart Points are put back after the follow-ups below.
  const helperId = await page.evaluate(async (tag) => {
    const a = await CONFIG.Actor.documentClass.create({ name: `${tag} Nutmeg`, type: 'character', system: { virtues: { wits: { value: 10 } } } }, { pcSilent: true })
    return a?.id ?? null
  }, PROBE_TAG)
  if (helperId) {
    p.cleanup(() => deleteWithCards(page, helperId))
    const atZero = () => page.evaluate((id) => game.actors.get(id).update({ 'system.hp.max': 6, 'system.hp.value': 0 }, { pcSilent: true }), id)
    // Her bar as drawn: `aid` her first-aid button, `down` the step down; null until it shows `aid` as wanted.
    const aidShown = (want) => until(page, ({ id, want }) => {
      const hp = document.querySelector(`.pc-sheet[id*="${id}"] .pc-hp`)
      const s = { aid: Boolean(hp?.querySelector('.pc-first-aid[data-action="firstAid"]')), down: Boolean(hp?.querySelector('.pc-hp-step[data-step="-1"]')) }
      return hp && s.aid === want && s.down === !want ? s : null
    }, { id, want }, { timeout: 8000 })
    const readAid = ({ before, id, helper }) => {
      const fresh = game.messages.contents.filter(x => !before.includes(x.id))
      const cards = fresh.filter(x => x.getFlag('pumpkin-coach', 'card')?.name === 'first-aid')
      const m = cards[0]
      if (!m || !document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-first-aid`)) return null
      const data = m.getFlag('pumpkin-coach', 'card').data ?? {}
      const r = m.rolls?.[0]
      const by = m.speaker?.actor
      return {
        cards: cards.length,
        by: by === helper ? 'friend' : by === id ? 'her' : 'other',
        rolled: fresh.filter(x => x.rolls?.length).length,
        formula: r?.formula ?? null,
        faces: (r?.dice ?? []).flatMap(d => d.results.map(x => x.result)).join(','),
        total: r?.total ?? null,
        kind: m.getFlag('pumpkin-coach', 'roll')?.kind ?? null,
        mode: data.mode ?? null,
        kit: data.kit,
        success: data.success,
        hp: game.actors.get(id).system.hp.value
      }
    }
    // One first aid from her sheet: the friend and the kit set as a script sets them, so the focus stays
    // where the dialog put it (Enter is the test of its default), then `press` (a button's action, or Enter).
    const firstAidWith = async ({ press, kit = false, uniform = null }) => {
      await dialogGone()
      const before = await markMessages(page)
      await sheet.locator('.pc-hp .pc-first-aid').first().click()
      await page.locator('.application.pc-dialog select[name="helper"]').first().waitFor({ state: 'visible', timeout: scaled(10000) })
      const focus = await page.evaluate(({ helper, kit }) => {
        const form = document.querySelector('.application.pc-dialog select[name="helper"]').form
        form.elements.helper.value = helper
        form.elements.kit.checked = kit
        return document.activeElement?.dataset?.action ?? document.activeElement?.tagName ?? null
      }, { helper: helperId, kit })
      const card = await withDice(page, uniform, async () => {
        if (press === 'enter') await page.keyboard.press('Enter')
        else await page.locator(`.application.pc-dialog button[data-action="${press}"]`).first().click()
        return until(page, readAid, { before, id, helper: helperId }, { timeout: 10000 })
      })
      if (!card) await closeDialogs()
      return { ...card, focus }
    }
    await sheet.locator('nav [data-tab="virtues"]').first().click()
    await atZero()
    const shownAtZero = await aidShown(true)
    const aidAdv = shownAtZero ? await firstAidWith({ press: 'advantage', uniform: [0.27, 0.999] }) : null
    p.check(aidAdv?.cards === 1 && aidAdv.by === 'friend' && aidAdv.formula === '2d20kl' && aidAdv.faces === '15,1' && aidAdv.total === 1 && aidAdv.kind === 'firstAid' &&
      aidAdv.mode === 'advantage' && aidAdv.kit === false && aidAdv.success === true && aidAdv.hp === 1,
    'first aid with Advantage: her friend tests WITS on 2d20kl, the card speaks as the friend, and a success brings her back to 1 Heart Point', aidAdv)
    await atZero()
    const aidEnter = (await aidShown(true)) ? await firstAidWith({ press: 'enter', uniform: 0.27 }) : null
    p.check(aidEnter?.cards === 1 && aidEnter.by === 'friend' && aidEnter.formula === '1d20' && aidEnter.total === 15 && aidEnter.mode === 'normal' &&
      aidEnter.success === false && aidEnter.hp === 0,
    "first aid's Enter takes Normal: one d20 against her friend's WITS, and a failed test leaves her at 0", aidEnter)
    // Still at 0 after the failed test (or put there again): the kit.
    await atZero()
    const aidKit = (await aidShown(true)) ? await firstAidWith({ press: 'normal', kit: true }) : null
    p.check(aidKit?.cards === 1 && aidKit.by === 'her' && aidKit.rolled === 0 && aidKit.kit === true && aidKit.success === true && aidKit.hp === 1,
      'first aid with a healing kit rolls nothing, its card spoken as her, and brings her back to 1 Heart Point', aidKit)
    const backAtOne = aidKit?.hp === 1 ? await aidShown(false) : null
    p.check(Boolean(shownAtZero) && Boolean(backAtOne), "at 0 Heart Points first aid takes the place of her bar's step down; back at 1, the step down is back", { shownAtZero, backAtOne })
    await deleteWithCards(page, helperId)
  } else p.check(false, 'a throwaway friend for first aid', { helperId })

  // Mishap follow-ups from a real Gift Dice roll (rolls.mjs rollGiftDice, its dialog skipped; mishap-rules.mjs
  // and rulebook/gifts.mjs MISHAPS; docs/design.md, Mishap follow-ups), where the check above made its card by
  // hand: her Gift set by its number in the GM's Gifts table (gift-view.mjs giftRows), two Gift Dice forced
  // to a double. A double 2 is a hurt on every Gift (a d4, no Armor off it: hers is set to 2 to show it); a
  // double 5 heals a d6 on the sixth Gift and draws a random spell on the fifth. The card's one button is
  // pressed with the follow-up's own die forced, then the same button element pressed again (a double click,
  // or a card not yet drawn again): the follow-up done, it must do nothing.
  // On a d6, core's ceil((1 - u) * 6) makes 0.75 a 2 and 0.25 a 5; 0.001 is any die's top face.
  const SIX = { 2: 0.75, 5: 0.25 }
  const followFromRoll = async ({ n, face, hp, die, read }) => {
    const key = await page.evaluate(async ({ n, giftView }) => {
      const { giftRows } = await import(giftView)
      return giftRows().find(r => r.n === n)?.key ?? null
    }, { n, giftView: systemScript('sheet/gift-view.mjs') })
    if (!key) return { keyed: false }
    await page.evaluate(({ id, key, off, hp }) => game.actors.get(id).update({ ...off, 'system.giftChoice.value': key, 'system.level.value': 2, 'system.hp.max': 9, 'system.hp.value': hp, 'system.armor.override': 2 }, { pcSilent: true }), { id, key, off: DICE_OFF, hp })
    const before = await markMessages(page)
    const rolled = await withDice(page, SIX[face], async () => {
      await page.evaluate(async ({ id, rolls }) => {
        const { rollGiftDice } = await import(rolls)
        await rollGiftDice(game.actors.get(id), { count: 2, ability: null })
      }, { id, rolls: systemScript('sheet/rolls.mjs') })
      return until(page, (before) => {
        const m = game.messages.contents.find(x => !before.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'gift-dice')
        if (!m || !document.querySelector(`.chat-log [data-message-id="${m.id}"] button.pc-mishap-follow`)) return null
        // The follow-ups by face, kind and die only: a Mishap's name is the GM's table's words.
        const follow = (m.getFlag('pumpkin-coach', 'follow') ?? []).map(f => `${f.face}:${f.kind}:${f.formula ?? f.dice ?? ''}${f.nearby ? ':nearby' : ''}`)
        return { mid: m.id, faces: (m.rolls?.[0]?.dice ?? []).flatMap(d => d.results.map(x => x.result)).join(','), follow: follow.join(' ') }
      }, before, { timeout: 10000 })
    })
    if (!rolled) return { keyed: true, rolled: null }
    const pressBefore = await markMessages(page)
    const marked = await withDice(page, die, async () => {
      await page.evaluate((mid) => {
        // Kept for the second press below.
        globalThis.__pcFollowButton = document.querySelector(`.chat-log [data-message-id="${mid}"] button.pc-mishap-follow`)
        globalThis.__pcFollowButton?.click()
      }, rolled.mid)
      // Marked once the follow-up has done its work and posted its cards, the die rolled while still forced.
      return until(page, (mid) => Boolean(game.messages.get(mid)?.getFlag('pumpkin-coach', 'followDone0')), rolled.mid, { timeout: 10000 })
    })
    const did = marked ? await until(page, read, { id, before: pressBefore }, { timeout: 8000 }) : null
    const againBefore = await markMessages(page)
    const hpThen = await page.evaluate((id) => game.actors.get(id).system.hp.value, id)
    await page.evaluate(() => globalThis.__pcFollowButton?.click())
    await page.waitForTimeout(scaled(1000))
    const again = await page.evaluate(({ id, before }) => {
      delete globalThis.__pcFollowButton
      return { posted: game.messages.contents.filter(x => !before.includes(x.id)).length, hp: game.actors.get(id).system.hp.value }
    }, { id, before: againBefore })
    return { keyed: true, rolled: { faces: rolled.faces, follow: rolled.follow }, done: Boolean(marked), did, again: { posted: again.posted, hpKept: again.hp === hpThen } }
  }
  // What each follow-up posted since the press, spoken as her, once drawn; counts, numbers and keys only.
  const readHurt = ({ id, before }) => {
    const fresh = game.messages.contents.filter(x => !before.includes(x.id) && x.speaker?.actor === id)
    const named = name => fresh.find(x => x.getFlag('pumpkin-coach', 'card')?.name === name)
    const roll = named('damage')
    const hit = named('damage-taken')
    if (!roll || !hit || !document.querySelector(`.chat-log [data-message-id="${roll.id}"] .pc-chat-damage`)) return null
    const data = hit.getFlag('pumpkin-coach', 'card').data ?? {}
    return {
      cards: fresh.length,
      formula: roll.rolls?.[0]?.formula ?? null,
      rolled: roll.rolls?.[0]?.total ?? null,
      mishap: roll.getFlag('pumpkin-coach', 'card').data?.sourceKey === 'mishap',
      taken: data.taken ?? null,
      armor: data.armor ?? null,
      hp: game.actors.get(id).system.hp.value,
      applied: (roll.getFlag('pumpkin-coach', 'damageApplied')?.applied ?? []).map(a => `${a.id === id ? 'her' : 'other'}:${a.taken}`).join(' ')
    }
  }
  const readHeal = ({ id, before }) => {
    const fresh = game.messages.contents.filter(x => !before.includes(x.id) && x.speaker?.actor === id)
    const named = name => fresh.find(x => x.getFlag('pumpkin-coach', 'card')?.name === name)
    const roll = named('item-roll')
    const heal = named('healed')
    if (!roll || !heal || !document.querySelector(`.chat-log [data-message-id="${roll.id}"] .pc-chat-item-roll`)) return null
    const data = heal.getFlag('pumpkin-coach', 'card').data ?? {}
    return {
      cards: fresh.length,
      formula: roll.rolls?.[0]?.formula ?? null,
      rolled: roll.rolls?.[0]?.total ?? null,
      mishap: roll.getFlag('pumpkin-coach', 'card').data?.sourceKey === 'mishap',
      healed: data.healed ?? null,
      hp: game.actors.get(id).system.hp.value,
      // The healing is put on her by the follow-up: its roll's card offers no Heal of its own.
      button: Boolean(document.querySelector(`.chat-log [data-message-id="${roll.id}"] .pc-heal-apply`))
    }
  }
  const readSpell = ({ id, before }) => {
    const fresh = game.messages.contents.filter(x => !before.includes(x.id) && x.speaker?.actor === id)
    const spell = fresh.find(x => x.getFlag('pumpkin-coach', 'card')?.name === 'spell')
    if (!spell || !document.querySelector(`.chat-log [data-message-id="${spell.id}"] .pc-chat-spell`)) return null
    const data = spell.getFlag('pumpkin-coach', 'card').data ?? {}
    // The spell's name is the GM's table's: only whether it has one.
    return { cards: fresh.length, source: data.source ?? null, dice: data.n ?? null, named: Boolean(String(data.spell ?? '').trim()) }
  }
  const onceOnly = r => r.done && r.again?.posted === 0 && r.again.hpKept
  const harmed = await followFromRoll({ n: 6, face: 2, hp: 9, die: 0.001, read: readHurt })
  p.check(harmed.keyed && harmed.rolled?.faces === '2,2' && harmed.rolled.follow === '2:damage:1d4' && harmed.did?.cards === 2 && harmed.did.formula === '1d4' && harmed.did.rolled === 4 &&
    harmed.did.mishap && harmed.did.taken === 4 && harmed.did.armor === 0 && harmed.did.hp === 5 && harmed.did.applied === 'her:4' && onceOnly(harmed),
  "a Gift Dice roll's double 2 brings its hurt as a button: pressed, it rolls a d4 to a damage card of hers, takes it off her Heart Points with no Armor off, is marked done, and a second press does nothing", harmed)
  const mended = await followFromRoll({ n: 6, face: 5, hp: 2, die: 0.25, read: readHeal })
  p.check(mended.keyed && mended.rolled?.faces === '5,5' && mended.rolled.follow === '5:heal:1d6' && mended.did?.cards === 2 && mended.did.formula === '1d6' && mended.did.rolled === 5 &&
    mended.did.mishap && mended.did.healed === 5 && mended.did.hp === Math.min(9, 2 + mended.did.rolled) && !mended.did.button && onceOnly(mended),
  'a double 5 on the sixth Gift brings its healing as a button: pressed, it rolls a d6 to a card of hers, heals her by it up to her maximum, is marked done, and a second press does nothing', mended)
  const conjured = await followFromRoll({ n: 5, face: 5, hp: 9, die: null, read: readSpell })
  p.check(conjured.keyed && conjured.rolled?.faces === '5,5' && conjured.rolled.follow === '5:spell:2' && conjured.did?.cards === 1 && conjured.did.source === 'mishap' &&
    conjured.did.dice === 2 && conjured.did.named && onceOnly(conjured),
  "a double 5 on the fifth Gift brings a random spell as a button: pressed, it posts a spell's card from the Mishap, is marked done, and a second press does nothing", conjured)
  await page.evaluate(({ id, was, gift, off }) => game.actors.get(id).update({ ...off, 'system.giftChoice.value': gift, 'system.hp.max': was.max, 'system.hp.value': was.hp, 'system.armor.override': was.override }, { pcSilent: true }),
    { id, was: herWas, gift: giftWas, off: DICE_OFF })

  // Her player's client joins here, not before: everything above runs with the GM's client alone, and the
  // held dice and the help below need a second one.
  const other = await p.pageAs(viewer.name)

  // Pluck under the lock, on her player's sheet (the user's ask, 2026-12-10: the steps work for players
  // even when locked, never past what was set while unlocked; docs/design.md, Pluck Points). On a throwaway
  // at level 2 her player owns, Pluck 1 of a ceiling of 2, the Bonus Die and a Level die spent: her player's
  // sheet draws every Heart Die enabled and her Pluck with its lock; + takes her to 2 and stops there, − takes
  // her to 0 and stops there, a crafted write of 5 is held at 2, and a click unticks her spent Bonus Die. With
  // the Pluck Points setting off, her player's sheet has no Pluck. She is deleted after.
  // Both forced above, so put back as found at the end: written directly here.
  await page.evaluate(async () => {
    await game.settings.set('pumpkin-coach', 'self-care', true)
    await game.settings.set('pumpkin-coach', 'self-care-award', false)
  })
  const freeId = await page.evaluate(async (tag) => {
    const a = await CONFIG.Actor.documentClass.create({ name: `${tag} free`, type: 'character', system: { level: { value: 2 }, extraDice: { heart: true }, pluck: { value: 1, max: 2 }, heartDice: { heart1: true, bonusHeart: true } } }, { pcSilent: true })
    return a?.id ?? null
  }, PROBE_TAG)
  if (freeId) {
    p.cleanup(() => deleteWithCards(page, freeId))
    await page.evaluate(({ id, user }) => game.actors.get(id).update({ [`ownership.${user}`]: 3 }), { id: freeId, user: viewer.id })
    // Her head as her player's client draws it.
    const freeView = () => other.evaluate((id) => {
      const el = document.querySelector(`.pc-sheet[id*="${id}"]`)
      if (!el) return null
      const boxes = [...el.querySelectorAll('.pc-head input[name^="system.heartDice."]')]
      const pluck = el.querySelector('.pc-head .pc-pluck')
      return {
        boxes: boxes.length,
        disabled: boxes.filter(i => i.disabled).length,
        // Every die says what a click does (dieAvailable/dieSpent, 2026-12-10); none says it is held or locked.
        tipped: boxes.filter(i => !['dieAvailable', 'dieSpent'].includes(i.closest('label')?.dataset.pcTip)).length,
        pluck: pluck
          ? {
              value: pluck.querySelector('.pc-pluck-value')?.textContent.trim(),
              lock: Boolean(pluck.querySelector('.pc-pluck-lock')),
              down: pluck.querySelector('.pc-pluck-step[data-step="-1"]')?.matches('[aria-disabled="true"]') ?? null,
              up: pluck.querySelector('.pc-pluck-step[data-step="1"]')?.matches('[aria-disabled="true"]') ?? null
            }
          : null
      }
    }, freeId)
    const storedPluck = () => page.evaluate((id) => ({ ...game.actors.get(id)._source.system.pluck }), freeId)
    const freePluckAt = (want) => until(other, ({ id, want }) => {
      const el = document.querySelector(`.pc-sheet[id*="${id}"] .pc-pluck .pc-pluck-value`)
      const s = game.actors.get(id).system.pluck
      return el?.textContent.trim() === String(want.value) && s.value === want.value && s.max === want.max ? true : null
    }, { id: freeId, want }, { timeout: 8000 })
    await until(other, (id) => game.actors.get(id)?.isOwner || null, freeId, { timeout: 10000 })
    await other.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), freeId)
    const freeSheet = other.locator(`.pc-sheet[id*="${freeId}"]`)
    await freeSheet.waitFor({ state: 'visible', timeout: scaled(15000) })
    const lockedView = await until(other, (id) => document.querySelectorAll(`.pc-sheet[id*="${id}"] .pc-head input[name^="system.heartDice."]`).length === 3 || null, freeId, { timeout: 10000 }) && await freeView()
    p.check(lockedView?.boxes === 3 && lockedView.disabled === 0 && lockedView.tipped === 0 && lockedView.pluck?.value === '1' && lockedView.pluck.lock &&
      lockedView.pluck.down === false && lockedView.pluck.up === false,
    "Pluck Points locked, her player's sheet draws every Heart Die enabled, none tipped as held, and her Pluck with its lock, both steps on", lockedView)
    const freeStep = sign => freeSheet.locator(`.pc-pluck .pc-pluck-step[data-step="${sign}"]`).first().click({ timeout: scaled(5000) })
    await freeStep(1)
    const atTop = await freePluckAt({ value: 2, max: 2 }) && await freeView()
    await freeStep(-1)
    await freePluckAt({ value: 1, max: 2 })
    await freeStep(-1)
    const atBottom = await freePluckAt({ value: 0, max: 2 }) && await freeView()
    p.check(atTop?.pluck?.up === true && atTop.pluck.down === false && atBottom?.pluck?.down === true && atBottom.pluck.up === false,
      'locked, her player raises her Pluck to her ceiling of 2, where + stops, and lowers it to 0, where − stops, her ceiling kept', { atTop, atBottom })
    // A crafted write from her player's client past the ceiling is held at it, the ceiling not raised.
    await other.evaluate((id) => game.actors.get(id).update({ 'system.pluck.value': 5, 'system.pluck.max': 5 }), freeId)
    const crafted = await until(page, (id) => game.actors.get(id)._source.system.pluck.value === 2 || null, freeId, { timeout: 8000 }) && await storedPluck()
    p.check(crafted?.value === 2 && crafted.max === 2, "locked, her player's crafted write of 5 is held at her ceiling of 2", crafted)
    // Every Heart Die is hers to tick and untick: a click unticks her spent Bonus Die.
    await freeSheet.locator('.pc-head label:has(input[name="system.heartDice.bonusHeart"])').first().click({ force: true, timeout: scaled(5000) })
    const unticked = await until(page, (id) => game.actors.get(id)._source.system.heartDice.bonusHeart === false || null, freeId, { timeout: 8000 })
    p.check(Boolean(unticked), 'her player unticks her spent Bonus Die by clicking it', unticked)
    // The Pluck Points setting off: her player's sheet redraws with no Pluck.
    await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care', false))
    const offView = await until(other, (id) => {
      const el = document.querySelector(`.pc-sheet[id*="${id}"]`)
      return el && el.querySelector('.pc-heart-dice') && !el.querySelector('.pc-pluck') ? true : null
    }, freeId, { timeout: 10000 })
    await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care', true))
    p.check(Boolean(offView), "with the Pluck Points setting off, her player's sheet has no Pluck", offView)
    await other.evaluate((id) => game.actors.get(id)?.sheet.close({ animate: false }), freeId)
    await deleteWithCards(page, freeId)
  } else p.check(false, 'a throwaway Princess for Pluck under the lock', { freeId })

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
  // The asking window a click on the card's button opens (the user's words, 2026-12-10): its title, its
  // callout, who spends the die (a line, or a pick), and its two buttons; null while none is open.
  const askWindow = '.application.pc-heart-help-dialog'
  const readAsk = (pg) => pg.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return null
    return {
      title: el.querySelector('.window-title')?.textContent.trim() ?? '',
      callout: el.querySelector('.window-content .pc-callout')?.textContent.trim() ?? '',
      pick: Boolean(el.querySelector('select[name="helper"]')),
      who: el.querySelector('.pc-heart-help-who')?.textContent.trim() ?? '',
      buttons: [...el.querySelectorAll('footer button')].map(b => b.textContent.trim())
    }
  }, askWindow)
  const asks = []
  // A click on the card's button, the Princess picked in the asking window, Roll it!, the d4 forced to 3:
  // the id of the test card posted again with the help on it, once the old one is gone and the new one drawn.
  const helpWith = (pg, testId, helperId) => withDice(pg, 0.27, async () => {
    await pg.locator(`.chat-log [data-message-id="${testId}"] [data-pc-heart-help]`).first().click()
    await pg.locator(askWindow).first().waitFor({ state: 'visible', timeout: scaled(8000) })
    asks.push(await readAsk(pg))
    const select = pg.locator(`${askWindow} select[name="helper"]`).first()
    if (await select.count()) await select.selectOption(helperId)
    await pg.locator(`${askWindow} button[data-action="roll"]`).first().click()
    return until(pg, ({ testId, helperId }) => {
      if (game.messages.get(testId)) return null
      const m = game.messages.contents.findLast(x => x.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test' && x.getFlag('pumpkin-coach', 'card').data?.helps?.some(h => h.actorId === helperId))
      return m && m === game.messages.contents.at(-1) && document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-virtue`) ? m.id : null
    }, { testId, helperId }, { timeout: 15000 })
  })
  const ids = { a: helpA, b: helpB, c: helpC }
  const failed = await testOn(0.27)
  const fresh0 = failed ? await cardState(page, failed, ids) : null
  p.check(fresh0?.button && !fresh0.offersA && fresh0.offersB && fresh0.helps === 0 && fresh0.short === 5, "a failed Virtue test's card offers Use Heart Die to help!, never with the roller herself, and says it is 5 points short", fresh0)
  const buttonWords = failed ? await page.evaluate((id) => document.querySelector(`.chat-log [data-message-id="${id}"] [data-pc-heart-help]`)?.textContent.trim() ?? null, failed) : null
  p.check(buttonWords === 'Use Heart Die to help!', 'the button reads Use Heart Die to help!', { buttonWords })
  // Cancel in the asking window: nothing is rolled or spent, and the card is the same.
  const cancelled = failed
    ? await (async () => {
      const before = await markMessages(page)
      const ticked = await page.evaluate((ids) => ids.map(i => Object.values(game.actors.get(i).system.heartDice).filter(Boolean).length), [helpB, helpC])
      await page.locator(`.chat-log [data-message-id="${failed}"] [data-pc-heart-help]`).first().click()
      await page.locator(askWindow).first().waitFor({ state: 'visible', timeout: scaled(8000) })
      const ask = await readAsk(page)
      await page.locator(`${askWindow} button[data-action="cancel"]`).first().click()
      await until(page, (sel) => (document.querySelector(sel) ? null : true), askWindow, { timeout: 5000 }).catch(() => null)
      await page.waitForTimeout(scaled(500))
      return page.evaluate(({ before, failed, ids, ticked, ask }) => ({
        ask,
        newCards: game.messages.contents.filter(m => !before.includes(m.id)).length,
        same: Boolean(game.messages.get(failed)),
        ticked: ids.map(i => Object.values(game.actors.get(i).system.heartDice).filter(Boolean).length),
        tickedBefore: ticked
      }), { before, failed, ids: [helpB, helpC], ticked, ask })
    })()
    : null
  p.check(cancelled?.ask?.title === 'Use Heart Die to help!' && cancelled.ask.callout === 'Check with GM first!' && cancelled.ask.buttons.join('|') === 'Roll it!|Cancel',
    'the click asks first, the GM too: Use Heart Die to help! titled, Check with GM first!, then Roll it! or Cancel', cancelled?.ask ?? null)
  p.check(cancelled?.newCards === 0 && cancelled.same && cancelled.ticked.join() === cancelled.tickedBefore.join(), 'Cancel rolls nothing, spends no die, and leaves the card as it was', cancelled)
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
  // The player was asked too: one Princess of theirs may help (C), so the window names her and picks nothing.
  const playerAsk = asks[1] ?? null
  p.check(playerAsk?.callout === 'Check with GM first!' && !playerAsk.pick && playerAsk.who.length > 0 && playerAsk.buttons.join('|') === 'Roll it!|Cancel',
    "a player's click asks the same, naming the one Princess who spends the die", { asks })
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
  // The button is drawn whatever dice are left (the user's bug, 2026-12-10). The player's C and D have every
  // Heart Die spent: the card still offers the button, and a click says nobody has a die to help with.
  const spentOut = await page.evaluate(async ({ c, d }) => {
    const spendAll = id => {
      const a = game.actors.get(id)
      return a.update({ 'system.heartDice': Object.fromEntries(Object.keys(a._source.system.heartDice ?? {}).map(k => [k, true])) }, { pcSilent: true })
    }
    await spendAll(c)
    await spendAll(d)
    return [c, d].every(id => Object.values(game.actors.get(id).system.heartDice).every(Boolean))
  }, { c: helpC, d: helpD })
  const dry = spentOut ? await testOn(0.27) : null
  const drySeen = dry ? await until(other, (id) => document.querySelector(`.chat-log [data-message-id="${id}"] .pc-chat-virtue`) ? true : null, dry, { timeout: 10000 }) : null
  const dryButton = drySeen ? await other.evaluate((id) => Boolean(document.querySelector(`.chat-log [data-message-id="${id}"] [data-pc-heart-help]`)), dry) : null
  let dryNote = null
  if (dryButton) {
    await other.evaluate(() => { globalThis.__pcHelpNotes = []; const warn = ui.notifications.warn.bind(ui.notifications); ui.notifications.warn = (m, o) => { globalThis.__pcHelpNotes.push(o?.localize ? game.i18n.localize(m) : m); return warn(m, o) } })
    await other.locator(`.chat-log [data-message-id="${dry}"] [data-pc-heart-help]`).first().click()
    dryNote = await until(other, () => (globalThis.__pcHelpNotes?.length ? { notes: globalThis.__pcHelpNotes, asked: Boolean(document.querySelector('.application.pc-heart-help-dialog')) } : null), null, { timeout: 8000 }).catch(() => null)
  }
  const wantNone = await page.evaluate(() => game.i18n.localize('PUMPKINCOACH.HeartHelp.NoneLeft'))
  p.check(spentOut && dryButton === true && dryNote?.notes?.includes(wantNone) && !dryNote.asked,
    'a failed test still offers Use Heart Die to help! to a player whose Princesses have spent every Heart Die; the click says none has a die left and asks nothing', { spentOut, dryButton, dryNote })
} catch (err) {
  await p.threw(err)
}
await p.finish()
