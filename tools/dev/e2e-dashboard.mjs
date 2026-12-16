#!/usr/bin/env node
/* global CONFIG, CONST, Hooks, PointerEvent, canvas, getComputedStyle, game, document, foundry, ui */
// dev:dashboard: the Game Master's dashboard. Its button, a crown square atop the left toolbar, names it in its tooltip (a
// player has none); it opens
// on four pages on the rail (CharGen is dashboard/chargen-page.mjs's, Damage sheet/damage.mjs's; dev:oneshot checks CharGen), its
// title naming the open page. A page is grown to show whole as it is shown: CharGen (headers with their switches and select after
// them) fits; made too short it fades and the arrow shows and scrolls it; a size given with the resize handle is kept on a turn
// back; the Rollers tab, longer than the window, fades its own scroller with the arrow over it. Party: the Princesses of the Party folder (a folder the probe makes), one
// row each, with Heart Points, the carrying limit of double her Resolve, light and meals; ticks enable
// the bulk buttons; Mark asks and marks an Ailment, Clear clears it, Give back spent dice asks and
// unticks every die; a row moved changes the marching order; a note is kept on the actor; the page ends
// with an upright reminder naming the Party folder; a hurt Princess's Heart Points wear a red splotch, gone
// once she is healed to her most; her Fairy Godmother is a wand after the Gift, her words its tip. The Theme select at the foot: Green picked is worn at once and kept when
// the dashboard is opened again, by its questions too, popped out or not. Tables: it opens on Your tables, which says how a table
// gets there (a tab picked is kept while the window stays open, not when it opens anew); the
// books' tables on Creation, Gifts and Rollers (a head per section); a roll posts core's card at the chosen visibility; the eye opens
// the table's window and posts a public card, each row named once; a book's table shows its page of the Rulebook
// compendium, opening the PDF at the table's own page, and a Rulebook entry in multiple-page mode loads
// no PDF by itself. The Rulebook fold lists the Rulebook's pages,
// and its eye shows a page to the players or hides it (put back as it was found); a Party redraw
// reads neither the Rulebook pack nor the tables. Damage and Wounds off takes the Damage page off
// the rail (an open one turns to Party); its ticks follow the Princesses made, renamed and deleted, and
// a combat shown in the tracker opens its list on an In combat fold, kept live, whose rows tick with
// their twins and are hit once; the dashboard switch off closes it and takes its button. Popped out (core's detach), Give back spent
// dice asks in the dashboard's own browser window, and a page turn titles that window. Pluck Points: the lock, its unlock resetting
// every Princess, the Party table's Pluck column, the ceiling holding the GM; the unlock reaches every Princess, so the others' Pluck
// is put back when the probe ends. Counts and keys only: no row of a table is printed.
import { PROBE_TAG, closeRulebook, deleteWithCards, ensureRulebook, forceSetting, markMessages, systemScript, probe, probeUser, rolledPrincess, scaled, sweep, until, rulebookOpenAt, watchPage } from './lib.mjs'

