#!/usr/bin/env node
/* global CONFIG, game, document, window, Event, foundry, Hooks, getComputedStyle, ui */
// dev:sheet: the system's Princess sheet on a rolled Princess. It opens on Virtues, its pages a
// rail of icon tabs hung outside the frame, on the left unless the user's setting (or no room) moves it, her dice on a
// second rail beneath it, the head with the Virtues page only, a foot with the Theme and the pumpkin on
// every page; the Heart Dice sit in the head under Pronouns as d4s with a heart ending the row, and roll d4s; each Virtue's name
// carries the d20 that tests it, and its tip and examples come from the GM's Virtue Examples table; each Ailment's
// tip from the GM's Ailments table, the Ailments and Trauma one line across. The Gift select heads the Gifts page,
// not the page's width, the Gift Dice under it as dice with gifts; the GM's free Heart Dice option sets her count.
// Each page opens from the rail; the Gifts page shows the Gift from the GM's built tables (not the "not built" hint); a Virtue
// test and the Gift Dice, clicked, post the system's own chat cards (a natural 1 or 20, forced, wears
// its chip and hint); the tooltips go and come back
// with the client setting; the theme select restyles the sheet; the creation-mode wand adds and
// removes the Creation page; the print page fits its one sheet of paper. A player with Observer
// permission sees the sheet with no dice or tests. The Special Abilities above her level are folded
// away. Her curses fold on the Special page ticks rows of the GM's Curses table, a tick puts the Cursed chip
// on the Virtues page, and the random curse ticks one and posts its card. A throwaway Princess's load ticks and
// unticks Weary and shows the Encumbered chip, Overloaded past double. An emptied Heart Points box goes back
// to its number; her Armor set from a token or typed in the shield's box is the value typed over it, and goes
// back to what she wears when it lands there (core's hook seeing the cleared value), writing nothing when
// nothing changes (the box then drawn back to her number); a page
// coming on in an open sheet (Creation, New level) sits under the head; an ability taken from another Gift
// names that Gift on the New level page and above the ability on the Gifts page; the picker with no row shown
// answers nothing; with Damage and Wounds off the dashboard's damage does nothing. With the GM's Self-Care
// award off, her player's sheet holds her spent Bonus and Self-Care dice (disabled, greyed, tipped; a click
// or a crafted untick changes nothing), lets them go when the award comes on and holds them again when it
// goes off, and the GM's view holds none. An NPC's long-named thing with a dice chip stays within the
// sheet. Settings it changes are put back as they were found. Counts and the system's own markup only.
import { PROBE_TAG, deleteWithCards, forceSetting, messagesSince, systemScript, probe, probeUser, rolledPrincess, scaled, sweep, until } from './lib.mjs'

