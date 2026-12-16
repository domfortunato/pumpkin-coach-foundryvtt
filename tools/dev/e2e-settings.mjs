#!/usr/bin/env node
/* global Event, Hooks, document, foundry, game, getComputedStyle */
// dev:settings: the system's settings in Configure Settings, Air Bladder's dev:settings ported. The
// world's settings sit behind six submenus (scripts/settings-menus.mjs, settings.mjs SETTING_GROUPS):
// every world setting with a name is in exactly one group, but the four set on the dashboard (players'
// creation, One-Shot Character Mode and the starting level on the CharGen page, Players may shop on the
// Party page), which are in none; no system row is
// loose on core's list but each user's own three (client scope); the buttons stand in their order with
// the import beside the Rulebooks and the guide last, each naming what it opens, and core's search finds
// a setting behind its button (and, as a control, not without the hidden index). Each window draws its
// rows in the declared order, a hint under each that has one, a rule under every row but the last, the
// books' file pickers and the portrait folder's folder picker, and the Virtues formula's two choices.
// Each window is opened as core's button opens it (`new type()`, the launcher), and is one window: a
// second click brings it forward with the rows changed in it kept. Save through the real form writes,
// closes and shows again; values switched on are written first; Reset Defaults puts the form back and
// writes nothing; a sub-option greys while its master is unticked. With the dashboard switched off, its
// four settings are rows of their windows, greyed while their master is off (Foundry review #12). Every
// setting the probe changes is put back. Every wait before a read is an until on what it reads (Foundry review #10).
// And the system's section in Foundry's Settings tab, for the Game Master and a player (welcome/settings-tab.mjs).
import { forceSetting, probe, probeUser, sidebarTab, systemScript, until } from './lib.mjs'

