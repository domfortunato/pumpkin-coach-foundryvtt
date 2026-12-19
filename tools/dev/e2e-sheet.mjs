#!/usr/bin/env node
/* global CONFIG, game, document, window, Event, foundry, Hooks, getComputedStyle, ui */
// dev:sheet: the system's Princess sheet on a rolled Princess. It opens on Virtues, its pages a
// rail of icon tabs hung outside the frame, on the left unless the user's setting (or no room) moves it, her dice on a
// second rail beneath it, the head with the Virtues page only, a foot with the Theme and the pumpkin on
// every page; the Heart Dice sit in the head under Pronouns as d4s with a heart ending the row, and roll d4s; each Virtue's name
// carries the d20 that tests it, and its tip and examples come from the GM's Virtue Examples table; each Ailment's
// tip from the GM's Ailments table, the Ailments and Trauma one line across. Her Fairy Godmother heads the Gifts page
// (the Story page keeps the other five), the Gift chooser under it in creation mode, not the page's width, "<her name>'s
// Gift:" over her Gift's name, the Gift Dice under it as dice with gifts.
// Each page opens from the rail; the Gifts page shows the Gift from the GM's built tables (not the "not built" hint); a Virtue
// test and the Gift Dice, clicked, post the system's own chat cards (a natural 1 or 20, forced, wears
// its chip and hint); the tooltips go and come back
// with the client setting; the theme select restyles the sheet; the creation-mode wand adds and
// removes the Creation page; the print page is two sheets of paper, her Mishaps whole on the second,
// then her curses and a space for notes. A player with Observer
// permission sees the sheet with no dice or tests. The Special Abilities above her level are folded
// away. Her curses fold on the Special page ticks rows of the GM's Curses table, a tick puts the Cursed chip
// on the Virtues page, and the random curse ticks one and posts its card. A throwaway Princess's load ticks and
// unticks Weary and shows the Encumbered chip, Overloaded past double. An emptied Heart Points box goes back
// to its number; her Armor set from a token or typed in the shield's box is the value typed over it, and goes
// back to what she wears when it lands there (core's hook seeing the cleared value), writing nothing when
// nothing changes (the box then drawn back to her number); a page
// coming on in an open sheet (Creation, New level) sits under the head; an ability taken from another Gift
// names that Gift on the New level page and above the ability on the Gifts page; the picker with no row shown
// answers nothing. An NPC's long-named thing with a dice chip stays within the sheet. The GM's starting
// level makes a new Princess at it, the levels above 1 pending, her New level page waiting for Done Creating;
// her player has no level select, and a level the player sends is refused. The welcome's marks and links
// read on the parchment and its marks follow the core book's path. A fall to 0 Heart Points posts one
// Wounded prompt; only her owner rolls it, once; the wound is listed, a Rest ends it, its cross takes it
// off, and a cross takes the wound it was drawn for; with Damage and Wounds off the prompt has no Roll and
// none is made. The print page prints her fresh (nothing ticked, uses full, her Heart Points' Current blank
// to write in), no wider than its paper, a long name and the level line fitted, the Virtue names bold, only
// the Special Abilities she has reached, and one Talents section saying where each came from, a Princess
// with no Gift only her other talents; words typed in an open editor survive an outside update's redraw, on her
// sheet and an NPC's, and her pop-out and Attach; the HP + button keeps the focus through one, and the
// Bonus Die's toggle through its own. Her dice, what spends
// them and gives them back, damage and Heart Dice help are dev:dice's (e2e-dice.mjs). Settings it changes are
// put back as they were found. Counts and the system's own markup only.
import { PROBE_TAG, deleteWithCards, forceSetting, markMessages, messagesSince, systemScript, probe, probeUser, rolledPrincess, scaled, sweep, until, watchPage, withDice } from './lib.mjs'