const p = probe('dev:dashboard', { watchdogMs: 300000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))
  const app = systemScript('dashboard/dashboard-app.mjs')

  // Its button (Base Knavery's, ported with the crown; the user's ask, 2026-12-15): a square atop the left
  // toolbar, the column's first child before the scene controls, in the GM's dashboard theme; no label, so
  // its name is its tooltip, shown to its right, and its aria-label.
  const button = await until(page, () => {
    const b = document.getElementById('pumpkin-coach-dashboard-button')
    if (!b) return null
    const column = document.getElementById('ui-left-column-1')
    const controls = document.getElementById('scene-controls')
    const box = b.getBoundingClientRect()
    const title = game.i18n.localize('PUMPKINCOACH.Dashboard.Title')
    const theme = game.settings.get('pumpkin-coach', 'dashboard-theme')
    return {
      first: b.parentElement === column && column.firstElementChild === b,
      above: Boolean(controls) && box.bottom <= controls.getBoundingClientRect().top + 1,
      square: Math.abs(box.width - box.height) < 1 && box.width >= 40,
      crown: Boolean(b.querySelector('i.fa-crown')) && !b.textContent.trim(),
      named: b.getAttribute('aria-label') === title && b.dataset.tooltipText === title && b.dataset.tooltipDirection === 'RIGHT',
      themed: b.classList.contains('pc-themed') && b.classList.contains(`pc-theme-${theme}`)
    }
  }, null, { timeout: 15000 })
  p.check(button && Object.values(button).every(Boolean), "the Game Master's dashboard button is a crown square atop the left toolbar, above the scene controls, in the GM's theme, its name its tooltip and label", button)
  await page.locator('#pumpkin-coach-dashboard-button').hover()
  const buttonTip = await until(page, () => {
    const tip = game.tooltip?.tooltip
    const want = game.i18n.localize('PUMPKINCOACH.Dashboard.Title')
    if (!tip?.classList.contains('active') || tip.textContent.trim() !== want) return null
    return { right: tip.getBoundingClientRect().left >= document.getElementById('pumpkin-coach-dashboard-button').getBoundingClientRect().right - 1 }
  }, null, { timeout: 10000 }).catch(() => null)
  await page.mouse.move(0, 0)
  p.check(buttonTip?.right, "hovered, the button shows the dashboard's name to its right", buttonTip)
  // A player has none.
  const viewer = await probeUser(p, page, 'dashboard-player')
  const playerPage = await p.pageAs(viewer.name)
  const playerButton = await until(playerPage, () => document.querySelector('#scene-controls button')
    ? { button: Boolean(document.getElementById('pumpkin-coach-dashboard-button')) }
    : null, null, { timeout: 15000 }).catch(() => null)
  p.check(playerButton && !playerButton.button, 'a player has no dashboard button', playerButton)
  await playerPage.context().close().catch(() => {})

  // The Party folder is made by default at the GM's login, and a new Princess goes into it.
  const madeFolder = await until(page, () => {
    const f = game.folders.find(x => x.type === 'Actor' && x.getFlag('pumpkin-coach', 'party'))
    return f && game.settings.get('pumpkin-coach', 'party-folder-made') ? f.id : null
  }, null, { timeout: 15000 })
  p.check(Boolean(madeFolder), "the Party folder is there by default, made at the GM's login", madeFolder)
  // Two Princesses in the Party folder, others made by earlier probes moved out while this one runs.
  const ids = [await rolledPrincess(p, page, 'leader'), await rolledPrincess(p, page, 'follower')]
  if (ids.some(id => !id)) throw new Error('the generator made no Princesses for the party')
  const filed = await page.evaluate(({ ids, folder }) => ids.every(id => game.actors.get(id)?.folder?.id === folder), { ids, folder: madeFolder })
  p.check(filed, 'a Princess the generator makes goes into the Party folder by herself', filed)
  const { folderId, others } = await page.evaluate(async (ids) => {
    let folder = game.folders.find(x => x.type === 'Actor' && x.getFlag('pumpkin-coach', 'party'))
    const made = !folder
    folder ??= await foundry.documents.Folder.create({ name: 'Party', type: 'Actor', flags: { 'pumpkin-coach': { party: true } } })
    const others = folder.contents.filter(a => a.type === 'character' && !ids.includes(a.id)).map(a => a.id)
    if (others.length) await foundry.documents.Actor.updateDocuments(others.map(id => ({ _id: id, folder: null })))
    await foundry.documents.Actor.updateDocuments(ids.map(id => ({ _id: id, folder: folder.id })))
    return { folderId: made ? folder.id : null, others: { folder: folder.id, ids: others } }
  }, ids)
  // Awaited in the page, so the browser closing after the cleanups cannot cut the move back off.
  p.cleanup(() => page.evaluate(async ({ folderId, others }) => {
    const back = others.ids.filter(id => game.actors.get(id)).map(id => ({ _id: id, folder: others.folder }))
    if (back.length) await foundry.documents.Actor.updateDocuments(back)
    if (folderId) await game.folders.get(folderId)?.delete()
  }, { folderId, others }))
  await forceSetting(p, page, 'party-marching-order', ids)

  await page.locator('#pumpkin-coach-dashboard-button').click()
  const win = page.locator('#pumpkin-coach-dashboard')
  await win.waitFor({ state: 'visible', timeout: scaled(15000) })
  p.cleanup(() => page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-dashboard')?.close()))
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'party' }))
  const party = await until(page, (ids) => {
    const rows = [...document.querySelectorAll('#pumpkin-coach-dashboard .pc-party tbody tr[data-actor-id]')]
    if (rows.length < 2) return null
    const cell = (r, col) => r.querySelector(`[data-col="${col}"]`)?.textContent.trim()
    const a = game.actors.get(ids[0])
    return {
      rail: document.querySelectorAll('#pumpkin-coach-dashboard .pc-tab-rail button[data-tab]').length,
      rows: rows.map(r => r.dataset.actorId),
      hp: cell(rows[0], 'hp') === `${a.system.hp.value}/${a.system.hp.max}`,
      carryMax: cell(rows[0], 'carry')?.split('/')[1] === String(2 * Number(a.system.virtues.resolve.value)),
      meals: Number(cell(rows[0], 'meals')) >= 0,
      bulkOff: [...document.querySelectorAll('#pumpkin-coach-dashboard button[data-bulk]')].every(b => b.disabled),
      width: document.getElementById('pumpkin-coach-dashboard').offsetWidth
    }
  }, ids, { timeout: 15000 })
  p.check(party?.rail === 4, 'the dashboard hangs a rail of four pages: Party, CharGen, Tables and Damage', party?.rail)
  p.check(party && party.rows.join() === ids.join(), 'the Party page lists the Party folder in marching order', party?.rows)
  p.check(party?.hp && party.carryMax && party.meals, 'a row shows her Heart Points, what she carries of double her Resolve, and her meals', party)
  p.check(party?.bulkOff && party.width >= 900, 'the bulk buttons are off until a row is ticked, and the Party page is wide', party)
  // The page's foot, always: only the Party folder's Princesses appear there, the folder named, upright.
  const reminder = await page.evaluate(async (partyJs) => {
    const { partyFolder } = await import(partyJs)
    const el = document.querySelector('#pumpkin-coach-dashboard .pc-party .pc-party-reminder')
    if (!el) return null
    return {
      names: el.textContent.trim() === game.i18n.format('PUMPKINCOACH.Dashboard.Party.FolderReminder', { folder: partyFolder()?.name ?? '' }),
      upright: globalThis.getComputedStyle(el).fontStyle === 'normal',
      last: el.parentElement.lastElementChild === el,
      afterTable: Boolean(el.previousElementSibling?.classList.contains('pc-party-scroll'))
    }
  }, systemScript('dashboard/party.mjs'))
  p.check(reminder?.names && reminder.upright && reminder.last && reminder.afterTable, "the Party page ends with a reminder, upright, that only the Party folder's Princesses appear there, naming the folder", reminder)

  // A hurt Princess (the user's pick of a live trial, 2026-12-06): below her most Heart Points, a red splotch
  // before the numbers, what it means as its tip and label; at her most, none; healed back to her most, it
  // goes. The probe's own two Princesses, their Heart Points put back after.
  const hpWas = await page.evaluate((ids) => ids.map(id => {
    const hp = game.actors.get(id)._source.system.hp
    return { _id: id, 'system.hp.max': hp.max, 'system.hp.value': hp.value }
  }), ids)
  p.cleanup(() => page.evaluate(async (was) => {
    const back = was.filter(w => game.actors.get(w._id))
    if (back.length) await foundry.documents.Actor.updateDocuments(back)
  }, hpWas))
  await page.evaluate((ids) => foundry.documents.Actor.updateDocuments([
    { _id: ids[0], 'system.hp.max': 6, 'system.hp.value': 3 },
    { _id: ids[1], 'system.hp.max': 6, 'system.hp.value': 6 }
  ]), ids)
  const hpCell = (id) => `#pumpkin-coach-dashboard tr[data-actor-id="${id}"] [data-col="hp"]`
  const hurtMark = await until(page, ({ ids, cells }) => {
    const [hurt, full] = cells.map(c => document.querySelector(c))
    if (hurt?.textContent.trim() !== '3/6' || full?.textContent.trim() !== '6/6') return null
    const mark = hurt.querySelector('i.fa-burst')
    const want = game.i18n.format('PUMPKINCOACH.Dashboard.Party.Hurt.other', { n: 6, value: 3 })
    return {
      first: Boolean(mark) && hurt.firstElementChild === mark,
      tip: mark?.dataset.tooltipText === want && mark.getAttribute('aria-label') === want,
      full: !full.querySelector('.fa-burst')
    }
  }, { ids, cells: ids.map(hpCell) }, { timeout: 10000 })
  p.check(hurtMark?.first && hurtMark.tip && hurtMark.full, "a hurt Princess's Heart Points wear a red burst before them, saying so as its tip; one at her most wears none", hurtMark)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.hp.value': 6 }), ids[0])
  const healedMark = await until(page, (cell) => {
    const el = document.querySelector(cell)
    return el?.textContent.trim() === '6/6' ? { gone: !el.querySelector('.fa-burst') } : null
  }, hpCell(ids[0]), { timeout: 10000 })
  p.check(healedMark?.gone, 'healed back to her most, her burst goes', healedMark)
  // A Gift's introduction is its cell's tip (the user's ask, 2026-12-08), the words the Gift picker shows.
  const giftTips = await page.evaluate(async ({ ids, js }) => {
    const { giftRows, giftRowFor, giftOf } = await import(js)
    const rows = giftRows()
    return ids.map(id => {
      const want = giftRowFor(rows, giftOf(game.actors.get(id)))?.intro ?? ''
      const cell = document.querySelector(`#pumpkin-coach-dashboard tr[data-actor-id="${id}"] [data-col="gift"]`)
      return { want: want.length, ok: Boolean(cell) && Boolean(want) && cell.dataset.tooltipText === want }
    })
  }, { ids, js: systemScript('sheet/gift-view.mjs') })
  p.check(giftTips.every(t => t.ok), "each Princess's Gift cell has her Gift's introduction as its tip", giftTips)
  // Her Fairy Godmother (the user's pick, 2026-12-15): a wand column after the Gift, her words as plain text
  // the wand's tip and label; none, an empty cell. Invented words on the probe's own two, put back after.
  const godWas = await page.evaluate((ids) => ids.map(id => ({ _id: id, 'system.fairyGodmother': game.actors.get(id)._source.system.fairyGodmother ?? '' })), ids)
  p.cleanup(() => page.evaluate(async (was) => {
    const back = was.filter(w => game.actors.get(w._id))
    if (back.length) await foundry.documents.Actor.updateDocuments(back)
  }, godWas))
  await page.evaluate((ids) => foundry.documents.Actor.updateDocuments([
    { _id: ids[0], 'system.fairyGodmother': '<p>A kindly <em>teapot</em> who hums at midnight.</p>' },
    { _id: ids[1], 'system.fairyGodmother': '' }
  ]), ids)
  const godCol = await until(page, (ids) => {
    const cell = id => document.querySelector(`#pumpkin-coach-dashboard tr[data-actor-id="${id}"] [data-col="godmother"]`)
    const [has, none] = ids.map(cell)
    const wand = has?.querySelector('i.fa-wand-magic-sparkles')
    const want = 'A kindly teapot who hums at midnight.'
    // Until the rows are drawn again with the words just written (a rolled Princess has a Fairy Godmother already).
    if (!wand || has.dataset.tooltipText !== want || !none || none.children.length) return null
    const head = document.querySelector('#pumpkin-coach-dashboard .pc-party-table th.pc-party-godmother')
    const heads = [...document.querySelectorAll('#pumpkin-coach-dashboard .pc-party-table thead th')]
    const giftHead = heads.findIndex(th => th.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Sheet.Gift'))
    return {
      afterGift: giftHead >= 0 && heads[giftHead + 1] === head && has.previousElementSibling?.dataset.col === 'gift',
      headTip: head?.dataset.tooltipText === game.i18n.localize('PUMPKINCOACH.Dashboard.Party.Godmother') && Boolean(head.querySelector('i.fa-wand-magic-sparkles')),
      tip: has.dataset.tooltipText === want && wand.getAttribute('aria-label') === want,
      empty: Boolean(none) && !none.children.length && !none.dataset.tooltipText
    }
  }, ids, { timeout: 10000 })
  p.check(godCol?.afterGift && godCol.headTip && godCol.tip && godCol.empty, "a wand column follows the Gift: her Fairy Godmother's words, as plain text, are its tip and label; with none the cell is empty", godCol)

  // Every window the system opens wears a theme (the user's ask, 2026-12-15; docs/design.md, "Every window in a
  // theme"): the dashboard and the welcome the title bar and frame alone, in the GM's theme, the welcome light inside;
  // Create a Princess, the guide, the import, a settings submenu and a shown table themed whole in it. Each title bar
  // is its theme's accent, its title in the heading face. A confirm's default is filled as the Attack dialog's Normal.
  // The GM's theme changed to Candy, every one of them and the toolbar button turn purple, none drawn again.
  await forceSetting(p, page, 'dashboard-theme', 'default')
  const sweepOpen = await page.evaluate(async (js) => {
    const [{ WelcomeApp }, { GuideApp }, { ImportApp }, { GeneratorApp }, { openShownTable }, { themedDialogClasses, dashboardTheme }] = await Promise.all(js.map(f => import(f)))
    await WelcomeApp.open()
    await GuideApp.open()
    await ImportApp.open()
    await GeneratorApp.open()
    const Launcher = game.settings.menus.get('pumpkin-coach.rules-play').type
    await new Launcher().render({ force: true })
    const table = game.tables.contents.find(t => t.results.size)
    if (table) await openShownTable(table.uuid)
    foundry.applications.api.DialogV2.confirm({ window: { title: 'probe sweep' }, content: '<p>probe sweep</p>', classes: themedDialogClasses(dashboardTheme(), 'pc-sweep-confirm'), rejectClose: false })
    return { table: Boolean(table) }
  }, ['welcome/welcome-app.mjs', 'welcome/guide-app.mjs', 'rulebook/import-app.mjs', 'chargen/generator-app.mjs', 'dashboard/tables.mjs', 'sheet/theme.mjs'].map(systemScript))
  p.cleanup(() => page.evaluate(async () => {
    for (const app of [...foundry.applications.instances.values()]) {
      if (app.element?.matches('.pc-welcome, .pc-guide, .pc-import, .pc-chargen, .pc-settings-menu, .pc-shown-window, .pc-sweep-confirm')) await app.close()
    }
  }))
  const SWEEP = { dashboard: '#pumpkin-coach-dashboard', welcome: '.application.pc-welcome', chargen: '.application.pc-chargen', guide: '.application.pc-guide', import: '.application.pc-import', settings: '.application.pc-settings-menu', shown: '.application.pc-shown-window', confirm: '.application.pc-sweep-confirm' }
  const sweepSel = sweepOpen.table ? SWEEP : Object.fromEntries(Object.entries(SWEEP).filter(([k]) => k !== 'shown'))
  // A confirm is drawn in the theme of the moment and closes on its answer, so it is not re-dressed.
  const sweepFollow = Object.fromEntries(Object.entries(sweepSel).filter(([k]) => k !== 'confirm'))
  const sweepLook = (want) => until(page, ({ sel, want }) => {
    const rgb = (el, value) => {
      const s = document.createElement('span')
      s.style.color = value
      el.append(s)
      const c = getComputedStyle(s).color
      s.remove()
      return c
    }
    const out = {}
    for (const [key, css] of Object.entries(sel)) {
      const el = document.querySelector(css)
      if (!el) return null
      const accent = rgb(el, getComputedStyle(el).getPropertyValue('--pc-accent').trim())
      const bar = getComputedStyle(el.querySelector(':scope > .window-header')).backgroundColor
      out[key] = {
        bar: bar === accent && (!want || accent === rgb(el, want)),
        title: getComputedStyle(el.querySelector(':scope > .window-header .window-title')).fontFamily.startsWith('"PC Display"'),
        // Not drawn again since the sweep began: a redraw keeps the window's element, so core's render hook is counted.
        same: !(globalThis.__pcSweepDrawn ?? []).includes(el.id)
      }
    }
    const welcome = document.querySelector(sel.welcome)
    out.welcomeLight = welcome.classList.contains('theme-light') && !welcome.classList.contains('theme-dark') && !welcome.classList.contains('pc-themed')
    if (sel.confirm) {
      const confirm = document.querySelector(sel.confirm)
      const yes = confirm.querySelector('.form-footer button[autofocus]')
      const other = [...confirm.querySelectorAll('.form-footer button')].find(b => b !== yes)
      out.confirmFill = Boolean(yes && other) && getComputedStyle(yes).backgroundColor !== getComputedStyle(other).backgroundColor && getComputedStyle(yes).fontWeight === '700'
    } else out.confirmFill = true
    const button = document.getElementById('pumpkin-coach-dashboard-button')
    out.button = !want || getComputedStyle(button).backgroundColor === rgb(button, want)
    out.ok = Object.keys(sel).every(k => out[k].bar && out[k].title && out[k].same) && out.welcomeLight && out.confirmFill && out.button
    globalThis.__pcSweepLast = out
    return out.ok || !want ? out : null
  }, { sel: want ? sweepFollow : sweepSel, want }, { timeout: 10000 }).then(v => v ?? page.evaluate(() => ({ timedOut: true, ...globalThis.__pcSweepLast })))
  const pinkLook = await sweepLook(null)
  p.check(sweepOpen.table && pinkLook?.ok,
    "the dashboard, the welcome, Create a Princess, the guide, the import, a settings submenu, a shown table and a confirm wear the GM's theme's title bar, their titles in the heading face, the welcome light inside, the confirm's default filled", pinkLook)
  await page.evaluate(() => {
    globalThis.__pcSweepDrawn = []
    globalThis.__pcSweepHook = Hooks.on('renderApplicationV2', app => globalThis.__pcSweepDrawn.push(app.element?.id))
  })
  await forceSetting(p, page, 'dashboard-theme', 'candy')
  const candyLook = await sweepLook('#9d8fcc')
  p.check(candyLook?.ok === true, "the GM's theme changed to Candy, every one of them (the confirm aside) and the toolbar button turn purple, none drawn again", candyLook)
  await page.evaluate(async () => {
    Hooks.off('renderApplicationV2', globalThis.__pcSweepHook)
    for (const app of [...foundry.applications.instances.values()]) {
      if (app.element?.matches('.pc-welcome, .pc-guide, .pc-import, .pc-chargen, .pc-settings-menu, .pc-shown-window, .pc-sweep-confirm')) await app.close()
    }
  })

  // The dashboard's own theme (the user's pick of a live trial, 2026-12-06): the Theme select in the foot
  // under every page; Green picked there is worn at once (the window's data-theme, so its accent) and kept
  // in this GM's own setting, so the dashboard closed and opened again wears it still. Started from Pink;
  // the setting is put back as it was found when the probe ends. Green stays on for the questions below.
  await forceSetting(p, page, 'dashboard-theme', 'default')
  await until(page, () => document.getElementById('pumpkin-coach-dashboard')?.dataset.theme === 'default' || null, null, { timeout: 5000 })
  await win.locator('.pc-dashboard-foot select[name="dashboardTheme"]').selectOption('dragon', { timeout: scaled(10000) })
  const themed = await until(page, () => {
    const el = document.getElementById('pumpkin-coach-dashboard')
    if (el?.dataset.theme !== 'dragon' || game.settings.get('pumpkin-coach', 'dashboard-theme') !== 'dragon') return null
    const foot = el.querySelector(':scope > .window-content > .pc-dashboard-foot')
    return {
      accent: globalThis.getComputedStyle(el).getPropertyValue('--pc-accent').trim(),
      last: Boolean(foot) && foot.parentElement.lastElementChild === foot,
      shown: Boolean(foot?.getClientRects().length)
    }
  }, null, { timeout: 10000 })
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-dashboard')?.close({ animate: false }))
  await until(page, () => !document.getElementById('pumpkin-coach-dashboard') || null, null, { timeout: 5000 })
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'party' }))
  await win.waitFor({ state: 'visible', timeout: scaled(15000) })
  const themeKept = await until(page, () => {
    const el = document.getElementById('pumpkin-coach-dashboard')
    const select = el?.querySelector('.pc-dashboard-foot select[name="dashboardTheme"]')
    return select ? { theme: el.dataset.theme, picked: select.value } : null
  }, null, { timeout: 10000 })
  p.check(themed?.accent === '#9cc2ab' && themed.last && themed.shown, "Green picked in the Theme select at the dashboard's foot, under the page, is worn at once", themed)
  p.check(themeKept?.theme === 'dragon' && themeKept.picked === 'dragon', 'the dashboard closed and opened again still wears Green, its select showing it', themeKept)

  // A curse on her shows beside the Ailments, named by the GM's Curses table, what it does as its tip.
  p.cleanup(() => page.evaluate((id) => game.actors.get(id)?.update({ 'system.curses': [] }), ids[0]))
  await page.evaluate((id) => game.actors.get(id).update({ 'system.curses': [1] }), ids[0])
  const curseChip = await until(page, (id) => {
    const chip = document.querySelector(`#pumpkin-coach-dashboard tr[data-actor-id="${id}"] [data-col="ailments"] .pc-party-curse[data-curse="1"]`)
    return chip ? { named: chip.textContent.trim().length > 0, eye: Boolean(chip.querySelector('i.fa-eye-evil')), tip: Boolean(chip.dataset.tooltipText) } : null
  }, ids[0], { timeout: 10000 })
  p.check(curseChip?.named && curseChip.eye && curseChip.tip, 'a curse on her shows on the Party page beside the Ailments, named, with the evil eye and what it does as its tip', curseChip)
  // The GM's click on the chip shows the curse in the chat (the user's ask, 2026-12-05): its card,
  // spoken as her, with the curse's name. The card is deleted after.
  const curseBefore = await markMessages(page)
  await win.locator(`tr[data-actor-id="${ids[0]}"] button.pc-party-curse[data-curse="1"]`).click()
  const curseCard = await until(page, ({ id, before }) => {
    const m = game.messages.contents.find(m => !before.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'curse-shared')
    if (!m) return null
    const box = document.createElement('div')
    box.innerHTML = m.content
    return { id: m.id, speaker: m.speaker.actor === id, named: Boolean(box.querySelector('.pc-chat-curse-shared strong')?.textContent.trim()) }
  }, { id: ids[0], before: curseBefore }, { timeout: 10000 })
  if (curseCard) p.cleanup(() => page.evaluate((mid) => game.messages.get(mid)?.delete(), curseCard.id))
  p.check(curseCard?.speaker && curseCard.named, 'a click on a curse chip shows the curse in the chat, spoken as her, named', curseCard)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.curses': [] }), ids[0])
  await until(page, (id) => !document.querySelector(`#pumpkin-coach-dashboard tr[data-actor-id="${id}"] .pc-party-curse`), ids[0], { timeout: 10000 })

  // Tick both; mark Woozy (asked), clear it (not asked).
  for (const id of ids) await win.locator(`#pc-party-pick-${id}`).check()
  await win.locator('#pc-party-ailment').selectOption('woozy')
  await win.locator('#pc-party-bulk-markAilment').click()
  // Its question wears the dashboard's theme, Green from above.
  const markDress = await until(page, () => {
    const d = [...document.querySelectorAll('.application.pc-dialog')].filter(x => x.querySelector('button[data-action="yes"]')).at(-1)
    return d ? { themed: d.classList.contains('pc-themed'), green: d.classList.contains('pc-theme-dragon') } : null
  }, null, { timeout: 10000 })
  await page.locator('.application.pc-dialog button[data-action="yes"]').last().click()
  const marked = await until(page, (ids) => ids.every(id => game.actors.get(id).system.ailments?.woozy === true), ids, { timeout: 10000 })
  p.check(marked, 'Mark, asked once, marks the Ailment on every ticked Princess')
  p.check(markDress?.themed && markDress.green, "the dashboard's question wears the dashboard's theme", markDress)
  await win.locator('#pc-party-bulk-clearAilment').click()
  const cleared = await until(page, (ids) => ids.every(id => !game.actors.get(id).system.ailments?.woozy), ids, { timeout: 10000 })
  p.check(cleared, 'Clear takes it off again, without asking')

  // A spent die each, then Give back spent dice: her Level and Bonus Heart Dice and her Gift Dice come back.
  await page.evaluate((ids) => Promise.all(ids.map(id => game.actors.get(id).update({ 'system.heartDice.heart1': true, 'system.giftDice.gift1': true }))), ids)
  await win.locator('#pc-party-bulk-restoreDice').click()
  await page.locator('.application.pc-dialog button[data-action="yes"]').last().click()
  const restored = await until(page, (ids) => ids.every(id => {
    const s = game.actors.get(id).system
    return !s.heartDice.heart1 && !s.giftDice.gift1
  }), ids, { timeout: 10000 })
  p.check(restored, 'Give back spent dice, asked once, unticks every spent Heart Die and Gift Die', restored)

  // Pluck Points (the user's ask, 2026-12-10; sheet/pluck.mjs), off at first: on for the checks of them below.
  // The lock, on, asked once, sets every Princess's Pluck and ceiling back to 0 and tells the table; off locks
  // it and says so. The Party table's Pluck column shows her Pluck of her ceiling, "2/3". The unlock reaches
  // every Princess in the world, not only the probe's: each other one's Pluck is kept first and written back
  // (silently, as the unlock writes it, through the lock as the unlock does) when the probe ends, the lock's
  // own state is put back as it was found, and its two cards go.
  await forceSetting(p, page, 'self-care', true)
  await forceSetting(p, page, 'self-care-award', false)
  const pluckKept = await page.evaluate((ids) => game.actors.filter(a => a.type === 'character' && !ids.includes(a.id))
    .map(a => ({ _id: a.id, 'system.pluck.value': a._source.system.pluck?.value ?? 0, 'system.pluck.max': a._source.system.pluck?.max ?? 0 })), ids)
  p.cleanup(() => page.evaluate(async (kept) => {
    const back = kept.filter(k => game.actors.get(k._id))
    if (back.length) await foundry.documents.Actor.updateDocuments(back, { pcSilent: true, pcPluckReset: true })
  }, pluckKept))
  const lockSince = await page.evaluate(() => Date.now())
  p.cleanup(() => page.evaluate(async (since) => {
    const cards = game.messages.filter(m => m.timestamp >= since && (m.getFlag('pumpkin-coach', 'card')?.name === 'self-care' || String(m.content).includes('pc-chat-self-care'))).map(m => m.id)
    if (cards.length) await foundry.documents.ChatMessage.deleteDocuments(cards)
  }, lockSince))
  // Pluck 2 of a ceiling of 3 for each of the probe's, written through the lock as the unlock's reset is.
  await page.evaluate((ids) => foundry.documents.Actor.updateDocuments(ids.map(_id => ({ _id, 'system.pluck.value': 2, 'system.pluck.max': 3 })), { pcSilent: true, pcPluckReset: true }), ids)
  await win.locator('#pc-party-pluck[aria-pressed="false"]').waitFor({ state: 'visible', timeout: scaled(10000) })
  const pluckColumn = () => page.evaluate((ids) => {
    const head = [...document.querySelectorAll('.pc-dashboard .pc-party thead th')].find(th => th.querySelector('i.fa-clover'))
    const heads = [...document.querySelectorAll('.pc-dashboard .pc-party thead th')]
    const cells = ids.map(id => document.querySelector(`.pc-dashboard .pc-party tr[data-actor-id="${id}"] td[data-col="pluck"]`)?.textContent.trim() ?? null)
    return { head: Boolean(head), tip: head?.dataset.tooltipText ?? null, afterHeart: Boolean(head?.previousElementSibling?.querySelector('i.fa-heart')), at: heads.indexOf(head), cells }
  }, ids)
  const column = await until(page, async (ids) => ids.every(id => document.querySelector(`.pc-dashboard .pc-party tr[data-actor-id="${id}"] td[data-col="pluck"]`)?.textContent.trim() === '2/3') || null, ids, { timeout: 10000 }).then(() => pluckColumn())
  const columnTip = await page.evaluate(() => game.i18n.localize('PUMPKINCOACH.Dashboard.Party.PluckTip'))
  p.check(column.head && column.afterHeart && column.tip === columnTip && column.cells.every(c => c === '2/3'),
    "the Party table's Pluck column, after the Heart Dice's, shows each Princess's Pluck of her ceiling, its tip what the two numbers are", column)
  // The toggle's words: "Pluck Points: Locked" with a lock, "Unlocked" with it open.
  const lockLabel = () => page.evaluate(() => {
    const b = document.querySelector('#pc-party-pluck')
    return { text: b?.textContent.trim(), open: Boolean(b?.querySelector('i.fa-lock-open')), shut: Boolean(b?.querySelector('i.fa-lock')), tip: b?.dataset.tooltipText, hints: b?.parentElement.querySelectorAll('.pc-hint').length }
  })
  const lockedLabel = await lockLabel()
  const lockedWant = await page.evaluate(() => game.i18n.localize('PUMPKINCOACH.Pluck.LabelOff'))
  // What it does is its tooltip, as the Party page's other buttons have (the user's ask, 2026-12-09), shown on hover, upright.
  const tipsWant = await page.evaluate(() => ({ off: game.i18n.localize('PUMPKINCOACH.Pluck.TipOff'), on: game.i18n.localize('PUMPKINCOACH.Pluck.TipOn') }))
  await win.locator('#pc-party-pluck').hover()
  const lockShown = await until(page, (want) => {
    const tip = game.tooltip?.tooltip
    if (!tip?.classList.contains('active') || tip.textContent.trim() !== want) return null
    return { text: tip.textContent.trim(), italic: [tip, ...tip.querySelectorAll('*')].some(el => getComputedStyle(el).fontStyle === 'italic') }
  }, tipsWant.off, { timeout: 10000 }).catch(() => null)
  await page.mouse.move(0, 0)
  p.check(lockedLabel.tip === tipsWant.off && lockedLabel.hints === 0 && lockShown && !lockShown.italic,
    'Locked, the Pluck Points toggle says what it does as its tooltip, shown on hover, upright, with no line of words beside it', { tip: lockedLabel.tip, hints: lockedLabel.hints, lockShown })
  const unlockBefore = await markMessages(page)
  await win.locator('#pc-party-pluck').click()
  await page.locator('.application.pc-dialog button[data-action="yes"]').last().click()
  const unlocked = await until(page, ({ ids, before }) => {
    if (!game.settings.get('pumpkin-coach', 'self-care-award')) return null
    const reset = ids.every(id => { const s = game.actors.get(id).system; return s.pluck.value === 0 && s.pluck.max === 0 })
    const card = game.messages.contents.some(m => !before.includes(m.id) && String(m.content).includes('pc-chat-self-care'))
    const cells = ids.map(id => document.querySelector(`.pc-dashboard .pc-party tr[data-actor-id="${id}"] td[data-col="pluck"]`)?.textContent.trim())
    return reset && card && cells.every(c => c === '0/0') ? { reset, card, cells } : null
  }, { ids, before: unlockBefore }, { timeout: 10000 })
  p.check(Boolean(unlocked), "Pluck Points unlocked, asked once, set every Princess's Pluck and ceiling back to 0, the column with them, and post their card", unlocked)
  await win.locator('#pc-party-pluck[aria-pressed="true"]').waitFor({ state: 'visible', timeout: scaled(10000) })
  const unlockedLabel = await lockLabel()
  const unlockedWant = await page.evaluate(() => game.i18n.localize('PUMPKINCOACH.Pluck.LabelOn'))
  p.check(lockedLabel.text === lockedWant && lockedLabel.shut && !lockedLabel.open && unlockedLabel.text === unlockedWant && unlockedLabel.open,
    'the toggle reads Pluck Points: Locked with a lock, and Unlocked with the lock open', { lockedLabel, unlockedLabel })
  p.check(unlockedLabel.tip === tipsWant.on, 'Unlocked, its tooltip says what Unlocked does', unlockedLabel.tip)
  // Unlocked, what is set is her ceiling too: the column shows the two alike.
  await page.evaluate((id) => game.actors.get(id).update({ 'system.pluck.value': 4 }), ids[0])
  const setOpen = await until(page, (id) => document.querySelector(`.pc-dashboard .pc-party tr[data-actor-id="${id}"] td[data-col="pluck"]`)?.textContent.trim() === '4/4' || null, ids[0], { timeout: 10000 })
  p.check(setOpen, 'unlocked, a Pluck of 4 set makes her ceiling 4 too, and the column shows 4/4', setOpen)
  const offBefore = await markMessages(page)
  await win.locator('#pc-party-pluck').click()
  const ended = await until(page, (before) => !game.settings.get('pumpkin-coach', 'self-care-award') &&
    game.messages.contents.some(m => !before.includes(m.id) && String(m.content).includes('pc-chat-self-care')), offBefore, { timeout: 10000 })
  p.check(ended, 'Pluck Points locked, with no question, post their card', ended)
  // Locked, the GM's write goes no higher than her ceiling (the user's pick), and down it goes.
  const heldGM = await page.evaluate(async (id) => {
    const a = game.actors.get(id)
    await a.update({ 'system.pluck.value': 5, 'system.pluck.max': 5 })
    const up = { value: a.system.pluck.value, max: a.system.pluck.max }
    await a.update({ 'system.pluck.value': 1 })
    return { up, down: { value: a.system.pluck.value, max: a.system.pluck.max } }
  }, ids[0])
  const heldCell = await until(page, (id) => document.querySelector(`.pc-dashboard .pc-party tr[data-actor-id="${id}"] td[data-col="pluck"]`)?.textContent.trim() === '1/4' || null, ids[0], { timeout: 10000 })
  p.check(heldGM.up.value === 4 && heldGM.up.max === 4 && heldGM.down.value === 1 && heldGM.down.max === 4 && heldCell,
    "locked, the GM's write of 5 is held at her ceiling of 4, and a lower one lands; the column shows 1/4", { heldGM, heldCell })
  // The Pluck Points setting off takes the toggle and the column off the Party page; on again, they are back.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care', false))
  const pluckGone = await until(page, () => !document.querySelector('#pc-party-pluck') && !document.querySelector('.pc-dashboard .pc-party [data-col="pluck"]') &&
    ![...document.querySelectorAll('.pc-dashboard .pc-party thead th')].some(th => th.querySelector('i.fa-clover')) && Boolean(document.querySelector('.pc-dashboard')), null, { timeout: 10000 })
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'self-care', true))
  await win.locator('#pc-party-pluck').waitFor({ state: 'visible', timeout: scaled(10000) })
  const pluckBack = await until(page, () => Boolean(document.querySelector('.pc-dashboard .pc-party [data-col="pluck"]')) || null, null, { timeout: 10000 })
  p.check(pluckGone && pluckBack, 'with the Pluck Points setting off the Party page has neither the toggle nor the Pluck column, and on again they are back', { pluckGone, pluckBack })

  // The marching order, and a note.
  const moved = await page.evaluate(async ({ app, ids }) => {
    const { currentDashboard } = await import(app)
    await currentDashboard().party.move(ids[0], ids[1])
    return game.settings.get('pumpkin-coach', 'party-marching-order').slice(0, 2)
  }, { app, ids })
  const redrawn = await until(page, (ids) => document.querySelector('#pumpkin-coach-dashboard .pc-party tbody tr[data-actor-id]')?.dataset.actorId === ids[1], ids, { timeout: 10000 })
  p.check(moved.join() === [ids[1], ids[0]].join() && redrawn, 'a row moved down changes the marching order, and the table follows', moved)
  await win.locator(`#pc-party-note-${ids[0]}`).fill('Owes the cook a spoon')
  await win.locator(`#pc-party-note-${ids[0]}`).press('Enter')
  const noted = await until(page, (id) => game.actors.get(id).getFlag('pumpkin-coach', 'gmNote') === 'Owes the cook a spoon', ids[0], { timeout: 10000 })
  p.check(noted, "the GM's note is kept on the actor")

  // Damage and Wounds turned off with the Damage page open: the window turns to Party and its rail
  // loses the page; turned on again, the page is back on the rail.
  await forceSetting(p, page, 'damage', true)
  const railPages = () => page.evaluate(() => [...document.querySelectorAll('.pc-dashboard .pc-tab-rail button[data-group="page"]')].map(b => b.dataset.tab))
  await until(page, () => document.querySelectorAll('.pc-dashboard .pc-tab-rail button[data-group="page"]').length === 4 || null, null, { timeout: 5000 })
  await page.evaluate(async (app) => (await import(app)).currentDashboard()?.changeTab('damage', 'page'), app)
  // A turn asked during a redraw is made only when the redraw ends: the page must be showing first.
  const damageOpen = await until(page, async (app) => (await import(app)).currentDashboard()?.tabGroups.page === 'damage' || null, app, { timeout: 5000 })
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', false))
  await page.waitForTimeout(scaled(500))
  await until(page, () => document.querySelectorAll('.pc-dashboard .pc-tab-rail button[data-group="page"]').length === 3 || null, null, { timeout: 3000 })
  const damageOff = { page: await page.evaluate(async (app) => (await import(app)).currentDashboard()?.tabGroups.page ?? null, app), rail: await railPages() }
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', true))
  await until(page, () => document.querySelectorAll('.pc-dashboard .pc-tab-rail button[data-group="page"]').length === 4 || null, null, { timeout: 5000 })
  const damageOn = await railPages()
  p.check(damageOpen && damageOff.page === 'party' && damageOff.rail.length === 3 && !damageOff.rail.includes('damage') && damageOn.length === 4,
    'Damage and Wounds turned off with its page open turns the dashboard to Party and takes the page off the rail; on, it is back', { damageOpen, damageOff, damageOn })

  // A turn asked during a redraw is queued by the dashboard (core queues it too from 14.370, earlier
  // builds made it at once): the window keeps its page and size until the turn lands, then takes the
  // page's size. One to the Damage page landing after the switch went off goes nowhere and leaves the
  // size alone.
  const sameSize = (a, b) => a.width === b.width && a.height === b.height
  const queuedOn = await page.evaluate(async (app) => {
    const dashboard = (await import(app)).currentDashboard()
    const now = () => ({ page: dashboard.tabGroups.page, width: dashboard.position.width, height: dashboard.position.height })
    const before = now()
    const drawn = dashboard.render({ parts: ['rail'] })
    dashboard.changeTab('damage', 'page')
    const waiting = now()
    await drawn
    // Landed once it is on the Damage page at that page's size (Foundry review #9: a fixed 100 ms).
    await globalThis.__pcUntil(() => dashboard.tabGroups.page === 'damage' && dashboard.position.width !== before.width, 3000)
    return { before, waiting, landed: now() }
  }, app)
  p.check(queuedOn.before.page === 'party' && queuedOn.waiting.page === 'party' && sameSize(queuedOn.waiting, queuedOn.before) &&
    queuedOn.landed.page === 'damage' && queuedOn.landed.width !== queuedOn.before.width,
  'a page turn asked during a redraw keeps the page and size until it lands, then takes the page and its size', queuedOn)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', false))
  await until(page, () => document.querySelectorAll('.pc-dashboard .pc-tab-rail button[data-group="page"]').length === 3 || null, null, { timeout: 3000 })
  const queuedOff = await page.evaluate(async (app) => {
    const dashboard = (await import(app)).currentDashboard()
    const now = () => ({ page: dashboard.tabGroups.page, width: dashboard.position.width, height: dashboard.position.height })
    const before = now()
    // What runs when a queued turn lands (the dashboard's queue, or core's with its _deferred option).
    let error = null
    try { dashboard.changeTab('damage', 'page', { _deferred: true }) } catch (err) { error = err.message }
    await globalThis.__pcSleep(100)
    return { before, after: now(), error }
  }, app)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'damage', true))
  await until(page, () => document.querySelectorAll('.pc-dashboard .pc-tab-rail button[data-group="page"]').length === 4 || null, null, { timeout: 5000 })
  p.check(queuedOff.before.page === 'party' && queuedOff.after.page === 'party' && !queuedOff.error && sameSize(queuedOff.after, queuedOff.before),
    'a queued turn to the Damage page landing after Damage and Wounds went off goes nowhere, with no error', queuedOff)

  // The title names the open page, and each page is grown to show whole as it is shown, the arrow saying
  // when it cannot (the user's asks, 2026-12-10; docs/design.md, The Game Master's dashboard). The CharGen
  // page, its sections each a header with its switch or select after it, fits the probe's screen; made too
  // short it fades and the arrow shows, and the arrow scrolls it; turned away and back it is whole again.
  // A size given with the resize handle is kept on a turn back. The Rollers tab, longer than the Tables
  // page, fades its own scroller and puts the arrow over it.
  const PAGE_NAMES = { party: 'Party', chargen: 'CharGen', tables: 'Tables', damage: 'Damage' }
  const dashNow = () => page.evaluate(async ({ app, names }) => {
    const d = (await import(app)).currentDashboard()
    const id = d?.tabGroups.page
    const tab = d?.element.querySelector(`:scope > .window-content > .pc-tab[data-tab="${id}"]`)
    const box = tab?.querySelector('.pc-party-scroll, .pc-tables-body') ?? tab
    const cue = d?.element.querySelector(':scope > .pc-more')
    const cueRect = cue && !cue.hidden ? cue.getBoundingClientRect() : null
    return {
      page: id ?? null,
      title: d?.window.title.textContent ?? null,
      want: id ? game.i18n.format('PUMPKINCOACH.Dashboard.TitleOf', { page: game.i18n.localize(`PUMPKINCOACH.Dashboard.Page.${names[id]}`) }) : null,
      height: d?.position.height ?? null,
      hidden: box ? Math.round(box.scrollHeight - box.clientHeight) : null,
      scrollTop: box?.scrollTop ?? null,
      faded: Boolean(box?.classList.contains('pc-more-below')),
      pageFaded: box !== tab && Boolean(tab?.classList.contains('pc-more-below')),
      arrow: Boolean(cueRect),
      arrowOverBox: Boolean(cueRect) && cueRect.bottom <= box.getBoundingClientRect().bottom + 1
    }
  }, { app, names: PAGE_NAMES })
  const turnTo = (id) => page.evaluate(async ({ app, id }) => (await import(app)).currentDashboard()?.changeTab(id, 'page'), { app, id })
  const settled = (want) => until(page, async ({ app, want }) => {
    const d = (await import(app)).currentDashboard()
    const id = d?.tabGroups.page
    const tab = d?.element.querySelector(`:scope > .window-content > .pc-tab[data-tab="${id}"]`)
    const cue = d?.element.querySelector(':scope > .pc-more')
    return (id === want.page && tab?.classList.contains('active') && (want.arrow === undefined || Boolean(cue && !cue.hidden) === want.arrow)) || null
  }, { app, want }, { timeout: 5000 }).catch(() => null)
  await turnTo('party')
  await settled({ page: 'party' })
  const partyTitle = await dashNow()
  // One-Shot Character Mode on for this look, so the CharGen page holds its line on the party (drawn only then) and
  // is taller than the window opens; put back once read.
  const oneShotWas = await forceSetting(p, page, 'one-shot', true)
  await until(page, () => document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page .pc-chargen-unique') || null, null, { timeout: 5000 }).catch(() => null)
  await turnTo('chargen')
  await settled({ page: 'chargen', arrow: false })
  const cgWhole = await dashNow()
  await page.evaluate((was) => game.settings.set('pumpkin-coach', 'one-shot', was), oneShotWas)
  const cgLook = await page.evaluate(() => {
    const el = document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page')
    const heads = [...(el?.querySelectorAll('.pc-chargen-section > .pc-chargen-head') ?? [])]
    return {
      heads: heads.length,
      titles: heads.filter(h => h.firstElementChild?.matches('h3.pc-chargen-title') && getComputedStyle(h.firstElementChild).fontFamily.includes('PC Display')).length,
      switches: heads.filter(h => h.querySelector(':scope > button.pc-switch[role="switch"][aria-checked][aria-labelledby]')).length,
      select: heads.filter(h => h.querySelector(':scope > select[name="startLevel"]')).length,
      godmother: heads.filter(h => h.querySelector(':scope > select[name="godmother"]')).length,
      named: [...(el?.querySelectorAll('.pc-switch') ?? [])].every(b => document.getElementById(b.getAttribute('aria-labelledby'))?.textContent.trim()),
      words: [...(el?.querySelectorAll('.pc-switch .pc-switch-word') ?? [])].map(w => w.textContent.trim()),
      noTopLine: !el?.querySelector(':scope > .pc-hint')
    }
  })
  p.check(partyTitle.title === partyTitle.want && cgWhole.title === cgWhole.want && cgWhole.title.endsWith(': CharGen'),
    "the dashboard's title names the open page, Party then CharGen", { party: partyTitle.title, chargen: cgWhole.title })
  p.check(cgLook.heads === 4 && cgLook.titles === 4 && cgLook.switches === 2 && cgLook.select === 1 && cgLook.godmother === 1 && cgLook.named && cgLook.words.length === 2 && cgLook.noTopLine,
    'the CharGen page has four sections, each a header in the heading face with its control after it: two named switches with their state beside them, the level select and the Fairy Godmother select; no line above them', cgLook)
  p.check(cgWhole.hidden <= 1 && !cgWhole.arrow && cgWhole.height > 560, 'turned to, the CharGen page is grown past its opening size to show whole, with no arrow', cgWhole)
  await page.evaluate(async (app) => (await import(app)).currentDashboard()?.setPosition({ height: 360 }), app)
  await settled({ page: 'chargen', arrow: true })
  const cgShort = await dashNow()
  await page.evaluate(() => document.querySelector('#pumpkin-coach-dashboard > .pc-more')?.click())
  const scrolled = await until(page, () => (document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page')?.scrollTop ?? 0) > 0 || null, null, { timeout: 5000 }).catch(() => null)
  p.check(cgShort.hidden > 24 && cgShort.faded && cgShort.arrow && Boolean(scrolled), 'made too short, the CharGen page fades at its foot and the arrow shows; clicked, it scrolls the page', { ...cgShort, scrolled: Boolean(scrolled) })
  await turnTo('tables')
  await settled({ page: 'tables' })
  await turnTo('chargen')
  await settled({ page: 'chargen', arrow: false })
  const cgAgain = await dashNow()
  p.check(cgAgain.hidden <= 1 && !cgAgain.arrow, 'turned away and back, the CharGen page is grown to show whole again', cgAgain)
  // The resize handle, dragged up: that size is the page's for the session, and a turn back keeps it.
  const handle = await page.locator('#pumpkin-coach-dashboard > .window-resize-handle').boundingBox()
  if (handle) {
    const x = handle.x + handle.width / 2
    const y = handle.y + handle.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 80, { steps: 4 })
    await page.mouse.move(x, y - 160, { steps: 4 })
    await page.mouse.up()
  }
  await settled({ page: 'chargen', arrow: true })
  const byHand = await dashNow()
  await turnTo('party')
  await settled({ page: 'party' })
  await turnTo('chargen')
  await settled({ page: 'chargen' })
  const handKept = await dashNow()
  p.check(Boolean(handle) && byHand.height < cgAgain.height - 100 && Math.abs(handKept.height - byHand.height) <= 1 && handKept.arrow,
    'a size given with the resize handle is kept when the page is turned to again, the arrow saying there is more', { handle: Boolean(handle), fitted: cgAgain.height, byHand: byHand.height, back: handKept.height, arrow: handKept.arrow })
  // The Rollers tab: the Tables page's scroller fades and wears the arrow over it, not the page.
  await turnTo('tables')
  await settled({ page: 'tables' })
  const tablesTitle = await dashNow()
  await page.evaluate(async (app) => (await import(app)).currentDashboard()?.changeTab('book', 'tables'), app)
  await settled({ page: 'tables', arrow: true })
  const rollerTab = await dashNow()
  await page.evaluate(async (app) => (await import(app)).currentDashboard()?.changeTab('yours', 'tables'), app)
  p.check(tablesTitle.title === tablesTitle.want && rollerTab.hidden > 24 && rollerTab.faded && !rollerTab.pageFaded && rollerTab.arrow && rollerTab.arrowOverBox,
    "on the Tables page the title says Tables; its Rollers tab, longer than the window, fades the tables' own scroller, not the page, with the arrow over it", { title: tablesTitle.title, ...rollerTab })
  await turnTo('party')
  await settled({ page: 'party' })

  // The Damage page's ticks follow the world's Princesses while it is open: one made is added, one
  // renamed is renamed, one deleted goes, and what the GM typed and ticked stays as it was.
  await page.evaluate(async (app) => (await import(app)).currentDashboard()?.changeTab('damage', 'page'), app)
  const typed = `${PROBE_TAG} kettle`
  await win.locator('#pc-damage-source').fill(typed)
  const firstTick = win.locator('.pc-damage-targets input[name=target]').first()
  await firstTick.check()
  const tickedId = await firstTick.getAttribute('value')
  const newcomer = await page.evaluate(async (name) => (await foundry.documents.Actor.create({ name, type: 'character' }))?.id ?? null, `${PROBE_TAG} ladle`)
  if (newcomer) p.cleanup(() => deleteWithCards(page, newcomer))
  await page.waitForTimeout(scaled(600))
  const targets = (id) => page.evaluate(({ id, ticked }) => {
    const root = document.querySelector('#pumpkin-coach-dashboard .pc-damage')
    const box = root?.querySelector(`.pc-damage-targets input[name=target][value="${id}"]`)
    return {
      box: Boolean(box),
      label: box?.closest('label')?.textContent.trim() ?? null,
      source: root?.querySelector('#pc-damage-source')?.value ?? null,
      ticked: root?.querySelector(`.pc-damage-targets input[name=target][value="${ticked}"]`)?.checked ?? false,
      noneHidden: root?.querySelector('.pc-damage-none')?.hidden ?? null
    }
  }, { id, ticked: tickedId })
  const added = await targets(newcomer)
  p.check(Boolean(newcomer) && added.box && added.source === typed && added.ticked && added.noneHidden === true,
    'a Princess made while the Damage page is open gets her tick, and what was typed and ticked there stays', { box: added.box, typed: added.source === typed, ticked: added.ticked, noneHidden: added.noneHidden })
  // The dashboard asked for again while open (its button, the API) is brought forward without
  // drawing the Damage page again, so what was typed and ticked there still stays (Foundry review #7).
  await page.evaluate(() => game.pumpkinCoach.openDashboard())
  await page.waitForTimeout(scaled(400))
  const reopened = await targets(newcomer)
  p.check(reopened.box && reopened.source === typed && reopened.ticked,
    'the dashboard asked for again while it is open keeps what was typed and ticked on its Damage page', { box: reopened.box, typed: reopened.source === typed, ticked: reopened.ticked })
  await page.evaluate(({ id, name }) => game.actors.get(id)?.update({ name }), { id: newcomer, name: `${PROBE_TAG} spoon` })
  const renamed = await until(page, ({ id, name }) => document.querySelector(`#pumpkin-coach-dashboard .pc-damage-targets input[name=target][value="${id}"]`)?.closest('label')?.textContent.trim() === name || null, { id: newcomer, name: `${PROBE_TAG} spoon` }, { timeout: 5000 })
  await page.evaluate((id) => game.actors.get(id)?.delete(), newcomer)
  const goneBox = await until(page, (id) => !document.querySelector(`#pumpkin-coach-dashboard .pc-damage-targets input[name=target][value="${id}"]`) || null, newcomer, { timeout: 5000 })
  p.check(Boolean(renamed) && Boolean(goneBox), 'renamed, her tick is renamed; deleted, her tick goes', { renamed: Boolean(renamed), gone: Boolean(goneBox) })

  // The Damage page's folds and tokens (docs/design.md, Damage and Wounds): a fold for each Actors
  // folder with someone listed, the Party's first and open, the rest closed. Another character is
  // listed as their tokens on the scene the GM views: a throwaway character in a throwaway folder,
  // placed twice, unlinked, on a throwaway scene the GM views, is two rows numbered in their fold; a
  // row hovered lights its token; one token selected and Tick selected tokens ticks it alone; rolled
  // with forced dice, that token's Heart Points drop by the hit less its Armor, the other token's and
  // the sidebar actor's do not, its card speaks as the token and no Wounded card comes; the GM's Undo
  // puts them back; a token removed leaves the list. All of it is deleted after, the GM's view put
  // back. With no canvas in the GM's tab, the tokens are left out, and said.
  const damageRoot = '#pumpkin-coach-dashboard .pc-damage .pc-damage-targets'
  const folds = await page.evaluate((root) => {
    const list = [...document.querySelectorAll(`${root} .pc-damage-groups > details.pc-damage-group`)]
    return {
      keys: list.map(d => d.dataset.group),
      open: list.map(d => d.open),
      firstRows: list[0]?.querySelectorAll('input[name=target]').length ?? 0,
      noSceneHidden: document.querySelector(`${root} .pc-damage-noscene`)?.hidden ?? null,
      viewed: Boolean(canvas?.scene)
    }
  }, damageRoot)
  p.check(folds.keys[0] === others.folder && folds.open[0] === true && folds.open.slice(1).every(o => !o) && new Set(folds.keys).size === folds.keys.length &&
    folds.firstRows >= ids.length && folds.noSceneHidden === folds.viewed,
  "the Damage page lists who takes a hit in a fold for each Actors folder, the Party's first and open, the rest closed; the line for no scene shows only while none is viewed", folds)
  const canvasOn = await page.evaluate(() => !game.settings.get('core', 'noCanvas') && Boolean(canvas?.initialized))
  if (!canvasOn) console.log("  note  the GM's tab draws no canvas: the Damage page's tokens are left out")
  else {
    const { sidebarTab, withDice } = await import('./lib.mjs')
    // A question left open by an earlier step (a Princess made as core's Create Actor makes her) would take the clicks.
    const strayAtDamage = await page.evaluate(() => {
      const open = [...foundry.applications.instances.values()].filter(a => a.element?.matches?.('.pc-dialog'))
      return Promise.all(open.map(a => a.close())).then(() => open.length)
    })
    if (strayAtDamage) console.log(`  note  ${strayAtDamage} question(s) left open by an earlier step closed before the Damage page's tokens`)
    const keptView = await page.evaluate(() => canvas.scene?.id ?? null)
    const made = await page.evaluate(async (tag) => {
      const folder = await foundry.documents.Folder.create({ name: `${tag} pantry`, type: 'Actor' })
      const npc = await foundry.documents.Actor.create({ name: `${tag} Saucepan Goblin`, type: 'npc', folder: folder.id, system: { hp: { value: 10, max: 10 }, armor: { value: 1 } } })
      const scene = await foundry.documents.Scene.create({ name: `${tag} scullery`, width: 1200, height: 900, tokenVision: false })
      const size = scene.grid.size
      const tokens = []
      // One at a time, so their order on the scene is the order made.
      for (const x of [3, 6]) {
        const data = (await npc.getTokenDocument({ x: size * x, y: size * 3, actorLink: false })).toObject()
        const [token] = await scene.createEmbeddedDocuments('Token', [data])
        tokens.push({ id: token.id, uuid: token.uuid, name: token.name })
      }
      return { folder: folder.id, npc: npc.id, scene: scene.id, tokens }
    }, PROBE_TAG)
    p.cleanup(() => page.evaluate(async ({ folder, npc, scene }) => {
      await game.scenes.get(scene)?.delete()
      await game.actors.get(npc)?.delete()
      await game.folders.get(folder)?.delete()
    }, made))
    const viewBack = () => page.evaluate(async ({ kept, scene }) => {
      if (canvas?.scene?.id !== scene) return
      const back = kept ? game.scenes.get(kept) : null
      if (back) await back.view()
      else await game.scenes.get(scene)?.unview()
    }, { kept: keptView, scene: made.scene })
    p.cleanup(viewBack)
    await page.evaluate((sid) => game.scenes.get(sid)?.view(), made.scene)
    const want = await page.evaluate((tokens) => tokens.map((t, i) => game.i18n.format('PUMPKINCOACH.Damage.Copy', { name: t.name, n: i + 1 })), made.tokens)
    const rows = await until(page, ({ root, made }) => {
      const fold = document.querySelector(`${root} details.pc-damage-group[data-group="${made.folder}"]`)
      const labels = made.tokens.map(t => fold?.querySelector(`label.pc-damage-target[data-token="${t.uuid}"]`) ?? null)
      if (labels.some(l => !l)) return null
      return {
        names: labels.map(l => l.textContent.trim()),
        values: labels.map(l => l.querySelector('input[name=target]')?.value ?? null),
        closed: !fold.open,
        sidebarRow: Boolean(document.querySelector(`${root} input[name=target][value="${made.npc}"]`)),
        noSceneHidden: document.querySelector(`${root} .pc-damage-noscene`)?.hidden ?? null
      }
    }, { root: damageRoot, made }, { timeout: 15000 })
    p.check(Boolean(rows) && rows.names.join('|') === want.join('|') && rows.values.join('|') === made.tokens.map(t => t.uuid).join('|') && rows.closed && !rows.sidebarRow && rows.noSceneHidden === true,
      "a character placed twice, unlinked, on the scene viewed is two rows in its folder's closed fold, numbered in their order on the scene, each its own token, the sidebar actor no row", { rows, want })
    const hover = await page.evaluate(({ root, t }) => {
      canvas.tokens.activate({ tool: 'select' })
      const label = document.querySelector(`${root} label.pc-damage-target[data-token="${t.uuid}"]`)
      const token = canvas.tokens.get(t.id)
      if (!label || !token) return { label: Boolean(label), token: Boolean(token) }
      label.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
      const lit = token.hover === true
      label.dispatchEvent(new PointerEvent('pointerout', { bubbles: true }))
      return { lit, after: token.hover === true }
    }, { root: damageRoot, t: made.tokens[0] })
    p.check(hover.lit === true && hover.after === false, "a token's row hovered lights its token on the map, as the combat tracker does, and leaving puts it back", hover)

    // Every tick taken off (the Princess ticked above among them), the first token selected, then the button.
    await page.evaluate(({ root, t }) => {
      for (const box of document.querySelectorAll(`${root} input[name=target]:checked`)) {
        box.checked = false
        box.dispatchEvent(new Event('change', { bubbles: true }))
      }
      canvas.tokens.activate({ tool: 'select' })
      canvas.tokens.get(t.id)?.control({ releaseOthers: true })
    }, { root: damageRoot, t: made.tokens[0] })
    await win.locator('.pc-damage-tick-selected').click()
    const picked = await until(page, ({ root, folder }) => {
      const ticked = [...document.querySelectorAll(`${root} input[name=target]:checked`)].map(b => b.value)
      const fold = document.querySelector(`${root} details.pc-damage-group[data-group="${folder}"]`)
      return ticked.length ? { ticked, open: fold?.open ?? null, marked: fold?.classList.contains('pc-ticked') ?? null } : null
    }, { root: damageRoot, folder: made.folder }, { timeout: 5000 })
    p.check(picked?.ticked.join() === made.tokens[0].uuid && picked.open && picked.marked, 'one token selected on the map, Tick selected tokens ticks its row alone and opens its fold, whose count shows the tick', picked)

    // Rolled with every die a 6: the hit is 6, less 1 for its Armor.
    await win.locator('#pc-damage-source').fill(`${PROBE_TAG} saucepan`)
    await win.locator('#pc-damage-formula').fill('1d6')
    const rollMark = await markMessages(page)
    await withDice(page, 0.001, async () => {
      await win.locator('#pc-damage-roll').click()
      await until(page, (mark) => game.messages.contents.some(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === 'damage-taken' && m.getFlag('pumpkin-coach', 'undo')) || null, rollMark, { timeout: 10000 })
    })
    const hit = await page.evaluate(({ mark, made }) => {
      const scene = game.scenes.get(made.scene)
      const fresh = name => game.messages.contents.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === name)
      const card = fresh('damage-taken')[0]
      return {
        hp: made.tokens.map(t => scene?.tokens.get(t.id)?.actor?.system.hp.value ?? null),
        sidebar: game.actors.get(made.npc)?.system.hp.value ?? null,
        cards: fresh('damage-taken').length,
        speaker: Boolean(card) && card.speaker.token === made.tokens[0].id && card.speaker.scene === made.scene,
        card: card?.id ?? null,
        record: Boolean(card?.getFlag('pumpkin-coach', 'undo')),
        wounded: fresh('wounded').length,
        damage: fresh('damage')[0]?.id ?? null
      }
    }, { mark: rollMark, made })
    if (hit.damage) p.cleanup(() => page.evaluate((mid) => game.messages.get(mid)?.delete(), hit.damage))
    if (hit.card) p.cleanup(() => page.evaluate((mid) => game.messages.get(mid)?.delete(), hit.card))
    p.check(hit.hp[0] === 5 && hit.hp[1] === 10 && hit.sidebar === 10 && hit.cards === 1 && hit.speaker && hit.record && hit.wounded === 0,
      "rolled, the ticked token's Heart Points drop by the hit less its Armor, the other token's and the sidebar actor's do not; its card speaks as the token and keeps an Undo, and no Wounded card comes", hit)

    // The GM's Undo on that card: the token's Heart Points back, the card gone.
    await sidebarTab(page, 'chat')
    const undoShown = Boolean(hit.card) && Boolean(await until(page, (mid) => Boolean(document.querySelector(`[data-message-id="${mid}"] button.pc-undo`)) || null, hit.card, { timeout: 10000 }))
    let undone = { undoShown }
    if (undoShown) {
      await page.evaluate((mid) => document.querySelector(`[data-message-id="${mid}"] button.pc-undo`)?.click(), hit.card)
      const yes = page.locator('.application.dialog button[data-action="yes"]').first()
      await yes.waitFor({ state: 'visible', timeout: scaled(10000) })
      await yes.click()
      // With `want`, null until its Heart Points are back and the card is gone.
      const read = ({ made, mid, want = false }) => {
        const r = {
          hp: game.scenes.get(made.scene)?.tokens.get(made.tokens[0].id)?.actor?.system.hp.value ?? null,
          sidebar: game.actors.get(made.npc)?.system.hp.value ?? null,
          gone: !game.messages.has(mid)
        }
        return !want || (r.hp === 10 && r.gone) ? r : null
      }
      undone = (await until(page, read, { made, mid: hit.card, want: true }, { timeout: 10000 })) ?? await page.evaluate(read, { made, mid: hit.card })
    }
    p.check(undone.hp === 10 && undone.gone && undone.sidebar === 10, "the GM's Undo on the token's card puts its Heart Points back and takes the card away", undone)

    // A token removed from the scene leaves the list; the copy left goes by its name alone.
    await page.evaluate(({ scene, id }) => game.scenes.get(scene)?.tokens.get(id)?.delete(), { scene: made.scene, id: made.tokens[1].id })
    const left = await until(page, ({ root, made }) => {
      const gone = !document.querySelector(`${root} label.pc-damage-target[data-token="${made.tokens[1].uuid}"]`)
      const kept = document.querySelector(`${root} label.pc-damage-target[data-token="${made.tokens[0].uuid}"]`)?.textContent.trim() ?? null
      return gone && kept === made.tokens[0].name ? { gone, kept } : null
    }, { root: damageRoot, made }, { timeout: 5000 })
    p.check(Boolean(left), 'a token removed from the scene leaves the list, and the copy left goes by its own name alone', left)
    await viewBack()

    // The In combat fold (the user's ask, 2026-12-07; Foundry review #8: damage-rules.mjs
    // damageTargetGroups, damage-targets.mjs): with a combat shown in the tracker, the list opens on a
    // fold of those in it, in the tracker's order, each the same row as in its folder's fold and ticked
    // with it, and a target ticked in both is hit once. A throwaway scene the GM views holds a probe
    // Princess's token and three unlinked tokens of a throwaway character, and a second scene one more
    // token of it; a combat on the first, shown in the GM's tracker, holds her and two of the three (one
    // hidden), and later the one on the other scene. The combat, the scenes with their tokens (the hits
    // land on the tokens' own actors), the character and its folder are deleted after, the tracker and
    // the GM's view put back.
    const fight = await page.evaluate(async ({ tag, princess }) => {
      const folder = await foundry.documents.Folder.create({ name: `${tag} cupboard`, type: 'Actor' })
      const npc = await foundry.documents.Actor.create({ name: `${tag} Gravy Boat`, type: 'npc', folder: folder.id, system: { hp: { value: 10, max: 10 }, armor: { value: 0 } } })
      const scene = await foundry.documents.Scene.create({ name: `${tag} larder`, width: 1200, height: 900, tokenVision: false })
      const elsewhere = await foundry.documents.Scene.create({ name: `${tag} cellar`, width: 1200, height: 900, tokenVision: false })
      // One at a time, so their order on the scene is the order made.
      const place = async (on, actor, x) => {
        const data = (await actor.getTokenDocument({ x: on.grid.size * x, y: on.grid.size * 3, ...(actor.type === 'npc' ? { actorLink: false } : {}) })).toObject()
        const [token] = await on.createEmbeddedDocuments('Token', [data])
        return { id: token.id, uuid: token.uuid }
      }
      const her = await place(scene, game.actors.get(princess), 2)
      const boats = []
      for (const x of [4, 6, 8]) boats.push(await place(scene, npc, x))
      const away = await place(elsewhere, npc, 4)
      return { folder: folder.id, npc: npc.id, princess, scene: scene.id, elsewhere: elsewhere.id, her, boats, away }
    }, { tag: PROBE_TAG, princess: ids[0] })
    p.cleanup(() => page.evaluate(async ({ folder, npc, scene, elsewhere }) => {
      for (const id of [scene, elsewhere]) await game.scenes.get(id)?.delete()
      await game.actors.get(npc)?.delete()
      await game.folders.get(folder)?.delete()
    }, fight))
    const fightViewBack = () => page.evaluate(async ({ kept, scene }) => {
      if (canvas?.scene?.id !== scene) return
      const back = kept ? game.scenes.get(kept) : null
      if (back) await back.view()
      else await game.scenes.get(scene)?.unview()
    }, { kept: keptView, scene: fight.scene })
    p.cleanup(fightViewBack)
    await page.evaluate((sid) => game.scenes.get(sid)?.view(), fight.scene)
    // Core's delete of the combat its tracker shows activates the one the tracker turns to next: the
    // tracker lets go of the probe's combat first, so the world's own encounters stay as they were.
    const keptCombat = await page.evaluate(() => ui.combat.viewed?.id ?? null)
    const dropCombat = (id) => page.evaluate(async (id) => {
      const combat = game.combats.get(id)
      if (!combat) return
      if (ui.combat.viewed === combat) ui.combat.viewed = null
      await combat.delete()
    }, id)
    const trackerBack = () => page.evaluate(async (kept) => {
      ui.combat.viewed = (kept && game.combats.get(kept)) || null
      await ui.combat.render()
    }, keptCombat)
    p.cleanup(trackerBack)
    // No window asking for her initiative over the dashboard (combat/initiative-prompt.mjs; dev:combat checks it).
    await forceSetting(p, page, 'initiative-prompt', false)
    const combatId = await page.evaluate(async (f) => {
      const combat = await CONFIG.Combat.documentClass.create({ scene: f.scene })
      const boat = (t, more = {}) => ({ actorId: f.npc, tokenId: t.id, sceneId: f.scene, ...more })
      await combat.createEmbeddedDocuments('Combatant', [
        { actorId: f.princess, tokenId: f.her.id, sceneId: f.scene },
        boat(f.boats[0]),
        boat(f.boats[2], { hidden: true })
      ])
      await ui.combat.render({ combat })
      return combat.id
    }, fight)
    p.cleanup(() => dropCombat(combatId))

    // With `want`, null until the In combat fold is first with its three rows.
    const combatFold = ({ root, f, combatId, want = false }) => {
      const folds = [...document.querySelectorAll(`${root} .pc-damage-groups > details.pc-damage-group`)]
      const fold = folds[0]?.dataset.group === 'combat' ? folds[0] : null
      const rows = [...(fold?.querySelectorAll('label.pc-damage-target') ?? [])]
      const valueOf = label => label.querySelector('input[name=target]')?.value
      const values = rows.map(valueOf)
      // The tracker's order, each combatant as its row's value (a Princess her actor, an unlinked token itself), on the scene viewed.
      const turns = (game.combat?.turns ?? []).map(c => {
        const t = c.token
        if (!t || t.parent?.id !== f.scene) return null
        return t.baseActor?.type === 'character' ? t.actorId : t.uuid
      }).filter(Boolean)
      const others = folds.slice(1).flatMap(d => [...d.querySelectorAll('label.pc-damage-target')])
      const twin = label => others.find(o => valueOf(o) === valueOf(label))
      const r = {
        viewed: game.combat?.id === combatId,
        first: Boolean(fold),
        combatFolds: folds.filter(d => d.dataset.group === 'combat').length,
        open: fold?.open ?? null,
        named: fold?.querySelector('.pc-damage-group-name')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Damage.InCombat'),
        order: values.length > 0 && values.join('|') === turns.join('|'),
        rows: values.length,
        combatants: game.combat?.combatants.size ?? 0,
        twins: rows.length > 0 && rows.every(l => twin(l)?.textContent.trim() === l.textContent.trim()),
        her: values.includes(f.princess),
        hidden: values.includes(f.boats[2].uuid),
        hiddenThere: game.combat?.combatants.find(c => c.tokenId === f.boats[2].id)?.hidden === true,
        away: Boolean(document.querySelector(`${root} input[name=target][value="${f.away.uuid}"]`))
      }
      return !want || (r.first && r.rows === 3) ? r : null
    }
    const foldArg = { root: damageRoot, f: fight, combatId }
    const fought = (await until(page, combatFold, { ...foldArg, want: true }, { timeout: 10000 })) ?? await page.evaluate(combatFold, foldArg)
    p.check(fought.viewed && fought.first && fought.combatFolds === 1 && fought.open === true && fought.named && fought.order && fought.her && fought.twins && fought.combatants === 3,
      "a combat shown in the tracker puts an In combat fold first on the Damage page, open, named so, its rows in the tracker's order, each the same row as in its folder's fold", fought)

    // A row ticked in the In combat fold ticks its twin in its folder's fold, both folds' counts saying
    // 1 ticked; the twin unticked unticks both. Every tick taken off first.
    const untickAll = () => page.evaluate((root) => {
      for (const box of document.querySelectorAll(`${root} input[name=target]:checked`)) {
        box.checked = false
        box.dispatchEvent(new Event('change', { bubbles: true }))
      }
    }, damageRoot)
    const boxIn = (fold, value, root = damageRoot) => page.locator(`${root} details.pc-damage-group[data-group="${fold}"] input[name=target][value="${value}"]`)
    // A row's box in the In combat fold and in its folder's, and each fold's count; with `want`, null until both boxes are so.
    const twinTicks = async ({ root, value, folder, i18n, want = null }) => {
      const { plural } = await import(i18n)
      const read = key => {
        const fold = document.querySelector(`${root} details.pc-damage-group[data-group="${key}"]`)
        const boxes = [...(fold?.querySelectorAll('input[name=target]') ?? [])]
        const rows = plural('PUMPKINCOACH.Damage.FoldSize', boxes.length)
        const count = fold?.querySelector('.pc-damage-group-count')?.textContent ?? null
        return {
          box: boxes.find(b => b.value === value)?.checked ?? null,
          ticked: boxes.filter(b => b.checked).length,
          saysOne: count === game.i18n.format('PUMPKINCOACH.Damage.FoldCount', { rows, ticked: plural('PUMPKINCOACH.Damage.FoldTicked', 1) }),
          saysNone: count === game.i18n.format('PUMPKINCOACH.Damage.FoldCountNone', { rows })
        }
      }
      const r = { combat: read('combat'), folder: read(folder) }
      return want === null || (r.combat.box === want && r.folder.box === want) ? r : null
    }
    const boat = fight.boats[0].uuid
    const twinArg = { root: damageRoot, value: boat, folder: fight.folder, i18n: systemScript('i18n.mjs') }
    await untickAll()
    await boxIn('combat', boat).check({ timeout: scaled(10000) })
    const tickedTwins = (await until(page, twinTicks, { ...twinArg, want: true }, { timeout: 5000 })) ?? await page.evaluate(twinTicks, twinArg)
    // The folder's fold is closed: opened, as the GM would, to reach the twin.
    await page.evaluate(({ root, folder }) => {
      const fold = document.querySelector(`${root} details.pc-damage-group[data-group="${folder}"]`)
      if (fold) fold.open = true
    }, { root: damageRoot, folder: fight.folder })
    await boxIn(fight.folder, boat).uncheck({ timeout: scaled(10000) })
    const untickedTwins = (await until(page, twinTicks, { ...twinArg, want: false }, { timeout: 5000 })) ?? await page.evaluate(twinTicks, twinArg)
    p.check(tickedTwins.combat.box === true && tickedTwins.folder.box === true && tickedTwins.combat.ticked === 1 && tickedTwins.folder.ticked === 1 &&
      tickedTwins.combat.saysOne && tickedTwins.folder.saysOne &&
      untickedTwins.combat.box === false && untickedTwins.folder.box === false && untickedTwins.combat.saysNone && untickedTwins.folder.saysNone,
    "a row ticked in the In combat fold ticks its twin in its folder's fold, both counts saying 1 ticked; the twin unticked unticks both", { ticked: tickedTwins, unticked: untickedTwins })

    // Applied once: ticked in both folds, a target is hit once by Roll on the Damage page (3, its
    // Heart Points 10 to 7) and by a damage card's Apply picker (2, put back to 10 first), whose list
    // is the same, the In combat fold first. The cards are deleted after.
    const hitOnce = ({ mark, f }) => {
      const fresh = name => game.messages.contents.filter(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'card')?.name === name)
      const card = fresh('damage').find(m => m.getFlag('pumpkin-coach', 'damageApplied'))
      if (!card) return null
      const taken = fresh('damage-taken')
      return {
        hp: game.scenes.get(f.scene)?.tokens.get(f.boats[0].id)?.actor?.system.hp.value ?? null,
        taken: taken.length,
        onIt: taken.filter(m => m.speaker.token === f.boats[0].id).length,
        applied: card.getFlag('pumpkin-coach', 'damageApplied')?.applied?.length ?? null,
        cards: [card.id, ...taken.map(m => m.id)]
      }
    }
    const dropCards = (ids) => page.evaluate((ids) => {
      const left = ids.filter(id => game.messages.has(id))
      return left.length ? foundry.documents.ChatMessage.deleteDocuments(left) : null
    }, ids)
    await boxIn('combat', boat).check({ timeout: scaled(10000) })
    const rollBoth = await page.evaluate(twinTicks, twinArg)
    await win.locator('#pc-damage-source').fill(`${PROBE_TAG} gravy`)
    await win.locator('#pc-damage-formula').fill('3')
    const rollOnce = await markMessages(page)
    await win.locator('#pc-damage-roll').click()
    const viaPage = await until(page, hitOnce, { mark: rollOnce, f: fight }, { timeout: 10000 })
    if (viaPage) p.cleanup(() => dropCards(viaPage.cards))
    p.check(rollBoth.combat.box === true && rollBoth.folder.box === true && viaPage?.hp === 7 && viaPage.taken === 1 && viaPage.onIt === 1 && viaPage.applied === 1,
      'ticked in both folds, Roll on the Damage page hits the target once: its Heart Points drop by the total once, with one card', { both: { combat: rollBoth.combat.box, folder: rollBoth.folder.box }, hit: viaPage && { ...viaPage, cards: viaPage.cards.length } })
    await page.evaluate(({ scene, id }) => game.scenes.get(scene)?.tokens.get(id)?.actor?.update({ 'system.hp.value': 10 }), { scene: fight.scene, id: fight.boats[0].id })

    const pickOnce = await markMessages(page)
    const pickCard = await page.evaluate(async ({ damage, tag }) => (await (await import(damage)).rollDashboardDamage({ source: `${tag} gravy ladle`, formula: '2', ids: [], physical: false }))?.id ?? null,
      { damage: systemScript('sheet/damage.mjs'), tag: PROBE_TAG })
    if (pickCard) p.cleanup(() => dropCards([pickCard]))
    await sidebarTab(page, 'chat')
    const applyShown = Boolean(pickCard) && Boolean(await until(page, (mid) => Boolean(document.querySelector(`[data-message-id="${mid}"] button.pc-damage-apply`)) || null, pickCard, { timeout: 10000 }))
    const picker = { applyShown }
    if (applyShown) {
      const dialog = '.application.pc-damage-dialog'
      await page.evaluate((mid) => document.querySelector(`[data-message-id="${mid}"] button.pc-damage-apply`)?.click(), pickCard)
      await page.locator(`${dialog} details.pc-damage-group`).first().waitFor({ state: 'visible', timeout: scaled(10000) })
      picker.list = await page.evaluate(({ dialog, root }) => {
        const folds = [...document.querySelectorAll(`${dialog} .pc-damage-groups > details.pc-damage-group`)]
        const values = d => [...(d?.querySelectorAll('input[name=target]') ?? [])].map(b => b.value).join('|')
        const onPage = document.querySelector(`${root} details.pc-damage-group[data-group="combat"]`)
        return {
          first: folds[0]?.dataset.group === 'combat',
          open: folds[0]?.open ?? null,
          named: folds[0]?.querySelector('.pc-damage-group-name')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Damage.InCombat'),
          same: Boolean(onPage) && values(folds[0]) === values(onPage)
        }
      }, { dialog, root: damageRoot })
      await boxIn('combat', boat, dialog).check({ timeout: scaled(10000) })
      const both = await page.evaluate(twinTicks, { ...twinArg, root: dialog })
      picker.both = { combat: both.combat.box, folder: both.folder.box }
      await page.locator(`${dialog} button[data-action="ok"]`).click({ timeout: scaled(10000) })
      const pickHit = await until(page, hitOnce, { mark: pickOnce, f: fight }, { timeout: 10000 })
      if (pickHit) p.cleanup(() => dropCards(pickHit.cards))
      picker.hit = pickHit && { ...pickHit, cards: pickHit.cards.length }
    }
    p.check(picker.list?.first && picker.list.open && picker.list.named && picker.list.same && picker.both?.combat === true && picker.both.folder === true &&
      picker.hit?.hp === 8 && picker.hit.taken === 1 && picker.hit.onIt === 1 && picker.hit.applied === 1,
    "a damage card's Apply picker lists the In combat fold first, and a target ticked in both its folds is hit once", picker)
    await page.evaluate(({ scene, id }) => game.scenes.get(scene)?.tokens.get(id)?.actor?.update({ 'system.hp.value': 10 }), { scene: fight.scene, id: fight.boats[0].id })

    // A hidden combatant is listed (the list is the GM's); one whose unlinked token is on another scene
    // is not, nor anywhere in the list, since that scene is not the one viewed. As it joins, core's
    // server takes the combat off its scene, and core's tracker then picks again which encounter to
    // show: it is pointed at the probe's combat again after that.
    const awayJoined = await page.evaluate(async ({ combatId, f }) => {
      const combat = game.combats.get(combatId)
      const [made] = await combat.createEmbeddedDocuments('Combatant', [{ actorId: f.npc, tokenId: f.away.id, sceneId: f.elsewhere }])
      await globalThis.__pcUntil(() => combat.scene === null, 2000)
      await ui.combat.render({ combat })
      return { made: Boolean(made), unlinked: combat.scene === null }
    }, { combatId, f: fight })
    // The list follows a combatant added after a debounce: given the time, an added row would be there.
    await page.waitForTimeout(scaled(600))
    const awayRead = await page.evaluate(combatFold, foldArg)
    p.check(fought.hidden && fought.hiddenThere && awayJoined.made && awayRead.viewed && awayRead.combatants === 4 && awayRead.rows === 3 && awayRead.hidden && !awayRead.away,
      'a hidden combatant is listed in the In combat fold; one whose unlinked token is on another scene is not, nor anywhere in the list', { before: fought, joined: awayJoined, after: awayRead })

    // Live: a combatant added gets its row in the fold (the list follows the combat's hooks, debounced);
    // taken off, its row leaves the fold but stays in its folder's, ticked; the combat deleted, the fold
    // goes, the folder's rows and their ticks staying. With `want`, null until the list is so.
    const liveRead = ({ root, value, folder, want = null }) => {
      const fold = key => document.querySelector(`${root} details.pc-damage-group[data-group="${key}"]`)
      const box = key => fold(key)?.querySelector(`input[name=target][value="${value}"]`) ?? null
      const r = {
        fold: Boolean(fold('combat')),
        inCombat: box('combat')?.checked ?? null,
        inFolder: box(folder)?.checked ?? null,
        folderRows: fold(folder)?.querySelectorAll('input[name=target]').length ?? 0
      }
      const so = { joined: r.inCombat !== null, left: r.fold && r.inCombat === null, ended: !r.fold }[want]
      return want === null || so ? r : null
    }
    const second = fight.boats[1].uuid
    const liveArg = { root: damageRoot, value: second, folder: fight.folder }
    await untickAll()
    const joinedId = await page.evaluate(async ({ combatId, f }) => (await game.combats.get(combatId)?.createEmbeddedDocuments('Combatant', [{ actorId: f.npc, tokenId: f.boats[1].id, sceneId: f.scene }]))?.[0]?.id ?? null,
      { combatId, f: fight })
    const joined = (await until(page, liveRead, { ...liveArg, want: 'joined' }, { timeout: 5000 })) ?? await page.evaluate(liveRead, liveArg)
    p.check(Boolean(joinedId) && joined.inCombat === false && joined.inFolder === false, "a combatant added to the combat gets its row in the In combat fold, beside its folder's", joined)
    if (joined.inCombat !== null) await boxIn('combat', second).check({ timeout: scaled(10000) })
    await page.evaluate(({ combatId, id }) => game.combats.get(combatId)?.combatants.get(id)?.delete(), { combatId, id: joinedId })
    const leftCombat = (await until(page, liveRead, { ...liveArg, want: 'left' }, { timeout: 5000 })) ?? await page.evaluate(liveRead, liveArg)
    p.check(leftCombat.fold && leftCombat.inCombat === null && leftCombat.inFolder === true, "that combatant taken off, its row leaves the In combat fold but stays in its folder's, keeping its tick", leftCombat)
    await dropCombat(combatId)
    const combatEnded = (await until(page, liveRead, { ...liveArg, want: 'ended' }, { timeout: 5000 })) ?? await page.evaluate(liveRead, liveArg)
    p.check(!combatEnded.fold && combatEnded.inFolder === true && combatEnded.folderRows === 3, "the combat deleted, the In combat fold goes, and the folder's rows stay with their ticks", combatEnded)
    await trackerBack()
    await untickAll()
    await fightViewBack()
  }

  // The Tables page.
  await win.locator('.pc-tab-rail button[data-tab="tables"]').click()
  const tables = await until(page, () => {
    const t = document.querySelector('#pumpkin-coach-dashboard .pc-tables')
    if (!t?.classList.contains('active')) return null
    const pairs = tab => t.querySelectorAll(`.pc-tables-body > .tab[data-tab="${tab}"] .pc-tables-pair`).length
    return {
      tabs: t.querySelectorAll('.pc-tables-tabs [data-tab]').length,
      creation: pairs('creation'),
      gifts: pairs('gifts'),
      book: pairs('book'),
      bookHeads: t.querySelectorAll('.pc-tables-body > .tab[data-tab="book"] .pc-tables-head').length,
      giftHeads: t.querySelectorAll('.pc-tables-body > .tab[data-tab="gifts"] .pc-tables-head').length,
      mode: t.querySelector('[name=messageMode]')?.value,
      width: document.getElementById('pumpkin-coach-dashboard').offsetWidth,
      // It opens on Your tables, which says at its top how a table gets there, naming core's sidebar and button.
      active: t.querySelector('.pc-tables-tabs [data-tab].active')?.dataset.tab ?? null,
      lead: (() => {
        const panel = t.querySelector('.pc-tables-body > .tab[data-tab="yours"]')
        const el = panel?.querySelector(':scope > .pc-tables-lead')
        const words = el?.textContent ?? ''
        return {
          first: Boolean(el) && panel.firstElementChild === el,
          shown: Boolean(el?.getClientRects().length),
          names: words.includes(game.i18n.localize('SIDEBAR.TabTables')) && words.includes(game.i18n.localize('SIDEBAR.ACTIONS.CREATE.RollTable')),
          others: t.querySelectorAll('.pc-tables-body > .tab:not([data-tab="yours"]) .pc-tables-lead').length
        }
      })()
    }
  }, null, { timeout: 10000 })
  p.check(tables?.tabs === 5 && tables.width < 900, 'the Tables page has its five tabs, at its own size', tables)
  p.check(tables?.active === 'yours' && tables.lead.first && tables.lead.shown && tables.lead.names && tables.lead.others === 0,
    "the Tables page opens on Your tables, which says at its top how a table gets there, in core's own words for its sidebar and button", tables && { active: tables.active, lead: tables.lead })
  p.check(tables?.book >= 45 && tables.bookHeads >= 10, "the book's other tables are on the Rollers tab, under each section's name", { book: tables?.book, heads: tables?.bookHeads })
  p.check(tables?.creation >= 10 && tables.gifts >= 30 && tables.giftHeads >= 12, "the books' tables are on Creation, and the Gifts' under each Gift's name", tables)

  const before = await page.evaluate(() => Date.now())
  p.cleanup(() => page.evaluate(async (since) => {
    const mine = game.messages.filter(m => m.timestamp >= since && (m.getFlag('pumpkin-coach', 'tableDraw') || m.content.includes('pc-shown-table'))).map(m => m.id)
    if (mine.length) await foundry.documents.ChatMessage.deleteDocuments(mine)
  }, before))
  // The page opens on Your tables: the Creation tab is picked first, so its first table can be clicked.
  await win.locator('.pc-tables-tabs [data-tab="creation"]').click()
  const first = win.locator('.pc-tables-body > .tab[data-tab="creation"] .pc-tables-pair').first()
  const tableId = await first.getAttribute('data-table')
  // The cards the roll and the eye post are found by id: the time above is the cleanup's alone.
  const cardsBefore = await markMessages(page)
  await first.locator('button[data-action="rollTable"]').click()
  const drawn = await until(page, (mark) => {
    const m = game.messages.contents.findLast(m => !mark.includes(m.id) && m.getFlag('pumpkin-coach', 'tableDraw'))
    return m ? { whispered: m.whisper.length > 0, core: Boolean(m.getFlag('core', 'RollTable')) } : null
  }, cardsBefore, { timeout: 10000 })
  p.check(drawn?.core && drawn.whispered === (tables?.mode !== 'public'), "a table's button posts core's draw card at the chosen visibility", { drawn, mode: tables?.mode })
  await first.locator('button[data-action="showTable"]').click()
  const shown = await until(page, ({ mark, tableId }) => {
    const card = game.messages.contents.findLast(m => !mark.includes(m.id) && m.content.includes('pc-shown-table'))
    const open = Boolean(document.getElementById(`pumpkin-coach-shown-${tableId}`))
    return card && open ? { public: card.whisper.length === 0, rows: (card.content.match(/pc-shown-row/g) ?? []).length } : null
  }, { mark: cardsBefore, tableId }, { timeout: 10000 })
  p.check(shown?.public && shown.rows > 0, 'the eye opens the table in a window and posts it publicly to the chat', shown)
  await page.evaluate((id) => foundry.applications.instances.get(`pumpkin-coach-shown-${id}`)?.close(), tableId)

  // A shown row names itself (Foundry review #8 and #9, tables.mjs rowText): a text row whose name is
  // kept apart from its words shows the name in bold at the head of its first paragraph, then the
  // words, in the reveal window and the chat card alike. On a table not built from the books (no
  // `rulebook.kind`), a row whose words open with its name shows them alone, the name once; a row
  // whose words say its name only later keeps the bold name at their head. A table the probe makes,
  // of three invented rows in that order, shown by its eye on Your tables; the table, its window and
  // its card go after.
  const drawerRows = [
    { name: 'Crumpet Rack', description: '<p>Warm by the hearth.</p>', words: 'Warm by the hearth.' },
    { name: 'Pickle Ladle', description: '<p>Pickle ladle, still dripping.</p>', words: 'Pickle ladle, still dripping.' },
    { name: 'Toast Rack', description: '<p>Crumbs fill the toast rack.</p>', words: 'Crumbs fill the toast rack.' }
  ]
  const drawer = await page.evaluate(async ({ tag, rows }) => (await foundry.documents.RollTable.create({
    name: `${tag} kitchen drawer`,
    formula: `1d${rows.length}`,
    results: rows.map((r, i) => ({ type: 'text', name: r.name, description: r.description, range: [i + 1, i + 1] }))
  })).id, { tag: PROBE_TAG, rows: drawerRows })
  p.cleanup(() => page.evaluate(async (id) => {
    await foundry.applications.instances.get(`pumpkin-coach-shown-${id}`)?.close()
    await game.tables.get(id)?.delete()
  }, drawer))
  // The Tables page is drawn again for the new table (debounced) before its tab is picked.
  const drawerPair = win.locator(`.pc-tables-body > .tab[data-tab="yours"] .pc-tables-pair[data-table="${drawer}"]`)
  await drawerPair.waitFor({ state: 'attached', timeout: scaled(10000) })
  await win.locator('.pc-tables-tabs [data-tab="yours"]').click()
  const drawerMark = await markMessages(page)
  await drawerPair.locator('button[data-action="showTable"]').click()
  const named = await until(page, ({ mark, id, rows }) => {
    const card = game.messages.contents.findLast(m => !mark.includes(m.id) && m.content.includes('pc-shown-table'))
    const shownIn = document.getElementById(`pumpkin-coach-shown-${id}`)
    if (!card || !shownIn?.querySelector('.pc-shown-row')) return null
    const box = document.createElement('div')
    box.innerHTML = card.content
    const words = el => el?.textContent.replace(/\s+/g, ' ').trim() ?? ''
    const times = (text, name) => text.toLowerCase().split(name.toLowerCase()).length - 1
    // A row's text read back: its name in bold at the head of its first paragraph, then its words.
    const boldHead = (el, r) => {
      const strong = el?.querySelector('strong')
      const para = el?.querySelector('p')
      return {
        bold: strong?.textContent.trim() === r.name,
        head: Boolean(strong) && strong.parentElement === para && para.firstChild === strong,
        then: words(el) === `${r.name} ${r.words}`
      }
    }
    const read = root => {
      const [apart, opens, later] = [...root.querySelectorAll('.pc-shown-row .pc-shown-text')]
      return {
        rows: root.querySelectorAll('.pc-shown-row').length,
        apart: boldHead(apart, rows[0]),
        opens: {
          plain: Boolean(opens) && !opens.querySelector('strong'),
          once: times(words(opens), rows[1].name) === 1 && words(opens) === rows[1].words
        },
        later: { ...boldHead(later, rows[2]), twice: times(words(later), rows[2].name) === 2 }
      }
    }
    return { card: card.id, window: read(shownIn), chat: read(box) }
  }, { mark: drawerMark, id: drawer, rows: drawerRows }, { timeout: 10000 })
  if (named?.card) p.cleanup(() => page.evaluate((mid) => game.messages.get(mid)?.delete(), named.card))
  const seen = part => named && { window: { rows: named.window.rows, ...named.window[part] }, chat: { rows: named.chat.rows, ...named.chat[part] } }
  const both = test => [named?.window, named?.chat].every(r => r?.rows === drawerRows.length && test(r))
  p.check(both(r => r.apart.bold && r.apart.head && r.apart.then),
    'a shown row whose name is kept apart from its words shows the name in bold at the head of its words, in the reveal window and the chat card', seen('apart'))
  p.check(both(r => r.opens.plain && r.opens.once),
    "on a table of the GM's own, a shown row whose words open with its name shows the words alone, the name once, in the reveal window and the chat card", seen('opens'))
  p.check(both(r => r.later.bold && r.later.head && r.later.then && r.later.twice),
    "on a table of the GM's own, a shown row whose words say its name only later still shows the name in bold at their head, in the reveal window and the chat card", seen('later'))
  await page.evaluate((id) => foundry.applications.instances.get(`pumpkin-coach-shown-${id}`)?.close(), drawer)

  // The book: a Rollers table's page of the Rulebook compendium, at the table's own page.
  const pages = await ensureRulebook(page)
  p.cleanup(() => closeRulebook(page))
  const rows = await page.evaluate(() => {
    const t = document.querySelector('#pumpkin-coach-dashboard .pc-tables')
    const count = tab => t.querySelectorAll(`.pc-tables-body > .tab[data-tab="${tab}"] [data-action="showPage"]`).length
    return { book: count('book'), market: count('market'), yours: count('yours') }
  })
  p.check(pages > 0 && rows.book === tables?.book && rows.market === 0 && rows.yours === 0, "every Rollers table has the book's button, and no table of the GM's own", { pages, rows })
  const rollers = win.locator('.pc-tables-body > .tab[data-tab="book"] .pc-tables-pair').first()
  const want = await page.evaluate(async ({ id, rd }) => {
    const f = game.tables.get(id).getFlag('pumpkin-coach', 'rulebook')
    const { sourceOffset } = await import(rd)
    return f.page + sourceOffset(f.source)
  }, { id: await rollers.getAttribute('data-table'), rd: systemScript('rulebook/reader.mjs') })
  await win.locator('.pc-tab-rail button[data-tab="tables"]').click()
  await win.locator('.pc-tables-tabs [data-tab="book"]').click()
  await rollers.locator('button[data-action="showPage"]').click()
  const at = await rulebookOpenAt(page, want)
  p.check(at === want, "the book's button opens the table's Rulebook page with the PDF at the table's own page", { want, at })
  await closeRulebook(page)

  // A Rulebook entry in multiple-page mode draws every page's view at once, each on the whole book:
  // none loads its PDF by itself, each keeping core's Load button; in single-page mode the page shown
  // still loads at once (Foundry review #8, rulebook-sheet.mjs _onRender). An entry of the Rulebook
  // pack with two pages or more, its sheet drawn in each mode as core's show gives it
  // (Journal._showEntry: a whole entry in multiple-page mode, a page in single), then put back to the
  // mode it had and closed.
  const viewModes = await page.evaluate(async ({ wj, rs }) => {
    const { rulebookPack } = await import(wj)
    const { RulebookPageSheet } = await import(rs)
    const pack = rulebookPack()
    const entry = (pack ? await pack.getDocuments() : []).find(e => e.pages.filter(pg => pg.type === 'pdf' && pg.src).length >= 2)
    if (!entry) return { entry: false }
    const sheet = entry.sheet
    const { MULTIPLE, SINGLE } = sheet.constructor.VIEW_MODES
    const was = sheet.mode
    // A page not loaded shows core's Load button; a loaded one, the viewer's frame in its place.
    const pdf = 'iframe[src*="pdfjs/web/viewer.html"]'
    const read = () => {
      const views = [...(sheet.element?.querySelectorAll('article.journal-entry-page[data-page-id]') ?? [])]
      return {
        pages: views.length,
        buttons: views.filter(a => a.querySelector('.load-pdf button[data-action="loadPDF"]')).length,
        loaded: views.filter(a => a.querySelector(pdf)).length
      }
    }
    const out = { entry: true, size: entry.pages.size }
    try {
      await sheet.render({ force: true, mode: MULTIPLE })
      await globalThis.__pcUntil(() => { const r = read(); return r.pages === entry.pages.size && r.buttons + r.loaded === r.pages }, 10000)
      // A load a page's own render started would have replaced its button by now.
      await globalThis.__pcSleep(1000)
      out.multiple = { ...read(), isMultiple: sheet.isMultiple, ours: entry.pages.filter(pg => sheet.getPageSheet(pg.id) instanceof RulebookPageSheet).length }
      const one = entry.pages.find(pg => pg.type === 'pdf' && pg.src)
      await sheet.render({ mode: SINGLE, pageId: one.id })
      const loaded = await globalThis.__pcUntil(() => sheet.element?.querySelector(`article.journal-entry-page[data-page-id="${one.id}"] ${pdf}`), 10000)
      out.single = { loaded: Boolean(loaded), isSingle: !sheet.isMultiple }
    } finally {
      if (sheet.rendered && sheet.mode !== was) await sheet.render({ mode: was })
      out.putBack = sheet.mode === was
      await sheet.close({ animate: false })
    }
    return out
  }, { wj: systemScript('rulebook/world-journal.mjs'), rs: systemScript('rulebook/rulebook-sheet.mjs') })
  await closeRulebook(page)
  p.check(viewModes.entry && viewModes.multiple?.isMultiple && viewModes.multiple.pages === viewModes.size && viewModes.multiple.ours === viewModes.size &&
    viewModes.multiple.loaded === 0 && viewModes.multiple.buttons === viewModes.size,
  "a Rulebook entry shown in multiple-page mode starts no PDF load in its pages, each keeping core's Load button", viewModes)
  p.check(viewModes.single?.loaded && viewModes.single.isSingle && viewModes.putBack,
    "in single-page mode a Rulebook page shown still loads its PDF at once, and the entry's view mode is put back", viewModes)

  // A Party redraw draws the Party part alone: it builds none of the Tables page's context (its
  // panels from the world's tables, the rolls' visibility choices, the Rulebook fold) and reads
  // nothing of the Rulebook pack (docs/design.md, The Game Master's dashboard). Seen by wrapping, in
  // this page and only for the two redraws, the pack's reads, the tables' list and the visibility
  // choices' keys; the Tables redraw after it shows that each wrapper sees its read.
  const wj = systemScript('rulebook/world-journal.mjs')
  const redraw = await page.evaluate(async ({ app, wj }) => {
    const dashboard = (await import(app)).currentDashboard()
    const pack = (await import(wj)).rulebookPack()
    if (!dashboard || !pack) return { dashboard: Boolean(dashboard), pack: Boolean(pack) }
    const reads = { pack: 0, tables: 0, modes: 0 }
    const kept = []
    const wrap = (obj, key, desc) => {
      const prior = Object.getOwnPropertyDescriptor(obj, key)
      kept.push([obj, key, prior])
      Object.defineProperty(obj, key, { enumerable: prior?.enumerable ?? false, ...desc, configurable: true })
    }
    for (const m of ['getDocuments', 'getIndex']) {
      const fn = pack[m]
      wrap(pack, m, { writable: true, value: function (...args) { reads.pack++; return fn.apply(this, args) } })
    }
    let proto = Object.getPrototypeOf(game.tables)
    while (proto && !Object.getOwnPropertyDescriptor(proto, 'contents')) proto = Object.getPrototypeOf(proto)
    const contents = proto ? Object.getOwnPropertyDescriptor(proto, 'contents').get : null
    if (contents) wrap(game.tables, 'contents', { get () { reads.tables++; return contents.call(this) } })
    const modes = CONFIG.ChatMessage.modes
    wrap(CONFIG.ChatMessage, 'modes', { writable: true, value: new Proxy(modes, { ownKeys (t) { reads.modes++; return Reflect.ownKeys(t) } }) })
    const part = (cls) => dashboard.element.querySelector(`:scope > .window-content > .${cls}`)
    try {
      const before = { party: part('pc-party'), tables: part('pc-tables') }
      await dashboard.render({ parts: ['party'] })
      const party = { ...reads, redrawn: Boolean(part('pc-party')) && part('pc-party') !== before.party, tablesKept: part('pc-tables') === before.tables }
      for (const k of Object.keys(reads)) reads[k] = 0
      await dashboard.render({ parts: ['tables'] })
      return { party, tables: { ...reads, redrawn: Boolean(part('pc-tables')) && part('pc-tables') !== before.tables } }
    } finally {
      for (const [obj, key, desc] of kept.reverse()) {
        if (desc) Object.defineProperty(obj, key, desc)
        else delete obj[key]
      }
    }
  }, { app, wj })
  p.check(redraw.party?.redrawn && redraw.party.tablesKept && redraw.party.pack === 0 && redraw.party.tables === 0 && redraw.party.modes === 0 &&
    redraw.tables?.redrawn && redraw.tables.pack > 0 && redraw.tables.tables > 0 && redraw.tables.modes > 0,
  'a Party redraw draws its part alone, reading neither the Rulebook pack, the tables nor the visibility choices, which a Tables redraw reads', redraw)

  // The Rulebook fold (just drawn again above): every page of the Rulebook pack, in its book's
  // block, its eye open (pressed) while players read it, slashed while they do not.
  const foldList = await page.evaluate(async (wj) => {
    const pages = await (await import(wj)).worldRulebook()
    const byUuid = new Map(pages.map(pg => [pg.uuid, pg]))
    const root = document.querySelector('#pumpkin-coach-dashboard .pc-tables details.pc-rulebook-shown')
    const blocks = [...(root?.querySelectorAll('.pc-rulebook-book') ?? [])].map(block => {
      const listed = [...block.querySelectorAll('.pc-rulebook-page[data-uuid]')].map(b => ({
        uuid: b.dataset.uuid, pg: byUuid.get(b.dataset.uuid), pressed: b.getAttribute('aria-pressed'), eye: b.querySelector('i')?.classList.contains('fa-eye')
      }))
      const entries = new Set(listed.map(l => l.pg?.entry))
      return {
        uuids: listed.map(l => l.uuid),
        oneBook: entries.size === 1 && !entries.has(undefined) && block.querySelector('.pc-rulebook-name')?.textContent.trim() === listed[0].pg.bookName.trim(),
        pressed: listed.filter(l => l.pg && l.pressed === String(l.pg.shown) && l.eye === l.pg.shown).length
      }
    })
    const uuids = blocks.flatMap(b => b.uuids)
    return {
      fold: Boolean(root),
      pages: pages.length,
      books: new Set(pages.map(pg => pg.entry)).size,
      blocks: blocks.length,
      listed: uuids.length,
      distinct: new Set(uuids).size,
      oneBook: blocks.every(b => b.oneBook),
      pressed: blocks.reduce((n, b) => n + b.pressed, 0)
    }
  }, wj)
  p.check(foldList.fold && foldList.pages > 0 && foldList.listed === foldList.pages && foldList.distinct === foldList.pages &&
    foldList.blocks === foldList.books && foldList.oneBook && foldList.pressed === foldList.pages,
  "the Tables page's Rulebook fold lists every page of the Rulebook pack under its book, its eye open while players read it", foldList)

  // Its eye (world-journal.mjs setPageShown) shows a page to the players or hides it by the page's
  // own default ownership, OBSERVER or NONE, for every player at once and nobody by name, the pack
  // locked again after; showing or hiding the core book's adventure does the same to its whole
  // book. It opens nothing and posts nothing, and the fold is drawn again open. Clicked twice, so
  // the page is as it was found; each page's default as found is written back when the probe ends,
  // should a click fail. Whether a player reads a page is core's own test, for a stand-in Player
  // made in the page and never saved.
  const eyeOn = await page.evaluate(async (wj) => {
    const pages = await (await import(wj)).worldRulebook()
    const adventure = pg => pg.book === 'core' && String(pg.section ?? '').startsWith('adventure:')
    const target = pages.find(adventure) ?? pages.find(pg => !pg.shown) ?? pages[0]
    const tied = target && adventure(target) ? pages.find(pg => pg.entry === target.entry && pg.section === 'book') ?? null : null
    const kept = []
    for (const pg of [target, tied].filter(Boolean)) kept.push({ uuid: pg.uuid, level: (await foundry.utils.fromUuid(pg.uuid))?._source.ownership?.default ?? null })
    return { target: target?.uuid ?? null, tied: tied?.uuid ?? null, kept }
  }, wj)
  p.cleanup(() => page.evaluate(async ({ wj, kept }) => {
    const pack = (await import(wj)).rulebookPack()
    const back = []
    for (const k of kept) {
      const doc = await foundry.utils.fromUuid(k.uuid)
      if (doc && k.level !== null && doc._source.ownership?.default !== k.level) back.push([doc, k.level])
    }
    if (!pack || !back.length) return
    const was = pack.locked
    if (was) await pack.configure({ locked: false })
    try {
      for (const [doc, level] of back) await doc.update({ 'ownership.default': level })
    } finally {
      if (was) await pack.configure({ locked: true })
    }
  }, { wj, kept: eyeOn.kept }))
  // The target's state; with `want`, null until its eye is pressed so (the fold drawn again).
  const eyeRead = async ({ wj, target, tied, mark, player: name, want = null }) => {
    const pack = (await import(wj)).rulebookPack()
    const player = new foundry.documents.User({ name, role: CONST.USER_ROLES.PLAYER })
    const levelName = n => Object.keys(CONST.DOCUMENT_OWNERSHIP_LEVELS).find(k => CONST.DOCUMENT_OWNERSHIP_LEVELS[k] === n) ?? null
    const of = async (uuid) => {
      const doc = uuid ? await foundry.utils.fromUuid(uuid) : null
      if (!doc) return null
      const { default: level, ...users } = doc._source.ownership ?? {}
      return { level: levelName(level), users: Object.keys(users).length, reads: doc.testUserPermission(player, 'OBSERVER') }
    }
    const button = document.querySelector(`#pumpkin-coach-dashboard .pc-rulebook-page[data-uuid="${target}"]`)
    const out = {
      target: await of(target),
      tied: await of(tied),
      pressed: button?.getAttribute('aria-pressed') ?? null,
      eye: button?.querySelector('i')?.classList.contains('fa-eye') ?? null,
      open: Boolean(button?.closest('details')?.open),
      locked: pack?.locked ?? null,
      opened: [...foundry.applications.instances.values()].filter(a => a.rendered && a.document?.pack === pack?.collection).length,
      posted: game.messages.filter(m => !mark.includes(m.id)).length
    }
    return want === null || out.pressed === want ? out : null
  }
  let eye = { target: Boolean(eyeOn.target), fold: foldList.fold }
  if (eyeOn.target && foldList.fold) {
    const eyeArg = { wj, target: eyeOn.target, tied: eyeOn.tied, mark: await markMessages(page), player: `${PROBE_TAG} scullion` }
    const before = await page.evaluate(eyeRead, eyeArg)
    eye = { tied: Boolean(eyeOn.tied), before }
    if (before.pressed !== null) {
      // A question left open by an earlier step (the how-to-make one of a Princess made as core's
      // Create Actor makes her) would take the clicks: closed first, answering nothing.
      const strayAtEye = await page.evaluate(() => {
        const open = [...foundry.applications.instances.values()].filter(a => a.element?.matches?.('.pc-dialog'))
        return Promise.all(open.map(a => a.close())).then(() => open.length)
      })
      if (strayAtEye) console.log(`  note  ${strayAtEye} question(s) left open by an earlier step closed before the eye`)
      await until(page, () => !document.querySelector('.application.pc-dialog'), null, { timeout: 5000 })
      if (!(await win.locator('details.pc-rulebook-shown').evaluate(d => d.open))) await win.locator('details.pc-rulebook-shown > summary').click()
      const eyeButton = win.locator(`.pc-rulebook-page[data-uuid="${eyeOn.target}"]`)
      await eyeButton.click()
      eye.flipped = (await until(page, eyeRead, { ...eyeArg, want: String(before.pressed !== 'true') }, { timeout: 10000 })) ?? await page.evaluate(eyeRead, eyeArg)
      await eyeButton.click()
      eye.back = (await until(page, eyeRead, { ...eyeArg, want: before.pressed }, { timeout: 10000 })) ?? await page.evaluate(eyeRead, eyeArg)
    }
  }
  // As the eye shows it: pressed and open-eyed exactly while a player reads the page, by its own
  // default alone, the tied page the same, the pack's lock as it was.
  const eyeShows = (r, shown) => r?.pressed === String(shown) && r.eye === shown && r.target?.reads === shown &&
    r.target.level === (shown ? 'OBSERVER' : 'NONE') && r.target.users === eye.before?.target?.users &&
    (!eye.tied || r.tied?.level === r.target.level) && r.open && r.locked === eye.before?.locked
  const shownFirst = eye.before?.pressed !== 'true'
  p.check(Boolean(eye.before) && eyeShows(eye.flipped, shownFirst) && eyeShows(eye.back, !shownFirst) && eye.back.opened === 0 && eye.back.posted === 0,
    "the fold's eye shows a page to every player by its own default ownership, or hides it, the core adventure's whole book with it, opening and posting nothing", eye)

  // A page hidden from the players is still read by whoever the Game Master shows it to with force:
  // core's Journal._showEntry grants this client a temporary Observer, by a flag on the page from
  // 14.370 and by an Observer written into the page's ownership in memory before (Foundry review #7:
  // the Rulebook's own page class read only the latter). Granted here as this build's core does, and
  // put back; the reader is this client, as the grant is only ever its own.
  const forced = await page.evaluate(async ({ wj, name }) => {
    const pages = await (await import(wj)).worldRulebook()
    const hidden = pages.find(pg => !pg.shown)
    const doc = hidden ? await foundry.utils.fromUuid(hidden.uuid) : null
    if (!doc) return { hidden: false }
    const { OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS
    const stand = new foundry.documents.User({ name, role: CONST.USER_ROLES.PLAYER })
    const own = doc.ownership
    const kept = { ...own }
    const flag = '_temporaryObserver' in doc
    let before = null
    let shown = null
    try {
      // This client read as a player is: no entry of its own on the page.
      delete own[game.user.id]
      before = doc.getUserLevel(game.user)
      if (flag) doc._temporaryObserver = true
      else own[game.user.id] = OBSERVER
      shown = doc.getUserLevel(game.user)
    } finally {
      if (flag) doc._temporaryObserver = false
      for (const k of Object.keys(own)) if (!(k in kept)) delete own[k]
      Object.assign(own, kept)
    }
    return { hidden: true, flag, playersRead: doc.testUserPermission(stand, 'OBSERVER'), before, shown, observer: OBSERVER }
  }, { wj, name: `${PROBE_TAG} pot boy` })
  p.check(forced.hidden && forced.playersRead === false && forced.before < forced.observer && forced.shown >= forced.observer,
    'a Rulebook page hidden from the players is read by the one the Game Master shows it to with force, on this build', forced)

  // The dashboard switch turned off: an open dashboard closes, and its button goes; on, it is back.
  await forceSetting(p, page, 'dashboard', true)
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'party' }))
  await win.waitFor({ state: 'visible', timeout: scaled(15000) })
  // The Tables tab picked above (Rollers), kept while the window stayed open; opened anew, it is Your tables again (below).
  const tablesTabBefore = await page.evaluate(async (app) => (await import(app)).currentDashboard()?.tabGroups.tables ?? null, app)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'dashboard', false))
  await page.waitForTimeout(scaled(1500))
  const switchedOff = await page.evaluate(async (app) => ({ closed: (await import(app)).currentDashboard() === null, button: Boolean(document.getElementById('pumpkin-coach-dashboard-button')) }), app)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'dashboard', true))
  const buttonBack = await until(page, () => Boolean(document.getElementById('pumpkin-coach-dashboard-button')) || null, null, { timeout: 5000 })
  p.check(switchedOff.closed && !switchedOff.button && Boolean(buttonBack), 'the dashboard switch turned off closes an open dashboard and takes its button away; on, the button is back', { ...switchedOff, back: Boolean(buttonBack) })

  // Popped out: the title bar's button is core's detach, which moves the dashboard into a browser
  // window of its own (window.open; Playwright sees it as a popup of this page, its viewport the size
  // window.open asked for). The Party page's Give back spent dice asks there: its question is opened
  // in the dashboard's own window (host-window.mjs dialogBesideOf, the window's id as the dialog's
  // render option), and it gives back her spent Level, Bonus and Gift dice.
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'party' }))
  await win.waitFor({ state: 'visible', timeout: scaled(15000) })
  const tablesTabAfter = await page.evaluate(async (app) => (await import(app)).currentDashboard()?.tabGroups.tables ?? null, app)
  p.check(tablesTabBefore === 'book' && tablesTabAfter === 'yours', 'a Tables tab picked is kept while the dashboard stays open, and a dashboard opened anew is on Your tables again', { before: tablesTabBefore, after: tablesTabAfter })
  await page.evaluate((ids) => Promise.all(ids.map(id => game.actors.get(id).update({
    'system.extraDice.heart': true,
    'system.heartDice.heart1': true,
    'system.heartDice.bonusHeart': true,
    'system.giftDice.gift1': true
  }))), ids)
  // The Party part redraws for the change, debounced: the rows are ticked once it has.
  await page.waitForTimeout(scaled(600))
  for (const id of ids) await win.locator(`#pc-party-pick-${id}`).check()
  const popupOpened = page.waitForEvent('popup', { timeout: scaled(15000) }).catch(() => null)
  await win.locator('.window-header button[data-action="detach"]').click()
  const popup = await popupOpened
  if (popup) watchPage(popup, p.errors, p.warnings)
  const poppedOut = await until(page, async (app) => {
    const d = (await import(app)).currentDashboard()
    if (!d?.window.windowId || d.element.ownerDocument === document) return null
    return {
      own: d.window.windowId === d.id,
      hidden: d.element.querySelector('.window-header button[data-action="detach"]')?.hidden === true,
      inGame: Boolean(document.getElementById('pumpkin-coach-dashboard')),
      theme: d.element.dataset.theme ?? null
    }
  }, app, { timeout: 15000 })
  p.check(Boolean(popup) && poppedOut?.own && poppedOut.hidden && !poppedOut.inGame,
    "the dashboard's title bar button pops it out into a browser window of its own, where the button hides", { popup: Boolean(popup), ...poppedOut })
  // The confirmations open now, wherever they are, null when there is none: how many, whether each
  // names the dashboard's window as its own, and whether each is drawn in that browser window.
  const asking = async (app) => {
    const d = (await import(app)).currentDashboard()
    const open = [...foundry.applications.instances.values()].filter(a => a.rendered && a.element?.classList.contains('pc-dialog'))
    if (!open.length) return null
    return {
      n: open.length,
      beside: open.every(a => Boolean(d?.window.windowId) && a.window.windowId === d.window.windowId),
      there: open.every(a => a.element.ownerDocument === d?.element.ownerDocument && a.element.ownerDocument !== document),
      green: open.every(a => a.element.classList.contains('pc-theme-dragon'))
    }
  }
  let givenBack = { popup: Boolean(popup), poppedOut: Boolean(poppedOut) }
  if (popup && poppedOut) {
    // A question still open from an earlier step (a how-to-make one) is counted, then closed, so that
    // only Give back's own is read.
    const stray = await page.evaluate(() => {
      const open = [...foundry.applications.instances.values()].filter(a => a.rendered && a.element?.classList.contains('pc-dialog'))
      const howTo = open.filter(a => a.element.querySelector('button[data-action="roll"]')).length
      return Promise.all(open.map(a => a.close())).then(() => ({ n: open.length, howTo }))
    })
    if (stray.n) console.log(`  note  ${stray.n} question(s) (${stray.howTo} how-to-make) left open closed before Give back`)
    await until(page, () => ![...foundry.applications.instances.values()].some(a => a.rendered && a.element?.classList.contains('pc-dialog')), null, { timeout: 5000 })
    await popup.locator('#pumpkin-coach-dashboard #pc-party-bulk-restoreDice').click()
    const asked = await until(page, asking, app, { timeout: 10000 })
    // Answered where it was drawn, the game window included, so a question misplaced still goes.
    if (asked) await (asked.there ? popup : page).locator('.application.pc-dialog button[data-action="yes"]').last().click({ timeout: scaled(10000) })
    const back = await until(page, (ids) => ids.every(id => {
      const s = game.actors.get(id).system
      return !s.heartDice.heart1 && !s.heartDice.bonusHeart && !s.giftDice.gift1
    }), ids, { timeout: 10000 })
    givenBack = { stray, asked, back: Boolean(back), after: (await page.evaluate(asking, app))?.n ?? 0 }
  }
  const givenOk = givenBack.asked?.n === 1 && givenBack.asked.beside && givenBack.asked.there && givenBack.back && givenBack.after === 0
  p.check(givenOk, "popped out, Give back spent dice asks once, in the dashboard's own window, and gives back the spent Level, Bonus and Gift dice", givenBack)
  if (popup && !givenOk) await p.shot(popup, 'popped-out')
  p.check(poppedOut?.theme === 'dragon' && Boolean(givenBack.asked?.green), 'popped out, the dashboard still wears its theme, Green, and so does its question there', { theme: poppedOut?.theme ?? null, asked: givenBack.asked ?? null })
  // Popped out, a page turn titles that browser window as well as the title bar (core titled it as it left).
  if (popup && poppedOut) {
    const poppedTitle = await page.evaluate(async (app) => {
      const d = (await import(app)).currentDashboard()
      d?.changeTab('chargen', 'page')
      const want = game.i18n.format('PUMPKINCOACH.Dashboard.TitleOf', { page: game.i18n.localize('PUMPKINCOACH.Dashboard.Page.CharGen') })
      return { bar: d?.window.title.textContent ?? null, doc: d?.element.ownerDocument.title ?? null, want }
    }, app)
    p.check(poppedTitle.bar === poppedTitle.want && poppedTitle.doc === poppedTitle.want, 'popped out, a page turn titles both its title bar and its browser window', poppedTitle)
  }
  // Closed where it is: its browser window goes with it.
  await page.evaluate(async (app) => (await import(app)).currentDashboard()?.close({ animate: false }), app)
} catch (err) {
  await p.threw(err)
}
await p.finish()