const p = probe('dev:settings', { watchdogMs: 300000 })
try {
  const page = await p.gmPage()
  const settingsUrl = systemScript('settings.mjs')
  const menusUrl = systemScript('settings-menus.mjs')

  /* ---- The registry against SETTING_GROUPS ---- */
  await forceSetting(p, page, 'dashboard', true)
  const r = await page.evaluate(async ({ url, menusUrl }) => {
    const { DASHBOARD_SETTINGS, SETTING_GROUPS } = await import(url)
    const { groupKeys } = await import(menusUrl)
    const NS = 'pumpkin-coach'
    const mine = [...game.settings.settings.values()].filter(s => s.namespace === NS)
    const grouped = SETTING_GROUPS.flatMap(groupKeys)
    const placed = [...grouped, ...DASHBOARD_SETTINGS]
    const perPerson = ['sheet-tooltips', 'sheet-popout', 'sheet-rail']
    return {
      groups: SETTING_GROUPS.map(g => ({ id: g.id, keys: groupKeys(g) })),
      grouped,
      duplicates: grouped.filter((k, i) => grouped.indexOf(k) !== i),
      phantoms: grouped.filter(k => !game.settings.settings.has(`${NS}.${k}`)),
      // A setting the Game Master configures: the world's, with a name. The records have none.
      ungrouped: mine.filter(s => s.scope === 'world' && s.name && !placed.includes(s.key)).map(s => s.key),
      // The CharGen page's (dashboard/chargen-page.mjs): registered, named, world-scoped, kept out of every group.
      dashboard: DASHBOARD_SETTINGS.map(k => ({ key: k, grouped: grouped.includes(k), named: Boolean(game.settings.settings.get(`${NS}.${k}`)?.name), scope: game.settings.settings.get(`${NS}.${k}`)?.scope ?? null, config: game.settings.settings.get(`${NS}.${k}`)?.config ?? null })),
      unnamedGrouped: grouped.filter(k => !game.settings.settings.get(`${NS}.${k}`)?.name),
      flatVisible: mine.filter(s => s.config && !perPerson.includes(s.key)).map(s => s.key),
      perPerson: perPerson.map(k => ({ key: k, scope: game.settings.settings.get(`${NS}.${k}`)?.scope, config: game.settings.settings.get(`${NS}.${k}`)?.config })),
      menus: [...game.settings.menus.keys()].filter(k => k.startsWith(`${NS}.`)).map(k => k.slice(NS.length + 1)),
      restricted: SETTING_GROUPS.every(g => game.settings.menus.get(`${NS}.${g.id}`)?.restricted === true)
    }
  }, { url: settingsUrl, menusUrl })
  p.check(r.groups.length === 6 && r.groups[0].id === 'character-creation', 'six groups, Character Creation first', r.groups.map(g => g.id))
  p.check(!r.phantoms.length, `all ${r.grouped.length} grouped keys are registered settings`, r.phantoms)
  p.check(!r.duplicates.length, 'no key sits in two groups', r.duplicates)
  p.check(!r.ungrouped.length, 'every world setting with a name is in a group or on the dashboard (the records, which have none, in no group)', r.ungrouped)
  p.check(r.dashboard.length === 5 && r.dashboard.every(d => !d.grouped && d.named && d.scope === 'world' && d.config === false),
    "players' creation, One-Shot Character Mode, the starting level, the Fairy Godmother and Players may shop are world settings in no submenu, set on the dashboard", r.dashboard)
  p.check(!r.unnamedGrouped.length, 'every grouped setting has a name for its row', r.unnamedGrouped)
  p.check(!r.flatVisible.length, "no world setting is a loose row on core's list", r.flatVisible)
  p.check(r.perPerson.every(x => x.scope === 'client' && x.config === true), "each user's own three stay on core's list, client-scoped", r.perPerson)
  const menuOrder = ['character-creation', 'rulebooks', 'import', 'rules-play', 'homebrew', 'items-sharing', 'gm-tools', 'guide']
  p.check(JSON.stringify(r.menus) === JSON.stringify(menuOrder), 'the menus stand in order: the import beside the Rulebooks, Homebrew after Rules and Play, the guide last', r.menus)
  p.check(r.restricted, 'every submenu is restricted to those who may change the world\'s settings')

  /* ---- The settings window: a button per group, searchable by what is behind it ---- */
  const ui = await page.evaluate(async (url) => {
    const { SETTING_GROUPS } = await import(url)
    const NS = 'pumpkin-coach'
    const settled = async (test) => Boolean(await globalThis.__pcUntil(test, 6000, 150))
    const out = {}
    const app = new foundry.applications.settings.SettingsConfig()
    await app.render({ force: true })
    // Its buttons, each group's carrying the hidden index the render hook adds.
    await settled(() => SETTING_GROUPS.every(g => app.element?.querySelector(`button[data-key="${NS}.${g.id}"]`)?.closest('.form-group')?.querySelector('[data-searchable]')))
    try {
      const root = app.element
      const buttons = [...root.querySelectorAll(`button[data-action="openSubmenu"][data-key^="${NS}."]`)]
      out.buttonKeys = buttons.map(b => b.dataset.key.slice(NS.length + 1))
      const groupButtons = buttons.filter(b => SETTING_GROUPS.some(g => `${NS}.${g.id}` === b.dataset.key))
      out.buttonText = groupButtons.map(b => b.textContent.trim())
      out.expectedText = SETTING_GROUPS.map(g => game.i18n.localize(g.button))
      out.looseRows = [...root.querySelectorAll(`[name^="${NS}."]`)].map(i => i.name.slice(NS.length + 1))
      out.indexed = groupButtons.map(b => Boolean(b.closest('.form-group')?.querySelector('[data-searchable]')))
      const search = root.querySelector('input[type=search]')
      out.hasSearch = Boolean(search)
      if (!search) return out
      const ids = SETTING_GROUPS.map(g => g.id)
      const rowOf = id => root.querySelector(`button[data-key="${NS}.${id}"]`)?.closest('.form-group')
      const hidden = () => Object.fromEntries(ids.map(id => [id, Boolean(rowOf(id)?.hidden)]))
      const q = text => {
        search.value = text
        search.dispatchEvent(new Event('input', { bubbles: true }))
      }
      q('zzqx-no-such-setting')
      await settled(() => ids.every(id => rowOf(id)?.hidden))
      out.noMatch = hidden()
      // A setting's own label, read from its registration: only the button holding it stays.
      out.label = game.i18n.localize(game.settings.settings.get(`${NS}.virtue-dice`).name)
      q(out.label)
      await settled(() => rowOf('character-creation') && !rowOf('character-creation').hidden && rowOf('rules-play')?.hidden)
      out.oneGroup = hidden()
      q('')
      await settled(() => ids.every(id => !rowOf(id)?.hidden))
      out.cleared = hidden()
      // The control: without the hidden index the same query hides every button.
      root.querySelectorAll('[data-searchable]').forEach(el => el.remove())
      q(out.label)
      await settled(() => ids.every(id => rowOf(id)?.hidden))
      out.control = hidden()
      q('')
      await settled(() => ids.every(id => !rowOf(id)?.hidden))
      return out
    } finally {
      await app.close()
    }
  }, settingsUrl)
  p.check(JSON.stringify(ui.buttonKeys) === JSON.stringify(menuOrder) && ui.hasSearch, "core's settings window shows the eight buttons in order, and its search box", ui.buttonKeys)
  p.check(JSON.stringify(ui.looseRows) === JSON.stringify(['sheet-tooltips', 'sheet-popout', 'sheet-rail']), "the only system rows beside them are each user's own three", ui.looseRows)
  p.check(JSON.stringify(ui.buttonText) === JSON.stringify(ui.expectedText) && ui.expectedText.every(t => t && !t.startsWith('PUMPKINCOACH.')), 'each button names what it opens', ui.buttonText)
  p.check(ui.indexed?.length === 6 && ui.indexed.every(Boolean), "each submenu's row carries a hidden index of its settings", ui.indexed)
  p.check(ui.noMatch && Object.values(ui.noMatch).every(Boolean), 'a search that matches nothing hides every button', ui.noMatch)
  p.check(ui.oneGroup?.['character-creation'] === false && Object.entries(ui.oneGroup ?? {}).every(([id, h]) => id === 'character-creation' || h), `a setting's label finds only its button ("${ui.label}" → Character Creation)`, ui.oneGroup)
  p.check(ui.cleared && Object.values(ui.cleared).every(h => !h), 'clearing the search brings the buttons back', ui.cleared)
  p.check(ui.control && Object.values(ui.control).every(Boolean), 'control: without the index the same search hides every button', ui.control)

  /* ---- Every window: its rows, hints, rules, pickers and buttons ---- */
  const apps = await page.evaluate(async ({ url, menusUrl }) => {
    const { SETTING_GROUPS } = await import(url)
    const { groupKeys } = await import(menusUrl)
    const NS = 'pumpkin-coach'
    // Opened as core's button opens it (`new type()` rendered: the launcher), then the group's one
    // window once it is drawn with its rows.
    const openMenu = async (id) => {
      const Launcher = game.settings.menus.get(`${NS}.${id}`).type
      await new Launcher().render(true)
      return globalThis.__pcUntil(() => {
        const app = foundry.applications.instances.get(`pc-settings-${id}`)
        return app?.rendered && app.element.querySelector('.pc-settings-rows') ? app : null
      }, 6000)
    }
    const out = []
    for (const g of SETTING_GROUPS) {
      const menu = game.settings.menus.get(`${NS}.${g.id}`)
      const rec = { id: g.id, keys: groupKeys(g), registered: Boolean(menu) }
      if (!menu) {
        out.push(rec)
        continue
      }
      const app = await openMenu(g.id)
      rec.opened = Boolean(app)
      if (!app) {
        out.push(rec)
        continue
      }
      const root = app.element
      rec.title = app.title
      rec.expectedTitle = game.i18n.localize(g.title)
      rec.rendered = [...root.querySelectorAll(`.pc-settings-rows [name^="${NS}."]`)].map(i => i.name.slice(NS.length + 1))
      rec.hints = rec.keys.map(k => {
        const hint = root.querySelector(`[name="${NS}.${k}"]`)?.closest('.form-group')?.querySelector('.hint')
        return { key: k, shown: Boolean(hint) && getComputedStyle(hint).display !== 'none' && Boolean(hint.textContent.trim()), expected: Boolean(game.settings.settings.get(`${NS}.${k}`)?.hint) }
      })
      rec.rules = [...root.querySelectorAll('.pc-settings-rows > .form-group')].map(fg => parseFloat(getComputedStyle(fg).borderBottomWidth) > 0)
      rec.hasSave = Boolean(root.querySelector('button[type="submit"]'))
      rec.resetLabel = root.querySelector('button[data-action="resetDefaults"]')?.textContent.trim() ?? ''
      rec.pickers = [...root.querySelectorAll('file-picker')].map(fp => ({ name: fp.getAttribute('name')?.slice(NS.length + 1), type: fp.getAttribute('type'), value: fp.value, stored: game.settings.get(NS, fp.getAttribute('name')?.slice(NS.length + 1)) }))
      const select = root.querySelector(`select[name="${NS}.virtue-dice"]`)
      if (select) rec.virtueDice = { options: [...select.options].map(o => [o.value, o.textContent.trim()]), value: select.value, stored: game.settings.get(NS, 'virtue-dice') }
      const pluck = root.querySelector(`input[name="${NS}.self-care"]`)
      if (pluck) rec.pluck = { shown: pluck.checked, stored: game.settings.get(NS, 'self-care'), initial: game.settings.settings.get(`${NS}.self-care`)?.default }
      await app.close()
      out.push(rec)
    }
    return { groups: out, coreReset: game.i18n.localize('SETTINGS.Reset') }
  }, { url: settingsUrl, menusUrl })
  for (const g of apps.groups) {
    if (!p.check(g.registered, `the "${g.id}" submenu is registered`)) continue
    if (!p.check(g.opened, `the "${g.id}" button opens its window`)) continue
    p.check(g.title === g.expectedTitle, `"${g.title}": the window is titled for its group`, g.title)
    p.check(JSON.stringify(g.rendered) === JSON.stringify(g.keys), `"${g.title}" draws exactly its ${g.keys.length} settings, in order`, g.rendered)
    const wrong = g.hints.filter(h => h.shown !== h.expected)
    p.check(!wrong.length, `"${g.title}": a hint under each row that has one`, wrong)
    p.check(g.rules.length === g.keys.length && g.rules.slice(0, -1).every(Boolean) && g.rules.at(-1) === false, `"${g.title}": a rule under every row but the last`, g.rules)
    p.check(g.hasSave && g.resetLabel === apps.coreReset, `"${g.title}": Save, and Reset Defaults in core's words`, { save: g.hasSave, reset: g.resetLabel })
  }
  const books = apps.groups.find(g => g.id === 'rulebooks')
  const bookPickers = books?.pickers ?? []
  p.check(bookPickers.length === 3 && bookPickers.every(fp => /-pdf$/.test(fp.name ?? '') && fp.value === fp.stored), "the Rulebooks window has a file picker for each book's PDF, showing its stored path", bookPickers.map(({ name, type }) => ({ name, type })))
  const creation = apps.groups.find(g => g.id === 'character-creation')
  const folder = creation?.pickers?.find(fp => fp.name === 'portrait-folder')
  p.check(folder?.type === 'folder' && folder.value === folder.stored, 'the Character Creation window has a folder picker for the portrait folder, showing its stored folder', folder)
  // Homebrew (the user's ask, 2026-12-15): the table's own rules, Pluck Points alone, off at first.
  const homebrew = apps.groups.find(g => g.id === 'homebrew')
  const rules = apps.groups.find(g => g.id === 'rules-play')
  p.check(JSON.stringify(homebrew?.keys) === JSON.stringify(['self-care']) && !rules?.keys?.includes('self-care'), 'Homebrew holds Pluck Points alone, and Rules and Play no longer does', { homebrew: homebrew?.keys, rules: rules?.keys })
  p.check(homebrew?.pluck?.initial === false && homebrew.pluck.shown === homebrew.pluck.stored, "Homebrew's Pluck Points is off at first, and its box shows what is stored", homebrew?.pluck)
  const vd = creation?.virtueDice
  p.check(JSON.stringify(vd?.options) === JSON.stringify([['book', "4d4 (the book's)"], ['plus3', '3d4+3']]) && vd.value === vd.stored, "the Virtues formula offers the book's 4d4 and 3d4+3, showing the stored one", vd)

  /* ---- Saving through the real form ---- */
  await forceSetting(p, page, 'virtue-reroll', false)
  await forceSetting(p, page, 'virtue-dice', 'book')
  await forceSetting(p, page, 'chargen', true)
  const save = await page.evaluate(async () => {
    const NS = 'pumpkin-coach'
    const id = 'pc-settings-character-creation'
    const menu = game.settings.menus.get(`${NS}.character-creation`)
    // Opened as core's button opens it (the launcher), then the window once it is drawn with its rows.
    const open = async () => {
      const Launcher = menu.type
      await new Launcher().render(true)
      return globalThis.__pcUntil(() => {
        const app = foundry.applications.instances.get(id)
        return app?.rendered && app.element.querySelector('.pc-settings-rows') ? app : null
      }, 6000)
    }
    const out = {}
    const writes = []
    const hook = Hooks.on('updateSetting', doc => { if (doc.key.startsWith(`${NS}.`)) writes.push(`${doc.key.slice(NS.length + 1)}=${doc.value}`) })
    try {
      const app = await open()
      const reroll = app.element.querySelector(`[name="${NS}.virtue-reroll"]`)
      const create = app.element.querySelector(`[name="${NS}.chargen"]`)
      const dice = app.element.querySelector(`[name="${NS}.virtue-dice"]`)
      out.shown = { reroll: reroll.checked, create: create.checked, dice: dice.value }
      // One switched off ahead of one switched on in the form's order, and the formula changed.
      create.checked = false
      create.dispatchEvent(new Event('change', { bubbles: true }))
      reroll.checked = true
      reroll.dispatchEvent(new Event('change', { bubbles: true }))
      dice.value = 'plus3'
      dice.dispatchEvent(new Event('change', { bubbles: true }))
      // A second click on its button while it is open: the same window, its changed rows kept, and
      // still one window of that id on the page (Foundry review #10: a second window had replaced it).
      const second = await open()
      const form = name => second?.element.querySelector(`[name="${NS}.${name}"]`)
      out.secondClick = {
        same: second === app,
        one: document.querySelectorAll(`#${id}`).length === 1,
        kept: form('chargen')?.checked === false && form('virtue-reroll')?.checked === true && form('virtue-dice')?.value === 'plus3'
      }
      app.element.requestSubmit()
      // Save writes the three, then closes the window: wait for both.
      await globalThis.__pcUntil(() => !app.rendered && game.settings.get(NS, 'virtue-reroll') === true && game.settings.get(NS, 'chargen') === false && game.settings.get(NS, 'virtue-dice') === 'plus3', 8000)
      out.closed = !app.rendered
      out.after = { reroll: game.settings.get(NS, 'virtue-reroll'), create: game.settings.get(NS, 'chargen'), dice: game.settings.get(NS, 'virtue-dice') }
      out.writes = [...writes]
      const again = await open()
      out.reopened = {
        reroll: again.element.querySelector(`[name="${NS}.virtue-reroll"]`).checked,
        create: again.element.querySelector(`[name="${NS}.chargen"]`).checked,
        dice: again.element.querySelector(`[name="${NS}.virtue-dice"]`).value
      }
      await again.close()
    } finally {
      Hooks.off('updateSetting', hook)
    }
    return out
  })
  p.check(save.shown?.reroll === false && save.shown?.create === true && save.shown?.dice === 'book', 'the Character Creation window shows the stored values', save.shown)
  p.check(save.secondClick?.same && save.secondClick?.one && save.secondClick?.kept, 'a second click on its button brings the same window forward, the rows changed in it kept', save.secondClick)
  p.check(save.closed && save.after?.reroll === true && save.after?.create === false && save.after?.dice === 'plus3', 'Save through the real form writes the settings and closes the window', save.after)
  const firstOn = save.writes?.indexOf('virtue-reroll=true')
  const firstOff = save.writes?.indexOf('chargen=false')
  p.check(firstOn >= 0 && firstOff >= 0 && firstOn < firstOff, 'the value switched on is written before the one switched off', save.writes)
  p.check(save.reopened?.reroll === true && save.reopened?.create === false && save.reopened?.dice === 'plus3', 'the window opened again shows what was saved', save.reopened)

  /* ---- Reset Defaults, and the marketplace's sub-option greyed while its master is off ---- */
  const reset = await page.evaluate(async () => {
    const NS = 'pumpkin-coach'
    // Opened as core's button opens it (the launcher), then the window once it is drawn with its rows.
    const openMenu = async (id) => {
      const Launcher = game.settings.menus.get(`${NS}.${id}`).type
      await new Launcher().render(true)
      return globalThis.__pcUntil(() => {
        const app = foundry.applications.instances.get(`pc-settings-${id}`)
        return app?.rendered && app.element.querySelector('.pc-settings-rows') ? app : null
      }, 6000)
    }
    const out = {}
    const stored = { reroll: game.settings.get(NS, 'virtue-reroll'), dice: game.settings.get(NS, 'virtue-dice'), chargen: game.settings.get(NS, 'chargen') }
    const defaults = { reroll: game.settings.settings.get(`${NS}.virtue-reroll`).default, dice: game.settings.settings.get(`${NS}.virtue-dice`).default, create: game.settings.settings.get(`${NS}.chargen`).default }
    const app = await openMenu('character-creation')
    try {
      const el = name => app.element.querySelector(`[name="${NS}.${name}"]`)
      // Players' creation was this window's sub-option until it moved to the CharGen page: no row of it here.
      out.noPlayers = !el('player-chargen') && !el('start-level') && !el('one-shot') && !el('one-godmother')
      app.element.querySelector('button[data-action="resetDefaults"]').click()
      const formNow = () => ({ reroll: el('virtue-reroll').checked, dice: el('virtue-dice').value, create: el('chargen').checked })
      await globalThis.__pcUntil(() => JSON.stringify(formNow()) === JSON.stringify(defaults), 3000)
      out.afterReset = formNow()
      out.defaults = defaults
    } finally {
      await app?.close()
    }
    // A check that nothing is written: a moment for a write that should not come.
    await globalThis.__pcSleep(300)
    out.untouched = game.settings.get(NS, 'virtue-reroll') === stored.reroll && game.settings.get(NS, 'virtue-dice') === stored.dice && game.settings.get(NS, 'chargen') === stored.chargen
    // Players may shop is on the dashboard's Party page only (the user's ask, 2026-12-10): the Items and
    // Sharing window has the marketplace's row and none for it.
    const items = await openMenu('items-sharing')
    try {
      out.marketRow = Boolean(items.element.querySelector(`[name="${NS}.market"]`))
      out.noShopRow = !items.element.querySelector(`[name="${NS}.player-market"]`)
    } finally {
      await items?.close()
    }
    return out
  })
  p.check(reset.noPlayers, "the Character Creation window has no row for players' creation, One-Shot Character Mode, the starting level or the Fairy Godmother", reset.noPlayers)
  p.check(JSON.stringify(reset.afterReset) === JSON.stringify(reset.defaults), 'Reset Defaults puts every row of the form back to its default', { form: reset.afterReset, defaults: reset.defaults })
  p.check(reset.untouched, 'Reset Defaults writes nothing until Save', reset.untouched)
  p.check(reset.marketRow && reset.noShopRow, 'the Items and Sharing window has the marketplace and no row for Players may shop, which is on the Party page', { market: reset.marketRow, noShop: reset.noShopRow })

  /* ---- The dashboard switched off: its settings come back as rows of their windows ---- */
  // With the dashboard off nothing else shows them (Foundry review #12): Character Creation draws the
  // CharGen page's four under Create a Princess, Items and Sharing draws Players may shop under the
  // marketplace, each greyed while its master is off; switched on again, the rows go.
  await forceSetting(p, page, 'market', false)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'dashboard', false))
  const off = await page.evaluate(async ({ rowsUrl, rulesUrl }) => {
    const NS = 'pumpkin-coach'
    const openMenu = async (id) => {
      const Launcher = game.settings.menus.get(`${NS}.${id}`).type
      await new Launcher().render(true)
      return globalThis.__pcUntil(() => {
        const app = foundry.applications.instances.get(`pc-settings-${id}`)
        return app?.rendered && app.element.querySelector('.pc-settings-rows') ? app : null
      }, 6000)
    }
    const rowsOf = app => [...app.element.querySelectorAll(`.pc-settings-rows [name^="${NS}."]`)].map(i => i.name.slice(NS.length + 1))
    const greyed = (app, key) => {
      const input = app.element.querySelector(`[name="${NS}.${key}"]`)
      return Boolean(input?.disabled && input.closest('.form-group')?.classList.contains('pc-setting-disabled'))
    }
    const out = {}
    const creation = await openMenu('character-creation')
    try {
      out.creation = rowsOf(creation)
      // The Fairy Godmother's row lists the book's way first, then every row of the world's table.
      const { realRows } = await import(rowsUrl)
      const { TABLES } = await import(rulesUrl)
      const options = [...(creation.element.querySelector(`select[name="${NS}.one-godmother"]`)?.options ?? [])].map(o => o.value)
      out.godmother = { first: options[0] ?? null, count: options.length, rows: realRows(TABLES.godmother).length }
      const create = creation.element.querySelector(`[name="${NS}.chargen"]`)
      const sub = ['player-chargen', 'one-shot', 'start-level', 'one-godmother']
      create.checked = false
      create.dispatchEvent(new Event('change', { bubbles: true }))
      out.creationGreyed = sub.every(k => greyed(creation, k))
      create.checked = true
      create.dispatchEvent(new Event('change', { bubbles: true }))
      out.creationLive = sub.every(k => !greyed(creation, k))
    } finally {
      await creation?.close()
    }
    const items = await openMenu('items-sharing')
    try {
      out.items = rowsOf(items)
      out.shopGreyed = greyed(items, 'player-market')
    } finally {
      await items?.close()
    }
    await game.settings.set(NS, 'dashboard', true)
    const back = await openMenu('character-creation')
    try {
      out.backOn = rowsOf(back)
    } finally {
      await back?.close()
    }
    return out
  }, { rowsUrl: systemScript('rulebook/world-rows.mjs'), rulesUrl: systemScript('chargen/rules.mjs') })
  p.check(JSON.stringify(off.creation) === JSON.stringify(['chargen', 'player-chargen', 'one-shot', 'start-level', 'one-godmother', 'portrait-folder', 'portrait-icons', 'virtue-dice', 'virtue-reroll']),
    "with the dashboard off, the Character Creation window draws players' creation, One-Shot Character Mode, the starting level and the Fairy Godmother under Create a Princess", off.creation)
  p.check(off.creationGreyed && off.creationLive, 'those four grey while Create a Princess is unticked, and come back as it is ticked', { greyed: off.creationGreyed, live: off.creationLive })
  p.check(off.godmother.first === '0' && off.godmother.rows > 1 && off.godmother.count === off.godmother.rows + 1,
    "the Fairy Godmother's row offers the book's way first, then each row of the world's table", off.godmother)
  p.check(JSON.stringify(off.items) === JSON.stringify(['market', 'player-market', 'give', 'piles']) && off.shopGreyed,
    'and the Items and Sharing window draws Players may shop under the marketplace, greyed while the marketplace is off', { rows: off.items, greyed: off.shopGreyed })
  p.check(JSON.stringify(off.backOn) === JSON.stringify(['chargen', 'portrait-folder', 'portrait-icons', 'virtue-dice', 'virtue-reroll']), 'with the dashboard on again, the rows go back to the dashboard', off.backOn)
  // Make sure a Character Creation window the probe opened is gone before the settings are put back.
  await page.evaluate(() => { for (const app of foundry.applications.instances.values()) if (app.id?.startsWith('pc-settings-')) app.close() })

  /* ---- The system's section in the Settings tab (welcome/settings-tab.mjs; the user's picks, 2026-12-15) ---- */
  // Under core's game details: the system's title, then the welcome, the guide and the Rulebook, each opening its
  // window; drawn again, still one section. A player has the same; their Rulebook button goes off, its reason its
  // tooltip, while players may not read the pack, and comes back when they may, without the tab drawn again.
  const RULEBOOK = 'world.pumpkin-coach-rulebook'
  const TOOL = tool => `#settings .pumpkin-coach-sidebar-tools [data-pc-tool="${tool}"]`
  const readTools = (pg) => until(pg, () => {
    const section = document.querySelector('#settings .pumpkin-coach-sidebar-tools')
    if (!section) return null
    return {
      afterInfo: section.previousElementSibling?.matches('section.info') ?? false,
      heading: section.querySelector(':scope > h4.divider')?.textContent === game.system.title,
      buttons: [...section.querySelectorAll('button')].map(b => ({ tool: b.dataset.pcTool, icon: b.querySelector('i')?.className, label: b.textContent.trim(), disabled: b.disabled }))
    }
  }, null, { timeout: 15000 })
  const wantTools = await page.evaluate(() => [
    { tool: 'welcome', icon: 'fa-solid fa-pumpkin', label: game.i18n.localize('PUMPKINCOACH.Welcome.Sidebar') },
    { tool: 'guide', icon: 'fa-solid fa-book-open-reader', label: game.i18n.localize('PUMPKINCOACH.Guide.MenuLabel') },
    { tool: 'rulebook', icon: 'fa-solid fa-book-open', label: game.i18n.localize('PUMPKINCOACH.Rulebook.Pack') }
  ])
  const sameTools = got => got?.buttons.length === wantTools.length &&
    wantTools.every((w, i) => got.buttons[i].tool === w.tool && got.buttons[i].icon === w.icon && got.buttons[i].label === w.label)
  await sidebarTab(page, 'settings')
  const gmTools = await readTools(page)
  p.check(gmTools?.afterInfo && gmTools.heading && sameTools(gmTools), "the Settings tab has the system's section under core's game details: its title, then the welcome, the guide and the Rulebook", gmTools)
  p.check(gmTools?.buttons.every(b => !b.disabled), 'with the Rulebook built, every button is live for the Game Master', gmTools?.buttons)
  // Each opens its window, closed before the next click so none covers the sidebar.
  const shut = () => page.evaluate(async (pack) => {
    for (const id of ['pumpkin-coach-welcome', 'pumpkin-coach-guide']) await foundry.applications.instances.get(id)?.close({ animate: false })
    for (const app of game.packs.get(pack)?.apps ?? []) if (app.rendered) await app.close({ animate: false })
  }, RULEBOOK)
  const opened = {}
  for (const [tool, isOpen] of [
    ['welcome', () => foundry.applications.instances.get('pumpkin-coach-welcome')?.rendered || null],
    ['guide', () => foundry.applications.instances.get('pumpkin-coach-guide')?.rendered || null],
    ['rulebook', () => (game.packs.get('world.pumpkin-coach-rulebook')?.apps ?? []).some(a => a.rendered) || null]
  ]) {
    await shut()
    await page.locator(TOOL(tool)).click()
    opened[tool] = Boolean(await until(page, isOpen, null, { timeout: 10000 }))
  }
  await shut()
  p.check(Object.values(opened).every(Boolean), 'its buttons open the welcome, the guide and the Rulebook compendium', opened)
  const redrawn = await page.evaluate(async () => {
    await ui.settings.render({ force: true })
    await ui.compendium.render({ force: true })
    return document.querySelectorAll('#settings .pumpkin-coach-sidebar-tools').length
  })
  p.check(redrawn === 1, 'drawn again, and after the Compendium tab is, the Settings tab still holds one section', redrawn)
  // The rule alone, asked of a pack that is not there and of one nobody may read: no world here is without its Rulebook.
  const blocks = await page.evaluate(async (url) => {
    const { rulebookBlock } = await import(url)
    const shut = { testUserPermission: () => false }
    const asPlayer = { isGM: false }
    return { none: rulebookBlock(null, game.user), shut: rulebookBlock(shut, game.user), playerNone: rulebookBlock(null, asPlayer), playerShut: rulebookBlock(shut, asPlayer) }
  }, systemScript('welcome/settings-tab.mjs'))
  const NOT_SHARED = 'PUMPKINCOACH.Rulebook.NotShared'
  p.check(blocks.none === 'PUMPKINCOACH.Rulebook.NotBuilt' && blocks.shut === NOT_SHARED && blocks.playerNone === NOT_SHARED && blocks.playerShut === NOT_SHARED,
    "the rule for the Rulebook button's reason: not built, for a Game Master with none; not shared, for anyone kept from one, and for a player with none", blocks)
  const viewer = await probeUser(p, page, 'settings-player')
  const playerPage = await p.pageAs(viewer.name)
  try {
    await sidebarTab(playerPage, 'settings')
    const playerTools = await readTools(playerPage)
    p.check(sameTools(playerTools) && playerTools.buttons.every(b => !b.disabled), 'a player has the same section, every button live while players may read the Rulebook', playerTools)
    const prior = await page.evaluate((pack) => foundry.utils.deepClone(game.packs.get(pack).ownership), RULEBOOK)
    p.cleanup(() => page.evaluate(({ pack, prior }) => game.packs.get(pack)?.configure({ ownership: prior }), { pack: RULEBOOK, prior }))
    await page.evaluate((pack) => { const rb = game.packs.get(pack); return rb.configure({ ownership: { ...rb.ownership, PLAYER: 'NONE' } }) }, RULEBOOK)
    const off = await until(playerPage, () => {
      const b = document.querySelector('#settings .pumpkin-coach-sidebar-tools [data-pc-tool="rulebook"]')
      return b?.disabled ? { tip: b.dataset.tooltipText, want: game.i18n.localize('PUMPKINCOACH.Rulebook.NotShared') } : null
    }, null, { timeout: 15000 })
    p.check(off && off.tip === off.want, "kept from the Rulebook, the player's button goes off without the tab drawn again, its tooltip saying why", off)
    await playerPage.locator(TOOL('rulebook')).hover()
    const offTip = await until(playerPage, () => {
      const tip = game.tooltip?.tooltip
      return tip?.classList.contains('active') && tip.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Rulebook.NotShared') ? true : null
    }, null, { timeout: 10000 })
    await playerPage.mouse.move(0, 0)
    p.check(offTip, 'hovered, the greyed button shows that reason', offTip)
    await page.evaluate(({ pack, prior }) => game.packs.get(pack).configure({ ownership: prior }), { pack: RULEBOOK, prior })
    const on = await until(playerPage, () => {
      const b = document.querySelector('#settings .pumpkin-coach-sidebar-tools [data-pc-tool="rulebook"]')
      return b && !b.disabled ? true : null
    }, null, { timeout: 15000 })
    p.check(on, 'let back in, the button is live again', on)
  } finally {
    await playerPage.context().close().catch(() => {})
  }
} catch (err) {
  await p.threw(err)
}
await p.finish()