// Five minutes and two more since review #8's checks (the print page, typing kept, focus, wounds), and
// one more since review #10's (typing kept through the pop-out and Attach, a toggle's focus).
const p = probe('dev:sheet', { watchdogMs: 480000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))
  const viewer = await probeUser(p, page, 'observer')
  const id = await rolledPrincess(p, page, 'sheet', { owner: null })
  if (!id) throw new Error('the generator made no Princess to open')
  await page.evaluate(({ id, user }) => game.actors.get(id).update({ [`ownership.${user}`]: 2 }), { id, user: viewer.id })

  await page.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), id)
  const sheet = page.locator('.pc-sheet').first()
  await sheet.waitFor({ state: 'visible', timeout: scaled(15000) })
  p.check(true, "the Princess's sheet opens as the system's sheet")

  // It opens on Virtues, the first page; its pages are a rail of icon tabs hung OUTSIDE the frame (Air
  // Bladder's), on the left unless this user moved it, with her three dice and the Attack's burst on a
  // second rail beneath; the
  // setting moves them without a render, and a side with no room hands them to the other.
  const rail = () => page.evaluate(() => {
    const frame = document.querySelector('.pc-sheet')
    const rails = frame?.querySelector(':scope > .window-content > .pc-rails')
    const nav = rails?.querySelector(':scope > nav.pc-tab-rail')
    const dice = rails?.querySelector(':scope > nav.pc-dice-rail')
    const f = frame?.getBoundingClientRect()
    const g = nav?.getBoundingClientRect()
    const d = dice?.getBoundingClientRect()
    return {
      active: frame?.querySelector('.pc-tab.active')?.dataset.tab ?? null,
      icons: nav ? [...nav.querySelectorAll('button[data-tab]')].filter(b => b.querySelector('i[inert]') && b.dataset.tooltipText && b.getAttribute('aria-label') && !b.textContent.trim()).length : 0,
      order: nav ? [...nav.querySelectorAll('button[data-tab]')].map(b => b.dataset.tab) : [],
      button: Math.round(nav?.querySelector('button[data-tab]')?.getBoundingClientRect().width ?? 0),
      die: Math.round(dice?.querySelector('button.pc-die')?.getBoundingClientRect().width ?? 0),
      purseGlyph: (() => { const i = nav?.querySelector('button[data-tab="purse"] i'); return i ? getComputedStyle(i, '::before').content.length > 2 : false })(),
      dice: dice ? dice.querySelectorAll('button.pc-die[data-action][data-tooltip-text]:not([data-action="attack"])').length : 0,
      attack: Boolean(dice?.querySelector('button.pc-die[data-action="attack"]:last-child')),
      diceBelow: g && d ? d.top >= g.bottom && Math.abs(d.left - g.left) <= 1 && d.width > 0 : null,
      diceOutside: f && d ? d.right <= f.left + 1 || d.left >= f.right - 1 : null,
      leftClass: Boolean(frame?.classList.contains('pc-rail-left')),
      outsideLeft: f && g ? g.right <= f.left + 1 && g.width > 0 : null,
      outsideRight: f && g ? g.left >= f.right - 1 && g.width > 0 : null
    }
  })
  const first = await rail()
  p.check(first.active === 'virtues', 'the sheet opens on Virtues', first.active)
  p.check(first.order.join() === 'virtues,gifts,purse,story,special', 'the rail runs Virtues, Gifts, Purse, Story, Special', first.order)
  p.check(first.button === 40 && first.die === 40 && first.purseGlyph, "the rail's pages and dice are 40px squares, the Purse's glyph drawn", { button: first.button, die: first.die, purseGlyph: first.purseGlyph })
  p.check(first.icons >= 5 && first.leftClass && first.outsideLeft === true, 'the pages are a rail of icon tabs hung outside the frame on the left', first)
  p.check(first.dice === 3 && first.attack && first.diceBelow === true && first.diceOutside === true, "her three dice, then the Attack's burst, are a second rail beneath the pages, outside the frame too", { dice: first.dice, attack: first.attack, below: first.diceBelow, outside: first.diceOutside })
  const renders = await page.evaluate(() => { const app = [...foundry.applications.instances.values()].find(a => a.element?.classList.contains('pc-sheet')); app.__pcRenders = 0; Hooks.on('renderPrincessSheet', () => { app.__pcRenders++ }); return 0 })
  const railWas = await forceSetting(p, page, 'sheet-rail', 'right')
  const moved = await until(page, () => !document.querySelector('.pc-sheet')?.classList.contains('pc-rail-left'), null, { timeout: 8000 })
  const right = await rail()
  const rerendered = await page.evaluate(() => [...foundry.applications.instances.values()].find(a => a.element?.classList.contains('pc-sheet'))?.__pcRenders ?? -1)
  p.check(moved && right.outsideRight === true && rerendered === renders, "the user's setting moves the rail to the right, without a render", { right, rerendered })
  // The right side with no room (the frame against the screen's right edge): the rail hangs on the left.
  const crowded = await page.evaluate(() => {
    const app = [...foundry.applications.instances.values()].find(a => a.element?.classList.contains('pc-sheet'))
    const was = { left: app.position.left, top: app.position.top }
    app.setPosition({ left: window.innerWidth - app.position.width - 4 })
    return was
  })
  await until(page, () => document.querySelector('.pc-sheet')?.classList.contains('pc-rail-left'), null, { timeout: 8000 })
  const fallback = await rail()
  await page.evaluate((was) => [...foundry.applications.instances.values()].find(a => a.element?.classList.contains('pc-sheet'))?.setPosition(was), crowded)
  p.check(fallback.outsideLeft === true, 'with no room on the right of the screen, the rail hangs on the left', fallback)
  // Back to the side it was found on (the left, as the first check saw it).
  await page.evaluate((was) => game.settings.set('pumpkin-coach', 'sheet-rail', was), railWas)
  await until(page, () => document.querySelector('.pc-sheet')?.classList.contains('pc-rail-left'), null, { timeout: 8000 })

  // What each Virtue is tested for, from the GM's table: a tip on its name and examples beside it.
  const virtues = await page.evaluate(() => [...document.querySelectorAll('.pc-sheet .pc-virtue')].map(v => ({
    d20: Boolean(v.querySelector('button.pc-roll .pc-d20-icon')),
    tip: (v.querySelector('.pc-roll')?.dataset.tooltipText ?? '').length,
    fromTable: Boolean(v.querySelector('.pc-roll')?.dataset.pcTipText),
    examples: (v.querySelector('.pc-virtue-examples')?.textContent.match(/[.!?](\s|$)/g) ?? []).length
  })))
  p.check(virtues.length === 3 && virtues.every(v => v.d20), 'each Virtue name has the d20 that tests it', virtues.map(v => v.d20))
  p.check(virtues.every(v => v.fromTable && v.tip > 0 && v.examples >= 2), "each Virtue's tip and examples come from the GM's Virtue Examples table", virtues.map(v => [v.tip > 0, v.examples]))

  // The first sheet's shape at the original width: a 140px portrait, the three Virtues side by side (68px
  // circles with the examples under the name), and beneath them the Heart Points bar with its fill and
  // steps, and the Ailments and Trauma as boxes.
  const layout = await page.evaluate((id) => {
    const el = document.querySelector('.pc-sheet')
    const vs = [...el.querySelectorAll('.pc-virtue')].map(v => v.getBoundingClientRect())
    const vbox = el.querySelector('.pc-virtues')?.getBoundingClientRect()
    const under = el.querySelector('.pc-under')?.getBoundingClientRect()
    const circle = el.querySelector('.pc-virtue .pc-circle')?.getBoundingClientRect()
    const first = el.querySelector('.pc-virtue')
    const name = first?.querySelector('.pc-roll')?.getBoundingClientRect()
    const ex = first?.querySelector('.pc-virtue-examples')?.getBoundingClientRect()
    const hp = el.querySelector('.pc-hp')?.getBoundingClientRect()
    const values = el.querySelector('.pc-hp-values')?.getBoundingClientRect()
    const fill = el.querySelector('.pc-hp-fill')?.getBoundingClientRect()
    const a = game.actors.get(id)
    const want = values ? Math.round(values.width * Math.min(1, (Number(a.system.hp.value) || 0) / (Number(a.system.hp.max) || 1))) : -1
    const face = sel => getComputedStyle(el.querySelector(sel))
    return {
      width: Math.round(el.getBoundingClientRect().width),
      text: face('.window-content').fontSize,
      label: face('.pc-label').fontSize,
      labelVariant: face('.pc-label').fontVariant,
      virtueName: face('.pc-roll').fontSize,
      circle: circle ? Math.round(circle.width) : null,
      examplesBelow: name && ex ? ex.top >= name.bottom - 1 : null,
      hp: hp ? Math.round(hp.height) : null,
      fillOk: fill ? Math.abs(Math.round(fill.width) - want) <= 2 : null,
      columns: vs.length === 3 && Math.abs(vs[0].top - vs[1].top) <= 1 && Math.abs(vs[1].top - vs[2].top) <= 1 && vs[0].right <= vs[1].left + 1 && vs[1].right <= vs[2].left + 1,
      underBelow: under && vbox ? under.top >= vbox.bottom - 1 : null,
      ailments: el.querySelectorAll('.pc-ailments .pc-box input[type="checkbox"]').length,
      statesLine: (() => {
        const a = el.querySelector('.pc-states .pc-ailments')?.getBoundingClientRect()
        const t = el.querySelector('.pc-states .pc-trauma')?.getBoundingClientRect()
        return Boolean(a && t && under) && a.top >= under.bottom - 1 && Math.abs(a.top + a.height / 2 - (t.top + t.height / 2)) <= 4 && t.left >= a.right - 1
      })(),
      ailmentTips: [...el.querySelectorAll('.pc-ailments .pc-state-box')].filter(b => (b.dataset.pcTipText ?? '').length > 10).length,
      hpTip: (el.querySelector('.pc-hp')?.dataset.pcTipText ?? '').length > 20,
      trauma: el.querySelectorAll('.pc-trauma .pc-box input[type="checkbox"]').length,
      portrait: Math.round(el.querySelector('.pc-portrait-img')?.getBoundingClientRect().width ?? 0),
      heartInHead: (() => {
        const block = el.querySelector('.pc-head .pc-identity > .pc-heart-dice')
        const line = el.querySelector('.pc-head .pc-pronouns-field')?.getBoundingClientRect()
        return Boolean(block && line) && block.getBoundingClientRect().top >= line.bottom - 1
      })(),
      looksInHead: (() => {
        const looks = el.querySelector('.pc-head .pc-identity > .pc-appearance-field prose-mirror[name="system.appearance"]')?.getBoundingClientRect()
        const line = el.querySelector('.pc-head .pc-pronouns-field')?.getBoundingClientRect()
        const dice = el.querySelector('.pc-head .pc-heart-dice')?.getBoundingClientRect()
        return Boolean(looks && line && dice) && looks.top >= line.bottom - 1 && looks.bottom <= dice.top + 1
      })(),
      looksOffPurse: !el.querySelector('.pc-tab-purse prose-mirror[name="system.appearance"]'),
      heartTip: el.querySelector('.pc-head .pc-heart-dice .pc-dice-title')?.dataset.pcTip ?? null,
      heartTipWant: 'heartDice',
      noHeartHint: !el.querySelector('.pc-heart-hint'),
      heartOneLine: (() => {
        const box = q => el.querySelector(`.pc-head .pc-heart-dice ${q}`)?.getBoundingClientRect()
        const [t, b, g] = [box('.pc-heart-top .pc-dice-title'), box('.pc-heart-top .pc-roll-heart'), box('.pc-heart-groups')]
        const mid = r => r.top + r.height / 2
        return Boolean(t && b && g) && Math.abs(mid(t) - mid(b)) <= 8 && b.left >= t.right - 1 && g.top >= Math.max(t.bottom, b.bottom) - 1
      })(),
      hearts: el.querySelectorAll('.pc-head .pc-heart-die .pc-die-face i.fa-dice-d4').length,
      heartEmblem: el.querySelectorAll('.pc-head .pc-heart-dice .pc-dice-row > i.pc-dice-emblem.fa-heart:first-child').length,
      nameSize: getComputedStyle(el.querySelector('.pc-head input.pc-name')).fontSize,
      armorLevel: (() => {
        const s = el.querySelector('.pc-shield')?.getBoundingClientRect()
        const b = el.querySelector('.pc-hp')?.getBoundingClientRect()
        return s && b ? Math.round(Math.abs((s.top + s.height / 2) - (b.top + b.height / 2))) : null
      })(),
      storyIcon: Boolean(document.querySelector('.pc-sheet nav.pc-tab-rail [data-tab="story"] i.fa-book-heart')),
      heartBoxes: el.querySelectorAll('.pc-head .pc-heart-die input[type="checkbox"][name^="system.heartDice."]').length,
      // Only her dice are drawn: her level's, and the extra one when it is hers.
      heartWant: Math.min(4, Number(game.actors.get(id).system.level?.value) || 1) + el.querySelectorAll('.pc-head .pc-heart-dice .pc-extra-die').length,
      heartRoll: Boolean(el.querySelector('.pc-head .pc-heart-dice button[data-action="rollHeartDice"]')),
      noSlots: !el.querySelector('.pc-slots-line'),
      hpWord: el.querySelector('.pc-hp-word')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.HeartPoints'),
      hpWordFits: (() => { const w = el.querySelector('.pc-hp-label'); return w ? w.scrollWidth <= w.clientWidth + 1 : false })(),
      headSelects: el.querySelectorAll('.pc-head select:not([name="system.level.value"])').length,
      levelSelect: el.querySelectorAll('.pc-head select[name="system.level.value"]').length,
      // The level's number at the label's size (the user's ask, 2026-12-09), the row no taller for it.
      levelSize: getComputedStyle(el.querySelector('.pc-head select[name="system.level.value"]') ?? el).fontSize,
      levelRow: (() => {
        const lv = el.querySelector('.pc-head .pc-level-field')?.getBoundingClientRect()
        const pr = el.querySelector('.pc-head .pc-pronouns-field')?.getBoundingClientRect()
        return lv && pr ? Math.round(lv.height - pr.height) : null
      })()
    }
  }, id)
  p.check(layout.width === 700 && layout.circle === 88 && layout.examplesBelow === true, "the first sheet's shape at its width: 700 wide, 88px Virtue circles, the examples under the name", layout)
  p.check(layout.columns === true && layout.underBelow === true && layout.portrait === 140, 'the three Virtues stand side by side with the rest beneath, and the portrait is 140px', layout)
  p.check(layout.hp === 56 && layout.fillOk === true && layout.ailments === 3 && layout.trauma === 3, 'the Heart Points bar is 56px with its fill, and the Ailments and Trauma are boxes', layout)
  p.check(layout.statesLine === true, 'the Ailments and then the Trauma run one line across, under the bar and Armor', layout.statesLine)
  p.check(layout.ailmentTips === 3, "each Ailment's tip (what it does, how it ends) comes from the GM's Ailments table", layout.ailmentTips)
  p.check(layout.hpTip, "the Heart Points bar's tip (what they are) comes from the GM's Heart Points table", layout.hpTip)
  p.check(layout.text === '15px' && layout.label === '20px' && layout.labelVariant === 'normal' && layout.virtueName === '34px', "the type is the system's 15px, with 20px labels (no small caps) and 34px Virtue names", layout)
  p.check(layout.heartInHead && layout.heartBoxes === layout.heartWant && layout.hearts >= layout.heartWant && layout.heartEmblem === 1 && layout.heartRoll, 'the Heart Dice sit in the head under Pronouns: a heart before the title, a d4 for each die she has, and their roll', layout)
  p.check(layout.looksInHead && layout.looksOffPurse && layout.heartTip === layout.heartTipWant && layout.noHeartHint, "her appearance sits in the head between Pronouns and the Heart Dice, not on the Purse, and the Heart Dice say their rule in the title's tooltip", layout)
  p.check(parseFloat(layout.nameSize) <= 40 && parseFloat(layout.nameSize) >= 15 && layout.armorLevel !== null && layout.armorLevel <= 4 && layout.storyIcon, 'the name is 40px (less for a long name, shrunk to fit), the Armor shield sits level with the Heart Points bar, and the Story page is the book with a heart', layout)
  p.check(layout.heartOneLine, 'the Heart Dice are the title and Roll on one line, over the dice in their groups', layout.heartOneLine)
  p.check(layout.noSlots && layout.hpWord && layout.hpWordFits && layout.headSelects === 0 && layout.levelSelect === 1, "the bar says Heart Points whole, the slots line is gone, and the head's one select is the GM's level", layout)
  p.check(layout.levelSize === layout.label && layout.levelRow !== null && layout.levelRow <= 0, "the GM's level select is at the label's 20px, and the Level field is no taller than Pronouns", { levelSize: layout.levelSize, label: layout.label, levelRow: layout.levelRow })
  // A long name shrinks to fit its bar, and the bar keeps its height. Typed only (an input event, never
  // a change), so nothing is written: the sheet submits on change.
  const fitted = await page.evaluate(async () => {
    const input = document.querySelector('.pc-sheet .pc-head input.pc-name')
    const was = input.value
    const height = input.offsetHeight
    const size = parseFloat(getComputedStyle(input).fontSize)
    const type = async text => {
      input.value = text
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await globalThis.__pcSleep(50)
      return { size: parseFloat(getComputedStyle(input).fontSize), fits: input.scrollWidth <= input.clientWidth, height: input.offsetHeight }
    }
    const long = await type('Princess Clementine Marmalade-Buttercup of the Lower Pantry')
    const back = await type(was)
    return { long, back, height, size }
  })
  p.check(fitted.long.size < 40 && fitted.long.size >= 15 && fitted.long.fits && fitted.long.height === fitted.height && fitted.long.size < fitted.size && fitted.back.size === fitted.size, 'a long name shrinks to fit its bar, the bar keeps its height, and her own name is its own size again', fitted)
  const stepped = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const was = Number(a.system.hp.value) || 0
    document.querySelector('.pc-sheet .pc-hp-step[data-step="-1"]').click()
    await globalThis.__pcUntil(() => Number(a.system.hp.value) !== was, 5000)
    const now = Number(a.system.hp.value)
    await a.update({ 'system.hp.value': was })
    return { was, now }
  }, id)
  p.check(stepped.now === Math.max(0, stepped.was - 1), "the bar's minus step takes one Heart Point", stepped)
  // An emptied Heart Points box writes nothing (an emptied number box keeps what it held), and the sheet
  // draws the box again with her number in it rather than leaving it blank (form-numbers.mjs).
  const hpBox = `.pc-sheet[id*="${id}"] input[name="system.hp.value"]`
  const hpHeld = await page.evaluate((sel) => {
    const input = document.querySelector(sel)
    if (!input) return null
    const v = Number(input.value)
    input.value = ''
    input.dispatchEvent(new Event('change', { bubbles: true }))
    return v
  }, hpBox)
  const hpBack = hpHeld === null
    ? null
    : await until(page, ({ sel, id, v }) => (document.querySelector(sel)?.value === String(v) && game.actors.get(id)._source.system.hp.value === v) || null, { sel: hpBox, id, v: hpHeld }, { timeout: 8000 })
  p.check(hpHeld !== null && Boolean(hpBack), 'an emptied Heart Points box goes back to its number on the sheet, not left blank',
    { box: hpHeld !== null, shown: await page.evaluate((sel) => document.querySelector(sel)?.value ?? null, hpBox), held: hpHeld })
  // The bar's steps: 40px signs on hearts, at the label's two edges; and no pointer at an unbuilt Ailments table here.
  const steps = await page.evaluate(() => {
    const label = document.querySelector('.pc-sheet .pc-hp-label')?.getBoundingClientRect()
    const [minus, plus] = [...document.querySelectorAll('.pc-sheet .pc-hp-step')].map(b => b.getBoundingClientRect())
    return {
      size: minus ? Math.round(minus.width) : 0,
      hearts: document.querySelectorAll('.pc-sheet .pc-hp-step i.fa-heart.pc-step-heart').length,
      // The hearts hug the words: each within 12px of them, on either side.
      edges: (() => { const w = document.querySelector('.pc-sheet .pc-hp-word')?.getBoundingClientRect(); return Boolean(label && minus && plus && w) && minus.right <= w.left + 1 && w.left - minus.right <= 12 && plus.left >= w.right - 1 && plus.left - w.right <= 12 })(),
      unbuilt: Boolean(document.querySelector('.pc-sheet .pc-ailments-unbuilt'))
    }
  })
  p.check(steps.size === 40 && steps.hearts === 2 && steps.edges && !steps.unbuilt, "the bar's steps are 40px signs on hearts close to its words, and the built Ailments table needs no pointer", steps)
  // Everything she carries counts as worn (EQUIP_TOGGLE off, docs/design.md, Armor): no row has the
  // equip hand or is bold, and the item sheet has no Equipped tick. Her Armor is her best body armor
  // plus her best shield, at most 3: light then heavy carried give 2 (they never stack), a shield makes
  // 3, a second shield adds nothing, and two shields alone give 1. A value typed over it wins and shows
  // the circular arrow, which gives it back, and may go past 3. The shield sits right of the word. Her
  // own armor is set to Armor 0 for the check and given back after.
  const armored = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const sheet = () => document.querySelector(`.pc-sheet[id*="${id}"]`)
    const until = fn => globalThis.__pcUntil(fn, 5000).then(Boolean)
    // A click while the sheet draws again (the load ticks Weary as things come and go) can be lost:
    // press again, up to three times, until the state it should bring is there. `tries` says how many
    // presses each took, or what she had when three did nothing.
    const tries = {}
    const state = () => ({ value: Number(a.system.armor.value), worn: a.system.armor.worn, armor: a.items.filter(i => (Number(i.system.armor) || 0) > 0).map(i => i.name) })
    const press = async (key, button, done) => {
      for (let n = 1; n <= 3; n++) {
        button()?.click()
        await globalThis.__pcUntil(done, 2500)
        if (done()) { tries[key] = n; return true }
      }
      tries[key] = { failed: state() }
      return false
    }
    const armorIs = n => until(() => Number(a.system.armor.value) === n)
    const make = async (name, armor) => (await a.createEmbeddedDocuments('Item', [{ name, type: 'item', system: { armor } }]))[0]
    await a.update({ 'system.armor.override': null })
    const own = a.items.filter(i => (Number(i.system.armor) || 0) > 0).map(i => ({ _id: i.id, 'system.armor': i.system.armor }))
    if (own.length) await a.updateEmbeddedDocuments('Item', own.map(o => ({ _id: o._id, 'system.armor': 0 })))
    const made = []
    const out = {}
    try {
      // With no armor, her Gift's Armor if it gives one (a rolled Princess's Gift may), else 0.
      out.base = a.system.armor.fromGift ? Number(a.system.armor.value) : 0
      out.none = await armorIs(out.base)
      made.push(await make('Pan armor', 1))
      out.light = await armorIs(1)
      made.push(await make('Pot armor', 2))
      out.heavy = await armorIs(2)
      made.push(await make('Lid shield', 1))
      out.withShield = await armorIs(3)
      // A shield made with no Armor takes a shield's; a second shield adds nothing.
      const tray = await make('Tray shield', 0)
      made.push(tray)
      out.trayArmor = Number(a.items.get(tray.id).system.armor) === 1
      out.twoShields = await armorIs(3)
      await until(() => made.every(m => sheet()?.querySelector(`[data-item-id="${m.id}"]`)))
      const rows = made.map(m => sheet()?.querySelector(`[data-item-id="${m.id}"]`))
      out.noHand = rows.every(Boolean) && !sheet()?.querySelector('button.pc-equip, [data-action="itemEquip"]')
      out.notBold = rows.every(r => r && !r.classList.contains('pc-is-equipped') && Number(getComputedStyle(r.querySelector('.pc-item-title')).fontWeight) < 600)
      await a.update({ 'system.armor.override': 0 })
      out.typed = await until(() => Number(a.system.armor.value) === 0 && sheet()?.querySelector('.pc-shield.pc-armor-overridden .pc-armor-reset'))
      out.back = await press('back', () => sheet()?.querySelector('.pc-armor-reset'), () => a.system.armor.override === null && Number(a.system.armor.value) === 3 && !sheet()?.querySelector('.pc-armor-reset'))
      const label = sheet()?.querySelector('.pc-armor-row > .pc-label')?.getBoundingClientRect()
      const shield = sheet()?.querySelector('.pc-armor-row > .pc-shield')?.getBoundingClientRect()
      out.shieldRight = Boolean(label && shield) && shield.left >= label.right - 1
      await a.update({ 'system.armor.override': 5 })
      out.stepsPast = await armorIs(5)
      await a.update({ 'system.armor.override': null })
      // The item sheet of a shield: no Equipped tick.
      const lid = made.find(m => m.name === 'Lid shield')
      await lid.sheet.render({ force: true })
      const itemSheet = () => document.querySelector(`.pc-item-sheet[id*="${lid.id}"]`)
      out.itemSheet = await until(() => itemSheet()?.querySelector('input[name="system.armor"]'))
      out.noTick = out.itemSheet && !itemSheet().querySelector('input[name="system.equipped"]')
      await lid.sheet.close()
      // The two body armors gone, the two shields alone give 1.
      await a.deleteEmbeddedDocuments('Item', made.filter(m => !/shield/i.test(m.name)).map(m => m.id))
      out.shieldsAlone = await armorIs(1)
      out.tries = tries
      out.end = state()
    } finally {
      const left = made.map(m => m.id).filter(i => a.items.has(i))
      if (left.length) await a.deleteEmbeddedDocuments('Item', left)
      if (own.length) await a.updateEmbeddedDocuments('Item', own)
    }
    return out
  }, id)
  p.check(['noHand', 'notBold', 'itemSheet', 'noTick'].every(k => armored[k]), 'everything she carries counts as worn: no row has the equip hand or is bold, and the item sheet has no Equipped tick', armored)
  p.check(['none', 'light', 'heavy', 'withShield', 'trayArmor', 'twoShields', 'shieldsAlone'].every(k => armored[k]), 'her Armor is her best body armor and her best shield, of what she carries, at most 3; a shield made with no Armor takes a shield\'s', armored)
  p.check(['typed', 'back', 'shieldRight', 'stepsPast'].every(k => armored[k]), 'a value typed over her Armor shows the circular arrow, which gives it back, and may go past 3; the shield is right of the word', armored)
  // The shield's steps: + sets her Armor by hand one over what she carries gives (the circular arrow
  // shows), - back onto it gives it back (no arrow), and - at 0 stays 0.
  const armorSteps = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const sheet = () => document.querySelector(`.pc-sheet[id*="${id}"]`)
    const until = fn => globalThis.__pcUntil(fn, 5000).then(Boolean)
    const step = n => sheet()?.querySelector(`.pc-armor-row button.pc-armor-step[data-step="${n}"]`)
    await a.update({ 'system.armor.override': null })
    const base = Number(a.system.armor.value) || 0
    const result = { steps: Boolean(step(-1) && step(1)), order: Boolean(step(-1)?.nextElementSibling?.classList.contains('pc-shield') && step(1)?.previousElementSibling?.classList.contains('pc-shield')) }
    step(1).click()
    result.up = await until(() => Number(a.system.armor.value) === base + 1 && a.system.armor.override === base + 1 && sheet()?.querySelector('.pc-armor-reset'))
    await until(() => step(-1))
    step(-1).click()
    result.back = await until(() => a.system.armor.override === null && Number(a.system.armor.value) === base && !sheet()?.querySelector('.pc-armor-reset'))
    await a.update({ 'system.armor.override': 0 })
    await until(() => Number(a.system.armor.value) === 0 && step(-1))
    step(-1).click()
    await globalThis.__pcSleep(400)
    result.floor = Number(a.system.armor.value) === 0
    await a.update({ 'system.armor.override': null })
    const row = sheet()?.querySelector('.pc-armor-row')
    result.fits = Boolean(row) && row.scrollWidth <= row.clientWidth + 1
    return result
  }, id)
  p.check(Object.values(armorSteps).every(Boolean), "the shield's - and + step her Armor by hand, back onto what she carries gives clears the override, never below 0, and the row still fits", armorSteps)
  // A number typed in the shield's box (the maintainer's ruling, 2026-12-04; docs/design.md, A Princess's
  // Armor): what she wears, typed over a value set by hand, clears it (the shield not dashed, no arrow), as
  // the token and the steps do; any other number is kept as typed; an emptied box gives it back; and a
  // number that changes nothing writes nothing, the box drawn back to the Armor she shows (a typed fraction
  // does not stay in it). A weightless sauce pot of Armor 2 is carried for the check, so what she wears is 2 or 3.
  const typedArmor = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const sheet = () => document.querySelector(`.pc-sheet[id*="${id}"]`)
    const until = fn => globalThis.__pcUntil(fn, 5000).then(Boolean)
    const box = () => sheet()?.querySelector('input.pc-armor-input')
    const dashed = () => Boolean(sheet()?.querySelector('.pc-shield.pc-armor-overridden'))
    const arrow = () => Boolean(sheet()?.querySelector('.pc-armor-reset'))
    const type = text => {
      const input = box()
      if (!input) return false
      input.value = text
      input.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }
    await a.update({ 'system.armor.override': null })
    const [pot] = await a.createEmbeddedDocuments('Item', [{ name: 'Sauce pot armor', type: 'item', system: { armor: 2, weight: 0 } }])
    const out = {}
    try {
      const worn = Number(a.system.armor.worn) || 0
      out.worn = worn >= 2 && a.system.armor.override === null
      // A value set by hand over it, then what she wears typed: cleared.
      await a.update({ 'system.armor.override': worn + 1 })
      out.pinned = await until(() => box()?.value === String(worn + 1) && dashed() && arrow())
      out.typedWorn = type(String(worn)) && await until(() => a.system.armor.override === null && Number(a.system.armor.value) === worn && !dashed() && !arrow() && box()?.value === String(worn))
      // Another number typed: kept as typed, the shield dashed and the arrow shown.
      out.typedOther = type(String(worn + 2)) && await until(() => a.system.armor.override === worn + 2 && dashed() && arrow() && box()?.value === String(worn + 2))
      // An emptied box gives it back.
      out.emptied = type('') && await until(() => a.system.armor.override === null && !dashed() && !arrow() && box()?.value === String(worn))
      // What she wears, typed as a fraction with nothing set by hand: no write, and the box shows her number again.
      let writes = 0
      const onUpdate = Hooks.on('updateActor', doc => { if (doc.id === id) writes++ })
      const typed = type(`${worn}.5`)
      const shown = await until(() => box()?.value === String(worn))
      await globalThis.__pcSleep(300)
      Hooks.off('updateActor', onUpdate)
      out.noWrite = typed && shown && writes === 0 && a.system.armor.override === null && !dashed()
    } finally {
      await a.update({ 'system.armor.override': null })
      if (a.items.has(pot.id)) await a.deleteEmbeddedDocuments('Item', [pot.id])
    }
    return out
  }, id)
  p.check(Object.values(typedArmor).every(Boolean), "her Armor typed in the shield's box: what she wears clears a value set by hand (not dashed, no arrow), another number is kept as typed, an emptied box gives it back, and a number that changes nothing writes nothing and is drawn back to hers", typedArmor)
  // Her Armor set from a token (core's HUD or a bar set to Armor, PumpkinActor modifyTokenAttribute): it
  // goes in as the value typed over it, 0 included, and a change of so many counts from the Armor she
  // shows. A number that lands on what she wears clears it instead, as the shield's steps do, and one that
  // would change nothing writes nothing (system-fields.mjs armorOverrideFor; the maintainer's ruling,
  // 2026-12-04; docs/design.md, A Princess's Armor); core's hook sees the write it will make. A write of the
  // stored value alone pins nothing (data/models.mjs migrateData skips a partial). A weightless pot of
  // Armor 2 is carried for the check, so what she wears is 2 or 3 and 0 lies below it.
  const tokenArmor = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const sheet = () => document.querySelector(`.pc-sheet[id*="${id}"]`)
    const until = fn => globalThis.__pcUntil(fn, 5000).then(Boolean)
    await a.update({ 'system.armor.override': null })
    await a.update({ 'system.armor.value': 3 })
    const out = { partial: a.system.armor.override === null }
    const lands = {}
    const [pot] = await a.createEmbeddedDocuments('Item', [{ name: 'Stock pot armor', type: 'item', system: { armor: 2, weight: 0 } }])
    let worn = null
    try {
      worn = Number(a.system.armor.worn) || 0
      lands.worn = worn >= 2 && a.system.armor.override === null
      // One over: the value typed over it, the circular arrow shown.
      await a.modifyTokenAttribute('armor.value', worn + 1, false, false)
      lands.over = a.system.armor.override === worn + 1 && await until(() => sheet()?.querySelector('.pc-armor-reset'))
      // Back onto what she wears: cleared, the arrow gone, and core's hook saw the clearing write.
      let saw = null
      const once = Hooks.once('modifyTokenAttribute', (_data, updates) => { saw = { ...updates } })
      await a.modifyTokenAttribute('armor.value', worn, false, false)
      Hooks.off('modifyTokenAttribute', once)
      lands.cleared = a.system.armor.override === null && Number(a.system.armor.value) === worn && await until(() => !sheet()?.querySelector('.pc-armor-reset'))
      lands.hook = Boolean(saw) && Object.keys(saw).join() === 'system.armor.override' && saw['system.armor.override'] === null
      // A change of so many that lands on it clears it too.
      await a.modifyTokenAttribute('armor.value', worn + 1, false, false)
      await a.modifyTokenAttribute('armor.value', -1, true, false)
      lands.stepBack = a.system.armor.override === null
      // What she wears, with nothing typed over it: no write, no hook.
      let writes = 0
      let hooked = 0
      const onUpdate = Hooks.on('updateActor', doc => { if (doc.id === id) writes++ })
      const onHook = Hooks.on('modifyTokenAttribute', () => { hooked++ })
      await a.modifyTokenAttribute('armor.value', worn, false, false)
      await globalThis.__pcSleep(300)
      Hooks.off('updateActor', onUpdate)
      Hooks.off('modifyTokenAttribute', onHook)
      lands.noWrite = writes === 0 && hooked === 0 && a.system.armor.override === null
      // The value typed over it, and 0 below what she wears kept as 0.
      await a.modifyTokenAttribute('armor.value', 2, true, false)
      out.delta = a.system.armor.override === worn + 2
      await a.modifyTokenAttribute('armor.value', 0, false, false)
      out.zero = a.system.armor.override === 0 && Number(a.system.armor.value) === 0
      await a.modifyTokenAttribute('armor.value', 1, true, false)
      out.fromZero = a.system.armor.override === 1
    } finally {
      await a.update({ 'system.armor.override': null })
      if (a.items.has(pot.id)) await a.deleteEmbeddedDocuments('Item', [pot.id])
    }
    return { out, lands, worn }
  }, id)
  p.check(Object.values(tokenArmor.out).every(Boolean), 'her Armor set from a token goes in as the value typed over it, 0 below what she wears included, and a change of so many counts from what she shows; a write of the stored value pins nothing', tokenArmor)
  p.check(Object.values(tokenArmor.lands).every(Boolean), 'set from a token onto what she wears, her Armor goes back to it (no arrow), core\'s hook seeing the cleared value, a change of so many landing there too; with nothing typed over it, that number writes nothing', tokenArmor)
  // Encumbrance (encumbrance.mjs) on a throwaway Princess of RESOLVE 2: three things of weight 1 put her
  // over, so Weary is ticked by the load (its flag set), the Encumbered chip shows on the Virtues page's
  // line of states and the Purse tells the rule; one deleted, Weary and the chip go. A Weary ticked by
  // hand survives a thing added and deleted. Past double (4) the chip reads Overloaded in red, the
  // Purse's count is red and this client is warned. Weary unticked by hand while she is over stays so
  // through a weightless thing added, and a thing with weight ticks it again. The chip opens the Purse. With the setting off the
  // note and the chip are gone. Counts and classes only.
  const loaded = await page.evaluate(async (tag) => {
    const wait = fn => globalThis.__pcUntil(fn, 5000).then(Boolean)
    // On for the check, and put back as it was found after.
    const was = game.settings.get('pumpkin-coach', 'encumbrance')
    if (!was) await game.settings.set('pumpkin-coach', 'encumbrance', true)
    const a = await CONFIG.Actor.documentClass.create({ name: `${tag} load`, type: 'character', system: { virtues: { resolve: { value: 2 } } } }, { pcSilent: true })
    const result = { id: a.id }
    const warned = []
    const warn = ui.notifications.warn
    ui.notifications.warn = function (message, options) { warned.push(message); return warn.call(this, message, options) }
    try {
      await a.sheet.render({ force: true })
      const el = () => a.sheet.element
      const weary = () => Boolean(a.system.ailments.weary)
      const flag = () => Boolean(a.getFlag('pumpkin-coach', 'wearyFromLoad'))
      const chip = () => el()?.querySelector('.pc-tab-virtues .pc-states button.pc-load-chip[data-action="openPurse"]')
      const foot = () => el()?.querySelector('.pc-tab-purse .pc-load-foot')
      const spoons = n => Array.from({ length: n }, (_, i) => ({ name: `${tag} spoon ${i + 1}`, type: 'item', system: { weight: 1, quantity: 1 } }))
      const three = await a.createEmbeddedDocuments('Item', spoons(3))
      result.over = { weary: await wait(weary), flag: flag(), chip: await wait(chip), plain: !chip()?.classList.contains('pc-overloaded'), note: Boolean(el()?.querySelector('.pc-tab-purse .pc-load-note')), amber: Boolean(foot()?.classList.contains('pc-tone-warn')) }
      await three[2].delete()
      result.lighter = { weary: await wait(() => !weary()), flag: !flag(), chip: await wait(() => !chip()) }
      await a.update({ 'system.ailments.weary': true })
      const [extra] = await a.createEmbeddedDocuments('Item', spoons(1))
      await globalThis.__pcSleep(500)
      await extra.delete()
      await globalThis.__pcSleep(500)
      result.byHand = { weary: weary(), flag: !flag() }
      await a.update({ 'system.ailments.weary': false })
      await a.createEmbeddedDocuments('Item', spoons(3))
      result.overloaded = { weary: await wait(weary), red: await wait(() => chip()?.classList.contains('pc-overloaded')), foot: Boolean(foot()?.classList.contains('pc-tone-alert')), warned: warned.filter(m => m === 'PUMPKINCOACH.Load.Overloaded').length }
      await a.update({ 'system.ailments.weary': false })
      await a.createEmbeddedDocuments('Item', [{ name: `${tag} feather`, type: 'item', system: { weight: 0, quantity: 1 } }])
      await globalThis.__pcSleep(500)
      const weightless = weary()
      await a.createEmbeddedDocuments('Item', spoons(1))
      result.heavier = { weightless: !weightless, weighted: await wait(weary), flag: flag() }
      chip()?.click()
      result.opens = await wait(() => el()?.querySelector('.pc-tab-purse.active'))
      await game.settings.set('pumpkin-coach', 'encumbrance', false)
      result.off = await wait(() => el() && !el().querySelector('.pc-load-note') && !chip() && !foot() && el().querySelector('.pc-items-foot .pc-slots'))
    } finally {
      ui.notifications.warn = warn
      await game.settings.set('pumpkin-coach', 'encumbrance', was)
      await a.sheet.close()
    }
    return result
  }, PROBE_TAG)
  if (loaded?.id) p.cleanup(() => page.evaluate((i) => game.actors.get(i)?.delete(), loaded.id))
  p.check(loaded?.over && Object.values(loaded.over).every(Boolean), 'past her RESOLVE she is Weary by the load, with the Encumbered chip on the Virtues page, the note on the Purse and its count amber', loaded?.over)
  p.check(loaded?.lighter && Object.values(loaded.lighter).every(Boolean), 'back within her RESOLVE, the Weary the load ticked goes, and so does the chip', loaded?.lighter)
  p.check(loaded?.byHand && Object.values(loaded.byHand).every(Boolean), 'a Weary ticked by hand stays through a thing added and taken away', loaded?.byHand)
  p.check(loaded?.overloaded?.weary && loaded.overloaded.red && loaded.overloaded.foot && loaded.overloaded.warned === 1, 'past double her RESOLVE the chip reads Overloaded in red, the count is red, and one warning is shown', loaded?.overloaded)
  p.check(loaded?.heavier && Object.values(loaded.heavier).every(Boolean), 'Weary unticked by hand while she is over stays so through a weightless thing, and a thing with weight ticks it again', loaded?.heavier)
  p.check(loaded?.opens && loaded.off, 'the chip opens the Purse, and with the setting off the note, the chip and the count against her RESOLVE are gone', { opens: loaded?.opens, off: loaded?.off })

  // A goodie's [SUM] keeps its name with its number (the user's ask, 2026-12-08), as every card writes a
  // filled one (gift-lookup.mjs filledToken): the chip on her Purse row, and on the card she eats it to,
  // the line saying what it was baked with and the spell's own words.
  const goodie = await page.evaluate(async ({ tag, goodies }) => {
    const { bakeGoodie, eatGoodie } = await import(goodies)
    const a = await CONFIG.Actor.documentClass.create({ name: `${tag} goodie`, type: 'character' }, { pcSilent: true })
    const result = { id: a.id }
    const want = '[SUM:\u00a05]'
    try {
      const item = await bakeGoodie(a, { spell: { name: `${tag} Ladle Light`, range: '', save: '', text: 'The ladle glows [SUM] times.' }, sum: 5, dice: 2 })
      await a.sheet.render({ force: true })
      const chip = await globalThis.__pcUntil(() => a.sheet.element?.querySelector(`[data-item-id="${item.id}"] .pc-goodie-sum`), 5000)
      result.chip = chip?.textContent.trim() ?? null
      const posted = await eatGoodie(a, item)
      result.message = posted?.id ?? null
      const card = await globalThis.__pcUntil(() => document.querySelector(`.chat-log [data-message-id="${posted?.id}"] .pc-chat-spell`), 5000)
      const text = card?.textContent ?? ''
      result.from = text.includes(game.i18n.format('PUMPKINCOACH.Goodie.From', { sum: 5 })) && game.i18n.format('PUMPKINCOACH.Goodie.From', { sum: 5 }).includes(want)
      result.words = text.includes(`glows ${want} times`)
      result.chipOk = result.chip === want
    } finally {
      await a.sheet.close()
    }
    return result
  }, { tag: PROBE_TAG, goodies: systemScript('sheet/goodies.mjs') })
  if (goodie?.id) p.cleanup(() => page.evaluate(({ i, m }) => Promise.all([game.messages.get(m)?.delete(), game.actors.get(i)?.delete()]), { i: goodie.id, m: goodie.message }))
  p.check(goodie?.chipOk && goodie.from && goodie.words, "a goodie's [SUM] reads with its name, on her Purse row's chip and on the card she eats it to: the line it was baked with and the spell's words", goodie)
  // Her Gift under the portrait, named as the Gifts page names it; a click opens the Gifts page.
  const chip = await page.evaluate(() => {
    const c = document.querySelector('.pc-sheet .pc-portrait-col > .pc-gift-chip')
    const img = document.querySelector('.pc-sheet .pc-portrait')?.getBoundingClientRect()
    return { label: Boolean(c?.querySelector('.pc-gift-chip-label')?.textContent.trim()), text: c?.querySelector('.pc-gift-chip-name')?.textContent.trim() ?? '', below: Boolean(c && img) && c.getBoundingClientRect().top >= img.bottom - 1 }
  })
  await sheet.locator('.pc-gift-chip[data-action="openGifts"]').first().click()
  const chipOpened = await until(page, () => document.querySelector('.pc-sheet .pc-tab-gifts')?.classList.contains('active'), null, { timeout: 5000 })
  const giftTitle = await page.evaluate(() => document.querySelector('.pc-sheet .pc-tab-gifts .pc-gift-title')?.textContent.trim() ?? '')
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  await until(page, () => document.querySelector('.pc-sheet .pc-tab-virtues')?.classList.contains('active'), null, { timeout: 5000 })
  // Her Gift's name is the GM's table's (the book's): compared here, and only the facts printed.
  const giftNamed = { below: chip.below, label: chip.label, named: chip.text.length > 0, same: chip.text === giftTitle, chipOpened: Boolean(chipOpened) }
  p.check(Object.values(giftNamed).every(Boolean), 'her Gift is under the portrait, named as on the Gifts page, and opens it', giftNamed)

  // The pages.
  const TABS = ['virtues', 'gifts', 'purse', 'story', 'special']
  const opened = []
  const feet = []
  for (const tab of TABS) {
    await sheet.locator(`nav [data-tab="${tab}"]`).first().click()
    const ok = await until(page, (tab) => document.querySelector(`.pc-sheet .pc-tab-${tab}`)?.classList.contains('active'), tab, { timeout: 5000 })
    if (ok) opened.push(tab)
    // The foot on every page: the Theme select, the system's notice, and the logo,
    // in one row no taller than the logo's.
    const foot = await page.evaluate(() => {
      const f = document.querySelector('.pc-sheet .window-content > .pc-foot')
      const sel = f?.querySelector('select[name="system.princessTheme.value"]')
      const logo = f?.querySelector('[data-action="openWelcome"] img.pc-foot-logo')
      const notice = f?.querySelector('.pc-notice')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.Notice')
      const box = logo?.getBoundingClientRect()
      const drawn = Boolean(logo?.complete && logo.naturalWidth > 0 && Math.round(box.width) === 56 && Math.round(box.height) === 56)
      const field = f?.querySelector('.pc-theme-field')?.getBoundingClientRect()
      const words = f?.querySelector('.pc-notice')?.getBoundingClientRect()
      const clear = Boolean(field && words) && sel.getBoundingClientRect().right <= words.left + 1 && field.right <= words.left + 1
      return Boolean(f && sel && sel.offsetWidth > 0 && notice && drawn) && clear && f.getBoundingClientRect().height <= 72
    })
    if (foot) feet.push(tab)
  }
  p.check(opened.length === TABS.length, 'every page opens from the tab bar', opened)
  p.check(feet.length === TABS.length, "every page has the foot: the Theme select clear of the system's notice, and the system's logo, drawn at 56px", feet)
  // The head (portrait, name, Pronouns, Level) is the Virtues page's: gone while another is open.
  const headShown = () => page.evaluate(() => {
    const head = document.querySelector('.pc-sheet .window-content > .pc-head')
    return head ? getComputedStyle(head).display !== 'none' : null
  })
  const headOnSpecial = await headShown()
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  await until(page, () => document.querySelector('.pc-sheet .pc-tab-virtues')?.classList.contains('active'), null, { timeout: 5000 })
  const headOnVirtues = await headShown()
  p.check(headOnSpecial === false && headOnVirtues === true, 'the head shows with the Virtues page only', { headOnSpecial, headOnVirtues })

  await sheet.locator('nav [data-tab="gifts"]').first().click()
  const gifts = await page.evaluate((id) => {
    const t = document.querySelector('.pc-sheet .pc-tab-gifts')
    const head = t?.querySelector(':scope > .pc-gift-head')
    const dice = t?.querySelector(':scope > .pc-gift-dice')
    const god = t?.querySelector(':scope > .pc-godmother')
    const of = head?.querySelector(':scope > .pc-gift-of')
    const title = head?.querySelector(':scope > .pc-gift-title')
    const cards = [...(t?.querySelectorAll(':scope > .pc-innate .pc-innate-cards > .pc-card') ?? [])].map(c => c.getBoundingClientRect())
    const a = game.actors.get(id)
    return {
      godFirst: Boolean(god) && t.firstElementChild === god && god.querySelector(':scope > .pc-label')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.Story.godmother'),
      godEditor: god?.querySelector('prose-mirror')?.getAttribute('name') === 'system.fairyGodmother',
      giftOf: Boolean(of) && head.firstElementChild === of && of.textContent.trim() === game.i18n.format('PUMPKINCOACH.Sheet.GiftOf', { name: a.name }) &&
        Boolean(title) && of.getBoundingClientRect().bottom <= title.getBoundingClientRect().top + 4 && getComputedStyle(of).fontSize === '13px' && !of.classList.contains('pc-label'),
      title: Boolean(t?.querySelector('.pc-gift-title')?.textContent.trim()),
      unbuilt: Boolean(t?.querySelector('.pc-gift-unbuilt')),
      noSelect: !t?.querySelector('.pc-gift-select'),
      headNext: Boolean(head) && god?.nextElementSibling === head,
      diceNext: Boolean(dice) && head?.nextElementSibling === dice,
      cardsNext: dice?.nextElementSibling?.classList.contains('pc-innate') ?? false,
      cardsSide: cards.length >= 2 && Math.abs(cards[0].top - cards[1].top) <= 1 && cards[1].left >= cards[0].right - 1,
      cardNames: [...(t?.querySelectorAll(':scope > .pc-innate .pc-card .pc-ability-title') ?? [])].map(n => getComputedStyle(n).fontSize),
      specialNext: t?.querySelector(':scope > .pc-innate')?.nextElementSibling?.classList.contains('pc-special') ?? false,
      specialNames: [...(t?.querySelectorAll(':scope > .pc-special .pc-ability:not(.pc-locked) .pc-ability-title') ?? [])].map(n => getComputedStyle(n).fontSize),
      kitCards: (() => {
        const k = t?.querySelector(':scope > .pc-mishaps-block')?.nextElementSibling
        const c = [...(k?.querySelectorAll('.pc-innate-cards > .pc-card') ?? [])].map(e => e.getBoundingClientRect())
        return Boolean(k?.classList.contains('pc-gift-kit')) && Boolean(k.querySelector('.pc-card .pc-gift-talents')) &&
          (c.length < 2 || (Math.abs(c[0].top - c[1].top) <= 1 && c[1].left >= c[0].right - 1))
      })(),
      mishapsNext: t?.querySelector(':scope > .pc-special')?.nextElementSibling?.classList.contains('pc-mishaps-block') ?? false,
      mishapsOpen: (() => {
        const b = t?.querySelector(':scope > .pc-mishaps-block')
        const head = b?.querySelector(':scope > .pc-mishaps-head')
        const rows = [...(b?.querySelectorAll('.pc-mishap') ?? [])]
        return Boolean(head) && !b.querySelector('details, summary') && getComputedStyle(head).fontSize === '24px' &&
          rows.length >= 1 && rows.every(r => r.getBoundingClientRect().height > 0)
      })(),
      gifts: dice?.querySelectorAll('.pc-gift-die .pc-die-face i.fa-dice-d6').length ?? 0,
      emblem: dice?.querySelectorAll('.pc-dice-row > i.pc-dice-emblem.fa-gift:first-child').length ?? 0,
      heads: [...(t?.querySelectorAll('.pc-block > .pc-label:not(.pc-gift-title):not(.pc-dice-title)') ?? [])].map(l => getComputedStyle(l).fontSize),
      boxes: dice?.querySelectorAll('.pc-gift-die input[type="checkbox"][name^="system.giftDice."]').length ?? 0,
      // Only her dice are drawn: her level's, and the extra one when it is hers.
      want: Math.min(4, Number(game.actors.get(id).system.level?.value) || 1) + (dice?.querySelectorAll('.pc-extra-die').length ?? 0)
    }
  }, id)
  p.check(gifts.title && !gifts.unbuilt, "the Gifts page shows her Gift from the GM's tables", gifts)
  p.check(gifts.noSelect && gifts.godFirst && gifts.godEditor && gifts.headNext, "outside creation mode there is no Gift chooser: her Fairy Godmother heads the Gifts page (the Story page's block, its editor), her Gift's name under it", gifts)
  p.check(gifts.giftOf, '"<her name>\'s Gift:" stands over her Gift\'s name, small (13px), not a page head', gifts)
  // The Story page keeps the other five, with no Fairy Godmother editor.
  const storyBlocks = await page.evaluate((id) => {
    const t = game.actors.get(id).sheet.element?.querySelector('.pc-tab-story')
    const names = [...(t?.querySelectorAll('.pc-prose prose-mirror[name]') ?? [])].map(e => e.getAttribute('name'))
    return { names, five: names.length === 5 && !names.includes('system.fairyGodmother') }
  }, id)
  p.check(storyBlocks.five, 'the Story page has the other five blocks, no Fairy Godmother', storyBlocks)
  // Words typed in the Gifts page's Fairy Godmother editor are stored in her field (kitchen words; put back after).
  const godWas = await page.evaluate((id) => game.actors.get(id)._source.system.fairyGodmother ?? '', id)
  p.cleanup(() => page.evaluate(({ id, was }) => game.actors.get(id)?.update({ 'system.fairyGodmother': was }), { id, was: godWas }))
  const godReady = await page.evaluate(async (id) => {
    const ed = game.actors.get(id).sheet.element?.querySelector('.pc-tab-gifts .pc-godmother prose-mirror')
    if (!ed) return false
    ed.open = true
    return Boolean(await globalThis.__pcUntil(() => ed.querySelector('.ProseMirror[contenteditable="true"]'), 8000))
  }, id)
  let godStored = null
  if (godReady) {
    await sheet.locator('.pc-tab-gifts .pc-godmother .ProseMirror').first().click({ timeout: scaled(10000) })
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText(' ladle song')
    await page.evaluate((id) => game.actors.get(id).sheet.element?.querySelector('.pc-tab-gifts .pc-godmother prose-mirror')?.save(), id)
    godStored = await until(page, (id) => String(game.actors.get(id)._source.system.fairyGodmother ?? '').includes('ladle song') || null, id, { timeout: 8000 }).catch(() => null)
  }
  p.check(godReady && godStored, "words typed in the Gifts page's Fairy Godmother editor are stored in her field", { godReady, godStored })
  p.check(gifts.diceNext && gifts.boxes === gifts.want && gifts.gifts >= gifts.want && gifts.emblem === 1, 'the Gift Dice come right under it: a gift before the title, a d6 for each die she has', gifts)
  p.check(gifts.cardsNext && gifts.cardsSide && gifts.cardNames.every(f => f === '28px'), 'the Innate Abilities come right under the Gift Dice, as cards side by side, their names at 28px', gifts)
  p.check(gifts.kitCards, "her Gift's talents and items follow the Mishaps as cards side by side", gifts.kitCards)
  p.check(gifts.specialNames.length >= 1 && gifts.specialNames.every(f => f === '28px'), "the Special Abilities' names are 28px, as the cards' are", gifts.specialNames)
  p.check(gifts.specialNext && gifts.mishapsNext && gifts.mishapsOpen, 'the Special Abilities follow the Innate cards, and the Mishaps follow them, always open, with no fold', gifts)
  p.check(gifts.heads.length >= 3 && gifts.heads.every(f => f === '24px'), "the Gifts page's section heads are 24px", gifts.heads)
  const otherHeads = await page.evaluate(() => {
    const el = document.querySelector('.pc-sheet')
    const sizes = sel => [...(el?.querySelectorAll(sel) ?? [])].map(l => getComputedStyle(l).fontSize)
    return { purse: sizes('.pc-tab-purse .pc-items-top > .pc-label'), special: sizes('.pc-tab-special .pc-items-top > .pc-label'), story: sizes('.pc-tab-story .pc-prose > .pc-label') }
  })
  p.check(otherHeads.purse.length === 1 && otherHeads.special.length === 1 && otherHeads.story.length >= 1 &&
    [...otherHeads.purse, ...otherHeads.special, ...otherHeads.story].every(f => f === '24px'), "the Purse, Special and Story pages' heads are 24px, as the Gifts page's", otherHeads)
  // A new Princess is level 1: her three higher Special Abilities are folded away, the fold closed.
  const fold = await page.evaluate(() => {
    const t = document.querySelector('.pc-sheet .pc-tab-gifts')
    const d = t?.querySelector('details.pc-locked-fold')
    return { open: t?.querySelectorAll('.pc-ability:not(.pc-locked)').length ?? 0, folded: d?.querySelectorAll('.pc-ability.pc-locked').length ?? 0, closed: d ? !d.open : null, outside: t?.querySelectorAll(':scope .pc-locked:not(details .pc-locked)').length ?? 0 }
  })
  p.check(fold.folded >= 1 && fold.closed === true && fold.outside === 0, 'the Special Abilities above her level are folded away, the fold closed', fold)

  // Her curses (curses.mjs): a closed fold heading the Special page, one tick per row of the GM's Curses
  // table with the row's text under it and what it does as the tip; a tick by hand writes the row and puts
  // a Cursed chip on the Virtues page, whose click opens the Special page; closed, the fold is followed by
  // the ticked curses alone; the random curse ticks a row and posts its card. Counts only.
  await sheet.locator('nav [data-tab="special"]').first().click()
  const curseFold = await page.evaluate(() => {
    const t = document.querySelector('.pc-sheet .pc-tab-special')
    const d = t?.querySelector(':scope > .pc-curses-block details.pc-curses-fold')
    const rows = game.tables.find(x => x.name === 'Curses')?.results.size ?? 0
    const ticks = [...(d?.querySelectorAll('input.pc-curse-tick') ?? [])]
    const curses = [...(d?.querySelectorAll('.pc-curse') ?? [])]
    // The tip is part of the text, never all of it while the row has more than what it does.
    const shorter = curses.filter(c => {
      const tip = c.querySelector('.pc-curse-box')?.dataset.pcTipText ?? ''
      const text = c.querySelector('.pc-curse-text')?.textContent ?? ''
      return tip && text.length > tip.length
    }).length
    return { first: t?.firstElementChild?.classList.contains('pc-curses-block') ?? false, closed: d ? !d.open : null, ticks: ticks.length, rows, named: ticks.every(b => !b.name), tips: [...(d?.querySelectorAll('.pc-curse-box[data-pc-tip-text]') ?? [])].length, texts: [...(d?.querySelectorAll('.pc-curse .pc-curse-text') ?? [])].length, shorter, ticked: t?.querySelectorAll('.pc-curses-ticked').length ?? -1, roll: Boolean(d?.querySelector('[data-action="curseRoll"]')) }
  })
  p.check(curseFold.first && curseFold.closed === true && curseFold.ticks >= 1 && curseFold.ticks === curseFold.rows && curseFold.tips === curseFold.ticks && curseFold.texts === curseFold.ticks && curseFold.shorter >= 1 && curseFold.ticked === 0 && curseFold.named && curseFold.roll,
    "her curses head the Special page in a closed fold: a tick per row of the GM's Curses table, each with its text under it and what it does as the tip, and the random curse; none ticked, nothing follows the fold", curseFold)
  await sheet.locator('.pc-curses-fold > summary').first().click()
  await sheet.locator('.pc-curses-fold .pc-curse-box').first().click()
  const curseRow = await until(page, (id) => {
    const rows = [...(game.actors.get(id)?.system.curses ?? [])]
    return rows.length === 1 ? rows[0] : null
  }, id, { timeout: 10000 })
  const afterTick = await until(page, (row) => {
    const el = document.querySelector('.pc-sheet')
    const box = el?.querySelector(`input.pc-curse-tick[data-row="${row}"]`)
    return box?.checked ? { open: el.querySelector('.pc-curses-fold')?.open ?? null, chip: Boolean(el.querySelector('.pc-tab-virtues .pc-states .pc-cursed-chip:not(.pc-load-chip)')) } : null
  }, curseRow, { timeout: 10000 })
  p.check(Number.isInteger(curseRow) && afterTick?.open === true && afterTick?.chip === true, 'a curse ticked by hand is written by its row, the fold stays open, and the Virtues page wears the Cursed chip', { curseRow, afterTick })
  // The chips after the fold: shown or not, how many, how many carry a tip; `shown` alone when asked for.
  const tickedList = (onlyShown) => {
    const l = document.querySelector('.pc-sheet .pc-tab-special .pc-curses-ticked')
    const r = l ? { shown: getComputedStyle(l).display !== 'none', chips: l.querySelectorAll('.pc-curse-chip').length, tips: l.querySelectorAll('.pc-curse-chip[data-pc-tip-text]').length } : null
    return onlyShown && !r?.shown ? null : r
  }
  const whileOpen = await page.evaluate(tickedList, false)
  await sheet.locator('.pc-curses-fold > summary').first().click()
  const whileClosed = await until(page, tickedList, true, { timeout: 5000 })
  p.check(whileOpen?.shown === false && whileClosed?.chips === 1 && whileClosed.tips === 1, 'closed, the fold is followed by the ticked curse alone, as a chip with its tip; open, the chips are hidden', { whileOpen, whileClosed })
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  const chipView = await page.evaluate((id) => {
    const chip = document.querySelector('.pc-sheet .pc-tab-virtues .pc-cursed-chip:not(.pc-load-chip)')
    const row = [...game.actors.get(id).system.curses][0]
    const name = game.tables.find(x => x.name === 'Curses')?.results.find(r => r.range[0] === row)?.name ?? ''
    return { tipNames: Boolean(name) && (chip?.dataset.tooltipText ?? '').includes(name), states: chip?.parentElement?.classList.contains('pc-states') ?? false, eye: Boolean(chip?.querySelector('i.fa-eye-evil')) }
  }, id)
  await sheet.locator('.pc-cursed-chip:not(.pc-load-chip)').first().click()
  const chipOpens = await until(page, () => {
    const el = document.querySelector('.pc-sheet')
    return el?.querySelector('.pc-tab.active')?.dataset.tab === 'special' && el.querySelector('.pc-curses-fold')?.open ? true : null
  }, null, { timeout: 5000 })
  p.check(chipView.tipNames && chipView.states && chipView.eye && chipOpens === true, "the Cursed chip, the evil eye on it, sits after the Trauma, names her curses in its tip, and opens the Special page's fold", { chipView, chipOpens })
  const curseBefore = await markMessages(page)
  await sheet.locator('[data-action="curseRoll"]').first().click()
  const curseCard = await until(page, ({ id, before }) => {
    const m = game.messages.contents.find(x => !before.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'curse')
    if (!m) return null
    const data = m.getFlag('pumpkin-coach', 'card').data
    return { id: m.id, speaker: m.speaker.actor === id, rolls: m.rolls.length, ticked: data.row ? [...game.actors.get(id).system.curses].includes(data.row) : false }
  }, { id, before: curseBefore }, { timeout: 15000 })
  // The chat log draws a card a moment after the message is made: wait for it.
  if (curseCard) curseCard.card = Boolean(await until(page, (mid) => document.querySelector(`[data-message-id="${mid}"] .pc-chat-curse`) ? true : null, curseCard.id, { timeout: 5000 }))
  p.check(curseCard?.speaker && curseCard.rolls === 1 && curseCard.ticked && curseCard.card, 'the random curse rolls on the GM table, ticks the curse it lands on and posts its card with the roll', curseCard)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.curses': [] }), id)
  // The load's chips (Encumbered, Overloaded) wear the same class: only the Cursed chip counts here.
  const chipGone = await until(page, () => {
    const el = document.querySelector('.pc-sheet')
    return el && !el.querySelector('.pc-cursed-chip:not(.pc-load-chip)') && !el.querySelector('input.pc-curse-tick:checked') ? true : null
  }, null, { timeout: 10000 })
  // What stood in the way, if it did not go.
  const chipStays = chipGone === true
    ? null
    : await page.evaluate((id) => {
      const a = game.actors.get(id)
      const el = document.querySelector('.pc-sheet')
      return { curses: [...(a?._source.system.curses ?? [])], sheets: [...document.querySelectorAll('.pc-sheet')].map(e => e.id), chip: Boolean(el?.querySelector('.pc-cursed-chip:not(.pc-load-chip)')), load: Boolean(el?.querySelector('.pc-load-chip')), ticked: [...(el?.querySelectorAll('input.pc-curse-tick:checked') ?? [])].map(b => b.dataset.row), cards: game.messages.filter(m => m.getFlag('pumpkin-coach', 'card')?.name === 'curse').length }
    }, id)
  p.check(chipGone === true, 'with every curse lifted, the Cursed chip goes', chipStays ?? chipGone)

  // The Purse: each row shows its kind's icon in the sheet's ink where Foundry's white default picture
  // was (weapons and armor among them), and the owner is told a row can be dragged.
  await sheet.locator('nav [data-tab="purse"]').first().click()
  const purse = await page.evaluate(() => {
    const t = document.querySelector('.pc-sheet .pc-tab-purse')
    const rows = [...(t?.querySelectorAll('.pc-item') ?? [])]
    const kinds = rows.map(r => r.querySelector('.pc-kind-icon')?.dataset.kind ?? (r.querySelector('.pc-item-img img') ? 'custom' : null))
    const icon = t?.querySelector('.pc-kind-icon')
    return {
      rows: rows.length,
      kinds,
      white: rows.filter(r => r.querySelector('.pc-item-img img[src^="icons/svg/"]')).length,
      glyph: icon ? [...icon.classList].some(c => c.startsWith('fa-') && c !== 'fa-solid') && getComputedStyle(icon, '::before').content.length > 2 : false,
      hint: Boolean(t?.querySelector('.pc-items-foot .pc-drag-hint'))
    }
  })
  p.check(purse.rows > 0 && purse.kinds.every(Boolean) && purse.white === 0 && purse.glyph, "every row of the purse shows its kind's icon, none Foundry's white picture", purse)
  const matched = await page.evaluate(async ({ id, orderJs }) => {
    const { itemKind } = await import(orderJs)
    const a = game.actors.get(id)
    return [...document.querySelectorAll('.pc-sheet .pc-tab-purse .pc-item')].map(r => {
      const want = itemKind(a.items.get(r.dataset.itemId))
      const got = r.querySelector('.pc-kind-icon')?.dataset.kind ?? 'custom'
      return got === 'custom' || got === want ? null : `${want}≠${got}`
    }).filter(Boolean)
  }, { id, orderJs: systemScript('chargen/order.mjs') })
  p.check(matched.length === 0 && purse.kinds.includes('weapon'), 'each row has the icon of its kind (her weapon a sword)', { matched, kinds: purse.kinds })
  p.check(purse.hint, 'the purse tells its owner a row can be dragged to change its place')
  // A thing her Gift gave her wears a Gift chip; nothing else does.
  const giftChips = await page.evaluate((id) => {
    const a = game.actors.get(id)
    const rows = [...document.querySelectorAll('.pc-sheet .pc-tab-purse .pc-item')]
    const fromGift = rows.filter(r => a.items.get(r.dataset.itemId)?.getFlag('pumpkin-coach', 'source') === 'gift')
    return { gift: fromGift.length, chipped: fromGift.filter(r => r.querySelector('.pc-gift-tag')).length, stray: rows.filter(r => !fromGift.includes(r) && r.querySelector('.pc-gift-tag')).length }
  }, id)
  p.check(giftChips.gift >= 1 && giftChips.chipped === giftChips.gift && giftChips.stray === 0, 'the things from her Gift wear a Gift chip, and nothing else does', giftChips)
  // A thing with a description (her weapon has its text) glows as its row is hovered, and its name
  // opens the description on the line under the row; it stays open across a render. A thing with
  // no description has no such name, unless its Armor is above 0: an armor or a shield always has a
  // fold, for its Armor line (docs/design.md, The Armor line), so a bare shield in her kit has one.
  const described = await page.evaluate((id) => {
    const a = game.actors.get(id)
    const rows = [...document.querySelectorAll('.pc-sheet .pc-tab-purse .pc-item')]
    const plain = html => String(html ?? '').replace(/<[^>]*>/g, '').trim()
    const weapon = rows.find(r => r.querySelector('.pc-attack') && r.classList.contains('pc-has-desc'))
    const box = weapon && document.querySelector(`.pc-sheet .pc-item-desc[data-page-of="${weapon.dataset.itemId}"]`)
    return {
      item: weapon?.dataset.itemId ?? null,
      hidden: box?.hidden ?? null,
      wrong: rows.filter(r => {
        const item = a.items.get(r.dataset.itemId)
        return r.classList.contains('pc-has-desc') !== (Boolean(plain(item?.system.description)) || Number(item?.system.armor) > 0)
      }).length,
      bare: rows.filter(r => !r.classList.contains('pc-has-desc') && r.querySelector('.pc-desc-toggle')).length
    }
  }, id)
  let descOk = null
  if (described.item) {
    const row = sheet.locator(`.pc-item[data-item-id="${described.item}"]`).first()
    await row.hover()
    const glow = await page.evaluate((item) => getComputedStyle(document.querySelector(`.pc-sheet .pc-item[data-item-id="${item}"] .pc-desc-toggle`)).textShadow, described.item)
    await row.locator('.pc-desc-toggle').click()
    const shown = await until(page, (item) => {
      const box = document.querySelector(`.pc-sheet .pc-item-desc[data-page-of="${item}"]`)
      return box && !box.hidden && box.textContent.trim().length > 0
    }, described.item, { timeout: 5000 })
    await page.evaluate((id) => game.actors.get(id).sheet.render(), id)
    const kept = await until(page, (item) => {
      const box = document.querySelector(`.pc-sheet .pc-item-desc[data-page-of="${item}"]`)
      return box && !box.hidden
    }, described.item, { timeout: 5000 })
    await sheet.locator(`.pc-item[data-item-id="${described.item}"] .pc-desc-toggle`).first().click()
    const closed = await until(page, (item) => document.querySelector(`.pc-sheet .pc-item-desc[data-page-of="${item}"]`)?.hidden === true, described.item, { timeout: 5000 })
    descOk = { glow: glow !== 'none', shown: Boolean(shown), kept: Boolean(kept), closed: Boolean(closed) }
  }
  p.check(described.item && described.hidden === true && described.wrong === 0 && described.bare === 0 && descOk && Object.values(descOk).every(Boolean),
    'a thing with a description glows on hover, and its name opens the description under its row (kept across a render); one without has none', { described, descOk })
  // A consumable (the kit's torches or food) shows its uses as marks, with Air Bladder's - and +.
  const usesRow = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.pc-sheet .pc-tab-purse .pc-item')].find(r => r.querySelector('.pc-uses i'))
    return row ? { item: row.dataset.itemId, marks: row.querySelectorAll('.pc-uses i').length, filled: row.querySelectorAll('.pc-uses i.fa-solid').length, steps: row.querySelectorAll('.pc-use-step').length } : null
  })
  let usesOk = false
  if (usesRow && usesRow.filled > 0) {
    const usesNow = (want) => until(page, ({ actor, item, want }) => game.actors.get(actor).items.get(item)?.getFlag('pumpkin-coach', 'uses')?.value === want, { actor: id, item: usesRow.item, want }, { timeout: 8000 })
    await sheet.locator(`.pc-item[data-item-id="${usesRow.item}"] .pc-use-step[data-step="-1"]`).first().click()
    const spent = await usesNow(usesRow.filled - 1)
    await sheet.locator(`.pc-item[data-item-id="${usesRow.item}"] .pc-use-step[data-step="1"]`).first().click()
    const restored = await usesNow(usesRow.filled)
    usesOk = usesRow.steps === 2 && Boolean(spent) && Boolean(restored)
  }
  p.check(usesOk, "a consumable shows its uses as marks, and the row's - and + spend and restore one", usesRow)

  // The count dialog (a click on the uses): set most uses and uses left; at none left the row is spent,
  // with a Spent chip and Throw away in place of the -; uses taken away count by quantity; then back.
  let countOk = null
  if (usesRow) {
    const row = `.pc-sheet .pc-item[data-item-id="${usesRow.item}"]`
    const flagIs = want => until(page, ({ actor, item, want }) => {
      const u = game.actors.get(actor).items.get(item)?.getFlag('pumpkin-coach', 'uses') ?? {}
      return Object.entries(want).every(([k, v]) => u[k] === v)
    }, { actor: id, item: usesRow.item, want }, { timeout: 8000 })
    const count = async ({ hasUses, left, most, quantity }) => {
      await sheet.locator(`.pc-item[data-item-id="${usesRow.item}"] .pc-count-btn`).first().click()
      const dialog = page.locator('.application.pc-count-dialog').last()
      await dialog.waitFor({ timeout: 8000 })
      const box = dialog.locator('input[name="hasUses"]')
      if ((await box.isChecked()) !== hasUses) await box.click()
      if (hasUses) {
        await dialog.locator('input[name="usesMax"]').fill(String(most))
        await dialog.locator('input[name="usesLeft"]').fill(String(left))
      } else {
        await dialog.locator('input[name="quantity"]').fill(String(quantity))
      }
      await dialog.locator('button[data-action="ok"]').click()
    }
    // Cancel first: nothing written (DialogV2 answers a null callback with the button's action).
    const flagBefore = await page.evaluate(({ actor, item }) => JSON.stringify(game.actors.get(actor).items.get(item)?.flags['pumpkin-coach'] ?? null), { actor: id, item: usesRow.item })
    await sheet.locator(`.pc-item[data-item-id="${usesRow.item}"] .pc-count-btn`).first().click()
    await page.locator('.application.pc-count-dialog').last().waitFor({ timeout: 8000 })
    await page.locator('.application.pc-count-dialog button[data-action="cancel"]').last().click()
    await until(page, () => !document.querySelector('.application.pc-count-dialog'), null, { timeout: 8000 })
    await page.waitForTimeout(scaled(500))
    const cancelKept = await page.evaluate(({ actor, item, was }) => JSON.stringify(game.actors.get(actor).items.get(item)?.flags['pumpkin-coach'] ?? null) === was, { actor: id, item: usesRow.item, was: flagBefore })
    await count({ hasUses: true, left: 0, most: 6 })
    const spentSaved = Boolean(await flagIs({ value: 0, max: 6 }))
    const spent = await until(page, row => {
      const r = document.querySelector(row)
      return r?.classList.contains('pc-spent') ? { tag: Boolean(r.querySelector('.pc-spent-tag')), throwAway: Boolean(r.querySelector('.pc-throw-away')), steps: r.querySelectorAll('.pc-use-step').length, marks: r.querySelectorAll('.pc-uses i').length } : null
    }, row, { timeout: 8000 })
    await count({ hasUses: false, quantity: 2 })
    const offSaved = Boolean(await flagIs({ off: true }))
    const plain = await until(page, row => { const r = document.querySelector(row); return r && !r.querySelector('.pc-uses') ? r.querySelector('.pc-count-btn')?.textContent.trim() : null }, row, { timeout: 8000 })
    await count({ hasUses: true, left: usesRow.filled, most: usesRow.marks })
    const back = Boolean(await flagIs({ value: usesRow.filled, max: usesRow.marks, off: false }))
    countOk = { cancelKept, spentSaved, spent, offSaved, plain, back }
  }
  p.check(countOk && countOk.cancelKept && countOk.spentSaved && countOk.spent?.tag && countOk.spent.throwAway && countOk.spent.steps === 1 && countOk.spent.marks === 6 && countOk.offSaved && countOk.plain === '2' && countOk.back,
    'a click on the uses opens the count dialog, whose Cancel writes nothing; it sets most uses and uses left; none left fades the row with a Spent chip and Throw away; uses taken away count by quantity', countOk)
  // A weapon's attack: its d20 opens the Attack window (attack-window.mjs) on that weapon, the weapon's own
  // Virtue checked in its fold, and rolls the damage on a hit.
  const weaponRow = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.pc-sheet .pc-tab-purse .pc-item')].find(r => r.querySelector('.pc-attack'))
    return row ? { item: row.dataset.itemId, formula: row.querySelector('[data-action="itemRoll"]')?.textContent.trim() ?? '' } : null
  })
  let attack = null
  let ailing = false
  if (weaponRow) {
    const attackBefore = await markMessages(page)
    await sheet.locator(`.pc-item[data-item-id="${weaponRow.item}"] .pc-attack`).first().click()
    const normalButton = page.locator('dialog button[data-action="normal"], .application.pc-dialog button[data-action="normal"]').first()
    await normalButton.waitFor({ state: 'visible', timeout: scaled(10000) })
    const checked = await page.evaluate(() => document.querySelector('input[name="virtue"]:checked')?.value ?? null)
    // Enter on the Virtue submits the plain roll: the only submit button, so never advantage. With the
    // Ailment that weighs on that Virtue (a rolled Princess may be Weary from her load), disadvantage is the default.
    ailing = await page.evaluate(({ id, virtue }) => Boolean(game.actors.get(id).system.ailments?.[{ resolve: 'weary', grace: 'woozy' }[virtue]]), { id, virtue: checked })
    // The Virtue's fold opened, so its radio can take the key.
    await page.locator('.application.pc-attack-dialog .pc-attack-fold[data-fold="virtue"] > summary').first().click()
    await page.locator('input[name="virtue"]:checked').first().press('Enter')
    attack = await until(page, (before) => {
      const m = game.messages.contents.findLast(m => !before.includes(m.id) && String(m.flavor ?? '').includes('pc-chat-attack'))
      if (!m) return null
      const f = m.getFlag('pumpkin-coach', 'roll') ?? {}
      return { id: m.id, rolls: m.rolls.length, success: f.success, virtue: f.virtue, damage: m.rolls[1]?.formula ?? null, d20: m.rolls[0]?.formula ?? null }
    }, attackBefore, { timeout: 10000 })
    if (attack) attack.checked = checked
  }
  const die = weaponRow?.formula.match(/d\d+/)?.[0] ?? '?'
  p.check(Boolean(attack) && ['resolve', 'grace'].includes(attack.checked) && attack.virtue === attack.checked &&
    attack.d20 === (ailing ? '2d20kh' : '1d20') && attack.rolls === (attack.success ? 2 : 1) && (!attack.success || attack.damage.includes(die)),
  "a weapon's d20 tests the Virtue chosen (Enter on it rolls plain, or with disadvantage under its Ailment, never with advantage) and, on a hit, rolls its damage on the same card", { weaponRow, attack, ailing })
  // A hit's card carries the Game Master's Apply (damage-rules.mjs cardDamage; the user's ask,
  // 2026-12-06), a miss's none; only while the damage rules are on.
  if (attack?.id) {
    const apply = await until(page, (mid) => {
      const li = document.querySelector(`.chat-log [data-message-id="${mid}"]`)
      return li?.querySelector('.pc-chat') ? { button: Boolean(li.querySelector('.pc-damage-apply')), on: Boolean(game.settings.get('pumpkin-coach', 'damage')) } : null
    }, attack.id, { timeout: 8000 })
    p.check(Boolean(apply) && apply.button === Boolean(attack.success && apply.on),
      "her attack card shows the Game Master's Apply on a hit while the damage rules are on, and none on a miss", { apply, success: attack.success })
  }
  // Dropped on the hotbar, the weapon asks at hand or ranged and becomes a macro of that attack, with a
  // weapon's picture; run, it opens the attack with that Virtue chosen.
  let hotbar = null
  if (weaponRow) {
    const SLOT = 49
    const uuid = await page.evaluate(({ actor, item }) => game.actors.get(actor).items.get(item).uuid, { actor: id, item: weaponRow.item })
    await page.evaluate(({ uuid, slot }) => { Hooks.call('hotbarDrop', ui.hotbar, { type: 'Item', uuid }, slot) }, { uuid, slot: SLOT })
    const rangedButton = page.locator('dialog button[data-action="grace"], .application.pc-dialog button[data-action="grace"]').first()
    await rangedButton.waitFor({ state: 'visible', timeout: scaled(10000) })
    await rangedButton.click()
    const macro = await until(page, (slot) => {
      const m = game.macros.get(game.user.hotbar?.[slot])
      return m ? { id: m.id, type: m.type, img: m.img, command: m.command } : null
    }, SLOT, { timeout: 8000 })
    if (macro) {
      p.cleanup(() => page.evaluate(async ({ slot, macro }) => { await game.user.assignHotbarMacro(null, slot); await game.macros.get(macro)?.delete() }, { slot: SLOT, macro: macro.id }))
      const before = await page.evaluate(() => game.messages.contents.filter(m => String(m.flavor ?? '').includes('pc-chat-attack')).length)
      await page.evaluate((macro) => { game.macros.get(macro).execute() }, macro.id)
      const normalButton = page.locator('dialog button[data-action="normal"], .application.pc-dialog button[data-action="normal"]').first()
      await normalButton.waitFor({ state: 'visible', timeout: scaled(10000) })
      const checked = await page.evaluate(() => document.querySelector('input[name="virtue"]:checked')?.value ?? null)
      await normalButton.click()
      const card = await until(page, (before) => {
        const cards = game.messages.contents.filter(m => String(m.flavor ?? '').includes('pc-chat-attack'))
        return cards.length > before ? cards.at(-1).getFlag('pumpkin-coach', 'roll')?.virtue ?? null : null
      }, before, { timeout: 10000 })
      hotbar = { macro, checked, card }
    }
  }
  p.check(Boolean(hotbar) && hotbar.macro.type === 'script' && !hotbar.macro.img.startsWith('icons/svg/') && hotbar.macro.command.includes('"grace"') &&
    hotbar.checked === 'grace' && hotbar.card === 'grace',
  'a weapon dropped on the hotbar asks at hand or ranged, and its macro makes that attack', hotbar)
  // The portrait opens Air Bladder's picker, the GM's folder its gallery (empty here, so the GM is
  // told where pictures go), with a picture's address and Browse; Close shuts it.
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  await sheet.locator('.pc-portrait-img[data-action="editPortrait"]').first().click()
  const picker = await until(page, () => {
    const d = document.querySelector('.pc-portrait-dialog')
    if (!d) return null
    return { url: Boolean(d.querySelector('.pc-portrait-url-input')), browse: Boolean(d.querySelector('.pc-portrait-browse')), refresh: Boolean(d.querySelector('.pc-portrait-refresh')), empty: Boolean(d.querySelector('.pc-portrait-empty')) || d.querySelectorAll('.pc-portrait-choice, .pc-portrait-folder').length > 0 }
  }, null, { timeout: 8000 })
  await page.locator('.pc-portrait-dialog button[data-action="close"]').first().click()
  const pickerGone = await until(page, () => !document.querySelector('.pc-portrait-dialog'), null, { timeout: 8000 })
  p.check(Boolean(picker) && picker.url && picker.browse && picker.refresh && picker.empty && Boolean(pickerGone), "the portrait opens the picker: the GM's folder, a picture's address, Browse and Refresh; Close shuts it", picker)
  // The game-icons gallery at the picker's foot (the maintainer's ask, 2026-12-14): a tile per category of its
  // manifest, after the GM's folder, credited; a tile opens its icons and Back, naming it, returns; an icon picked
  // is her portrait and her token's picture, and it loads. With the GM's setting off there is no section. On Goth
  // an icon sits on a parchment tile; on the light themes nothing is behind it.
  await forceSetting(p, page, 'portrait-icons', true)
  const imgWas = await page.evaluate((id) => { const a = game.actors.get(id); return { img: a.img, token: a.prototypeToken.texture.src } }, id)
  p.cleanup(() => page.evaluate(({ id, was }) => game.actors.get(id)?.update({ img: was.img, 'prototypeToken.texture.src': was.token }), { id, was: imgWas }))
  const iconSet = await page.evaluate(() => foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute('systems/pumpkin-coach/art/game-icons/manifest.json')))
  const iconCat = iconSet.categories[0]
  const openIconPicker = async () => {
    await sheet.locator('.pc-portrait-img[data-action="editPortrait"]').first().click()
    return until(page, () => document.querySelector('.pc-portrait-dialog .pc-portrait-pane') ? true : null, null, { timeout: 8000 })
  }
  await openIconPicker()
  const iconGallery = await page.evaluate(() => {
    const d = document.querySelector('.pc-portrait-dialog')
    const s = d.querySelector('.pc-portrait-icons')
    if (!s) return { section: false }
    return {
      section: true,
      tiles: [...s.querySelectorAll('.pc-portrait-folder')].map(b => b.dataset.key),
      afterFolder: Boolean(d.querySelector('.pc-portrait-pane').compareDocumentPosition(s) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING),
      beforeAddress: Boolean(s.nextElementSibling?.classList.contains('pc-portrait-url')),
      link: s.querySelector('.pc-portrait-head a')?.href ?? '',
      licence: s.querySelector('.pc-portrait-licence')?.textContent.trim() ?? ''
    }
  })
  p.check(iconGallery.section && JSON.stringify(iconGallery.tiles) === JSON.stringify(iconSet.categories.map(c => c.key)) && iconGallery.afterFolder && iconGallery.beforeAddress &&
    iconGallery.link.startsWith('https://game-icons.net') && iconGallery.licence === 'CC BY 3.0',
  "the picker's foot holds the icons: a tile per category, after the GM's folder and before a picture's address, credited to game-icons.net under CC BY 3.0", { ...iconGallery, tiles: iconGallery.tiles?.length })
  await page.locator(`.pc-portrait-dialog .pc-portrait-icons .pc-portrait-folder[data-key="${iconCat.key}"]`).click()
  const iconOpen = await until(page, (label) => {
    const s = document.querySelector('.pc-portrait-dialog .pc-portrait-icons')
    const drill = s?.querySelector('.pc-portrait-drill')
    if (!drill || drill.hidden) return null
    return { tilesHidden: s.querySelector('.pc-portrait-folders').hidden, icons: drill.querySelectorAll('.pc-portrait-grid .pc-portrait-choice').length, crumb: drill.querySelector('.pc-portrait-crumb')?.textContent.includes(game.i18n.localize(label)) }
  }, `PUMPKINCOACH.Portrait.IconFolder.${iconCat.key}`, { timeout: 8000 })
  await page.locator('.pc-portrait-dialog .pc-portrait-icons .pc-portrait-back').click()
  const iconBack = await until(page, () => {
    const s = document.querySelector('.pc-portrait-dialog .pc-portrait-icons')
    return s && !s.querySelector('.pc-portrait-folders').hidden && s.querySelector('.pc-portrait-drill').hidden ? true : null
  }, null, { timeout: 8000 })
  p.check(Boolean(iconOpen) && iconOpen.tilesHidden && iconOpen.icons === iconCat.names.length && iconOpen.crumb && Boolean(iconBack),
    "a category's tile opens its icons in the tiles' place, Back names the category and returns to the tiles", { iconOpen, iconBack })
  await page.locator(`.pc-portrait-dialog .pc-portrait-icons .pc-portrait-folder[data-key="${iconCat.key}"]`).click()
  const iconSrc = `systems/pumpkin-coach/art/game-icons/${iconCat.key}/${iconCat.names[1]}`
  await page.locator(`.pc-portrait-dialog .pc-portrait-icons .pc-portrait-choice[data-src="${iconSrc}"]`).click()
  const iconPicked = await until(page, ({ id, iconSrc }) => {
    const a = game.actors.get(id)
    const img = document.querySelector(`.pc-sheet[id*="${id}"] .pc-portrait-img`)
    if (a.img !== iconSrc || document.querySelector('.pc-portrait-dialog') || !img?.complete || !img.src.endsWith(iconSrc)) return null
    return { img: a.img, token: a.prototypeToken.texture.src, loaded: img.naturalWidth > 0 }
  }, { id, iconSrc }, { timeout: 8000 })
  p.check(Boolean(iconPicked) && iconPicked.token === iconSrc && iconPicked.loaded, "an icon picked closes the picker and is her portrait and her token's picture, and it loads", iconPicked)
  const iconGround = await page.evaluate((src) => {
    const on = theme => {
      const box = document.createElement('div')
      box.className = `pc-themed pc-theme-${theme}`
      const img = document.createElement('img')
      img.src = src
      box.append(img)
      document.body.append(box)
      const bg = getComputedStyle(img).backgroundImage
      box.remove()
      return bg
    }
    return { goth: on('goth'), light: on('default') }
  }, iconSrc)
  p.check(iconGround.goth.includes('parchment') && iconGround.light === 'none', 'on Goth an icon sits on a parchment tile, and on a light theme on nothing', iconGround)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'portrait-icons', false))
  await openIconPicker()
  const noIcons = await page.evaluate(() => !document.querySelector('.pc-portrait-dialog .pc-portrait-icons'))
  await page.locator('.pc-portrait-dialog button[data-action="close"]').first().click()
  await until(page, () => !document.querySelector('.pc-portrait-dialog'), null, { timeout: 8000 })
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'portrait-icons', true))
  p.check(noIcons, "with the Game Master's setting off, the picker has no icons", { noIcons })
  // With pictures in the folder's list, the die shows; a roll sets another of them as the portrait
  // and the token's picture. The list is the probe's for the moment and goes back as it was.
  const listWas = await page.evaluate(() => game.settings.get('pumpkin-coach', 'portrait-list'))
  p.cleanup(() => page.evaluate((was) => game.settings.set('pumpkin-coach', 'portrait-list', was), listWas))
  const pictures = ['icons/svg/mystery-man.svg', 'icons/svg/cowled.svg']
  await page.evaluate(async ({ id, pictures }) => {
    await game.settings.set('pumpkin-coach', 'portrait-list', pictures)
    await game.actors.get(id).sheet.render()
  }, { id, pictures })
  // The die shows only while she is made (the maintainer's ask, 2026-12-04): none outside creation mode.
  const dieOutside = await page.evaluate((id) => Boolean(document.querySelector(`.pc-sheet[id*="${id}"] .pc-portrait-roll`)), id)
  p.check(!dieOutside, 'the die on the portrait is not there outside creation mode', { dieOutside })
  await page.evaluate((id) => game.pumpkinCoach.chargen.setMode(game.actors.get(id), true), id)
  p.cleanup(() => page.evaluate((id) => game.pumpkinCoach.chargen.setMode(game.actors.get(id), false), id))
  // The Creation page heads with the strip of portraits: the system's gallery, then the folder's pictures.
  const strip = await until(page, (id) => {
    const choices = document.querySelectorAll(`.pc-sheet[id*="${id}"] .pc-portrait-strip .pc-strip-choice`)
    return choices.length ? { choices: choices.length } : null
  }, id, { timeout: 8000 })
  p.check(Boolean(strip) && strip.choices >= 30, "in creation mode the Creation page shows a strip of portraits, the gallery's and the folder's", strip)
  // Creation mode opens on the Creation page; the die is on the portrait in the head, on the Virtues page.
  // A Princess made at random wears a gallery drawing, whose die rolls another drawing: she starts on
  // one of the folder's pictures, so the die rolls the folder's.
  await page.evaluate(({ id, img }) => game.actors.get(id).update({ img, 'prototypeToken.texture.src': img }), { id, img: pictures[0] })
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  const portraitDie = page.locator('.pc-sheet .pc-portrait-roll').first()
  await portraitDie.waitFor({ state: 'visible', timeout: scaled(8000) })
  await portraitDie.click()
  const rolled = await until(page, ({ id, pictures }) => {
    const a = game.actors.get(id)
    return pictures.includes(a.img) && a.prototypeToken.texture.src === a.img ? { img: a.img, token: a.prototypeToken.texture.src } : null
  }, { id, pictures }, { timeout: 8000 })
  p.check(Boolean(rolled), "the die on the portrait sets a picture from the GM's folder as the portrait and the token's picture", rolled)
  await page.evaluate((id) => game.pumpkinCoach.chargen.setMode(game.actors.get(id), false), id)
  await until(page, (id) => !document.querySelector(`.pc-sheet[id*="${id}"] .pc-portrait-roll`), id, { timeout: 8000 })
  await page.evaluate((was) => game.settings.set('pumpkin-coach', 'portrait-list', was), listWas)
  // Anyone who is not a Princess has her portrait picker (the user's ask, 2026-12-15): a click on their picture
  // opens it, with Lydia Comer's gallery and the icons, not core's file picker; a gallery portrait picked becomes
  // their portrait, and its round token their token's picture.
  const pickerNpc = await page.evaluate(async (tag) => (await foundry.documents.Actor.create({ name: `${tag} ladle npc`, type: 'npc' }))?.id ?? null, PROBE_TAG)
  p.cleanup(() => page.evaluate((id) => game.actors.get(id)?.delete(), pickerNpc))
  await page.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), pickerNpc)
  const npcPicture = page.locator(`.pc-npc-sheet[id*="${pickerNpc}"] .pc-doc-img[data-action="editPortrait"]`).first()
  await npcPicture.waitFor({ state: 'visible', timeout: scaled(8000) })
  await npcPicture.click()
  const npcPicker = await until(page, () => {
    const d = document.querySelector('.pc-portrait-dialog')
    if (!d) return null
    return {
      gallery: d.querySelectorAll('.pc-portrait-shipped .pc-portrait-choice').length,
      icons: d.querySelectorAll('.pc-portrait-icons .pc-portrait-folder').length,
      filePicker: [...foundry.applications.instances.values()].some(a => a instanceof foundry.applications.apps.FilePicker)
    }
  }, null, { timeout: 8000 })
  p.check(npcPicker?.gallery >= 30 && npcPicker.icons > 0 && !npcPicker.filePicker,
    "a non-Princess character's picture opens the portrait picker, with Lydia Comer's gallery and the icons, not core's file picker", npcPicker)
  await page.locator('.pc-portrait-dialog .pc-portrait-shipped .pc-portrait-choice').nth(2).click()
  const npcPicked = await until(page, (id) => {
    const a = game.actors.get(id)
    return a.img.includes('/art/lydia-comer/portraits/') && a.prototypeToken.texture.src === a.img.replace('/portraits/', '/tokens/')
      ? { img: a.img.split('/').pop(), token: a.prototypeToken.texture.src.split('/').pop() }
      : null
  }, pickerNpc, { timeout: 8000 })
  p.check(Boolean(npcPicked), 'a gallery portrait picked for them becomes their portrait, and its round token their token\'s picture', npcPicked)
  // Show to all, under both pictures, for the Game Master (portraits/show.mjs); the other users' side is dev:give's.
  const showLinks = await page.evaluate(({ id, npc }) => ({
    princess: Boolean(document.querySelector(`.pc-sheet[id*="${id}"] .pc-portrait-col [data-action="showPortrait"]`)),
    npc: Boolean(document.querySelector(`.pc-npc-sheet[id*="${npc}"] .pc-doc-head [data-action="showPortrait"]`))
  }), { id, npc: pickerNpc })
  p.check(showLinks.princess && showLinks.npc, "the Game Master has Show to all under a Princess's portrait and under a non-Princess's picture", showLinks)
  // It asks first (the user's ask, 2026-12-18): themed, "Hide the name" ticked, Show to all its default; Cancel shows nothing.
  await page.locator(`.pc-npc-sheet[id*="${pickerNpc}"] .pc-doc-head [data-action="showPortrait"]`).first().click()
  const ask = page.locator('.application.pc-show-ask').last()
  await ask.waitFor({ state: 'visible', timeout: scaled(10000) })
  const asked = {
    ticked: await ask.locator('input[name="hideName"]').isChecked(),
    themed: await ask.evaluate(el => el.classList.contains('pc-themed')),
    first: await ask.locator('button[data-action="show"]').evaluate(b => b.hasAttribute('autofocus'))
  }
  await ask.locator('button[data-action="cancel"]').click()
  await ask.waitFor({ state: 'detached', timeout: scaled(10000) })
  p.check(asked.ticked && asked.themed && asked.first, 'Show to all asks first, themed, with Hide the name ticked and Show to all its default; Cancel closes it', asked)
  // And under a thing's, a feature's, a spell's and an Item Pile's (the user's ask, 2026-12-16), in the same place; none
  // while the picture is core's blank bag, and there once it is given one.
  const everything = await page.evaluate(async ({ npc, tag }) => {
    const settle = () => new Promise(resolve => setTimeout(resolve, 500))
    const look = async doc => {
      await doc.sheet.render({ force: true })
      await settle()
      const img = doc.sheet.element.querySelector('.pc-doc-head .pc-doc-img')
      const b = doc.sheet.element.querySelector('.pc-doc-head [data-action="showPortrait"]')
      const [i, r] = [img?.getBoundingClientRect(), b?.getBoundingClientRect()]
      return { button: Boolean(b), live: b ? !b.disabled : null, under: r ? r.top >= i.bottom && Math.abs((r.left + r.right) - (i.left + i.right)) < 4 : null, bare: b ? globalThis.getComputedStyle(b).borderTopWidth === '0px' : null }
    }
    const out = {}
    const made = await game.actors.get(npc).createEmbeddedDocuments('Item', ['item', 'feature', 'spell'].map(type => ({ name: `${tag} whisk ${type}`, type })))
    for (const item of made) {
      const blank = await look(item)
      await item.update({ img: 'icons/svg/barrel.svg' })
      await settle()
      out[item.type] = { blank: blank.button, ...await look(item) }
      await item.sheet.close({ animate: false })
    }
    const pile = await foundry.documents.Actor.create({ name: `${tag} larder`, type: 'pile' })
    out.pile = { blank: false, ...await look(pile) }
    await pile.sheet.close({ animate: false })
    await pile.delete()
    return out
  }, { npc: pickerNpc, tag: PROBE_TAG })
  p.check(['item', 'feature', 'spell', 'pile'].every(k => { const s = everything[k]; return s && !s.blank && s.button && s.live && s.under && s.bare }),
    "a thing, a feature, a spell and an Item Pile have Show to all under their picture, as a character has, and none while an item's is Foundry's blank bag", everything)
  await page.evaluate((id) => game.actors.get(id)?.sheet.close({ animate: false }), pickerNpc)
  // Theme (in the foot) and Gift (on the Gifts page, in creation mode) are as wide as their longest
  // choice, never cut short: each measured where it shows.
  const measure = (name) => page.evaluate((name) => {
    const sel = [...document.querySelectorAll(`.pc-sheet select[name="${name}"]`)].find(s => s.offsetWidth > 0)
    if (!sel) return { name, width: 0, natural: 1 }
    const clone = sel.cloneNode(true)
    clone.style.cssText = 'position:absolute;visibility:hidden;width:auto'
    sel.parentElement.append(clone)
    const natural = clone.offsetWidth
    clone.remove()
    return { name, width: sel.offsetWidth, natural }
  }, name)
  const selects = [await measure('system.princessTheme.value')]
  await sheet.locator('nav [data-tab="gifts"]').first().click()
  await until(page, () => document.querySelector('.pc-sheet .pc-tab-gifts')?.classList.contains('active'), null, { timeout: 5000 })
  p.check(selects.every(s => s.width > 0 && s.width >= s.natural), 'the Theme choice is shown whole, not cut short', selects)

  // Closed on another page, the sheet opens on Virtues again.
  await page.evaluate((id) => game.actors.get(id).sheet.close(), id)
  await until(page, () => !document.querySelector('.pc-sheet'), null, { timeout: 8000 })
  await page.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), id)
  await page.locator('.pc-sheet').first().waitFor({ state: 'visible', timeout: scaled(15000) })
  const reopened = await page.evaluate(() => document.querySelector('.pc-sheet .pc-tab.active')?.dataset.tab ?? null)
  p.check(reopened === 'virtues', 'closed on the Gifts page, the sheet opens on Virtues again', reopened)

  // A Virtue test, clicked: the dialog's normal roll, then the system's card.
  const fresh = await messagesSince(page)
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  await sheet.locator('[data-action="rollVirtue"]').first().click()
  const normal = page.locator('dialog button[data-action="normal"], .application button[data-action="normal"]').first()
  await normal.waitFor({ state: 'visible', timeout: scaled(10000) })
  // The dialog wears her theme, as everything the sheet makes does.
  const want = await page.evaluate((id) => {
    const v = game.actors.get(id).system.princessTheme?.value
    return ['default', 'candy', 'dragon', 'market', 'goth'].includes(v) ? v : 'default'
  }, id)
  const themedDialog = await page.evaluate((want) => Boolean(document.querySelector(`.application.pc-dialog.pc-themed.pc-theme-${want}.${want === 'goth' ? 'theme-dark' : 'theme-light'} button[data-action="normal"]`)), want)
  // As wide as the Attack window, its three ways on one row (the user's report, 2026-12-10: it ran the screen's width).
  const testWidth = await page.evaluate(() => {
    const app = document.querySelector('.application.pc-dialog button[data-action="normal"]')?.closest('.application')
    const buttons = [...(app?.querySelectorAll('footer button') ?? [])]
    const tops = buttons.map(b => Math.round(b.getBoundingClientRect().top))
    // The default way is filled with the accent (the user's pick, 2026-12-10), or glows when an Ailment set it.
    const submit = buttons.find(b => b.type === 'submit')
    const other = buttons.find(b => b !== submit)
    return {
      width: Math.round(app?.getBoundingClientRect().width ?? 0),
      buttons: tops.length,
      oneRow: tops.length === 3 && new Set(tops).size === 1,
      submit: submit?.dataset.action ?? null,
      marked: buttons.filter(b => b.classList.contains('pc-d20-default')).map(b => b.dataset.action),
      glow: Boolean(submit?.classList.contains('pc-ailing-default')),
      filled: Boolean(submit && other) && getComputedStyle(submit).backgroundColor !== getComputedStyle(other).backgroundColor
    }
  })
  p.check(testWidth.width > 0 && testWidth.width <= 420 && testWidth.oneRow, "the Virtue test's window is no wider than the Attack window, its three ways on one row", testWidth)
  p.check(testWidth.filled && (testWidth.glow ? testWidth.marked.length === 0 : testWidth.submit === 'normal' && testWidth.marked.join() === 'normal'),
    "the Virtue test's default way stands out: the plain roll filled with the accent, the others not (or, an Ailment's, glowing)", testWidth)
  await normal.click()
  const vcard = await until(page, (before) => game.messages.contents.some(m => !before.includes(m.id) && `${m.flavor}${m.content}`.includes('pc-chat-virtue')), fresh.mark, { timeout: 10000 })
  p.check(Boolean(vcard), 'a Virtue test clicked on the sheet posts its card')
  const themedCard = await until(page, (want) => Boolean(document.querySelector(`#chat-log .pc-chat.pc-chat-virtue.pc-theme-${want}, .chat-log .pc-chat.pc-chat-virtue.pc-theme-${want}`)), want, { timeout: 8000 })
  p.check(themedDialog && Boolean(themedCard), "the Virtue test's dialog and its chat card wear her theme", { want, themedDialog, themedCard })
  // The card keeps its facts, not its words, and each reader draws it again in their own language
  // (sheet/roll-cards.mjs): the flag names the Virtue by key, and the card in the chat is drawn from it.
  const facts = await page.evaluate((before) => {
    const m = game.messages.contents.findLast(m => !before.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test')
    if (!m) return null
    const card = m.getFlag('pumpkin-coach', 'card').data
    const shown = document.querySelector(`[data-message-id="${m.id}"] .pc-chat-virtue .pc-chat-title`)?.textContent.trim()
    const virtue = game.i18n.localize(`PUMPKINCOACH.Sheet.Virtue.${card.virtue}`)
    return { key: card.virtue, mode: card.mode, shown, want: game.i18n.format('PUMPKINCOACH.Sheet.Roll.VirtueTitle', { virtue }) }
  }, fresh.mark)
  p.check(Boolean(facts) && /^[a-z]+$/.test(facts.key) && Boolean(facts.mode) && facts.shown === facts.want,
    "a roll card keeps its facts by key, and is drawn from them in the reader's language", facts)

  // A natural 1 or 20 (the book: a 1 always succeeds, a 20 always fails) is a chip on the card, and a
  // WITS 1 or a GRACE 20 adds its hint. The dice are forced for one roll by core's random source
  // (lib.mjs withDice: 0.999 is a 1 and 0.001 a 20), put back at once.
  const forcedVirtue = async (virtue, uniform) => {
    const before = await markMessages(page)
    return withDice(page, uniform, async () => {
      await sheet.locator(`[data-action="rollVirtue"][data-virtue="${virtue}"]`).first().click()
      const go = page.locator('dialog button[data-action="normal"], .application button[data-action="normal"]').first()
      await go.waitFor({ state: 'visible', timeout: scaled(10000) })
      await go.click()
      return until(page, (before) => {
        const m = game.messages.contents.find(x => !before.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test')
        const el = m && document.querySelector(`[data-message-id="${m.id}"] .pc-chat-virtue`)
        if (!el) return null
        const chip = el.querySelector('.pc-crit-chip')
        return {
          natural: m.getFlag('pumpkin-coach', 'roll')?.natural ?? null,
          success: m.getFlag('pumpkin-coach', 'roll')?.success ?? null,
          chip: chip ? { text: chip.textContent.trim(), success: chip.classList.contains('pc-crit-success') } : null,
          hint: el.querySelector('.pc-hint')?.textContent.trim() ?? null,
          wantChip: game.i18n.localize(m.getFlag('pumpkin-coach', 'roll')?.natural === 1 ? 'PUMPKINCOACH.Sheet.Roll.CritSuccess' : 'PUMPKINCOACH.Sheet.Roll.CritFailure'),
          wantHint: game.i18n.localize(m.getFlag('pumpkin-coach', 'roll')?.natural === 1 ? 'PUMPKINCOACH.Sheet.Roll.CritInitiative' : 'PUMPKINCOACH.Sheet.Roll.CritDefend')
        }
      }, before, { timeout: 10000 })
    })
  }
  const witsOne = await forcedVirtue('wits', 0.999)
  p.check(Boolean(witsOne) && witsOne.natural === 1 && witsOne.success === true && witsOne.chip?.success === true && witsOne.chip.text === witsOne.wantChip && witsOne.hint === witsOne.wantHint,
    'a natural 1 on a WITS test succeeds, wears the Critical success chip and the two-Actions hint', witsOne)
  const graceTwenty = await forcedVirtue('grace', 0.001)
  p.check(Boolean(graceTwenty) && graceTwenty.natural === 20 && graceTwenty.success === false && graceTwenty.chip?.success === false && graceTwenty.chip.text === graceTwenty.wantChip && graceTwenty.hint === graceTwenty.wantHint,
    'a natural 20 on a GRACE test fails, wears the Critical failure chip and the Armor hint', graceTwenty)

  // The Gift Dice, clicked (the user's ask, 2026-12-10): the dialog opens on Choose Special Ability at
  // Select before rolling…, Other last, Roll waiting for a choice, the warning upright in the dialogs'
  // callout just below the choice, and no Target fold. Other picked, Roll rolls, and the card follows.
  await sheet.locator('nav [data-tab="gifts"]').first().click()
  await sheet.locator('[data-action="rollGiftDice"]').first().click()
  const ok = page.locator('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]').first()
  await ok.waitFor({ state: 'visible', timeout: scaled(10000) })
  const giftAsk = await page.evaluate(() => {
    const select = document.querySelector('.application.pc-dialog select[name="ability"]')
    const root = select?.closest('.application')
    if (!root) return null
    const options = [...select.options]
    const group = select.closest('.form-group')
    const warn = group?.nextElementSibling
    const roll = root.querySelector('footer button[data-action="ok"]')
    const state = {
      label: group?.querySelector('label')?.textContent.trim() ?? null,
      first: { value: options[0]?.value, text: options[0]?.textContent.trim(), chosen: select.value === '' && options[0]?.selected },
      last: options.at(-1)?.value ?? null,
      waits: Boolean(roll?.disabled),
      warn: warn?.classList.contains('pc-callout') ? { text: warn.textContent.trim(), icon: Boolean(warn.querySelector('.fa-triangle-exclamation')), style: getComputedStyle(warn).fontStyle } : null,
      targetFold: Boolean(root.querySelector('.pc-attack-fold[data-fold="target"]')),
      want: {
        label: game.i18n.localize('PUMPKINCOACH.Sheet.Roll.GiftAbility'),
        first: game.i18n.localize('PUMPKINCOACH.Sheet.Roll.GiftAbilityPick'),
        warn: game.i18n.localize('PUMPKINCOACH.Sheet.Roll.GiftDiceWarn')
      }
    }
    select.value = 'other'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    state.ready = Boolean(roll && !roll.disabled)
    return state
  })
  p.check(Boolean(giftAsk) && giftAsk.label === giftAsk.want.label && giftAsk.first.value === '' && giftAsk.first.text === giftAsk.want.first && giftAsk.first.chosen &&
    giftAsk.last === 'other' && giftAsk.waits && giftAsk.ready && giftAsk.warn?.text === giftAsk.want.warn && giftAsk.warn.icon && giftAsk.warn.style === 'normal' && !giftAsk.targetFold,
  'the Gift Dice dialog asks Choose Special Ability, opening on Select before rolling…, Other last; Roll waits for a choice and wakes once Other is picked; the warning sits upright in a callout just below the choice; no Target fold', giftAsk)
  await ok.click()
  const gcard = await until(page, (before) => game.messages.contents.some(m => !before.includes(m.id) && `${m.flavor}${m.content}`.includes('pc-chat-gift-dice')), fresh.mark, { timeout: 10000 })
  p.check(Boolean(gcard), 'the Gift Dice clicked on the sheet post their card')
  // Rolled for Other, the card names no ability. Her unlocked Special Abilities are offered, never an
  // Innate one (they spend no dice). One picked heads the card with its name, and each [SUM] and [DICE] of
  // its words shows bold in brackets, its name kept with the roll's sum or count. Structure and numbers
  // only: the row's words are never printed.
  const otherCard = await page.evaluate((before) => {
    const m = game.messages.contents.findLast(x => !before.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'gift-dice')
    const el = m && document.querySelector(`.chat-log [data-message-id="${m.id}"]`)
    return m ? { flagged: Boolean(m.getFlag('pumpkin-coach', 'card').data.ability), shown: Boolean(el?.querySelector('.pc-gift-ability')) } : null
  }, fresh.mark)
  p.check(otherCard && !otherCard.flagged && !otherCard.shown, 'the Gift Dice rolled for Other name no ability on their card', otherCard)
  // The roll writes its spent die just after its card: wait for that write (none when no die was spent) before
  // putting the dice back, or it lands over the reset and the next roll finds none left.
  await until(page, (id) => Object.values(game.actors.get(id)._source.system.giftDice ?? {}).some(Boolean) || null, id, { timeout: 3000 })
  await page.evaluate((id) => { const a = game.actors.get(id); return a.update({ 'system.giftDice': Object.fromEntries(Object.keys(a._source.system.giftDice).map(k => [k, false])) }) }, id)
  await until(page, (id) => Object.values(game.actors.get(id)._source.system.giftDice ?? {}).every(v => !v) || null, id, { timeout: 5000 })
  const abilityBefore = await markMessages(page)
  // The first dialog fades out after its roll: wait for it to go, or its hidden OK is the one found.
  await until(page, () => document.querySelector('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]') ? null : true, null, { timeout: 5000 })
  await sheet.locator('[data-action="rollGiftDice"]').first().click()
  await ok.waitFor({ state: 'visible', timeout: scaled(10000) })
  const abilityPicker = await page.evaluate(() => {
    const select = document.querySelector('.application.pc-dialog select[name="ability"]')
    if (!select) return null
    const options = [...select.options]
    const first = options.find(o => o.value && o.value !== 'other')
    const groups = [...select.querySelectorAll('optgroup')].length
    const placeholder = options[0]?.value === '' && select.value === ''
    const otherLast = options.at(-1)?.value === 'other'
    if (first) { select.value = first.value; select.dispatchEvent(new Event('change', { bubbles: true })) }
    const innate = options.filter(o => o.value.startsWith('innate:')).length
    return { placeholder, otherLast, groups, innate, abilities: options.filter(o => o.value && o.value !== 'other').length, picked: Boolean(first) }
  })
  await ok.click()
  const abilityCard = await until(page, (before) => {
    const m = game.messages.contents.find(x => !before.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'gift-dice')
    const el = m && document.querySelector(`.chat-log [data-message-id="${m.id}"]`)
    if (!el) return null
    const data = m.getFlag('pumpkin-coach', 'card').data
    const want = (String(data.ability?.text ?? '').match(/\[\s*(SUM|DICE)\s*\]/gi) ?? []).map(t => /SUM/i.test(t) ? `[SUM:\u00a0${m.rolls[0].total}]` : `[DICE:\u00a0${data.n}]`)
    const shown = [...el.querySelectorAll('.pc-gift-ability strong.pc-token')].map(s => s.textContent.trim())
    return {
      named: Boolean(data.ability?.name) && el.querySelector('.pc-gift-ability-name')?.textContent.trim() === data.ability.name,
      tokens: shown.length,
      tokensMatch: JSON.stringify(shown) === JSON.stringify(want),
      noRaw: !/\[\s*(SUM|DICE)\s*\]/i.test(el.querySelector('.pc-gift-ability')?.textContent ?? '')
    }
  }, abilityBefore, { timeout: 10000 })
  p.check(abilityPicker?.placeholder && abilityPicker.otherLast && abilityPicker.picked && abilityPicker.groups === 1 && abilityPicker.innate === 0, 'the Gift Dice dialog offers her Special Abilities alone under their heading, no Innate one, between Select before rolling… and Other', abilityPicker)
  p.check(abilityCard?.named && abilityCard.tokensMatch && abilityCard.noRaw, "the ability picked heads the card, its tokens bold in brackets, each name kept with the roll's sum or count", abilityCard)
  // The Heart Dice, clicked: d4s, as the rulebook has them, the count dialog offering the dice she has not spent.
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  const hok = page.locator('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]').first()
  await hok.waitFor({ state: 'visible', timeout: scaled(10000) })
  await hok.click()
  const hcard = await until(page, (before) => {
    const m = game.messages.contents.find(m => !before.includes(m.id) && `${m.flavor}${m.content}`.includes('pc-chat-heart-dice'))
    return m ? m.rolls[0]?.formula ?? '' : null
  }, fresh.mark, { timeout: 10000 })
  p.check(typeof hcard === 'string' && /d4$/.test(hcard), 'the Heart Dice clicked on the sheet roll d4s and post their card', hcard)
  const posted = (await fresh()).length
  p.check(posted >= 3, 'three cards were posted', posted)

  // Tooltips off and on again, without a re-render.
  const tips = () => page.evaluate(() => document.querySelectorAll('.pc-sheet [data-pc-tip][data-tooltip-text]').length)
  const on = await tips()
  const tipsWas = await forceSetting(p, page, 'sheet-tooltips', false)
  const off = await until(page, () => document.querySelectorAll('.pc-sheet [data-pc-tip][data-tooltip-text]').length === 0, null, { timeout: 5000 })
  await page.evaluate((was) => game.settings.set('pumpkin-coach', 'sheet-tooltips', was), tipsWas)
  const back = await until(page, () => document.querySelectorAll('.pc-sheet [data-pc-tip][data-tooltip-text]').length, null, { timeout: 5000 })
  p.check(on > 0 && off && back === on, `the tooltips go with the setting and come back (${on})`, { on, off, back })

  // The theme.
  const theme = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    const was = a.system.princessTheme?.value ?? 'default'
    const want = was === 'candy' ? 'dragon' : 'candy'
    const select = document.querySelector('.pc-sheet select[name="system.princessTheme.value"]')
    select.value = want
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await globalThis.__pcUntil(() => document.querySelector('.pc-sheet')?.dataset.theme === want, 5000)
    return { want, shown: document.querySelector('.pc-sheet')?.dataset.theme, saved: game.actors.get(id).system.princessTheme?.value }
  }, id)
  p.check(theme.shown === theme.want && theme.saved === theme.want, 'the theme select restyles the sheet and saves on her', theme)
  // Goth, the one dark theme, last in the select (the user's ask and pick of a live trial, 2026-12-08):
  // light ink on black paper, and what the sheet opens wears it with core's dark scheme: a Virtue test's
  // dialog opened from her sheet, read as drawn (Foundry review #9: the classes a function returns had
  // been read, and no dialog drawn), and the card it posts. Her theme is put back after.
  const goth = await page.evaluate(async ({ id, back }) => {
    const select = document.querySelector('.pc-sheet select[name="system.princessTheme.value"]')
    const last = select?.options[select.options.length - 1]
    const lastOk = last?.value === 'goth' && last.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.Themes.goth')
    const pick = async value => {
      const sel = document.querySelector('.pc-sheet select[name="system.princessTheme.value"]')
      sel.value = value
      sel.dispatchEvent(new Event('change', { bubbles: true }))
      return globalThis.__pcUntil(() => document.querySelector('.pc-sheet')?.dataset.theme === value && game.actors.get(id).system.princessTheme?.value === value, 5000)
    }
    await pick('goth')
    const el = document.querySelector('.pc-sheet')
    const lum = c => { const [r, g, b] = (c.match(/[\d.]+/g) ?? []).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 }
    const round = n => Math.round(n * 100) / 100
    const inkOf = node => node ? round(lum(getComputedStyle(node).color)) : null
    // A ground's lightness: the veil over the paper when it wears one, else its own colour; null when see-through.
    const groundOf = node => {
      if (!node) return null
      const style = getComputedStyle(node)
      const color = style.backgroundImage.match(/rgba?\([^)]*\)/)?.[0] ?? style.backgroundColor
      const alpha = (color.match(/[\d.]+/g) ?? []).map(Number)[3] ?? 1
      return alpha >= 0.5 ? round(lum(color)) : null
    }
    const label = el?.querySelector('.pc-label')
    const panel = el?.querySelector('.pc-head')
    const r = {
      lastOk,
      shown: el?.dataset.theme,
      ink: inkOf(label),
      veiled: panel ? getComputedStyle(panel).backgroundImage.includes('linear-gradient') : null
    }
    // Her Virtue test's dialog, as drawn: its classes, and its words' ink on its window's ground.
    const dialogs = () => [...document.querySelectorAll('.application.pc-dialog')]
    const before = dialogs()
    el?.querySelector('[data-action="rollVirtue"]')?.click()
    const dialog = await globalThis.__pcUntil(() => dialogs().find(d => !before.includes(d) && d.querySelector('button[data-action="normal"]')), 8000)
    r.dialog = dialog
      ? {
          dark: dialog.classList.contains('theme-dark') && !dialog.classList.contains('theme-light'),
          goth: dialog.classList.contains('pc-theme-goth'),
          ink: inkOf(dialog.querySelector(':scope > .window-content .pc-callout')),
          ground: groundOf(dialog.querySelector(':scope > .window-content'))
        }
      : null
    // Answered, it closes and posts the card, which wears her theme too.
    const mark = game.messages.map(m => m.id)
    dialog?.querySelector('button[data-action="normal"]')?.click()
    await globalThis.__pcUntil(() => !dialog?.isConnected, 5000)
    const card = await globalThis.__pcUntil(() => {
      const m = game.messages.contents.find(x => !mark.includes(x.id) && x.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test')
      return m ? document.querySelector(`[data-message-id="${m.id}"] .pc-chat.pc-chat-virtue.pc-theme-goth`) : null
    }, 8000)
    r.card = card ? { ink: inkOf(card.querySelector('.pc-chat-title')), ground: groundOf(card) } : null
    await pick(back)
    r.back = document.querySelector('.pc-sheet')?.dataset.theme === back
    return r
  }, { id, back: theme.want })
  const lightOnDark = (x) => x?.ink > 0.6 && x.ground !== null && x.ground < 0.3
  p.check(goth.lastOk && goth.shown === 'goth' && goth.ink > 0.7 && goth.veiled && goth.back,
    'Goth is the last theme: light ink on the veiled black paper', goth)
  p.check(goth.dialog?.dark && goth.dialog.goth && lightOnDark(goth.dialog) && lightOnDark(goth.card),
    "Goth's Virtue test dialog is drawn in the dark scheme of core, light ink on a dark ground, and so is the card it posts", { dialog: goth.dialog, card: goth.card })
  // The foot's logo opens the system's welcome.
  await sheet.locator('.pc-foot button[data-action="openWelcome"]').first().click()
  // It is headed by the system's logo and, beside it, the publisher's Compatible logo, both loaded, over the system's notice, and says where to buy the books.
  const welcomed = await until(page, () => {
    const w = foundry.applications.instances.get('pumpkin-coach-welcome')
    if (!w?.rendered) return null
    const logo = w.element.querySelector('.pc-welcome-head img.pc-welcome-logo')
    const compatible = w.element.querySelector('.pc-welcome-head img.pc-welcome-compatible')
    if (![logo, compatible].every(i => i?.complete && i.naturalWidth > 0)) return null
    const [own, theirs] = [logo, compatible].map(i => i.getBoundingClientRect())
    return {
      logoHeight: Math.round(own.height),
      compatibleWidth: Math.round(theirs.width),
      beside: own.right <= theirs.left && theirs.top > own.top && theirs.bottom < own.bottom,
      notice: w.element.querySelector('.pc-welcome-notice')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.Notice'),
      buy: [...w.element.querySelectorAll('.pc-required a.pc-buy')].filter(a => a.href.startsWith('https://')).length,
      ownLinks: new Set([...w.element.querySelectorAll('.pc-required a.pc-buy')].map(a => a.href)).size,
      scrolls: getComputedStyle(w.element.querySelector('.pc-body')).overflowY === 'auto' && w.element.getBoundingClientRect().height <= window.innerHeight * 0.88 + 1,
      // At each GM's login while its box is ticked (the default): the box is in its foot, ticked.
      onStart: w.element.querySelector('.pc-foot input[name="welcome-on-start"]')?.checked === true,
      due: game.pumpkinCoach.welcomeDue() === true
    }
  }, null, { timeout: 8000 })
  // Its status marks and its links read on the parchment: at least 4.5:1 against the paper's average
  // colour, every tint between it and the paper laid over it in turn (core's notification colours on it
  // had been 1.0 to 1.7:1).
  const legible = await page.evaluate(() => {
    const w = foundry.applications.instances.get('pumpkin-coach-welcome')
    if (!w?.rendered) return null
    const paper = [218, 216, 205]
    const rgba = s => { const m = s.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; return [m[0], m[1], m[2], m[3] ?? 1] }
    const over = (fg, bg) => fg.slice(0, 3).map((c, i) => c * fg[3] + bg[i] * (1 - fg[3]))
    const lum = rgb => {
      const [r, g, b] = rgb.map(c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return Math.round((x + 0.05) / (y + 0.05) * 10) / 10 }
    // The ground under an element: the element's own background and each ancestor's, up to the window or
    // to the box that draws a picture (the parchment), composed over the paper's average from the
    // outermost in, so a mark inside a tinted box is measured on both tints (Foundry review #8: the
    // mark's own tint alone had been measured).
    const groundOf = el => {
      const tints = []
      for (let n = el; n && n !== w.element; n = n.parentElement) {
        const c = getComputedStyle(n)
        if (c.backgroundImage !== 'none') break
        tints.push(rgba(c.backgroundColor))
      }
      return tints.reverse().reduce((bg, fg) => over(fg, bg), paper)
    }
    const of = el => { const ground = groundOf(el); return ratio(over(rgba(getComputedStyle(el).color), ground), ground) }
    return {
      marks: [...w.element.querySelectorAll('.pc-steps-list .pc-status')].map(of),
      links: [...w.element.querySelectorAll('a[href]:not(.pc-buy)')].map(of)
    }
  })
  p.check(Boolean(legible) && legible.marks.length === 2 && legible.links.length >= 1 && [...legible.marks, ...legible.links].every(r => r >= 4.5),
    "the welcome's status marks and its links are at least 4.5:1 against the parchment", legible)
  // ...and its marks follow the world while it is open: the core book's path cleared turns the first
  // to "not yet", and set again turns it back (welcome-app.mjs, registerWelcome).
  const firstMark = (want) => until(page, (want) => foundry.applications.instances.get('pumpkin-coach-welcome')?.element
    .querySelector('.pc-steps-list .pc-status')?.classList.contains(want) ?? false, want, { timeout: 5000 })
  const pathWas = await forceSetting(p, page, 'rulebook-pdf', '')
  const clearedMark = await firstMark('pc-todo')
  await page.evaluate((v) => game.settings.set('pumpkin-coach', 'rulebook-pdf', v), pathWas || 'pumpkin-coach/probe-none.pdf')
  const setMark = await firstMark('pc-done')
  p.check(clearedMark && setMark, "the open welcome's first mark follows the core book's path: cleared, it says not yet; set, it says done", { clearedMark, setMark })
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-welcome')?.close())
  p.check(Boolean(welcomed) && welcomed.logoHeight === 210 && welcomed.compatibleWidth === 190 && welcomed.beside && welcomed.notice && welcomed.buy === 3 && welcomed.ownLinks === 3 && welcomed.scrolls,
    "a click on the foot's logo opens the welcome: the system's logo at its head with the Compatible logo beside it, the notice, each book's own buy link, and a body that scrolls", welcomed)
  p.check(Boolean(welcomed) && welcomed.onStart && welcomed.due,
    "the welcome opens at each GM's login by default: its foot has the box, ticked, for the GM", welcomed)

  // "More below": a page that can scroll further shows the down-arrow and fades its foot; at the bottom
  // both go, and a click on the arrow scrolls down.
  await sheet.locator('nav [data-tab="gifts"]').first().click()
  const moreCue = await page.evaluate(async (id) => {
    const sh = game.actors.get(id).sheet
    sh.setPosition({ height: 520 })
    const wait = globalThis.__pcSleep
    await wait(400)
    const tab = sh.element.querySelector('.pc-tab.active')
    const cue = sh.element.querySelector(':scope > .pc-more')
    const shown = Boolean(cue && !cue.hidden && tab?.classList.contains('pc-more-below'))
    const top = tab.scrollTop
    cue?.click()
    await wait(700)
    const scrolled = tab.scrollTop > top
    tab.scrollTop = tab.scrollHeight
    await wait(300)
    const gone = Boolean(cue?.hidden && !tab.classList.contains('pc-more-below'))
    sh.setPosition({ height: sh.options.position.height })
    tab.scrollTop = 0
    return { shown, scrolled, gone }
  }, id)
  p.check(moreCue.shown && moreCue.scrolled && moreCue.gone, 'a page with more below shows the down-arrow, which scrolls on, and both go at the bottom', moreCue)
  // An NPC's sheet scrolls as a whole and has the same cue: with more things than fit, the cue shows,
  // the wheel over the things list scrolls the sheet (not an inner box), and at the bottom the cue goes.
  // A thing with dice of its own and a long name (their magic, the Purse's row: docs/design.md, Magic for
  // anyone who is no Princess) keeps its row, its chip and the page within the sheet's width.
  const npcScroll = await page.evaluate(async (tag) => {
    const wait = globalThis.__pcSleep
    const items = Array.from({ length: 14 }, (_, i) => ({ name: `Spoon ${i + 1}`, type: 'item' }))
    items.push({ name: `Ladle ${'and ladle '.repeat(12).trim()}`, type: 'item', system: { magic: { dice: 2 } } })
    const npc = await foundry.documents.Actor.create({ name: `${tag} npc scroll`, type: 'npc', items, system: { notes: '<p>A cook who keeps many spoons.</p>' } })
    try {
      await npc.sheet.render({ force: true })
      await wait(500)
      npc.sheet.setPosition({ height: 480 })
      await wait(400)
      const el = npc.sheet.element
      const doc = el.querySelector(':scope > .window-content > .pc-doc')
      const cue = el.querySelector(':scope > .pc-more')
      const shown = Boolean(doc && cue && !cue.hidden && doc.classList.contains('pc-more-below') && doc.scrollHeight > doc.clientHeight)
      const row = el.querySelector('.pc-npc-item')
      const before = doc.scrollTop
      // The wheel over a row scrolls the row's nearest box that can scroll: it must be the sheet's page.
      let box = row
      while (box && box !== el && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement
      const wheelScrolls = box === doc
      // The long-named ladle: its row, name cell and chip end within the page, which has no sideways scroll.
      const ladle = npc.items.find(i => i.name.startsWith('Ladle'))
      const long = el.querySelector(`.pc-npc-item[data-item-id="${ladle?.id}"]`)
      const edge = doc.getBoundingClientRect().right + 1
      const right = sel => long?.querySelector(sel)?.getBoundingClientRect().right ?? Infinity
      const fits = Boolean(long?.querySelector('.pc-npc-name-cell .pc-own-dice')) && long.getBoundingClientRect().right <= edge && right('.pc-npc-name-cell') <= edge &&
        right('.pc-own-dice') <= edge && long.scrollWidth <= long.clientWidth + 1 && doc.scrollWidth <= doc.clientWidth + 1
      doc.scrollTop = doc.scrollHeight
      await wait(300)
      const gone = Boolean(cue.hidden && !doc.classList.contains('pc-more-below') && doc.scrollTop > before)
      return { shown, wheelScrolls, gone, fits }
    } finally {
      await npc.sheet.close()
      await npc.delete()
    }
  }, PROBE_TAG)
  p.check(npcScroll.shown && npcScroll.wheelScrolls && npcScroll.gone, "an NPC's sheet scrolls as a whole, the wheel over its things scrolling the sheet, with the more-below cue gone at the bottom", npcScroll)
  p.check(npcScroll.fits, "a thing of theirs with dice of its own and a long name keeps its row, its chip and the page within the sheet's width", { fits: npcScroll.fits })
  await sheet.locator('nav [data-tab="virtues"]').first().click()

  // The creation-mode wand.
  const wand = page.locator('.pc-sheet button[data-action="toggleChargen"]').first()
  await wand.click()
  const creating = await until(page, () => Boolean(document.querySelector('.pc-sheet .pc-tab-chargen')), null, { timeout: 8000 })
  // A page coming on in an open sheet is drawn by core after the foot: the sheet puts its parts back in order.
  const partOrder = (sel) => page.evaluate((sel) => [...(document.querySelector(sel)?.querySelectorAll(':scope > [data-application-part]') ?? [])].map(e => e.dataset.applicationPart), sel)
  const chargenParts = await partOrder(`.pc-sheet[id*="${id}"] .window-content`)
  p.check(chargenParts.at(-1) === 'footer' && chargenParts.includes('chargen') && chargenParts.indexOf('chargen') === chargenParts.indexOf('header') + 1,
    'the Creation page, coming on in an open sheet, sits under the head and the foot stays last', chargenParts)
  // In creation mode the Gift chooser heads the Gifts page, its name under it: Air Bladder's background
  // box, ported (the user's ask, 2026-12-08): her Gift's name in a box no one types in, a die that rolls
  // the Gift and a list icon that opens the Gift picker; no select, and nothing it sends with the form.
  await sheet.locator('nav [data-tab="gifts"]').first().click()
  const giftSelect = await until(page, () => {
    const t = document.querySelector('.pc-sheet .pc-tab-gifts.active')
    const choice = t?.querySelector(':scope > .pc-gift-select')
    const box = choice?.querySelector('input.pc-gift-name')
    if (!box) return null
    return {
      first: t.firstElementChild?.classList.contains('pc-godmother') && t.firstElementChild.nextElementSibling === choice,
      titleNext: choice.nextElementSibling?.classList.contains('pc-gift-head') ?? false,
      narrow: choice.querySelector('.pc-gift-choice').getBoundingClientRect().width < t.clientWidth * 0.75,
      box: box.readOnly && !box.name && box.dataset.action === 'giftPick',
      whole: box.scrollWidth <= box.clientWidth + 1,
      die: Boolean(choice.querySelector('button[data-action="chargenRoll"][data-field="gift"]')),
      list: Boolean(choice.querySelector('button[data-action="giftPick"]')),
      noSelect: !choice.querySelector('select')
    }
  }, null, { timeout: 8000 })
  p.check(Boolean(giftSelect) && giftSelect.first && giftSelect.titleNext && giftSelect.narrow && giftSelect.box && giftSelect.whole && giftSelect.die && giftSelect.list && giftSelect.noSelect,
    'in creation mode the Gift chooser comes right under her Fairy Godmother, above her Gift: a name box shown whole, a die and a list icon, narrower than the page, no select', giftSelect)
  await page.locator('.pc-sheet button[data-action="toggleChargen"]').first().click()
  const done = await until(page, () => !document.querySelector('.pc-sheet .pc-tab-chargen'), null, { timeout: 8000 })
  p.check(creating && done, 'the wand adds the Creation page, and takes it away again', { creating, done })

  // The New level page coming on in an open sheet (a throwaway at level 1, raised by the GM with her
  // sheet open): under the head too, the foot last. The raise's whispered card goes with her.
  const levelled = await page.evaluate(async (tag) => {
    const a = await CONFIG.Actor.documentClass.create({ name: `${tag} raised`, type: 'character', system: { level: { value: 1 } } }, { pcSilent: true })
    await a.sheet.render({ force: true })
    await a.update({ 'system.level.value': 2 })
    return a.id
  }, PROBE_TAG)
  if (levelled) p.cleanup(() => deleteWithCards(page, levelled))
  const levelPage = await until(page, (id) => Boolean(game.actors.get(id)?.sheet.element?.querySelector('.pc-tab-levelup')) || null, levelled, { timeout: 8000 })
  const levelParts = await page.evaluate((id) => [...(game.actors.get(id)?.sheet.element?.querySelector('.window-content')?.querySelectorAll(':scope > [data-application-part]') ?? [])].map(e => e.dataset.applicationPart), levelled)
  // The raise card follows the update a moment later: waited for, so it goes with her (spoken as her),
  // then counted a moment after: the tab that raised her posts it once (tab-mark.mjs).
  await until(page, (id) => game.messages.some(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'level-up') || null, levelled, { timeout: 5000 })
  await page.waitForTimeout(scaled(500))
  const raiseCards = await page.evaluate((id) => game.messages.filter(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'level-up').length, levelled)
  await page.evaluate((id) => game.actors.get(id)?.sheet.close({ animate: false }), levelled)
  if (levelled) await deleteWithCards(page, levelled)
  p.check(Boolean(levelPage) && levelParts.at(-1) === 'footer' && levelParts.indexOf('levelup') === levelParts.indexOf('header') + 1 && levelParts.includes('levelup'),
    'the New level page, coming on in an open sheet, sits under the head and the foot stays last', levelParts)
  p.check(raiseCards === 1, "a GM's raise posts one raise card", { raiseCards })

  // An ability taken from another Gift (Abundant Gifts; sheet/level-up.mjs): a throwaway at level 2 of one
  // Gift, her level 2 ability another Gift's and that level still to be done. The New level page's ability
  // step names that Gift, and the Gifts page shows the ability at level 2 with that Gift's name above it.
  // The names are the GM's tables' (the book's): compared in the page, and only the facts printed.
  const abundantWas = await forceSetting(p, page, 'abundant-gifts', true)
  const giftViewJs = systemScript('sheet/gift-view.mjs')
  const borrowed = await page.evaluate(async ({ tag, js }) => {
    const { giftList } = await import(js)
    const [own, other] = giftList().filter(g => g.key)
    if (!own || !other) return null
    const taken = { key: other.key, row: other.row, n: 2 }
    const a = await CONFIG.Actor.documentClass.create({
      name: `${tag} borrowed`,
      type: 'character',
      system: { level: { value: 2 }, giftChoice: { value: own.key } },
      flags: { 'pumpkin-coach': { abilities: { 2: taken }, levelUp: { pending: [2], steps: { 2: { ability: taken } } } } }
    }, { pcSilent: true })
    await a.sheet.render({ force: true })
    return a.id
  }, { tag: PROBE_TAG, js: giftViewJs })
  if (borrowed) p.cleanup(() => deleteWithCards(page, borrowed))
  // The sheet opens on the New level page, its level pending.
  const otherStep = borrowed && await until(page, async ({ id, js }) => {
    const el = game.actors.get(id)?.sheet.element?.querySelector('.pc-tab-levelup.active .pc-step[data-field="ability"] .pc-step-value')
    if (!el) return null
    const { giftList, specialAbility } = await import(js)
    const taken = game.actors.get(id).getFlag('pumpkin-coach', 'abilities')?.[2]
    const gift = giftList().find(g => g.key === taken?.key)?.name ?? ''
    return { gift: gift.length > 0, says: el.textContent.trim() === game.i18n.format('PUMPKINCOACH.Level.AbilityOther', { n: 2, name: specialAbility(taken, 2)?.name ?? '', gift }) }
  }, { id: borrowed, js: giftViewJs }, { timeout: 8000 })
  if (borrowed) await page.locator(`.pc-sheet[id*="${borrowed}"] nav [data-tab="gifts"]`).first().click()
  const fromShown = borrowed && await until(page, async ({ id, js }) => {
    const t = game.actors.get(id)?.sheet.element?.querySelector('.pc-tab-gifts.active')
    if (!t) return null
    const { giftList, specialAbility } = await import(js)
    const taken = game.actors.get(id).getFlag('pumpkin-coach', 'abilities')?.[2]
    const gift = giftList().find(g => g.key === taken?.key)?.name ?? ''
    const froms = [...t.querySelectorAll('.pc-special .pc-ability-from')]
    const card = froms[0]?.closest('.pc-ability')
    return {
      one: froms.length === 1,
      named: gift.length > 0 && froms[0]?.textContent.trim() === gift,
      unlocked: Boolean(card) && !card.classList.contains('pc-locked'),
      level: card?.querySelector('.pc-ability-level')?.textContent.trim() === game.i18n.format('PUMPKINCOACH.Sheet.LevelN', { n: 2 }),
      ability: card?.querySelector('.pc-ability-title')?.textContent.trim().endsWith(specialAbility(taken, 2)?.name ?? '') ?? false
    }
  }, { id: borrowed, js: giftViewJs }, { timeout: 8000 })
  await page.evaluate((id) => game.actors.get(id)?.sheet.close({ animate: false }), borrowed)
  if (borrowed) await deleteWithCards(page, borrowed)
  await page.evaluate((was) => game.settings.set('pumpkin-coach', 'abundant-gifts', was), abundantWas)
  p.check(Boolean(otherStep) && Object.values(otherStep).every(Boolean), "an ability taken from another Gift: the New level page's ability step names that Gift", otherStep)
  p.check(Boolean(fromShown) && Object.values(fromShown).every(Boolean), 'and the Gifts page shows it at level 2, unlocked, with the name of the Gift it came from above it', fromShown)

  // The picker (sheet/pick-dialog.mjs) with its filter hiding every row: Choose is off and Enter answers
  // nothing; a filter that shows a row ticks it, and Choose answers with it.
  p.cleanup(() => page.evaluate(async () => {
    for (const app of [...foundry.applications.instances.values()]) if (app.element?.classList.contains('pc-pick-dialog')) await app.close({ animate: false })
    delete globalThis.__pcPick
  }))
  await page.evaluate(async (js) => {
    const { pickRow } = await import(js)
    globalThis.__pcPick = pickRow({ title: 'probe', entries: [{ id: 'a', label: 'kettle' }, { id: 'b', label: 'ladle' }] })
  }, systemScript('sheet/pick-dialog.mjs'))
  const pickDialog = page.locator('.application.pc-pick-dialog').last()
  await pickDialog.waitFor({ state: 'visible', timeout: scaled(10000) })
  await pickDialog.locator('.pc-pick-filter').fill('zzqx')
  const hidden = await pickDialog.locator('button[data-action="ok"]').isDisabled()
  await pickDialog.locator('.pc-pick-filter').press('Enter')
  await page.waitForTimeout(scaled(500))
  const stayed = await pickDialog.isVisible()
  let shownRow = { ok: false, ticked: false }
  if (stayed) {
    await pickDialog.locator('.pc-pick-filter').fill('ladle')
    shownRow = await pickDialog.evaluate(el => ({ ok: !el.querySelector('button[data-action="ok"]')?.disabled, ticked: Boolean(el.querySelector('input[name=pick][value="b"]')?.checked) }))
    if (shownRow.ok) await pickDialog.locator('button[data-action="ok"]').click()
  }
  // Answered already when Enter closed it; else once Choose is clicked (a picker left open is closed by the cleanup).
  const answered = stayed && !shownRow.ok ? null : await page.evaluate(() => globalThis.__pcPick)
  p.check(hidden && stayed && shownRow.ok && shownRow.ticked && answered === 'b',
    'the picker with no row shown has Choose off and Enter answers nothing; a row shown again is ticked and Choose answers with it', { hidden, stayed, ...shownRow, answered })

  // The print page, built into a window of its own: two sheets of paper by construction (print.mjs; the
  // user's ruling, 2026-12-08: on one page the Mishaps were always cut short). Each sheet is 261 mm with
  // nothing running past it, and page 2 starts on a page of its own (the print rule breaking before it).
  // Page 1 has no Mishaps and no curses field in its Story column, and the Gift's lines are fitted to
  // its box, or what is cut is marked. Page 2 has her Mishaps, every row of the GM's table in its order
  // and none clamped or cut, then her curses section under the field's label, then the Notes space: a
  // heading and nothing else, no lines and no box. The curses take about a third of the Notes (the grid's
  // 1fr to 3fr), and the Notes at least 100 mm, or 60 mm when the Mishaps run past 105 mm.
  const print = await page.evaluate(async ({ id, js }) => {
    const win = window.open('', '_blank')
    if (!win) return { opened: false }
    try {
      const a = game.actors.get(id)
      await game.pumpkinCoach.buildPrintPage(win, a)
      const d = win.document
      const L = k => game.i18n.localize(k)
      const r = el => el.getBoundingClientRect()
      const mm = el => (el ? Math.round(r(el).height * 25.4 / 96 * 10) / 10 : 0)
      const flat = el => el?.textContent.replace(/\s+/g, ' ').trim() ?? ''
      const sheets = [...d.querySelectorAll('.sheet')]
      const [one, two] = sheets
      const gift = one?.querySelector('.gift')
      const want = (await import(js)).giftView(a)?.mishaps ?? []
      const mishaps = two?.querySelector('.mishaps')
      const rows = [...(mishaps?.querySelectorAll('.mishap') ?? [])]
      const curses = two?.querySelector('.curses')
      const notes = two?.querySelector('.notes')
      const cursesLabel = L('PUMPKINCOACH.Sheet.Story.curses')
      // The print stylesheet's page break: a rule under @media print that breaks before what comes just before page 2.
      const breaker = two?.previousElementSibling
      const turn = Boolean(breaker) && [...d.styleSheets].some(sheet => [...sheet.cssRules].some(rule => rule.media?.mediaText === 'print' &&
        [...rule.cssRules].some(inner => inner.style?.breakBefore === 'page' && breaker.matches(inner.selectorText))))
      return {
        opened: true,
        name: d.body.textContent.includes(a.name),
        pages: sheets.length,
        mm: sheets.map(mm),
        overflow: sheets.map(s => s.scrollHeight > s.clientHeight + 1),
        turn,
        fitted: Boolean(gift?.style.getPropertyValue('--at')) && (gift.scrollHeight <= gift.clientHeight + 1 || gift.classList.contains('clipped')),
        oneMishaps: Boolean(one?.querySelector('.mishap')) || [...(one?.querySelectorAll('h3') ?? [])].some(h => flat(h) === L('PUMPKINCOACH.Sheet.Mishaps')),
        mishapsHead: flat(mishaps?.querySelector('h3')) === L('PUMPKINCOACH.Sheet.Mishaps'),
        rows: rows.length,
        want: want.length,
        order: rows.map(el => flat(el.querySelector('.mt b'))).join('|') === want.map(m => m.name).join('|'),
        whole: rows.every(el => {
          const text = el.querySelector('.mt')
          return text && text.scrollHeight <= text.clientHeight + 1 && win.getComputedStyle(text).webkitLineClamp === 'none' && r(el).bottom <= r(mishaps).bottom + 1
        }),
        oneCurses: [...(one?.querySelectorAll('.story .k') ?? [])].some(k => flat(k) === cursesLabel),
        cursesHead: flat(curses?.querySelector('h3')) === cursesLabel,
        between: Boolean(mishaps && curses && notes) && r(mishaps).bottom <= r(curses).top + 1 && r(curses).bottom <= r(notes).top + 1,
        ratio: curses && notes ? Math.round(r(curses).height / r(notes).height * 100) / 100 : 0,
        mishapsMm: mm(mishaps),
        notesMm: mm(notes),
        notesBare: Boolean(notes) && notes.children.length === 1 && Boolean(notes.querySelector(':scope > h3')) && flat(notes) === L('PUMPKINCOACH.Print.Notes') &&
          ['Top', 'Right', 'Bottom', 'Left'].every(side => win.getComputedStyle(notes)[`border${side}Style`] === 'none') && win.getComputedStyle(notes).backgroundImage === 'none'
      }
    } finally { win.close() }
  }, { id, js: systemScript('sheet/gift-view.mjs') })
  p.check(print.opened && print.name, 'the print page opens and names her', print)
  p.check(print.pages === 2 && print.mm.every(mm => mm >= 255 && mm <= 262) && !print.overflow.some(Boolean) && print.turn,
    'the print page is two 261 mm sheets, nothing runs past either, and the second starts a page of its own', { pages: print.pages, mm: print.mm, overflow: print.overflow, turn: print.turn })
  p.check(!print.oneMishaps && print.fitted, "page 1 has no Mishaps, and the Gift's lines are fitted to its box or what is cut is marked", { oneMishaps: print.oneMishaps, fitted: print.fitted })
  p.check(print.mishapsHead && print.rows === 6 && print.rows === print.want && print.order && print.whole,
    "page 2's Mishaps are the six rows of the GM's table, in its order, none clamped or cut", { head: print.mishapsHead, rows: print.rows, want: print.want, order: print.order, whole: print.whole })
  p.check(!print.oneCurses && print.cursesHead && print.between && print.ratio >= 0.25 && print.ratio <= 0.42,
    "page 1's Story column has no curses field; page 2's curses section comes between the Mishaps and the Notes, about a third of the Notes' height",
    { oneCurses: print.oneCurses, cursesHead: print.cursesHead, between: print.between, ratio: print.ratio })
  p.check(print.notesBare && (print.notesMm >= 100 || (print.mishapsMm > 105 && print.notesMm >= 60)),
    'the Notes space is a heading and empty space, no lines and no box, at least 100 mm tall (60 mm past long Mishaps)', { notesBare: print.notesBare, notesMm: print.notesMm, mishapsMm: print.mishapsMm })

  // The print page is one to play from, not her state now (print.mjs, print-layout.mjs; the user,
  // 2026-12-07 and 2026-12-08; Foundry review #8, where only its height was measured and a page wider than
  // the paper got through). A throwaway Princess raised to level 2, her things taken out but one with uses
  // below its most, her Heart Dice, Gift Dice, an Ailment and a Trauma box ticked, her Heart Points below
  // her most, and her other talents and her curses written. Her pages are no wider than their paper, each
  // grid column within it; nothing prints ticked; her Heart Points print her maximum and a Current box with
  // nothing in it, wide enough to write two digits in; the thing's uses print full. Only her two Special
  // Abilities at or below her level print. The head has no Talents line: the Story column's one Talents
  // section holds her Gift's talents, under a label naming the Gift and each printed once, then her other
  // talents. Her curses print at the top of page 2's section. The level line is fitted between 9.5 and
  // 12.5pt and not cut; the Virtue names are 8.5pt or more, bold, each within its column. Then her name
  // three times (the rolled one carries a realm from the GM's tables, of any length): a short one prints
  // on one line at 22pt, measured in the heading face, whole; one with a realm too long for one line, on
  // two, 22pt and the second at three quarters of it, the name form's joining words starting the second,
  // whole, the head's height kept (the user, 2026-12-10: a long name was cut; then "of" always on the
  // second line, and the second line smaller); one of about sixty-five letters, on two between 14 and
  // 22pt, the second at three quarters, whole, no line ending in "of", the head kept, page 2's running
  // head on two lines at most and whole, the pages no wider, the level line whole.
  const printId = await rolledPrincess(p, page, 'printed')
  if (!printId) throw new Error('the generator made no Princess to print')
  const spice = `${PROBE_TAG} Spice tin`
  const otherTalents = 'Stacking tin cups'
  const cursesText = 'Scalded by the copper kettle'
  const printSetUp = await page.evaluate(async ({ aid, spice, otherTalents, cursesText }) => {
    const a = game.actors.get(aid)
    // The purse's rows are capped: with her own things gone, the probe's thing is surely on the page.
    await a.deleteEmbeddedDocuments('Item', a.items.filter(i => i.type !== 'feature').map(i => i.id))
    await a.update({ 'system.level.value': 2, 'system.otherTalents': `<p>${otherTalents}</p>`, 'system.cursesWounds': `<p>${cursesText}</p>` }, { pcSilent: true })
    const s = a._source.system
    const first = o => Object.keys(o ?? {})[0]
    const patch = { 'system.hp.max': 6, 'system.hp.value': 3, 'system.ailments.weary': true }
    for (const group of ['heartDice', 'giftDice', 'trauma']) if (first(s[group])) patch[`system.${group}.${first(s[group])}`] = true
    await a.update(patch, { pcSilent: true })
    await a.createEmbeddedDocuments('Item', [{ name: spice, type: 'item', flags: { 'pumpkin-coach': { uses: { value: 1, max: 4 } } } }], { pcSilent: true })
    // Core's update writes the document's _id into the object it is given: only the system's keys are ticks.
    return { ticked: Object.keys(patch).filter(k => k.startsWith('system.') && !k.startsWith('system.hp')).length, hp: a.system.hp.value, max: a.system.hp.max, name: a.name, level: a.system.level.value }
  }, { aid: printId, spice, otherTalents, cursesText })
  const printRead = () => page.evaluate(async ({ aid, spice, js }) => {
    const win = window.open('', '_blank')
    if (!win) return { opened: false }
    try {
      const a = game.actors.get(aid)
      await game.pumpkinCoach.buildPrintPage(win, a)
      const d = win.document
      const cs = el => win.getComputedStyle(el)
      const pt = el => Math.round(parseFloat(cs(el).fontSize) * 0.75 * 100) / 100
      const flat = el => el?.textContent.replace(/\s+/g, ' ').trim() ?? ''
      const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      // A talent as a whole phrase: not counted inside a longer word.
      const count = (text, t) => (t ? (text.match(new RegExp(`(?<![\\p{L}\\p{N}])${esc(t)}(?![\\p{L}\\p{N}])`, 'gu')) ?? []).length : 0)
      const sheets = [...d.querySelectorAll('.sheet')]
      const [one, two] = sheets
      const h1 = one?.querySelector('h1')
      const line = one?.querySelector('.who .line')
      const head = one?.querySelector('.head')
      const head2 = d.querySelector('.head2')
      const view = (await import(js)).giftView(a)
      const reached = (view?.special ?? []).filter(s => s.unlocked)
      const abilities = [...(one?.querySelectorAll('.gift .ability') ?? [])].filter(el => el.querySelector('.an .lv'))
      const row = [...d.querySelectorAll('.purse .item')].find(el => el.querySelector('.nm')?.textContent.trim() === spice)
      const hp = one?.querySelector('.strip .cell.hp')
      const current = hp?.querySelector('.hp-current')
      const sections = [...(one?.querySelectorAll('.talents') ?? [])]
      const giftPart = sections[0]?.querySelector('[data-part="gift"]')
      const otherPart = sections[0]?.querySelector('[data-part="other"]')
      const talents = view?.talents ?? []
      const who = flat(one?.querySelector('.who'))
      const write = two?.querySelector('.curses .write')
      const cursesHead = two?.querySelector('.curses h3')
      return {
        opened: true,
        wide: !sheets.length || sheets.some(s => s.scrollWidth > s.clientWidth + 1),
        column: sheets.length === 2 && sheets.every(s => parseFloat(cs(s).gridTemplateColumns) <= s.clientWidth + 1),
        namePt: h1 ? pt(h1) : null,
        nameRows: h1 ? (h1.querySelector('.ln') ? [...h1.querySelectorAll('.ln')].map(el => el.textContent) : h1.textContent.split('\n')) : [],
        namePt2: h1?.querySelectorAll('.ln')[1] ? pt(h1.querySelectorAll('.ln')[1]) : null,
        nameClipped: !h1 || [h1, ...h1.querySelectorAll('.ln')].some(el => el.classList.contains('clipped')),
        headFits: Boolean(head && line) && line.getBoundingClientRect().bottom <= head.getBoundingClientRect().bottom + 1,
        head2Rows: head2 ? head2.textContent.split('\n').length : 0,
        head2Clipped: !head2 || head2.classList.contains('clipped'),
        faces: d.documentElement.dataset.faces === 'true',
        levelPt: line ? pt(line) : null,
        levelCut: !line || line.classList.contains('clipped') || line.scrollWidth > line.clientWidth + 1,
        lines: one?.querySelectorAll('.who .line').length ?? 0,
        headTalents: who.includes(game.i18n.localize('PUMPKINCOACH.Sheet.Talents')),
        virtues: [...(one?.querySelectorAll('.virtue .vk') ?? [])].map(el => ({ pt: pt(el), bold: Number(cs(el).fontWeight) >= 700, fits: el.scrollWidth <= el.clientWidth + 1 })),
        on: d.querySelectorAll('.box.on').length,
        hpMax: flat(hp?.querySelector('.hp-max')),
        hpNumbers: flat(hp).match(/\d+/g) ?? [],
        hpCurrent: current ? flat(current) : null,
        hpCurrentMm: current ? Math.round(current.getBoundingClientRect().width * 25.4 / 96 * 10) / 10 : 0,
        uses: flat(row?.querySelectorAll('.num')[1]) || null,
        level: Number(a.system.level?.value) || 1,
        printed: abilities.length,
        reached: reached.length,
        omitted: (view?.special ?? []).length - reached.length,
        lvs: abilities.map(el => Number(/\d+/.exec(flat(el.querySelector('.an .lv')))?.[0])),
        lvWant: reached.map(s => s.level),
        sections: sections.length,
        inStory: Boolean(sections[0]?.closest('.side .story')),
        talents: talents.length,
        giftLabel: talents.length ? flat(giftPart).startsWith(game.i18n.format('PUMPKINCOACH.Print.TalentsFromGift', { gift: view?.name ?? view?.key ?? '' })) : !giftPart,
        // Each talent as often as the name line and the list itself hold it, so one inside another's
        // words or the Gift's name is not counted twice: 0 each when every talent is printed once.
        each: talents.map(t => count(`${who} ${flat(giftPart)}`, t) - count(`${who} ${game.i18n.format('PUMPKINCOACH.Print.TalentsFromGift', { gift: view?.name ?? view?.key ?? '' })} ${talents.join(' · ')}`, t)),
        other: flat(otherPart),
        otherLabel: game.i18n.localize('PUMPKINCOACH.Print.TalentsOther'),
        curses: flat(write),
        cursesTop: write && cursesHead ? Math.round(write.getBoundingClientRect().top - cursesHead.getBoundingClientRect().bottom) : null
      }
    } finally { win.close() }
  }, { aid: printId, spice, js: systemScript('sheet/gift-view.mjs') })
  const paper = await printRead()
  p.check(paper.opened && !paper.wide && paper.column && paper.namePt >= 14 && paper.namePt <= 22,
    'the print pages are no wider than their paper, each grid column within it, and her name between 14 and 22pt', paper)
  p.check(printSetUp.ticked === 4 && printSetUp.hp < printSetUp.max && paper.on === 0, 'with her dice, an Ailment and a Trauma box ticked, the print page prints no box ticked', { ticked: printSetUp.ticked, on: paper.on })
  p.check(paper.hpMax === String(printSetUp.max) && paper.hpCurrent === '' && JSON.stringify(paper.hpNumbers) === JSON.stringify([String(printSetUp.max)]) && paper.hpCurrentMm >= 8,
    'with her Heart Points below her most, the print page prints her maximum and leaves Current blank, a box wide enough to write two digits in',
    { hpMax: paper.hpMax, max: printSetUp.max, hpCurrent: paper.hpCurrent, hpNumbers: paper.hpNumbers, hpCurrentMm: paper.hpCurrentMm })
  p.check(paper.uses === '4/4', "a thing's uses print full, though fewer are left", { uses: paper.uses })
  p.check(printSetUp.level === 2 && paper.level === 2 && paper.printed === 2 && paper.reached === 2 && paper.lvs.join() === paper.lvWant.join() && paper.lvs.every(n => n <= 2) && paper.omitted > 0,
    'at level 2 the print page shows exactly her two Special Abilities reached, none above her level',
    { level: paper.level, printed: paper.printed, reached: paper.reached, omitted: paper.omitted, lvs: paper.lvs, lvWant: paper.lvWant })
  p.check(paper.lines === 1 && !paper.headTalents, 'the head has no Talents line, only the level line under her name', { lines: paper.lines, headTalents: paper.headTalents })
  p.check(paper.sections === 1 && paper.inStory && paper.talents > 0 && paper.giftLabel && paper.each.every(n => n === 0) && paper.other.startsWith(paper.otherLabel) && paper.other.endsWith(otherTalents),
    "the Story column has one Talents section: her Gift's talents under a label naming the Gift, each printed once, then her other talents",
    { sections: paper.sections, inStory: paper.inStory, talents: paper.talents, giftLabel: paper.giftLabel, each: paper.each, other: paper.other })
  p.check(paper.curses === cursesText && paper.cursesTop !== null && paper.cursesTop >= 0 && paper.cursesTop < 6, "her curses print at the top of page 2's section", { curses: paper.curses, cursesTop: paper.cursesTop })
  p.check(paper.levelPt >= 9.5 && paper.levelPt <= 12.5 && !paper.levelCut, 'the level line is fitted between 9.5 and 12.5pt and not cut', { levelPt: paper.levelPt, levelCut: paper.levelCut })
  p.check(paper.virtues.length === 3 && paper.virtues.every(v => v.pt >= 8.5 && v.bold && v.fits), 'the Virtue names under the rings are 8.5pt or more, bold, and each fits its column', paper.virtues)
  const rename = name => page.evaluate(({ aid, name }) => game.actors.get(aid).update({ name }, { pcSilent: true }), { aid: printId, name })
  await rename(`${PROBE_TAG} Teacup`)
  const shortPaper = await printRead()
  p.check(shortPaper.faces && shortPaper.nameRows.length === 1 && shortPaper.namePt === 22 && !shortPaper.nameClipped && shortPaper.headFits,
    'a short name prints on one line at 22pt, whole, fitted in the heading face', { faces: shortPaper.faces, nameRows: shortPaper.nameRows, namePt: shortPaper.namePt, nameClipped: shortPaper.nameClipped, headFits: shortPaper.headFits })
  await rename(`${PROBE_TAG} Teacup of the Copper Kettle`)
  const realmPaper = await printRead()
  p.check(realmPaper.faces && realmPaper.nameRows.length === 2 && realmPaper.namePt === 22 && realmPaper.namePt2 === 16.5 && realmPaper.nameRows[1].startsWith('of ') && !realmPaper.nameClipped && realmPaper.headFits,
    'a name with a realm too long for one line prints on two, 22pt and 16.5pt, "of" starting the second, whole, within the head',
    { faces: realmPaper.faces, nameRows: realmPaper.nameRows, namePt: realmPaper.namePt, namePt2: realmPaper.namePt2, nameClipped: realmPaper.nameClipped, headFits: realmPaper.headFits })
  await rename(`Princess ${PROBE_TAG} Marmalade-Crumpet of the Lower Pantry Shelves`)
  const longPaper = await printRead()
  await rename(printSetUp.name)
  p.check(longPaper.opened && !longPaper.wide && longPaper.column && longPaper.namePt >= 14 && longPaper.namePt <= 22 && longPaper.levelPt >= 9.5 && !longPaper.levelCut,
    'with a name of about sixty-five letters the print pages are no wider than their paper, the name fitted between 14 and 22pt, the level line whole',
    { wide: longPaper.wide, column: longPaper.column, namePt: longPaper.namePt, levelPt: longPaper.levelPt, levelCut: longPaper.levelCut })
  p.check(longPaper.nameRows.length === 2 && Math.abs(longPaper.namePt2 - longPaper.namePt * 0.75) < 0.05 && !longPaper.nameRows.some(r => /(^| )of$/.test(r)) && !longPaper.nameClipped && longPaper.headFits && longPaper.head2Rows <= 2 && !longPaper.head2Clipped,
    "a name of about sixty-five letters prints whole on two lines within the head, no line ending in \"of\", and page 2's running head whole on two lines at most",
    { nameRows: longPaper.nameRows, namePt: longPaper.namePt, namePt2: longPaper.namePt2, nameClipped: longPaper.nameClipped, headFits: longPaper.headFits, head2Rows: longPaper.head2Rows, head2Clipped: longPaper.head2Clipped })

  // A Princess with no Gift (a blank one, nothing rolled): her Talents section holds only her other
  // talents, and page 2's Mishaps have no rows, only the no-Gift note.
  const giftless = await page.evaluate(async ({ name, otherTalents }) => {
    const a = await game.pumpkinCoach.createBlankPrincess({ name, sheet: false })
    if (!a) return null
    await a.update({ 'system.otherTalents': `<p>${otherTalents}</p>` }, { pcSilent: true })
    const out = { id: a.id, opened: false }
    const win = window.open('', '_blank')
    if (!win) return out
    try {
      await game.pumpkinCoach.buildPrintPage(win, a)
      const d = win.document
      const flat = el => el?.textContent.replace(/\s+/g, ' ').trim() ?? ''
      const [one, two] = [...d.querySelectorAll('.sheet')]
      const section = one?.querySelector('.talents')
      return {
        ...out,
        opened: true,
        parts: [...(section?.querySelectorAll('.part') ?? [])].map(el => el.dataset.part),
        other: flat(section?.querySelector('[data-part="other"]')),
        rows: two?.querySelectorAll('.mishaps .mishap').length ?? -1,
        note: flat(two?.querySelector('.mishaps .note')) === game.i18n.localize('PUMPKINCOACH.Sheet.NoGift')
      }
    } finally { win.close() }
  }, { name: `${PROBE_TAG} giftless`, otherTalents })
  if (giftless?.id) p.cleanup(() => deleteWithCards(page, giftless.id))
  p.check(Boolean(giftless?.opened) && giftless.parts.join() === 'other' && giftless.other.endsWith(otherTalents) && giftless.rows === 0 && giftless.note,
    'a Princess with no Gift prints only her other talents, and her Mishaps say she has no Gift', giftless)

  // Typing in an open editor survives a redraw the form did not make (prose-drafts.mjs; Foundry review #8):
  // an editor opened and typed in, never saved, then her Heart Points' most changed by an update from the
  // page. The typed words are stored in that field alone, and the editor drawn again shows them. On her
  // Story page, and on an NPC's notes (the plain sheet). The field and the number are put back.
  const typedWords = 'kettle whistles twice'
  const proseKept = async (aid, tab) => {
    const opened = await page.evaluate(async ({ aid, tab }) => {
      const a = game.actors.get(aid)
      await a.sheet.render({ force: true })
      if (tab) a.sheet.changeTab(tab, 'primary')
      const editor = await globalThis.__pcUntil(() => a.sheet.element?.querySelector(`${tab ? `.pc-tab-${tab}.active ` : ''}prose-mirror[name]`), 8000)
      if (!editor) return null
      editor.__pcOld = true
      editor.open = true
      const ready = await globalThis.__pcUntil(() => editor.querySelector('.ProseMirror[contenteditable="true"]'), 8000)
      return { name: editor.name, ready: Boolean(ready), stored: String(foundry.utils.getProperty(a._source, editor.name) ?? '') }
    }, { aid, tab })
    if (!opened?.ready) return { opened }
    const area = page.locator(`[id*="${aid}"] prose-mirror[name="${opened.name}"] .ProseMirror`).first()
    await area.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(` ${typedWords}`)
    const out = await page.evaluate(async ({ aid, name, words }) => {
      const a = game.actors.get(aid)
      const field = () => String(foundry.utils.getProperty(a._source, name) ?? '')
      const typed = a.sheet.element?.querySelector(`prose-mirror[name="${name}"]`)?.value?.includes(words) === true
      const unsaved = !field().includes(words)
      const max = Number(a.system.hp.max) || 0
      await a.update({ 'system.hp.max': max + 1 }, { pcSilent: true })
      const drawn = await globalThis.__pcUntil(() => {
        const ed = a.sheet.element?.querySelector(`prose-mirror[name="${name}"]`)
        return ed && !ed.__pcOld && field().includes(words) && ed.value.includes(words) ? ed : null
      }, 8000)
      const r = { typed, unsaved, stored: field().includes(words), shown: Boolean(drawn) }
      await a.sheet.close({ animate: false })
      await a.update({ 'system.hp.max': max }, { pcSilent: true })
      return r
    }, { aid, name: opened.name, words: typedWords })
    await page.evaluate(({ aid, name, was }) => game.actors.get(aid).update({ [name]: was }, { pcSilent: true }), { aid, name: opened.name, was: opened.stored })
    return { field: opened.name, ...out }
  }
  const storyKept = await proseKept(id, 'story')
  p.check(storyKept.typed && storyKept.unsaved && storyKept.stored && storyKept.shown,
    'words typed in her open Story editor and not saved are kept through a redraw from an outside update: stored in their field, and shown in the editor drawn again', storyKept)
  const proseNpc = await page.evaluate(async (tag) => (await foundry.documents.Actor.create({ name: `${tag} kettle npc`, type: 'npc', system: { notes: '<p>A cook with a ladle.</p>' } }))?.id ?? null, PROBE_TAG)
  if (proseNpc) p.cleanup(() => page.evaluate((i) => game.actors.get(i)?.delete(), proseNpc))
  const notesKept = proseNpc ? await proseKept(proseNpc, null) : { npc: false }
  p.check(notesKept.field === 'system.notes' && notesKept.typed && notesKept.unsaved && notesKept.stored && notesKept.shown,
    "words typed in an NPC's open notes editor and not saved are kept the same way on the plain sheet", notesKept)

  // A stepper keeps the keyboard's focus through a redraw (the ids on the sheet's steppers; Foundry review
  // #8): the HP + button focused, then her Heart Points' most changed by an update from the page. The button
  // drawn again has the focus (core gives it back by id).
  const focusKept = await page.evaluate(async (aid) => {
    const a = game.actors.get(aid)
    await a.sheet.render({ force: true })
    a.sheet.changeTab('virtues', 'primary')
    const pick = () => a.sheet.element?.querySelector('.pc-hp button.pc-hp-step[data-step="1"]')
    const up = await globalThis.__pcUntil(pick, 8000)
    if (!up) return null
    up.focus()
    up.__pcOld = true
    const out = { id: up.id, focused: document.activeElement === up }
    const max = Number(a.system.hp.max) || 0
    await a.update({ 'system.hp.max': max + 1 }, { pcSilent: true })
    out.redrawn = Boolean(await globalThis.__pcUntil(() => pick() && !pick().__pcOld, 5000))
    out.kept = Boolean(await globalThis.__pcUntil(() => document.activeElement === pick() && !pick().__pcOld, 2000))
    await a.update({ 'system.hp.max': max }, { pcSilent: true })
    return out
  }, id)
  p.check(Boolean(focusKept) && focusKept.id.length > 0 && focusKept.focused && focusKept.redrawn && focusKept.kept,
    'the HP + button, focused, keeps the focus when an outside update draws the sheet again', focusKept)

  // A button that writes to her keeps the focus through the redraw its own write makes (Foundry review
  // #10: ids on the buttons that had none): the GM's Bonus Die "+", focused and pressed, then the "−"
  // drawn in its place, one toggle with one id.
  const toggleFocus = await page.evaluate(async (aid) => {
    const a = game.actors.get(aid)
    const had = Boolean(a._source.system.extraDice?.heart)
    const ticked = Boolean(a._source.system.heartDice?.bonusHeart)
    if (had) await a.update({ 'system.extraDice.heart': false }, { pcSilent: true })
    await a.sheet.render({ force: true })
    a.sheet.changeTab('virtues', 'primary')
    const pick = () => a.sheet.element?.querySelector('button[data-action="extraToggle"][data-row="heart"]')
    const give = await globalThis.__pcUntil(() => (pick()?.getAttribute('aria-pressed') === 'false' ? pick() : null), 8000)
    if (!give) return null
    give.focus()
    give.click()
    const take = await globalThis.__pcUntil(() => (pick()?.getAttribute('aria-pressed') === 'true' ? pick() : null), 5000)
    const out = { id: give.id, given: Boolean(take), kept: Boolean(take) && Boolean(await globalThis.__pcUntil(() => document.activeElement === pick() && pick().getAttribute('aria-pressed') === 'true', 2000)) }
    await a.update({ 'system.extraDice.heart': had, 'system.heartDice.bonusHeart': ticked }, { pcSilent: true })
    return out
  }, id)
  p.check(Boolean(toggleFocus) && toggleFocus.id.length > 0 && toggleFocus.given && toggleFocus.kept,
    "the Bonus Die's toggle, focused and pressed, keeps the focus on the toggle drawn in its place", toggleFocus)

  // Typing kept through the pop-out and Attach, which move the sheet with no redraw (Foundry review #10):
  // words typed in her open Story editor, then the title bar's pop-out (a browser window of its own,
  // Playwright's popup); words typed in it there, then Attach. Each time they are stored in their field.
  const carried = {}
  const sheetSel = `[id="${await page.evaluate((aid) => game.actors.get(aid).sheet.id, id)}"]`
  // Her Story editor opened: the one drawn after the last found (each found is marked), showing `words`
  // when given, so an open after a write waits for the redraw that write makes.
  const storyOpen = (words) => page.evaluate(async ({ aid, words }) => {
    const a = game.actors.get(aid)
    a.sheet.changeTab('story', 'primary')
    const editor = await globalThis.__pcUntil(() => {
      const ed = a.sheet.element?.querySelector('.pc-tab-story.active prose-mirror[name]')
      return ed && !ed.__pcOld && (!words || ed.value.includes(words)) ? ed : null
    }, 8000)
    if (!editor) return null
    editor.__pcOld = true
    editor.open = true
    const ready = await globalThis.__pcUntil(() => editor.querySelector('.ProseMirror[contenteditable="true"]'), 8000)
    return { name: editor.name, ready: Boolean(ready), stored: String(foundry.utils.getProperty(a._source, editor.name) ?? '') }
  }, { aid: id, words })
  // The words go in as text, with no key events: Playwright makes every page report the focus, so core's
  // keybindings read the game window's focus (its body, no field) while the popup is typed in, and the
  // space bar paused the game and the "u" toggled a setting, each key taken from the editor.
  const typeStory = async (where, name, words) => {
    await where.locator(`${sheetSel} prose-mirror[name="${name}"] .ProseMirror`).first().click({ timeout: scaled(10000) })
    await where.keyboard.press('Control+End')
    await where.keyboard.insertText(` ${words}`)
  }
  // Whether her open editor holds `words`, read from the editor itself (wherever the sheet is).
  const editorHas = (name, words) => page.evaluate(({ aid, name, words }) => game.actors.get(aid).sheet.element?.querySelector(`prose-mirror[name="${name}"]`)?.value?.includes(words) === true, { aid: id, name, words })
  const storedHas = (name, words) => page.evaluate(({ aid, name, words }) => String(foundry.utils.getProperty(game.actors.get(aid)._source, name) ?? '').includes(words), { aid: id, name, words })
  const storedSoon = (name, words) => until(page, ({ aid, name, words }) => String(foundry.utils.getProperty(game.actors.get(aid)._source, name) ?? '').includes(words) || null, { aid: id, name, words }, { timeout: 8000 })
  await page.evaluate((aid) => game.actors.get(aid).sheet.render({ force: true }), id)
  const storyAt = await storyOpen(null)
  carried.ready = Boolean(storyAt?.ready)
  if (carried.ready) {
    const name = storyAt.name
    let popup = null
    try {
      await typeStory(page, name, 'spoon drawer')
      carried.typedOut = await editorHas(name, 'spoon drawer')
      carried.unsavedOut = !(await storedHas(name, 'spoon drawer'))
      const popupOpened = page.waitForEvent('popup', { timeout: scaled(15000) }).catch(() => null)
      await page.locator(`${sheetSel} .window-header button[data-action="detach"]`).first().click({ timeout: scaled(10000) })
      popup = await popupOpened
      if (popup) watchPage(popup, p.errors, p.warnings)
      carried.popped = Boolean(await until(page, (aid) => {
        const s = game.actors.get(aid).sheet
        return (s.rendered && s.window.windowId && s.element.ownerDocument !== document) || null
      }, id, { timeout: 15000 }))
      carried.keptOut = Boolean(await storedSoon(name, 'spoon drawer'))
      if (popup && carried.popped) {
        // The write's own redraw closed the editor: opened again, in the popped-out sheet.
        carried.reopened = Boolean((await storyOpen('spoon drawer'))?.ready)
        if (carried.reopened) {
          await typeStory(popup, name, 'teacup rack')
          carried.typedBack = await editorHas(name, 'teacup rack')
          carried.unsavedBack = !(await storedHas(name, 'teacup rack'))
          // The title bar menu's Attach is core's attachWindow.
          await page.evaluate((aid) => game.actors.get(aid).sheet.attachWindow(), id)
          carried.attached = Boolean(await until(page, (aid) => {
            const s = game.actors.get(aid).sheet
            return (s.rendered && !s.window.windowId && s.element.ownerDocument === document) || null
          }, id, { timeout: 15000 }))
          carried.keptBack = Boolean(await storedSoon(name, 'teacup rack'))
        }
      }
    } catch (err) {
      carried.error = String(err?.message ?? err).split('\n')[0].slice(0, 160)
    } finally {
      await page.evaluate(async ({ aid, name, was }) => {
        const a = game.actors.get(aid)
        await a.sheet.close({ animate: false })
        await a.update({ [name]: was }, { pcSilent: true })
      }, { aid: id, name, was: storyAt.stored })
      if (popup && !popup.isClosed()) await popup.close().catch(() => {})
    }
  }
  p.check(carried.ready && carried.typedOut && carried.unsavedOut && carried.popped && carried.keptOut,
    'words typed in her open Story editor and not saved are stored when the sheet pops out', carried)
  p.check(carried.reopened && carried.typedBack && carried.unsavedBack && carried.attached && carried.keptBack,
    'and words typed in it popped out are stored when it is attached again', carried)

  // An Observer: the sheet, without the owner's dice and tests.
  const other = await p.pageAs(viewer.name)
  await other.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), id)
  await other.locator('.pc-sheet').first().waitFor({ state: 'visible', timeout: scaled(15000) })
  const watched = await other.evaluate(() => ({
    tests: document.querySelectorAll('.pc-sheet button[data-action="rollVirtue"]').length,
    dice: [...document.querySelectorAll('.pc-sheet button[data-action="rollPool"], .pc-sheet button[data-action="rollGiftDice"], .pc-sheet button[data-action="rollHeartDice"], .pc-sheet button[data-action="itemAttack"], .pc-sheet button[data-action="itemUse"]')].filter(b => !b.disabled).length,
    banners: document.querySelectorAll('.pc-sheet .pc-roll').length,
    welcome: document.querySelector('.pc-sheet .pc-foot button[data-action="openWelcome"]')?.disabled === false,
    chip: document.querySelector('.pc-sheet .pc-gift-chip')?.disabled === false,
    armorSteps: document.querySelectorAll('.pc-sheet button.pc-armor-step').length
  }))
  p.check(watched.banners >= 3 && watched.tests === 0 && watched.dice === 0 && watched.armorSteps === 0, 'an Observer sees the Virtues but no tests or dice to roll, and no steps on the shield', watched)
  p.check(watched.welcome && watched.chip, "an Observer can still open the welcome from the foot's pumpkin, and the Gifts page from her Gift", watched)

  // Falling to 0 Heart Points (data/models.mjs, sheet/damage.mjs; the user's ruling, 2026-12-07): the tab
  // that wrote the fall posts one prompt, whispered to the GMs and her owners, and her sheet shows the
  // same Roll. Only her owner or a GM may roll, once: a player who only watches her neither sees the
  // prompt nor may roll. Her owner's roll (row 5 forced, which ends with a Rest) marks its Ailment, lists
  // the wound and stamps the prompt; a second press is told it was rolled; a Rest ends the wound and its
  // Ailment; the list's cross takes a wound off. The throwaway is the probe player's own.
  await forceSetting(p, page, 'damage', true)
  const damageJs = systemScript('sheet/damage.mjs')
  // A prompt's flag names her by her uuid, or by her id as it did first: either is taken here.
  const promptsFor = (pg, aid) => pg.evaluate((aid) => game.messages.filter(m => m.visible && [aid, game.actors.get(aid)?.uuid ?? aid].includes(m.getFlag('pumpkin-coach', 'woundPrompt'))).map(m => m.id), aid)
  const hurtId = await rolledPrincess(p, page, 'wounds', { owner: viewer.id })
  if (!hurtId) throw new Error('the generator made no Princess to wound')
  const fell = await page.evaluate(async (aid) => {
    const a = game.actors.get(aid)
    await a.update({ 'system.hp.value': 1, 'system.ailments.weary': false, 'system.ailments.woozy': false, 'system.ailments.befuddled': false, 'system.wounds': [] })
    await a.sheet.render({ force: true })
    const step = await globalThis.__pcUntil(() => a.sheet.element?.querySelector('.pc-hp-step[data-step="-1"]'), 8000)
    step?.click()
    await globalThis.__pcUntil(() => Number(a.system.hp.value) === 0, 5000)
    const chip = await globalThis.__pcUntil(() => a.sheet.element?.querySelector('.pc-wound-chip[data-action="rollWound"]'), 5000)
    await a.sheet.close({ animate: false })
    return { hp: a.system.hp.value, owed: a.getFlag('pumpkin-coach', 'wound')?.pending === true, chip: Boolean(chip) }
  }, hurtId)
  await until(page, (aid) => game.messages.some(m => [aid, game.actors.get(aid)?.uuid ?? aid].includes(m.getFlag('pumpkin-coach', 'woundPrompt'))), hurtId, { timeout: 8000 })
  await page.waitForTimeout(scaled(800))
  const fellPrompts = (await promptsFor(page, hurtId)).length
  p.check(fell.hp === 0 && fell.owed && fell.chip && fellPrompts === 1,
    'a step of her bar to 0 owes a Wounded roll: one prompt is posted, however many clients watch her, and her sheet shows the Roll', { ...fell, prompts: fellPrompts })

  // With Damage and Wounds off, the roll owed is not made (damage.mjs bindWoundPrompt and rollWounded;
  // Foundry review #8: the prompt's Roll still marked a wound): her prompt is drawn with no Roll button,
  // in the GM's log too once the switch has drawn the cards again, and rollWounded gives null with the
  // roll still owed. The switch is turned back on at once (and put back however the probe ends).
  const promptDrawn = async (aid) => {
    const a = game.actors.get(aid)
    const m = game.messages.find(m => [aid, a?.uuid ?? aid].includes(m.getFlag('pumpkin-coach', 'woundPrompt')))
    if (!m) return null
    const html = await m.renderHTML()
    const li = document.querySelector(`.chat-log [data-message-id="${m.id}"]`)
    return { roll: Boolean(html?.querySelector('button.pc-wound-roll')), logged: li ? Boolean(li.querySelector('button.pc-wound-roll')) : null }
  }
  const onDrawn = await page.evaluate(promptDrawn, hurtId)
  await forceSetting(p, page, 'damage', false)
  const offDrawn = await until(page, async (aid) => {
    const a = game.actors.get(aid)
    const m = game.messages.find(m => [aid, a?.uuid ?? aid].includes(m.getFlag('pumpkin-coach', 'woundPrompt')))
    if (!m) return null
    const html = await m.renderHTML()
    const li = document.querySelector(`.chat-log [data-message-id="${m.id}"]`)
    const out = { roll: Boolean(html?.querySelector('button.pc-wound-roll')), logged: li ? Boolean(li.querySelector('button.pc-wound-roll')) : null }
    return !out.roll && out.logged !== true ? out : null
  }, hurtId, { timeout: 5000 })
  const offRoll = await page.evaluate(async ({ aid, damageJs }) => {
    const a = game.actors.get(aid)
    const got = await (await import(damageJs)).rollWounded(a)
    await globalThis.__pcSleep(500)
    return { got, owed: a.getFlag('pumpkin-coach', 'wound')?.pending === true, wounds: a._source.system.wounds?.length ?? 0 }
  }, { aid: hurtId, damageJs })
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', true))
  p.check(onDrawn?.roll === true && Boolean(offDrawn) && offRoll.got === null && offRoll.owed && offRoll.wounds === 0,
    'with Damage and Wounds off, her Wounded prompt is drawn with no Roll button, and a roll asked for gives nothing and leaves it owed', { on: onDrawn, off: offDrawn, ...offRoll })

  // The watcher: the GM drops the Princess the probe player only observes to 0. The prompt is posted
  // after that write, by the GM tab's updateActor hook (main.mjs), so the GM waits for it and names it,
  // and the watcher's client is asked about that very message once it has had time to arrive (Foundry
  // review #8: a count taken at once was 0 whoever the prompt went to).
  const watchedFall = await page.evaluate(async (aid) => {
    const a = game.actors.get(aid)
    const was = Number(a.system.hp.value) || 0
    const before = game.messages.map(m => m.id)
    await a.update({ 'system.hp.value': 1 })
    await a.update({ 'system.hp.value': 0 })
    return { was, before }
  }, id)
  const watchedPrompt = await until(page, ({ aid, before }) => game.messages.find(m => !before.includes(m.id) &&
    [aid, game.actors.get(aid)?.uuid ?? aid].includes(m.getFlag('pumpkin-coach', 'woundPrompt')))?.id ?? null, { aid: id, before: watchedFall.before }, { timeout: 8000 })
  const refused = await other.evaluate(async ({ aid, mid, damageJs, settle }) => {
    const a = game.actors.get(aid)
    await globalThis.__pcUntil(() => a.getFlag('pumpkin-coach', 'wound')?.pending === true, 8000)
    await new Promise(resolve => setTimeout(resolve, settle))
    const seen = { message: game.messages.get(mid)?.visible === true, drawn: Boolean(document.querySelector(`[data-message-id="${mid}"]`)) }
    const got = await (await import(damageJs)).rollWounded(a)
    await globalThis.__pcSleep(500)
    return { owner: a.isOwner, seen, got, owed: a.getFlag('pumpkin-coach', 'wound')?.pending === true, wounds: a._source.system.wounds?.length ?? 0 }
  }, { aid: id, mid: watchedPrompt, damageJs, settle: scaled(1500) })
  await page.evaluate(({ aid, hp }) => game.actors.get(aid).update({ 'flags.pumpkin-coach.wound.pending': false, 'system.hp.value': hp }), { aid: id, hp: watchedFall.was })
  p.check(Boolean(watchedPrompt) && !refused.owner && !refused.seen.message && !refused.seen.drawn && refused.got === null && refused.owed && refused.wounds === 0,
    'a player who only observes her sees no Wounded prompt (the one posted for the GM is neither in her messages nor drawn), and her roll is refused: it is still owed', { prompt: Boolean(watchedPrompt), ...refused })

  // Her owner: the prompt's Roll on her own client, the dice forced to the fifth face of the d8.
  await until(other, (aid) => game.actors.get(aid)?.isOwner === true, hurtId, { timeout: 8000 })
  const promptId = await until(other, (aid) => {
    const m = game.messages.find(m => m.visible && [aid, game.actors.get(aid)?.uuid ?? aid].includes(m.getFlag('pumpkin-coach', 'woundPrompt')))
    return m && document.querySelector(`.chat-log [data-message-id="${m.id}"] button.pc-wound-roll`) ? m.id : null
  }, hurtId, { timeout: 8000 })
  const woundRoll = await withDice(other, 0.4, () => other.evaluate(async ({ aid, mid }) => {
    const a = game.actors.get(aid)
    document.querySelector(`.chat-log [data-message-id="${mid}"] button.pc-wound-roll`)?.click()
    await globalThis.__pcUntil(() => a.getFlag('pumpkin-coach', 'wound')?.pending === false, 8000)
    await globalThis.__pcUntil(() => a.system.ailments.befuddled === true, 3000)
    return { owed: a.getFlag('pumpkin-coach', 'wound')?.pending === true, wounds: [...(a._source.system.wounds ?? [])], befuddled: a.system.ailments.befuddled === true }
  }, { aid: hurtId, mid: promptId }))
  const stamped = await until(page, (mid) => {
    const el = document.querySelector(`.chat-log [data-message-id="${mid}"]`)
    return el && el.querySelector('.pc-card-applied') && !el.querySelector('button.pc-wound-roll') ? true : null
  }, promptId, { timeout: 8000 })
  p.check(Boolean(promptId) && !woundRoll.owed && JSON.stringify(woundRoll.wounds) === '[5]' && woundRoll.befuddled && Boolean(stamped),
    "her owner's Roll on the prompt rolls the GM's Wounded table: the row's Ailment is marked, the wound is listed, and the prompt now says it was rolled", { promptId, ...woundRoll, stamped: Boolean(stamped) })
  const again = await other.evaluate(async ({ aid, damageJs }) => {
    const a = game.actors.get(aid)
    const want = game.i18n.format('PUMPKINCOACH.Wounded.NotOwed', { name: a.name })
    const got = await (await import(damageJs)).rollWounded(a)
    const told = await globalThis.__pcUntil(() => [...document.querySelectorAll('#notifications .notification')].some(n => n.textContent.includes(want)), 3000)
    return { got, told: Boolean(told), wounds: [...(a._source.system.wounds ?? [])] }
  }, { aid: hurtId, damageJs })
  p.check(again.got === null && again.told && JSON.stringify(again.wounds) === '[5]', 'a second press is told the roll was made, and rolls nothing', again)

  // Her sheet lists the wound by the GM's row name, with a cross; a Rest ends it and its Ailment.
  const listed = await other.evaluate(async (aid) => {
    const a = game.actors.get(aid)
    await a.sheet.render({ force: true })
    const row = await globalThis.__pcUntil(() => a.sheet.element?.querySelector('.pc-wounds .pc-wound'), 8000)
    return { rows: a.sheet.element?.querySelectorAll('.pc-wounds .pc-wound').length ?? 0, name: row?.textContent.trim() ?? '', cross: Boolean(row?.querySelector('button.pc-wound-remove[data-action="removeWound"]')), chip: Boolean(a.sheet.element?.querySelector('.pc-wound-chip')) }
  }, hurtId)
  p.check(listed.rows === 1 && listed.name.length > 0 && listed.cross && !listed.chip, 'her sheet lists the wound, named, with its cross, and offers no Roll once it was made', listed)
  await other.evaluate(async ({ aid, rest }) => { (await import(rest)).restPrincess(game.actors.get(aid)) }, { aid: hurtId, rest: systemScript('sheet/rest.mjs') })
  const restOk = other.locator('.application.pc-dialog button[data-action="ok"]').first()
  await restOk.waitFor({ state: 'visible', timeout: scaled(10000) })
  await restOk.click()
  const rested = await until(other, (aid) => {
    const a = game.actors.get(aid)
    return a && !(a._source.system.wounds ?? []).length ? { befuddled: a.system.ailments.befuddled === true, hp: a.system.hp.value, max: a.system.hp.max } : null
  }, hurtId, { timeout: 10000 })
  p.check(Boolean(rested) && !rested.befuddled && rested.hp === rested.max, 'a Rest ends the wound it ends and that wound\'s Ailment, its own box left unticked', rested)

  // The cross takes one wound off, and nothing else.
  await page.evaluate((aid) => game.actors.get(aid).update({ 'system.wounds': [2, 7] }), hurtId)
  const crossed = await other.evaluate(async (aid) => {
    const a = game.actors.get(aid)
    const cross = await globalThis.__pcUntil(() => a.sheet.element?.querySelectorAll('.pc-wounds button.pc-wound-remove').length === 2 && a.sheet.element.querySelector('.pc-wounds button.pc-wound-remove[data-index="0"]'), 8000)
    cross?.click()
    await globalThis.__pcUntil(() => (a._source.system.wounds ?? []).length === 1, 5000)
    await a.sheet.close({ animate: false })
    return { wounds: [...(a._source.system.wounds ?? [])] }
  }, hurtId)
  p.check(JSON.stringify(crossed.wounds) === '[7]', 'the cross on a listed wound takes that one off her list', crossed)

  // A cross takes off the wound it was drawn for (damage-rules.mjs woundToRemove, the cross's data-row;
  // Foundry review #8: it took whatever wound stood at its place by then). Two rows of the GM's Wounded
  // table, a and b, listed a, b, a: the third cross takes the third. Then the list is written as b, a with
  // no redraw, and the cross still drawn for a, at the first place, takes a, not b.
  const [wa, wb] = [2, 7]
  await page.evaluate(({ aid, list }) => game.actors.get(aid).update({ 'system.wounds': list }), { aid: hurtId, list: [wa, wb, wa] })
  const byRow = await page.evaluate(async ({ aid, wa, wb }) => {
    const a = game.actors.get(aid)
    await a.sheet.render({ force: true })
    const crosses = () => [...(a.sheet.element?.querySelectorAll('.pc-wounds button.pc-wound-remove') ?? [])]
    await globalThis.__pcUntil(() => crosses().length === 3, 8000)
    crosses()[2]?.click()
    await globalThis.__pcUntil(() => (a._source.system.wounds ?? []).length === 2 && crosses().length === 2, 5000)
    const third = [...(a._source.system.wounds ?? [])]
    // Behind the sheet's back: written with no render, so the crosses drawn still say a, b.
    await a.update({ 'system.wounds': [wb, wa] }, { render: false })
    const stale = crosses().map(b => Number(b.dataset.row))
    crosses().find(b => Number(b.dataset.row) === wa)?.click()
    await globalThis.__pcUntil(() => (a._source.system.wounds ?? []).length === 1, 5000)
    await a.sheet.close({ animate: false })
    return { third, stale, left: [...(a._source.system.wounds ?? [])] }
  }, { aid: hurtId, wa, wb })
  p.check(JSON.stringify(byRow.third) === JSON.stringify([wa, wb]) && JSON.stringify(byRow.stale) === JSON.stringify([wa, wb]) && JSON.stringify(byRow.left) === JSON.stringify([wb]),
    'a cross takes off the wound it was drawn for: the third of a, b, a takes the third, and with the list changed to b, a since it was drawn, the cross drawn for a takes a', byRow)

  // The GM's starting level (data/models.mjs _preCreate, chargen/level-fields.mjs startLevelData): at 2,
  // a new Princess made with no level stands at level 2, level 2 pending. In creation mode her sheet
  // offers no New level page (a step rolled again would write over it); Done Creating ends the mode and
  // the page opens by itself. Her player's client has no level select, and a level it sends is refused.
  // The throwaway is given to the probe's player; the setting is put back after.
  const startWas = await forceSetting(p, page, 'start-level', 2)
  const started = await page.evaluate(async ({ name, owner }) => {
    const a = await game.pumpkinCoach.createBlankPrincess({ name, sheet: false })
    if (!a) return null
    await a.update({ [`ownership.${owner}`]: 3 })
    return { id: a.id, level: a.system.level.value, pending: a.getFlag('pumpkin-coach', 'levelUp')?.pending ?? [], mode: a.getFlag('pumpkin-coach', 'chargen')?.mode === true }
  }, { name: `${PROBE_TAG} started`, owner: viewer.id })
  if (started?.id) p.cleanup(() => deleteWithCards(page, started.id))
  p.check(started?.level === 2 && JSON.stringify(started.pending) === '[2]' && started.mode, "with the GM's starting level at 2, a new Princess made with no level stands at level 2, level 2 pending", started)
  if (started?.id) {
    await page.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), started.id)
    const waits = await until(page, (id) => {
      const el = game.actors.get(id)?.sheet.element
      if (!el?.querySelector('.pc-tab-chargen.active')) return null
      return { page: Boolean(el.querySelector('.pc-tab-levelup')), tab: Boolean(el.querySelector('nav [data-tab="levelup"]')) }
    }, started.id, { timeout: 8000 })
    p.check(Boolean(waits) && !waits.page && !waits.tab, 'in creation mode her sheet opens on the Creation page and offers no New level page', waits)
    const leave = page.locator(`.pc-sheet[id*="${started.id}"] .pc-tab-chargen button[data-action="toggleChargen"]`).first()
    const label = (await leave.textContent({ timeout: scaled(8000) }).catch(() => ''))?.trim()
    const leaveWant = await page.evaluate(() => game.i18n.localize('PUMPKINCOACH.Chargen.Leave'))
    await leave.click()
    const opened = await until(page, (id) => {
      const a = game.actors.get(id)
      const el = a?.sheet.element
      return a && !a.getFlag('pumpkin-coach', 'chargen')?.mode && el && !el.querySelector('.pc-tab-chargen') && el.querySelector('.pc-tab-levelup.active') ? true : null
    }, started.id, { timeout: 8000 })
    p.check(Boolean(opened) && label === leaveWant, 'Done Creating, so labelled, ends creation mode, and her New level page opens by itself', { opened: Boolean(opened), label, leaveWant })
    await page.evaluate((id) => game.actors.get(id)?.sheet.close({ animate: false }), started.id)
    await until(other, (id) => game.actors.get(id)?.isOwner === true, started.id, { timeout: 8000 })
    const asPlayer = await other.evaluate(async (id) => {
      const a = game.actors.get(id)
      await a.sheet.render({ force: true })
      const field = await globalThis.__pcUntil(() => a.sheet.element?.querySelector('.pc-head .pc-level-field'), 8000)
      const text = field?.querySelector('.pc-level-text')
      const out = { owner: a.isOwner, field: Boolean(field), text: text?.textContent.trim() ?? null, size: text ? getComputedStyle(text).fontSize : null, select: Boolean(field?.querySelector('select')), threw: null }
      try { await a.update({ 'system.level.value': 4 }) } catch (err) { out.threw = err.message }
      await globalThis.__pcSleep(800)
      out.level = game.actors.get(id).system.level.value
      await a.sheet.close({ animate: false })
      return out
    }, started.id)
    const gmLevel = await page.evaluate((id) => game.actors.get(id)?.system.level.value ?? null, started.id)
    p.check(asPlayer.owner && asPlayer.field && asPlayer.text === '2' && asPlayer.size === '20px' && !asPlayer.select && !asPlayer.threw && asPlayer.level === 2 && gmLevel === 2,
      "her player's client shows her level as text at the label's 20px, with no select, and a level it sends is refused: she stays at level 2", { ...asPlayer, gmLevel })
  }
  await page.evaluate((was) => game.settings.set('pumpkin-coach', 'start-level', was), startWas)
} catch (err) {
  await p.threw(err)
}
await p.finish()