const p = probe('dev:sheet', { watchdogMs: 300000 })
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
  // Bladder's), on the left unless this user moved it, with her three dice on a second rail beneath; the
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
      dice: dice ? dice.querySelectorAll('button.pc-die[data-action][data-tooltip-text]').length : 0,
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
  p.check(first.dice === 3 && first.diceBelow === true && first.diceOutside === true, 'her three dice are a second rail beneath the pages, outside the frame too', { dice: first.dice, below: first.diceBelow, outside: first.diceOutside })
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
      levelSelect: el.querySelectorAll('.pc-head select[name="system.level.value"]').length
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
  p.check(layout.looksInHead && layout.looksOffPurse && layout.heartTip === 'heartDice' && layout.noHeartHint, "her appearance sits in the head between Pronouns and the Heart Dice, not on the Purse, and the Heart Dice say their rule in the title's tooltip", layout)
  p.check(parseFloat(layout.nameSize) <= 40 && parseFloat(layout.nameSize) >= 15 && layout.armorLevel !== null && layout.armorLevel <= 4 && layout.storyIcon, 'the name is 40px (less for a long name, shrunk to fit), the Armor shield sits level with the Heart Points bar, and the Story page is the book with a heart', layout)
  p.check(layout.heartOneLine, 'the Heart Dice are the title and Roll on one line, over the dice in their groups', layout.heartOneLine)
  p.check(layout.noSlots && layout.hpWord && layout.hpWordFits && layout.headSelects === 0 && layout.levelSelect === 1, "the bar says Heart Points whole, the slots line is gone, and the head's one select is the GM's level", layout)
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
      await new Promise(resolve => setTimeout(resolve, 50))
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
    const end = Date.now() + 5000
    while (Date.now() < end && Number(a.system.hp.value) === was) await new Promise(resolve => setTimeout(resolve, 100))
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
    const until = async fn => { const end = Date.now() + 5000; while (Date.now() < end && !fn()) await new Promise(resolve => setTimeout(resolve, 100)); return Boolean(fn()) }
    // A click while the sheet draws again (the load ticks Weary as things come and go) can be lost:
    // press again, up to three times, until the state it should bring is there. `tries` says how many
    // presses each took, or what she had when three did nothing.
    const tries = {}
    const state = () => ({ value: Number(a.system.armor.value), worn: a.system.armor.worn, armor: a.items.filter(i => (Number(i.system.armor) || 0) > 0).map(i => i.name) })
    const press = async (key, button, done) => {
      for (let n = 1; n <= 3; n++) {
        button()?.click()
        const end = Date.now() + 2500
        while (Date.now() < end && !done()) await new Promise(resolve => setTimeout(resolve, 100))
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
    const until = async fn => { const end = Date.now() + 5000; while (Date.now() < end && !fn()) await new Promise(resolve => setTimeout(resolve, 100)); return Boolean(fn()) }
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
    await new Promise(resolve => setTimeout(resolve, 400))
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
  const typedArmor = await page.evaluate(async ({ id, ms }) => {
    const a = game.actors.get(id)
    const sheet = () => document.querySelector(`.pc-sheet[id*="${id}"]`)
    const until = async fn => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await new Promise(resolve => setTimeout(resolve, 100)); return Boolean(fn()) }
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
      await new Promise(resolve => setTimeout(resolve, 300))
      Hooks.off('updateActor', onUpdate)
      out.noWrite = typed && shown && writes === 0 && a.system.armor.override === null && !dashed()
    } finally {
      await a.update({ 'system.armor.override': null })
      if (a.items.has(pot.id)) await a.deleteEmbeddedDocuments('Item', [pot.id])
    }
    return out
  }, { id, ms: scaled(5000) })
  p.check(Object.values(typedArmor).every(Boolean), "her Armor typed in the shield's box: what she wears clears a value set by hand (not dashed, no arrow), another number is kept as typed, an emptied box gives it back, and a number that changes nothing writes nothing and is drawn back to hers", typedArmor)
  // Her Armor set from a token (core's HUD or a bar set to Armor, PumpkinActor modifyTokenAttribute): it
  // goes in as the value typed over it, 0 included, and a change of so many counts from the Armor she
  // shows. A number that lands on what she wears clears it instead, as the shield's steps do, and one that
  // would change nothing writes nothing (system-fields.mjs armorOverrideFor; the maintainer's ruling,
  // 2026-12-04; docs/design.md, A Princess's Armor); core's hook sees the write it will make. A write of the
  // stored value alone pins nothing (data/models.mjs migrateData skips a partial). A weightless pot of
  // Armor 2 is carried for the check, so what she wears is 2 or 3 and 0 lies below it.
  const tokenArmor = await page.evaluate(async ({ id, ms }) => {
    const a = game.actors.get(id)
    const sheet = () => document.querySelector(`.pc-sheet[id*="${id}"]`)
    const until = async fn => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await new Promise(resolve => setTimeout(resolve, 100)); return Boolean(fn()) }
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
      await new Promise(resolve => setTimeout(resolve, 300))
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
  }, { id, ms: scaled(5000) })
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
    const wait = async fn => { const end = Date.now() + 5000; while (Date.now() < end && !fn()) await new Promise(resolve => setTimeout(resolve, 100)); return Boolean(fn()) }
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
      await new Promise(resolve => setTimeout(resolve, 500))
      await extra.delete()
      await new Promise(resolve => setTimeout(resolve, 500))
      result.byHand = { weary: weary(), flag: !flag() }
      await a.update({ 'system.ailments.weary': false })
      await a.createEmbeddedDocuments('Item', spoons(3))
      result.overloaded = { weary: await wait(weary), red: await wait(() => chip()?.classList.contains('pc-overloaded')), foot: Boolean(foot()?.classList.contains('pc-tone-alert')), warned: warned.filter(m => m === 'PUMPKINCOACH.Load.Overloaded').length }
      await a.update({ 'system.ailments.weary': false })
      await a.createEmbeddedDocuments('Item', [{ name: `${tag} feather`, type: 'item', system: { weight: 0, quantity: 1 } }])
      await new Promise(resolve => setTimeout(resolve, 500))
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
    // The foot on every page: the Theme select, the system's notice, and the pumpkin,
    // in one row no taller than the pumpkin's.
    const foot = await page.evaluate(() => {
      const f = document.querySelector('.pc-sheet .window-content > .pc-foot')
      const sel = f?.querySelector('select[name="system.princessTheme.value"]')
      const pumpkin = f?.querySelector('i.fa-pumpkin.pc-foot-pumpkin')
      const letters = f?.querySelector('.pc-foot-letters')?.textContent.trim() === 'PC'
      const notice = f?.querySelector('.pc-notice')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.Notice')
      const shown = i => Boolean(i && Math.round(i.getBoundingClientRect().height) === 40 && i.getBoundingClientRect().width > 0)
      const field = f?.querySelector('.pc-theme-field')?.getBoundingClientRect()
      const words = f?.querySelector('.pc-notice')?.getBoundingClientRect()
      const clear = Boolean(field && words) && sel.getBoundingClientRect().right <= words.left + 1 && field.right <= words.left + 1
      return Boolean(f && sel && sel.offsetWidth > 0 && notice && shown(pumpkin) && letters) && clear && f.getBoundingClientRect().height <= 56
    })
    if (foot) feet.push(tab)
  }
  p.check(opened.length === TABS.length, 'every page opens from the tab bar', opened)
  p.check(feet.length === TABS.length, "every page has the foot: the Theme select clear of the system's notice, and the 40px pumpkin with PC on it", feet)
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
    const cards = [...(t?.querySelectorAll(':scope > .pc-innate .pc-innate-cards > .pc-card') ?? [])].map(c => c.getBoundingClientRect())
    return {
      title: Boolean(t?.querySelector('.pc-gift-title')?.textContent.trim()),
      unbuilt: Boolean(t?.querySelector('.pc-gift-unbuilt')),
      noSelect: !t?.querySelector('select[name="system.giftChoice.value"]'),
      headFirst: Boolean(head) && t.firstElementChild === head,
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
      mishapsFolded: (() => {
        const d = t?.querySelector(':scope > .pc-mishaps-block > details.pc-mishaps-fold')
        return Boolean(d) && !d.open && d.querySelectorAll('.pc-mishap').length >= 1 && getComputedStyle(d.querySelector(':scope > summary')).fontSize === '24px'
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
  p.check(gifts.noSelect && gifts.headFirst, "outside creation mode there is no Gift select, and her Gift's name heads the Gifts page", gifts)
  p.check(gifts.diceNext && gifts.boxes === gifts.want && gifts.gifts >= gifts.want && gifts.emblem === 1, 'the Gift Dice come right under it: a gift before the title, a d6 for each die she has', gifts)
  p.check(gifts.cardsNext && gifts.cardsSide && gifts.cardNames.every(f => f === '28px'), 'the Innate Abilities come right under the Gift Dice, as cards side by side, their names at 28px', gifts)
  p.check(gifts.kitCards, "her Gift's talents and items follow the Mishaps as cards side by side", gifts.kitCards)
  p.check(gifts.specialNames.length >= 1 && gifts.specialNames.every(f => f === '28px'), "the Special Abilities' names are 28px, as the cards' are", gifts.specialNames)
  p.check(gifts.specialNext && gifts.mishapsNext && gifts.mishapsFolded, 'the Special Abilities follow the Innate cards, and the Mishaps follow them in a closed fold', gifts)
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
    return { tipNames: Boolean(name) && (chip?.dataset.tooltipText ?? '').includes(name), states: chip?.parentElement?.classList.contains('pc-states') ?? false }
  }, id)
  await sheet.locator('.pc-cursed-chip:not(.pc-load-chip)').first().click()
  const chipOpens = await until(page, () => {
    const el = document.querySelector('.pc-sheet')
    return el?.querySelector('.pc-tab.active')?.dataset.tab === 'special' && el.querySelector('.pc-curses-fold')?.open ? true : null
  }, null, { timeout: 5000 })
  p.check(chipView.tipNames && chipView.states && chipOpens === true, "the Cursed chip sits after the Trauma, names her curses in its tip, and opens the Special page's fold", { chipView, chipOpens })
  const curseSince = Date.now()
  await sheet.locator('[data-action="curseRoll"]').first().click()
  const curseCard = await until(page, ({ id, since }) => {
    const m = game.messages.contents.find(x => (x.timestamp ?? 0) >= since && x.getFlag('pumpkin-coach', 'card')?.name === 'curse')
    if (!m) return null
    const data = m.getFlag('pumpkin-coach', 'card').data
    return { id: m.id, speaker: m.speaker.actor === id, rolls: m.rolls.length, ticked: data.row ? [...game.actors.get(id).system.curses].includes(data.row) : false }
  }, { id, since: curseSince }, { timeout: 15000 })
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
  // no description has no such name.
  const described = await page.evaluate((id) => {
    const a = game.actors.get(id)
    const rows = [...document.querySelectorAll('.pc-sheet .pc-tab-purse .pc-item')]
    const plain = html => String(html ?? '').replace(/<[^>]*>/g, '').trim()
    const weapon = rows.find(r => r.querySelector('.pc-attack') && r.classList.contains('pc-has-desc'))
    const box = weapon && document.querySelector(`.pc-sheet .pc-item-desc[data-page-of="${weapon.dataset.itemId}"]`)
    return {
      item: weapon?.dataset.itemId ?? null,
      hidden: box?.hidden ?? null,
      wrong: rows.filter(r => r.classList.contains('pc-has-desc') !== Boolean(plain(a.items.get(r.dataset.itemId)?.system.description))).length,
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
    await new Promise(resolve => setTimeout(resolve, 500))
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
  // A weapon's attack: its d20 asks for the Virtue (the weapon's own checked) and rolls the damage on a hit.
  const weaponRow = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.pc-sheet .pc-tab-purse .pc-item')].find(r => r.querySelector('.pc-attack'))
    return row ? { item: row.dataset.itemId, formula: row.querySelector('[data-action="itemRoll"]')?.textContent.trim() ?? '' } : null
  })
  let attack = null
  let ailing = false
  if (weaponRow) {
    await sheet.locator(`.pc-item[data-item-id="${weaponRow.item}"] .pc-attack`).first().click()
    const normalButton = page.locator('dialog button[data-action="normal"], .application.pc-dialog button[data-action="normal"]').first()
    await normalButton.waitFor({ state: 'visible', timeout: scaled(10000) })
    const checked = await page.evaluate(() => document.querySelector('input[name="virtue"]:checked')?.value ?? null)
    // Enter on the Virtue submits the plain roll: the only submit button, so never advantage. With the
    // Ailment that weighs on that Virtue (a rolled Princess may be Weary from her load), disadvantage is the default.
    ailing = await page.evaluate(({ id, virtue }) => Boolean(game.actors.get(id).system.ailments?.[{ resolve: 'weary', grace: 'woozy' }[virtue]]), { id, virtue: checked })
    await page.locator('input[name="virtue"]:checked').first().press('Enter')
    attack = await until(page, () => {
      const m = game.messages.contents.slice(-5).reverse().find(m => String(m.flavor ?? '').includes('pc-chat-attack'))
      if (!m) return null
      const f = m.getFlag('pumpkin-coach', 'roll') ?? {}
      return { rolls: m.rolls.length, success: f.success, virtue: f.virtue, damage: m.rolls[1]?.formula ?? null, d20: m.rolls[0]?.formula ?? null }
    }, null, { timeout: 10000 })
    if (attack) attack.checked = checked
  }
  const die = weaponRow?.formula.match(/d\d+/)?.[0] ?? '?'
  p.check(Boolean(attack) && ['resolve', 'grace'].includes(attack.checked) && attack.virtue === attack.checked &&
    attack.d20 === (ailing ? '2d20kh' : '1d20') && attack.rolls === (attack.success ? 2 : 1) && (!attack.success || attack.damage.includes(die)),
  "a weapon's d20 tests the Virtue chosen (Enter on it rolls plain, or with disadvantage under its Ailment, never with advantage) and, on a hit, rolls its damage on the same card", { weaponRow, attack, ailing })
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
    return ['default', 'candy', 'dragon', 'market'].includes(v) ? v : 'default'
  }, id)
  const themedDialog = await page.evaluate((want) => Boolean(document.querySelector(`.application.pc-dialog.pc-themed.pc-theme-${want}.theme-light button[data-action="normal"]`)), want)
  await normal.click()
  const vcard = await until(page, () => game.messages.contents.slice(-5).some(m => `${m.flavor}${m.content}`.includes('pc-chat-virtue')), null, { timeout: 10000 })
  p.check(Boolean(vcard), 'a Virtue test clicked on the sheet posts its card')
  const themedCard = await until(page, (want) => Boolean(document.querySelector(`#chat-log .pc-chat.pc-chat-virtue.pc-theme-${want}, .chat-log .pc-chat.pc-chat-virtue.pc-theme-${want}`)), want, { timeout: 8000 })
  p.check(themedDialog && Boolean(themedCard), "the Virtue test's dialog and its chat card wear her theme", { want, themedDialog, themedCard })
  // The card keeps its facts, not its words, and each reader draws it again in their own language
  // (sheet/roll-cards.mjs): the flag names the Virtue by key, and the card in the chat is drawn from it.
  const facts = await page.evaluate(() => {
    const m = game.messages.contents.slice(-5).reverse().find(m => m.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test')
    if (!m) return null
    const card = m.getFlag('pumpkin-coach', 'card').data
    const shown = document.querySelector(`[data-message-id="${m.id}"] .pc-chat-virtue .pc-chat-title`)?.textContent.trim()
    const virtue = game.i18n.localize(`PUMPKINCOACH.Sheet.Virtue.${card.virtue}`)
    return { key: card.virtue, mode: card.mode, shown, want: game.i18n.format('PUMPKINCOACH.Sheet.Roll.VirtueTitle', { virtue }) }
  })
  p.check(Boolean(facts) && /^[a-z]+$/.test(facts.key) && Boolean(facts.mode) && facts.shown === facts.want,
    "a roll card keeps its facts by key, and is drawn from them in the reader's language", facts)

  // A natural 1 or 20 (the book: a 1 always succeeds, a 20 always fails) is a chip on the card, and a
  // WITS 1 or a GRACE 20 adds its hint. The dice are forced for one roll by core's random source
  // (core's mapRandomFace: a face is ceil((1 - randomUniform()) * faces), so 0.999 is a 1 and 0.001 a 20),
  // put back at once.
  const forcedVirtue = async (virtue, uniform) => {
    const before = await page.evaluate(() => game.messages.contents.length)
    await page.evaluate((u) => { globalThis.__pcUniform = CONFIG.Dice.randomUniform; CONFIG.Dice.randomUniform = () => u }, uniform)
    try {
      await sheet.locator(`[data-action="rollVirtue"][data-virtue="${virtue}"]`).first().click()
      const go = page.locator('dialog button[data-action="normal"], .application button[data-action="normal"]').first()
      await go.waitFor({ state: 'visible', timeout: scaled(10000) })
      await go.click()
      return await until(page, (n) => {
        const m = game.messages.contents.slice(n).find(x => x.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test')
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
    } finally {
      await page.evaluate(() => { if (globalThis.__pcUniform) CONFIG.Dice.randomUniform = globalThis.__pcUniform; delete globalThis.__pcUniform })
    }
  }
  const witsOne = await forcedVirtue('wits', 0.999)
  p.check(Boolean(witsOne) && witsOne.natural === 1 && witsOne.success === true && witsOne.chip?.success === true && witsOne.chip.text === witsOne.wantChip && witsOne.hint === witsOne.wantHint,
    'a natural 1 on a WITS test succeeds, wears the Critical success chip and the two-Actions hint', witsOne)
  const graceTwenty = await forcedVirtue('grace', 0.001)
  p.check(Boolean(graceTwenty) && graceTwenty.natural === 20 && graceTwenty.success === false && graceTwenty.chip?.success === false && graceTwenty.chip.text === graceTwenty.wantChip && graceTwenty.hint === graceTwenty.wantHint,
    'a natural 20 on a GRACE test fails, wears the Critical failure chip and the Armor hint', graceTwenty)

  // The Gift Dice, clicked: the count dialog's default, then the card.
  await sheet.locator('nav [data-tab="gifts"]').first().click()
  await sheet.locator('[data-action="rollGiftDice"]').first().click()
  const ok = page.locator('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]').first()
  await ok.waitFor({ state: 'visible', timeout: scaled(10000) })
  await ok.click()
  const gcard = await until(page, () => game.messages.contents.slice(-5).some(m => `${m.flavor}${m.content}`.includes('pc-chat-gift-dice')), null, { timeout: 10000 })
  p.check(Boolean(gcard), 'the Gift Dice clicked on the sheet post their card')
  // The Gift Dice ask what they are for: Other first and the default (that card names no ability), then
  // her unlocked Special Abilities, never an Innate one (they spend no dice). One picked heads the card with its name, and each [SUM] and
  // [DICE] of its words shows bold in brackets as the roll's sum and count. Structure and numbers only:
  // the row's words are never printed.
  const otherCard = await page.evaluate(() => {
    const m = game.messages.contents.slice(-5).reverse().find(x => x.getFlag('pumpkin-coach', 'card')?.name === 'gift-dice')
    const el = m && document.querySelector(`.chat-log [data-message-id="${m.id}"]`)
    return m ? { flagged: Boolean(m.getFlag('pumpkin-coach', 'card').data.ability), shown: Boolean(el?.querySelector('.pc-gift-ability')) } : null
  })
  p.check(otherCard && !otherCard.flagged && !otherCard.shown, "the Gift Dice rolled for Other (the dialog's default) name no ability on their card", otherCard)
  await page.evaluate(({ id, off }) => game.actors.get(id).update(off), { id, off: { 'system.giftDice': { gift1: false, gift2: false, gift3: false, gift4: false, extraGift: false } } })
  const abilityBefore = await page.evaluate(() => game.messages.contents.length)
  // The first dialog fades out after its roll: wait for it to go, or its hidden OK is the one found.
  await until(page, () => document.querySelector('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]') ? null : true, null, { timeout: 5000 })
  await sheet.locator('[data-action="rollGiftDice"]').first().click()
  await ok.waitFor({ state: 'visible', timeout: scaled(10000) })
  const abilityPicker = await page.evaluate(() => {
    const select = document.querySelector('.application.pc-dialog select[name="ability"]')
    if (!select) return null
    const options = [...select.options]
    const first = options.find(o => o.value)
    const groups = [...select.querySelectorAll('optgroup')].length
    const otherFirst = options[0]?.value === '' && select.value === ''
    if (first) { select.value = first.value; select.dispatchEvent(new Event('change', { bubbles: true })) }
    const innate = options.filter(o => o.value.startsWith('innate:')).length
    return { otherFirst, groups, innate, abilities: options.filter(o => o.value).length, picked: Boolean(first) }
  })
  await ok.click()
  const abilityCard = await until(page, (n) => {
    const m = game.messages.contents.slice(n).find(x => x.getFlag('pumpkin-coach', 'card')?.name === 'gift-dice')
    const el = m && document.querySelector(`.chat-log [data-message-id="${m.id}"]`)
    if (!el) return null
    const data = m.getFlag('pumpkin-coach', 'card').data
    const want = (String(data.ability?.text ?? '').match(/\[\s*(SUM|DICE)\s*\]/gi) ?? []).map(t => /SUM/i.test(t) ? String(m.rolls[0].total) : String(data.n))
    const shown = [...el.querySelectorAll('.pc-gift-ability strong.pc-token')].map(s => s.textContent.trim())
    return {
      named: Boolean(data.ability?.name) && el.querySelector('.pc-gift-ability-name')?.textContent.trim() === data.ability.name,
      tokens: shown.length,
      tokensMatch: JSON.stringify(shown) === JSON.stringify(want.map(v => `[${v}]`)),
      noRaw: !/\[\s*(SUM|DICE)\s*\]/i.test(el.querySelector('.pc-gift-ability')?.textContent ?? '')
    }
  }, abilityBefore, { timeout: 10000 })
  p.check(abilityPicker?.otherFirst && abilityPicker.picked && abilityPicker.groups === 1 && abilityPicker.innate === 0, 'the Gift Dice dialog offers Other first, as its default, then her Special Abilities alone, no Innate one', abilityPicker)
  p.check(abilityCard?.named && abilityCard.tokensMatch && abilityCard.noRaw, "the ability picked heads the card, its tokens bold in brackets as the roll's sum and count", abilityCard)
  // The Heart Dice, clicked: d4s, as the rulebook has them, the count dialog offering the dice she has not spent.
  await sheet.locator('nav [data-tab="virtues"]').first().click()
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  const hok = page.locator('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]').first()
  await hok.waitFor({ state: 'visible', timeout: scaled(10000) })
  await hok.click()
  const hcard = await until(page, () => {
    const m = game.messages.contents.slice(-5).find(m => `${m.flavor}${m.content}`.includes('pc-chat-heart-dice'))
    return m ? m.rolls[0]?.formula ?? '' : null
  }, null, { timeout: 10000 })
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
    const end = Date.now() + 5000
    while (Date.now() < end && document.querySelector('.pc-sheet')?.dataset.theme !== want) await new Promise(resolve => setTimeout(resolve, 100))
    return { want, shown: document.querySelector('.pc-sheet')?.dataset.theme, saved: game.actors.get(id).system.princessTheme?.value }
  }, id)
  p.check(theme.shown === theme.want && theme.saved === theme.want, 'the theme select restyles the sheet and saves on her', theme)
  // The foot's pumpkin wears the theme's accent.
  const pumpkin = await until(page, () => {
    const i = document.querySelector('.pc-sheet .pc-foot .pc-foot-pumpkin')
    if (!i) return null
    const probe = document.createElement('span')
    probe.style.color = 'var(--pc-accent)'
    i.parentElement.append(probe)
    const accent = getComputedStyle(probe).color
    probe.remove()
    const color = getComputedStyle(i).color
    return color === accent ? { color } : null
  }, null, { timeout: 5000 })
  p.check(Boolean(pumpkin), "the foot's pumpkin wears the theme's accent", pumpkin)
  // The foot's pumpkin opens the system's welcome.
  await sheet.locator('.pc-foot button[data-action="openWelcome"]').first().click()
  // It is headed by the publisher's Compatible logo, loaded, over the system's notice, and says where to buy the books.
  const welcomed = await until(page, () => {
    const w = foundry.applications.instances.get('pumpkin-coach-welcome')
    if (!w?.rendered) return null
    const logo = w.element.querySelector('.pc-welcome-head img.pc-welcome-logo')
    if (!logo?.complete || !(logo.naturalWidth > 0)) return null
    return {
      logoWidth: Math.round(logo.getBoundingClientRect().width),
      notice: w.element.querySelector('.pc-welcome-notice')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.Notice'),
      buy: [...w.element.querySelectorAll('.pc-required a.pc-buy')].filter(a => a.href.startsWith('https://')).length,
      ownLinks: new Set([...w.element.querySelectorAll('.pc-required a.pc-buy')].map(a => a.href)).size,
      scrolls: getComputedStyle(w.element.querySelector('.pc-body')).overflowY === 'auto' && w.element.getBoundingClientRect().height <= window.innerHeight * 0.88 + 1,
      // At each GM's login while its box is ticked (the default): the box is in its foot, ticked.
      onStart: w.element.querySelector('.pc-foot input[name="welcome-on-start"]')?.checked === true,
      due: game.pumpkinCoach.welcomeDue() === true
    }
  }, null, { timeout: 8000 })
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-welcome')?.close())
  p.check(Boolean(welcomed) && welcomed.logoWidth >= 200 && welcomed.notice && welcomed.buy === 3 && welcomed.ownLinks === 3 && welcomed.scrolls,
    "a click on the foot's pumpkin opens the welcome: the Compatible logo large at its head, the notice, each book's own buy link, and a body that scrolls", welcomed)
  p.check(Boolean(welcomed) && welcomed.onStart && welcomed.due,
    "the welcome opens at each GM's login by default: its foot has the box, ticked, for the GM", welcomed)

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
  const care = await until(page, async ({ id, rolls }) => {
    const a = game.actors.get(id)
    if (a.system.selfCare !== 3) return null
    const { heartKeys } = await import(rolls)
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
  }, { id, rolls: systemScript('sheet/rolls.mjs') }, { timeout: 8000 })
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
  // back only the Level dice.
  const DICE_OFF = {
    'system.heartDice.heart1': false,
    'system.heartDice.heart2': false,
    'system.heartDice.heart3': false,
    'system.heartDice.heart4': false,
    'system.heartDice.extraHeart': false,
    'system.heartDice.bonusHeart': false,
    'system.heartDice.care1': false,
    'system.heartDice.care2': false,
    'system.heartDice.care3': false,
    'system.heartDice.care4': false,
    'system.heartDice.care5': false,
    'system.giftDice.gift1': false,
    'system.giftDice.gift2': false,
    'system.giftDice.gift3': false,
    'system.giftDice.gift4': false,
    'system.giftDice.extraGift': false
  }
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
  const giftBefore = await page.evaluate(() => game.messages.contents.length)
  await sheet.locator('[data-action="rollGiftDice"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  const gRoll = await until(page, (n) => {
    const m = game.messages.contents.slice(n).find(x => `${x.flavor}${x.content}`.includes('pc-chat-gift-dice'))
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
  const heartBefore = await page.evaluate(() => game.messages.contents.length)
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  const hRolled = await until(page, (n) => {
    const m = game.messages.contents.slice(n).find(x => `${x.flavor}${x.content}`.includes('pc-chat-heart-dice'))
    return m?.rolls?.[0]?.dice?.[0]?.results?.length ?? null
  }, heartBefore, { timeout: 10000 })
  const hTicked = await until(page, ({ id, want }) => Object.values(game.actors.get(id).system.heartDice).filter(Boolean).length === want, { id, want: hRolled }, { timeout: 8000 })
  p.check(hRolled > 0 && hTicked, 'a Heart Dice roll ticks a box for each die rolled', { hRolled, ticked: await ticks('heartDice') })

  // Picnic: one Heart Die spent and rolled, healed by its roll, a meal eaten.
  await page.evaluate(({ id, off }) => game.actors.get(id).update({ ...off, 'system.hp.value': 4 }), { id, off: DICE_OFF })
  const picnicButton = await until(page, () => Boolean(document.querySelector('.pc-sheet .pc-rest-buttons button[data-action="picnic"]')), null, { timeout: 8000 })
  await sheet.locator('.pc-rest-buttons button[data-action="picnic"]').first().click()
  const oneDie = page.locator('.application.pc-dialog .pc-dice-picker .pc-pick-die[data-n="1"]').first()
  await oneDie.waitFor({ state: 'visible', timeout: scaled(10000) })
  // A click on the only lit die clears the Picnic's picker: click it only when another is picked.
  if (!(await page.evaluate(() => document.querySelector('.application.pc-dialog .pc-pick-die[data-n="1"] input')?.checked))) await oneDie.click()
  await okButton.click()
  const picnic = await until(page, (id) => {
    const a = game.actors.get(id)
    const m = game.messages.contents.slice(-3).reverse().find(x => `${x.flavor}${x.content}`.includes('pc-chat-picnic'))
    const meal = a.items.find(i => i.name === 'Jam toast meals')?.getFlag('pumpkin-coach', 'uses')?.value
    if (!m || meal !== 2) return null
    return { hp: a.system.hp.value, roll: m.rolls?.[0]?.total ?? null, ticked: Object.values(a.system.heartDice).filter(Boolean).length, meal }
  }, id, { timeout: 10000 })
  p.check(Boolean(picnicButton && picnic) && picnic.hp === Math.min(9, 4 + picnic.roll) && picnic.ticked === 1, 'Picnic heals by its roll, ticks the die spent and eats a meal', picnic)

  // Rest: Heart Points full, every die back, another meal eaten.
  await page.evaluate((id) => game.actors.get(id).update({ 'system.giftDice.gift1': true, 'system.heartDice.heart2': true }), id)
  await sheet.locator('.pc-rest-buttons button[data-action="rest"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  const rest = await until(page, (id) => {
    const a = game.actors.get(id)
    const meal = a.items.find(i => i.name === 'Jam toast meals')?.getFlag('pumpkin-coach', 'uses')?.value
    const card = game.messages.contents.slice(-3).some(x => `${x.flavor}${x.content}`.includes('pc-chat-rest'))
    if (!card || meal !== 1) return null
    return { hp: a.system.hp.value, spent: [...Object.values(a.system.heartDice), ...Object.values(a.system.giftDice)].filter(Boolean).length, meal }
  }, id, { timeout: 10000 })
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
        const end = Date.now() + 5000
        while (Date.now() < end && (chips().includes('load') || !tab())) await new Promise(resolve => setTimeout(resolve, 100))
      }
      sheet.setPosition({ height: sheet.options.position.height })
      await new Promise(resolve => setTimeout(resolve, 300))
      const el = tab()
      return { height: Math.round(sheet.position.height), want: sheet.options.position.height, scroll: el?.scrollHeight ?? -1, client: el?.clientHeight ?? -1, chips: chips(), wore }
    } finally {
      if (was) {
        await game.settings.set('pumpkin-coach', 'encumbrance', true)
        // Its redraw done before the next click: the load chip back if she wore it.
        const end = Date.now() + 5000
        while (Date.now() < end && (!tab() || chips().includes('load') !== wore.chips.includes('load'))) await new Promise(resolve => setTimeout(resolve, 100))
        await new Promise(resolve => setTimeout(resolve, 300))
      }
    }
  }, id)
  p.check(fitsWhole.client > 0 && (fitsWhole.height < fitsWhole.want || fitsWhole.scroll <= fitsWhole.client + 1), "with all ten Heart Dice in the head, the Virtues page fits the sheet's opening size without scrolling", fitsWhole)
  const restBefore = await page.evaluate(() => game.messages.contents.length)
  await sheet.locator('.pc-rest-buttons button[data-action="rest"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  const levelOnly = await until(page, ({ id, n }) => {
    const h = game.actors.get(id).system.heartDice
    const card = game.messages.contents.slice(n).find(x => `${x.flavor}${x.content}`.includes('pc-chat-rest'))
    if (!card) return null
    return {
      level: ['heart1', 'heart2', 'heart3', 'heart4'].every(k => !h[k]),
      kept: ['bonusHeart', 'care1', 'care2', 'care3', 'care4', 'care5'].every(k => h[k]),
      keptLine: card.getFlag('pumpkin-coach', 'card')?.data?.kept
    }
  }, { id, n: restBefore }, { timeout: 10000 })
  p.check(Boolean(levelOnly) && levelOnly.level && levelOnly.kept && levelOnly.keptLine === 6, 'a Rest gives back only her Level Heart Dice; the Bonus and Self-Care dice stay spent, and the card says so', levelOnly)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.extraDice.heart': false, 'system.selfCare': 0, 'system.level.value': 2 }), id)

  // Off: no ticks and no buttons.
  await page.evaluate(({ id, off }) => Promise.all([game.settings.set('pumpkin-coach', 'track-dice', false), game.actors.get(id).update(off)]), { id, off: DICE_OFF })
  const noButtons = await until(page, () => !document.querySelector('.pc-sheet .pc-rest-buttons'), null, { timeout: 8000 })
  const offBefore = await page.evaluate(() => game.messages.contents.length)
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  await okButton.waitFor({ state: 'visible', timeout: scaled(10000) })
  await okButton.click()
  await until(page, (n) => game.messages.contents.slice(n).some(x => `${x.flavor}${x.content}`.includes('pc-chat-heart-dice')), offBefore, { timeout: 10000 })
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
  const noneBefore = await page.evaluate(() => game.messages.contents.length)
  await sheet.locator('[data-action="rollHeartDice"]').first().click()
  await page.waitForTimeout(scaled(1500))
  // Only roll cards count: the change log may post its own card for the ticks just made.
  const none = await page.evaluate((n) => ({
    dialog: Boolean(document.querySelector('.application.pc-dialog .pc-dice-picker')),
    posted: game.messages.contents.slice(n).filter(m => `${m.flavor}${m.content}`.includes('pc-chat-heart-dice')).length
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
      for (let i = 0; i < 40 && !li()?.querySelector('button.pc-mishap-follow'); i++) await wait(100)
      const button = Boolean(li()?.querySelector('button.pc-mishap-follow'))
      li()?.querySelector('button.pc-mishap-follow')?.click()
      for (let i = 0; i < 40 && !m.getFlag('pumpkin-coach', 'followDone0'); i++) await wait(100)
      await wait(300)
      const markOf = () => game.messages.contents.find(x => x.id !== m.id && x.speaker?.actor === id && x.getFlag('pumpkin-coach', 'card')?.name === 'mishap-mark')
      for (let i = 0; i < 20 && !document.querySelector(`.chat-log [data-message-id="${markOf()?.id}"] .pc-chat.pc-chat-mishap-mark`); i++) await wait(100)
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
      for (let i = 0; i < 40 && !oldLi()?.querySelector('.pc-mishap-follow'); i++) await wait(100)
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

  // "More below": a page that can scroll further shows the down-arrow and fades its foot; at the bottom
  // both go, and a click on the arrow scrolls down.
  await sheet.locator('nav [data-tab="gifts"]').first().click()
  const moreCue = await page.evaluate(async (id) => {
    const sh = game.actors.get(id).sheet
    sh.setPosition({ height: 520 })
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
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
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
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
  // In creation mode the Gift select heads the Gifts page, its name under it, shown whole.
  await sheet.locator('nav [data-tab="gifts"]').first().click()
  const giftSelect = await until(page, () => {
    const t = document.querySelector('.pc-sheet .pc-tab-gifts.active')
    const choice = t?.querySelector(':scope > .pc-gift-select')
    if (!choice?.querySelector('select[name="system.giftChoice.value"]')) return null
    return { first: t.firstElementChild === choice, titleNext: choice.nextElementSibling?.classList.contains('pc-gift-head') ?? false, narrow: choice.querySelector('.pc-gift-choice').getBoundingClientRect().width < t.clientWidth * 0.75 }
  }, null, { timeout: 8000 })
  const giftWidth = await measure('system.giftChoice.value')
  p.check(Boolean(giftSelect) && giftSelect.first && giftSelect.titleNext && giftSelect.narrow && giftWidth.width >= giftWidth.natural, 'in creation mode the Gift select heads the Gifts page, narrower than the page and shown whole', { giftSelect, giftWidth })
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

  // The print page, built into a window of its own: one sheet of paper, nothing scrolling past it.
  const print = await page.evaluate(async (id) => {
    const win = window.open('', '_blank')
    if (!win) return { opened: false }
    try {
      await game.pumpkinCoach.buildPrintPage(win, game.actors.get(id))
      const box = win.document.querySelector('.sheet')
      const mm = box ? box.getBoundingClientRect().height * 25.4 / 96 : 0
      const gift = win.document.querySelector('.gift')
      const fitted = Boolean(gift?.style.getPropertyValue('--at')) && (gift.scrollHeight <= gift.clientHeight + 1 || gift.classList.contains('clipped'))
      return { opened: true, mm: Math.round(mm), overflow: box ? box.scrollHeight > box.clientHeight + 1 : true, name: win.document.body.textContent.includes(game.actors.get(id).name), fitted }
    } finally { win.close() }
  }, id)
  p.check(print.opened && print.name, 'the print page opens and names her', print)
  p.check(print.mm >= 255 && print.mm <= 262 && !print.overflow, 'the print page is one 261 mm sheet and nothing runs past it', { mm: print.mm, overflow: print.overflow })
  p.check(print.fitted, "the Gift's lines are fitted to its box, or what is cut is marked", { fitted: print.fitted })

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
  // source and put back at once.
  const helpIds = await page.evaluate(async (tag) => {
    const make = (name, wits) => CONFIG.Actor.documentClass.create({ name: `${tag} ${name}`, type: 'character', system: { virtues: { wits: { value: wits } } } }, { pcSilent: true })
    const made = [await make('Tansy', 10), await make('Fern', 8), await make('Clover', 8), await make('Bramble', 8)]
    return made.map(a => a.id)
  }, PROBE_TAG)
  for (const i of helpIds ?? []) p.cleanup(() => page.evaluate((x) => game.actors.get(x)?.delete(), i))
  const [helpA, helpB, helpC, helpD] = helpIds
  // A Virtue test of A's on a forced d20: the message id, once its card is drawn.
  const testOn = async (uniform, actorId = helpA) => {
    const before = await page.evaluate(() => game.messages.contents.length)
    await page.evaluate(async ({ u, actorId, rolls }) => {
      globalThis.__pcUniform = CONFIG.Dice.randomUniform
      CONFIG.Dice.randomUniform = () => u
      const { virtueTest } = await import(rolls)
      globalThis.__pcTest = virtueTest(game.actors.get(actorId), 'wits')
    }, { u: uniform, actorId, rolls: systemScript('sheet/rolls.mjs') })
    try {
      const go = page.locator('.application button[data-action="normal"]').first()
      await go.waitFor({ state: 'visible', timeout: scaled(10000) })
      await go.click()
      return await until(page, (n) => {
        const m = game.messages.contents.slice(n).find(x => x.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test')
        return m && document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-virtue`) ? m.id : null
      }, before, { timeout: 10000 })
    } finally {
      await page.evaluate(() => { if (globalThis.__pcUniform) CONFIG.Dice.randomUniform = globalThis.__pcUniform; delete globalThis.__pcUniform; delete globalThis.__pcTest })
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
  const helpWith = async (pg, testId, helperId) => {
    await pg.evaluate(() => { globalThis.__pcUniform = CONFIG.Dice.randomUniform; CONFIG.Dice.randomUniform = () => 0.27 })
    try {
      await pg.locator(`.chat-log [data-message-id="${testId}"] [data-pc-heart-help]`).first().click()
      const select = pg.locator('.application.pc-dialog select[name="helper"]').first()
      const asked = await select.waitFor({ state: 'visible', timeout: scaled(4000) }).then(() => true, () => false)
      if (asked) {
        await select.selectOption(helperId)
        await pg.locator('.application.pc-dialog button[data-action="ok"]').first().click()
      }
      return await until(pg, ({ testId, helperId }) => {
        if (game.messages.get(testId)) return null
        const m = game.messages.contents.findLast(x => x.getFlag('pumpkin-coach', 'card')?.name === 'virtue-test' && x.getFlag('pumpkin-coach', 'card').data?.helps?.some(h => h.actorId === helperId))
        return m && m === game.messages.contents.at(-1) && document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-virtue`) ? m.id : null
      }, { testId, helperId }, { timeout: 15000 })
    } finally {
      await pg.evaluate(() => { if (globalThis.__pcUniform) CONFIG.Dice.randomUniform = globalThis.__pcUniform; delete globalThis.__pcUniform })
    }
  }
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
