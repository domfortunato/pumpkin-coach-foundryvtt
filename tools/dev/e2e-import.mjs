#!/usr/bin/env node
/* global CONST, Node, fromUuid, fromUuidSync, game, document, foundry, ui */
// dev:import: the import window on the GM's three books, from the button at the foot of the Rollable
// Tables sidebar. Read finds every catalogued table complete (nothing missing, nothing unread,
// nothing doubled); a Build over the built world replaces each table in place (no new table, the same
// documents, digests that match their rows); and a table the GM has edited is shown kept, locked and
// unticked, and is left as the GM made it by the next Build. The edited row is put back afterwards.
// The book's other tables stand in a subfolder per section (Wrinkles, Magic, … each adventure).
// The books' stat blocks: Read finds every adventure complete, with a fold each; Build makes them
// characters in Other Characters, a subfolder per adventure, each with its stats, an attack that rolls
// and a picture; a rebuild replaces them in place and keeps one the GM has edited. Characters built
// before, as found, still read as the book's, the fields NPCs gained since at their starting values.
// The books' magic things: Build makes them items, filed by table, each row of their tables linked;
// and the creation tables' weapons and armor, each with its text.
// The Rulebook compendium: Build makes it, locked and closed to players, one entry per book, a page
// per section opening at its page with this system's sheet; a page the GM renamed is kept.
// A table the GM renamed, built again, keeps the GM's name and the catalogue's stamp. A book whose PDF
// cannot be opened is named (on its row and in a warning) and the others are still read.
// The window keeps what the GM did in it when it is opened again, a Build running or not; a Build
// running draws its button disabled and refuses a second; a fresh Read ticks every box again. A second
// Build over the unchanged world writes no table's rows and no item again.
// Counts and keys only: nothing read from the books is printed.
import { PROBE_TAG, forceSetting, systemScript, probe, scaled, sidebarTab, until } from './lib.mjs'

// Six reads of the books, four whole (two of them in the window) and two with a book missing: a long run.
const p = probe('dev:import', { watchdogMs: 900000 })
const READ_MS = 150000
try {
  const page = await p.gmPage()
  const cat = systemScript('rulebook/catalogue.mjs')
  const wt = systemScript('rulebook/world-tables.mjs')
  const wa = systemScript('rulebook/world-actors.mjs')
  const wi = systemScript('rulebook/world-items.mjs')
  const wj = systemScript('rulebook/world-journal.mjs')
  const bp = systemScript('rulebook/book-pages.mjs')

  // The read itself, through the API: every table complete.
  const read = await page.evaluate(async () => {
    const { tables, characters, sources } = await game.pumpkinCoach.readRulebookTables()
    // Kept in the page for the rename's rebuild below (#16), so the books are not read again for it.
    globalThis.__pcReadTables = tables
    return {
      sources: Object.fromEntries(Object.entries(sources).map(([id, s]) => [id, s.pages])),
      adventures: characters.length,
      blocks: characters.reduce((n, c) => n + c.rows.length, 0),
      short: characters.filter(c => c.missing.length || c.unread.length).length,
      titled: characters.filter(c => c.titleRef).every(c => c.title),
      tables: tables.length,
      empty: tables.filter(t => !t.rows.length).map(t => t.key ?? t.name?.length),
      missing: tables.filter(t => t.missing?.length).length,
      unread: tables.filter(t => t.unread?.length).length,
      duplicates: tables.filter(t => t.duplicates?.length).length
    }
  })
  p.check(Object.keys(read.sources).sort().join() === 'bog,core,dragon', 'the three books are read', Object.keys(read.sources))
  p.check(read.sources.core === 115 && read.sources.dragon === 68 && read.sources.bog === 1, 'each book has the page count the catalogue expects', read.sources)
  p.check(read.tables >= 50 && read.empty.length === 0, `every catalogued table has rows (${read.tables})`, { empty: read.empty.length })
  p.check(read.missing === 0 && read.unread === 0 && read.duplicates === 0, 'no table is missing a row, unread or doubled', { missing: read.missing, unread: read.unread, duplicates: read.duplicates })
  p.check(read.adventures >= 3 && read.short === 0 && read.blocks >= 40, `every adventure's stat blocks are read complete (${read.blocks} in ${read.adventures})`, { short: read.short })
  p.check(read.titled, 'each adventure whose title the catalogue reads has one', read.titled)
  const charsBefore = await page.evaluate(() => game.pumpkinCoach.worldCharacters().length ? game.actors.filter(a => a.getFlag('pumpkin-coach', 'rulebook')).map(a => a.id).sort() : [])
  // The characters as found, before the Build below writes them again: fields an NPC gained since they
  // were built (their Gift Dice, its ticks, Sapped) sit at their starting values, and the characters still
  // read as the book's (rulebook/world-actors.mjs, the legacy seals; docs/design.md, Magic for anyone who
  // is no Princess). A caster's Gift Dice are 0 if built before the import read them, else the block's.
  if (charsBefore.length) {
    const asFound = await page.evaluate(async (wa) => {
      const { characterSealed, giftDiceOfBlock } = await import(wa)
      const built = game.actors.filter(a => a.getFlag('pumpkin-coach', 'rulebook'))
      const told = a => giftDiceOfBlock(String(a._source.system.notes ?? '').replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, ''))
      const starting = a => [0, told(a)].includes(a._source.system.giftDiceGiven) && a._source.system.sapped === false && Object.values(a._source.system.giftDice ?? {}).every(v => v === false)
      return { built: built.length, sealed: built.filter(characterSealed).length, starting: built.filter(starting).length }
    }, wa)
    p.check(asFound.sealed === asFound.built && asFound.starting === asFound.built,
      "the book's characters, as found, still read as the book's, their Gift Dice and Sapped at the starting values", asFound)
  }

  // A GM's edit: one row of a small built table changed by hand.
  const edited = await page.evaluate(async ({ cat, tag }) => {
    const { ALL_SPECS, specKey } = await import(cat)
    const api = game.pumpkinCoach
    const table = ALL_SPECS.map(s => api.worldTableByKey(specKey(s))).find(t => t && !t.getFlag('pumpkin-coach', 'gift') && t.results.size >= 2)
    const row = table.results.contents[0]
    const was = { name: row.name, description: row.description }
    await row.update({ name: `${tag} edited`, description: `${tag} edited` })
    return { id: table.id, row: row.id, was }
  }, { cat, tag: PROBE_TAG })
  p.cleanup(() => page.evaluate(({ id, row, was }) => game.tables.get(id)?.results.get(row)?.update(was), edited))

  const before = await page.evaluate(() => ({ size: game.tables.size, ids: game.tables.map(t => t.id).sort() }))

  // The Rulebook pack before this Build (a world settled before it had none), and a page the GM renamed.
  const renamed = await page.evaluate(async ({ wj, tag }) => {
    const { rulebookPack, writeRulebook } = await import(wj)
    if (!rulebookPack()) await writeRulebook()
    const pack = rulebookPack()
    const entry = (await pack.getDocuments()).find(e => e.getFlag('pumpkin-coach', 'rulebook')?.key === 'book:core')
    const target = entry.pages.find(pg => pg.getFlag('pumpkin-coach', 'rulebook')?.section === 'magic')
    const was = target.name
    await pack.configure({ locked: false })
    await target.update({ name: `${tag} renamed` })
    await pack.configure({ locked: true })
    return { uuid: target.uuid, was }
  }, { wj, tag: PROBE_TAG })
  p.cleanup(() => page.evaluate(async ({ wj, uuid, was }) => {
    const { rulebookPack } = await import(wj)
    const pack = rulebookPack()
    const doc = await fromUuid(uuid)
    if (!pack || !doc || doc.name === was) return
    await pack.configure({ locked: false })
    await doc.update({ name: was })
    await pack.configure({ locked: true })
  }, { wj, ...renamed }))

  // A thing a Princess carries, copied from the magic gear's Gift Die thing with its description cut
  // mid-sentence and renamed (a paragraph wrapped round a picture once lost its last line): Build
  // brings it up to date by its text, keeping its name. Its own words are never printed.
  const cut = await page.evaluate(async (tag) => {
    const src = game.items.find(i => i.getFlag('pumpkin-coach', 'rulebook')?.table === 'magic-gear' && i.system.giftDie)
    if (!src) return null
    const words = src.system.description.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().split(' ')
    let keep = words.slice(0, -3)
    while (keep.length && /[.!?]$/.test(keep.at(-1))) keep = keep.slice(0, -1)
    const text = keep.join(' ').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    const actor = await foundry.documents.Actor.create({
      name: `${tag} cut copy`,
      type: 'character',
      items: [{ name: `${tag} Renamed Garment`, type: 'item', system: { ...src.system.toObject(), description: `<p>${text}</p>` } }]
    })
    return { id: actor.id, chars: text.length }
  }, PROBE_TAG)
  if (cut) p.cleanup(() => page.evaluate(id => game.actors.get(id)?.delete(), cut.id))

  // The window, from the sidebar's button: Read, then Build with everything it allows but the one table
  // the form's check below leaves unticked.
  await sidebarTab(page, 'tables')
  const opener = page.locator('#sidebar .pumpkin-coach-import-open').first()
  await opener.waitFor({ state: 'visible', timeout: scaled(15000) })
  // At the top of the tab: the system's row stands before core's own header (main.mjs directoryActions).
  const atTop = await page.evaluate((cls) => {
    const b = document.querySelector(`#sidebar .${cls}`)
    const row = b?.closest('header.pc-directory-actions')
    const core = row?.parentElement?.querySelector('.directory-header:not(.pc-directory-actions)')
    return Boolean(row && core && (row.compareDocumentPosition(core) & Node.DOCUMENT_POSITION_FOLLOWING))
  }, 'pumpkin-coach-import-open')
  p.check(atTop, 'the Rollable Tables sidebar has the import button for the GM, at the top above core\'s own buttons')
  await opener.click()
  const app = page.locator('#pumpkin-coach-import')
  await app.waitFor({ state: 'visible', timeout: scaled(15000) })
  const paths = await app.locator('input[type="text"], input:not([type])').evaluateAll(els => els.filter(e => /\.pdf$/i.test(e.value)).length)
  p.check(paths === 3, 'the window shows the three books\' paths', paths)
  await app.locator('button[data-action="read"]').click()
  const shown = await until(page, () => {
    const root = document.getElementById('pumpkin-coach-import')
    const all = root ? [...root.querySelectorAll('input[name^="build-"]')] : []
    const boxes = all.filter(b => !b.name.startsWith('build-c'))
    const people = all.filter(b => b.name.startsWith('build-c'))
    return boxes.length && !root.querySelector('button[data-action="read"]')?.disabled
      ? { boxes: boxes.length, locked: boxes.filter(b => b.disabled).length, ticked: boxes.filter(b => b.checked).length, adventures: people.length, peopleTicked: people.filter(b => b.checked).length }
      : null
  }, null, { timeout: READ_MS, every: 500 })
  p.check(shown?.boxes === read.tables, `Read shows every table for review (${shown?.boxes})`, shown)
  p.check(shown?.locked === 1, "exactly the GM's edited table is locked as kept", shown?.locked)
  p.check(shown?.ticked === read.tables - 1, 'every other table is ticked to build', shown?.ticked)
  p.check(shown?.adventures === read.adventures && shown.peopleTicked === read.adventures, 'Other Characters shows a fold for each adventure, ticked to build', { adventures: shown?.adventures, ticked: shown?.peopleTicked })

  // The form kept when the window is drawn again (Foundry review #8: opened again while open, from any of
  // its entries, it was drawn afresh from the read and the settings, undoing what the GM had done). One
  // creation table that builds no things is unticked and an invented line typed into its own box, so no
  // Build writes the line; the core book's offset is changed in its field and not saved (only Read saves
  // it). The last such table: the rename below (#16) takes the first two. Opened again, all three stay.
  const OFFSET = 'rulebook-page-offset'
  const offsetWas = await page.evaluate((key) => game.settings.get('pumpkin-coach', key), OFFSET)
  // Put back however the probe ends, should a Read have saved the field as typed.
  p.cleanup(() => page.evaluate(({ key, was }) => game.settings.get('pumpkin-coach', key) === was ? null : game.settings.set('pumpkin-coach', key, was), { key: OFFSET, was: offsetWas }))
  const LINE = `99 ${PROBE_TAG} a ladle of soup`
  const typed = await page.evaluate(async ({ cat, wi, rules, key, line }) => {
    const { sectionOf, specKey } = await import(cat)
    const { ITEM_TABLES } = await import(wi)
    const { TABLES } = await import(rules)
    const root = document.getElementById('pumpkin-coach-import')
    // The window's tables are the API's read above, in the same order: its name on the row says so. Not
    // one a Build reads for others (the Gifts' names, the shield's), so leaving it out changes nothing else.
    const read = globalThis.__pcReadTables ?? []
    const box = [...(root?.querySelectorAll('input[name^="build-"]:not([name^="build-c"])') ?? [])].filter(b => {
      const t = read[Number(b.name.slice(6))]
      return b.checked && !b.disabled && t && sectionOf(t) === 'creation' && !t.gift && !(specKey(t) in ITEM_TABLES) &&
        ![TABLES.gift, TABLES.giftItems].includes(t.name) && b.closest('.pc-table')?.querySelector('.pc-name')?.textContent.trim() === t.name
    }).at(-1)
    const area = box && root.querySelector(`textarea[data-index="${box.name.slice(6)}"]`)
    const offset = root?.querySelector(`input[name="${key}"]`)
    if (!area || !offset) return null
    const index = box.name.slice(6)
    box.checked = false
    area.value = `${area.value}\n${line}`
    offset.value = String(Number(offset.value) < 20 ? Number(offset.value) + 1 : Number(offset.value) - 1)
    globalThis.__pcOldBox = box
    return { index, tableKey: specKey(read[Number(index)]), offset: offset.value }
  }, { cat, wi, rules: systemScript('chargen/rules.mjs'), key: OFFSET, line: LINE })
  // The form as the window draws it: the chosen box, its typed line, the offset field, the other boxes ticked.
  const formNow = ({ index, offset, line, ticked }) => page.evaluate(({ index, offset, line, ticked, key }) => {
    const root = document.getElementById('pumpkin-coach-import')
    const box = root?.querySelector(`input[name="build-${index}"]`)
    const boxes = [...(root?.querySelectorAll('input[name^="build-"]:not([name^="build-c"])') ?? [])]
    return {
      redrawn: Boolean(box) && box !== globalThis.__pcOldBox,
      unticked: box?.checked === false,
      text: Boolean(root?.querySelector(`textarea[data-index="${index}"]`)?.value.includes(line)),
      offset: root?.querySelector(`input[name="${key}"]`)?.value === offset,
      others: boxes.filter(b => b.checked).length === ticked - 1
    }
  }, { index, offset, line, ticked, key: OFFSET })
  const asLeft = { ...typed, line: LINE, ticked: shown?.ticked }
  // The API's openImport is ImportApp.open, as every entry to the window calls it.
  if (typed) await page.evaluate(() => game.pumpkinCoach.openImport())
  const reopened = typed ? await formNow(asLeft) : null
  p.check(reopened?.redrawn && reopened.unticked && reopened.text && reopened.offset && reopened.others,
    'opened again while open, the window keeps a box unticked, a line typed in a box and an offset typed but not saved', reopened ?? typed)

  // The Build below is held at its last step, the Rulebook's pages (world-journal.mjs writeRulebook reads
  // the pack first), so the window is opened and submitted again while it surely runs; its Done notices
  // are counted. Both are put back here once it ends, and however the probe ends.
  const unhold = () => page.evaluate(async (wj) => {
    globalThis.__pcReleaseBuild?.()
    const pack = (await import(wj)).rulebookPack()
    if (pack && Object.hasOwn(pack, 'getDocuments')) delete pack.getDocuments
    if (Object.hasOwn(ui.notifications, 'info')) delete ui.notifications.info
    for (const k of ['__pcReleaseBuild', '__pcBuildHeld', '__pcDone']) delete globalThis[k]
  }, wj)
  p.cleanup(unhold)
  await page.evaluate(async (wj) => {
    const pack = (await import(wj)).rulebookPack()
    const read = pack.getDocuments
    const gate = new Promise(resolve => { globalThis.__pcReleaseBuild = resolve })
    globalThis.__pcBuildHeld = false
    pack.getDocuments = async function (...args) {
      globalThis.__pcBuildHeld = true
      await gate
      return read.apply(this, args)
    }
    const info = ui.notifications.info
    globalThis.__pcDone = 0
    ui.notifications.info = function (message, ...rest) {
      if (message === 'PUMPKINCOACH.Import.Done') globalThis.__pcDone++
      return info.call(this, message, ...rest)
    }
  }, wj)

  await app.locator('button[type="submit"]').click()
  // Build disables its button while it writes the items, the tables and the characters; the
  // characters stand in the world already, so their count cannot say the Build has ended.
  const submit = '#pumpkin-coach-import button[type="submit"]'
  await until(page, sel => document.querySelector(sel)?.disabled, submit, { timeout: 10000, every: 100 })
  // Held, the Build is running: the window opened again draws its button disabled (Foundry review #8: the
  // redraw drew it enabled), and a second submit is refused. A second Build would wait at the hold too, so
  // what the submit gives within a second tells which; the Done notices below settle it.
  const held = await until(page, () => globalThis.__pcBuildHeld === true, null, { timeout: 120000, every: 250 })
  // Not held, the Build may have ended: a submit then would be a Build of its own, so none is made.
  const during = held
    ? await page.evaluate(async () => {
      const win = foundry.applications.instances.get('pumpkin-coach-import')
      const old = win?.element?.querySelector('button[type="submit"]')
      await game.pumpkinCoach.openImport()
      const button = win?.element?.querySelector('button[type="submit"]')
      const second = win ? await Promise.race([win.submit(), globalThis.__pcSleep(1000).then(() => 'running')]) : 'no window'
      return { redrawn: Boolean(button) && button !== old, disabled: button?.disabled === true, second: second ?? null }
    })
    : null
  await page.evaluate(() => globalThis.__pcReleaseBuild?.())
  p.check(Boolean(held) && during?.redrawn && during.disabled, 'opened again while its Build runs, the window draws the Build button disabled', { held, ...during })
  p.check(during?.second === null, 'a second submit while the Build runs starts no second Build', during?.second)
  await until(page, sel => document.querySelector(sel)?.disabled === false, submit, { timeout: 120000, every: 250 })
  const done = await until(page, async ({ wt, id }) => {
    const { tableStatus } = await import(wt)
    const t = game.tables.get(id)
    return t ? { status: tableStatus(t) } : null
  }, { wt, id: edited.id }, { timeout: 30000 })
  await page.waitForTimeout(scaled(3000))
  const after = await page.evaluate(async ({ cat, wt, edited, tag }) => {
    const { ALL_SPECS, specKey } = await import(cat)
    const { digest } = await import(wt)
    const api = game.pumpkinCoach
    const built = ALL_SPECS.map(s => api.worldTableByKey(specKey(s))).filter(Boolean)
    return {
      size: game.tables.size,
      ids: game.tables.map(t => t.id).sort(),
      stale: built.filter(t => t.id !== edited.id && t.getFlag('pumpkin-coach', 'rulebook')?.hash !== digest(t)).length,
      kept: game.tables.get(edited.id)?.results.get(edited.row)?.name === `${tag} edited`
    }
  }, { cat, wt, edited, tag: PROBE_TAG })
  p.check(after.size === before.size && after.ids.join() === before.ids.join(), 'Build over a built world replaced the tables in place, creating none', { before: before.size, after: after.size })
  p.check(after.stale === 0, "every rebuilt table's digest matches its rows", after.stale)
  p.check(after.kept && done?.status === 'keep', "the GM's edited row survived the Build, and the table still reads as the GM's", { kept: after.kept, status: done?.status })

  // The Build ended once, its button enabled again, and the window drawn after it keeps what the GM left:
  // the box not built still unticked with its typed line, and the offset still as typed. Then the hold
  // and the count go, and the offset is put back in its field, so the Read below saves nothing.
  const afterBuild = {
    ...(await page.evaluate(sel => ({ done: globalThis.__pcDone ?? null, enabled: document.querySelector(sel)?.disabled === false }), submit)),
    ...(typed ? await formNow(asLeft) : {})
  }
  await unhold()
  await page.evaluate(({ key, was }) => {
    const field = document.querySelector(`#pumpkin-coach-import input[name="${key}"]`)
    if (field) field.value = String(was)
  }, { key: OFFSET, was: offsetWas })
  p.check(afterBuild.done === 1 && afterBuild.enabled, 'the Build ran once, one Done notice, and its button is enabled again', afterBuild)
  p.check(afterBuild.unticked && afterBuild.text && afterBuild.offset && afterBuild.others, 'drawn after the Build, the window keeps the box not built unticked with its typed line, and the offset as typed', afterBuild)

  // A table the GM renamed (#16): built again from the book, it keeps the GM's name, its stamp still the
  // catalogue's (so the next Build tells the rename again) and its digest matching. One of creation's
  // tables that links no things; another one, not renamed, keeps its name and stamp. No name is printed.
  const renameOf = await page.evaluate(async ({ cat, wt, wi, editedId, tag }) => {
    const { sectionOf, specKey } = await import(cat)
    const { statusOf } = await import(wt)
    const { ITEM_TABLES } = await import(wi)
    const api = game.pumpkinCoach
    const fit = (globalThis.__pcReadTables ?? [])
      .filter(t => sectionOf(t) === 'creation' && !t.gift && !(specKey(t) in ITEM_TABLES) && t.rows.length)
      .map(t => ({ key: specKey(t), table: api.worldTableByKey(specKey(t)) }))
      .filter(({ table }) => table && table.id !== editedId && statusOf(table) === 'replace')
    const [mine, control] = fit
    if (!mine || !control) return null
    const was = mine.table.name
    await mine.table.update({ name: `${tag} renamed` })
    return { id: mine.table.id, key: mine.key, control: control.table.id, controlKey: control.key, was }
  }, { cat, wt, wi, editedId: edited.id, tag: PROBE_TAG })
  if (renameOf) {
    p.cleanup(() => page.evaluate(({ id, was }) => game.tables.get(id)?.update({ name: was }), renameOf))
    const rebuilt = await page.evaluate(async ({ cat, wt, id, key, control, controlKey, tag }) => {
      const { specKey } = await import(cat)
      const { digest, statusOf, writeTables } = await import(wt)
      const read = globalThis.__pcReadTables ?? []
      const t = read.find(x => specKey(x) === key)
      const report = await writeTables([t])
      const table = game.tables.get(id)
      const stamp = table?.getFlag('pumpkin-coach', 'rulebook') ?? {}
      const other = game.tables.get(control)
      const ct = read.find(x => specKey(x) === controlKey)
      return {
        replaced: report.replaced.includes(t.name) && report.created.length === 0,
        kept: table?.name === `${tag} renamed`,
        stamp: stamp.name === t.name,
        sealed: Boolean(table) && stamp.hash === digest(table) && statusOf(table) === 'replace',
        control: Boolean(other && ct) && other.name === ct.name && other.getFlag('pumpkin-coach', 'rulebook')?.name === ct.name
      }
    }, { cat, wt, id: renameOf.id, key: renameOf.key, control: renameOf.control, controlKey: renameOf.controlKey, tag: PROBE_TAG })
    p.check(rebuilt.replaced && rebuilt.kept && rebuilt.stamp && rebuilt.sealed, "a table the GM renamed, built again, keeps the GM's name, the catalogue's name in its stamp and a matching digest", rebuilt)
    p.check(rebuilt.control, 'a table not renamed still bears its catalogue name, stamped the same', rebuilt.control)
  } else p.check(false, 'a creation table built from the book, and another, to rename and compare', null)
  // The book's other tables stand in a subfolder per section (Monster Maker inside Monsters, one per
  // adventure), under the root folder; creation's, the sheet's and the Gifts' shared tables in the root.
  const filed = await page.evaluate(async ({ cat }) => {
    const { ALL_SPECS, sectionInRoot, sectionOf, sectionParent, specKey } = await import(cat)
    const api = game.pumpkinCoach
    const root = game.folders.find(f => f.type === 'RollTable' && f.getFlag('pumpkin-coach', 'rulebookFolder'))
    const out = { sections: 0, misfiled: [], nested: true, root: Boolean(root) }
    const seen = new Set()
    for (const s of ALL_SPECS) {
      if (s.gift) continue
      const t = api.worldTableByKey(specKey(s))
      if (!t) continue
      const section = sectionOf(s)
      const folder = t.folder
      const ok = sectionInRoot(section) ? folder?.id === root?.id : folder?.getFlag('pumpkin-coach', 'rulebookSection') === section
      if (!ok) out.misfiled.push(specKey(s))
      else if (!sectionInRoot(section) && !seen.has(section)) {
        seen.add(section)
        const parent = sectionParent(section)
        const above = folder.folder
        if (parent ? above?.getFlag('pumpkin-coach', 'rulebookSection') !== parent : above?.id !== root?.id) out.nested = false
      }
    }
    out.sections = seen.size
    return out
  }, { cat })
  p.check(filed.root && filed.misfiled.length === 0 && filed.sections >= 10 && filed.nested,
    "each of the book's other tables stands in its section's subfolder, Monster Maker inside Monsters", filed)

  // A fresh Read in the same window forgets the form (Foundry review #8): every box open to tick is ticked
  // again, the box with the typed line shows the rows read, and the offset is the saved one (put back in
  // its field above, so the Read saved nothing).
  if (typed) {
    await page.evaluate((index) => { globalThis.__pcOldBox = document.querySelector(`#pumpkin-coach-import input[name="build-${index}"]`) }, typed.index)
    await app.locator('button[data-action="read"]').click()
    const reread = await until(page, ({ index, line, key }) => {
      const root = document.getElementById('pumpkin-coach-import')
      const box = root?.querySelector(`input[name="build-${index}"]`)
      if (!box || box === globalThis.__pcOldBox || root.querySelector('button[data-action="read"]')?.disabled) return null
      const open = [...root.querySelectorAll('input[name^="build-"]')].filter(b => !b.disabled)
      return {
        open: open.length,
        ticked: open.filter(b => b.checked).length,
        box: box.checked,
        line: Boolean(root.querySelector(`textarea[data-index="${index}"]`)?.value.includes(line)),
        offset: Number(root.querySelector(`input[name="${key}"]`)?.value)
      }
    }, { ...typed, line: LINE, key: OFFSET }, { timeout: READ_MS, every: 500 })
    const offsetNow = await page.evaluate((key) => game.settings.get('pumpkin-coach', key), OFFSET)
    await page.evaluate(() => { delete globalThis.__pcOldBox })
    p.check(reread?.open > 0 && reread.ticked === reread.open && reread.box && !reread.line, 'a fresh Read ticks every box again, and the typed line is gone from its box', reread)
    p.check(reread?.offset === offsetWas && offsetNow === offsetWas, "with the offset put back in its field, the Read saves nothing: the book's offset is as it was", { field: reread?.offset, setting: offsetNow, was: offsetWas })
  }

  // A second Build over the world unchanged since the one above (Foundry review #8: every Build gave every
  // table's rows new ids and wrote every item again): each built table keeps its rows' ids, and each built
  // item its modified time. The table left unticked above is left out: that Build did not build it, so this
  // one may be its first by this version. Submitted as the button submits, and awaited to its end.
  const again = await page.evaluate(async ({ cat, skip }) => {
    const { ALL_SPECS, specKey } = await import(cat)
    const api = game.pumpkinCoach
    const rows = () => Object.fromEntries(ALL_SPECS.filter(s => specKey(s) !== skip).map(s => api.worldTableByKey(specKey(s))).filter(Boolean)
      .map(t => [t.id, t.results.map(r => r.id).sort().join()]))
    const items = () => Object.fromEntries(game.items.filter(i => i.getFlag('pumpkin-coach', 'rulebook')).map(i => [i.id, i._stats?.modifiedTime ?? null]))
    // Ids whose value changed or went, and ids that came.
    const changed = (a, b) => Object.keys(a).filter(id => a[id] !== b[id]).length + Object.keys(b).filter(id => !(id in a)).length
    const before = { rows: rows(), items: items() }
    const report = await foundry.applications.instances.get('pumpkin-coach-import')?.submit()
    const after = { rows: rows(), items: items() }
    return {
      rebuilt: report?.replaced?.length ?? 0,
      tables: Object.keys(before.rows).length,
      newIds: changed(before.rows, after.rows),
      items: Object.keys(before.items).length,
      written: changed(before.items, after.items)
    }
  }, { cat, skip: typed?.tableKey ?? null })
  p.check(again.rebuilt > 0 && again.tables > 0 && again.newIds === 0, `a second Build over the unchanged world keeps every built table's row ids (${again.tables} tables)`, again)
  p.check(again.items > 0 && again.written === 0, `and writes no built item again: each keeps its modified time (${again.items} items)`, again)

  // What the window says a Build would change (the user's ask, 2026-12-08; import-app.mjs #planFates),
  // worked out by the plans the Build follows. Drawn after the Build above, over the world it just
  // wrote: every table reads unchanged but the GM's edited one, kept; the things each makes and every
  // adventure's characters count none new and none to change. Then a world spell a caster copies is
  // changed by hand, and that caster's fold counts a character to change; the spell is put back.
  const fateRead = () => {
    const root = document.getElementById('pumpkin-coach-import')
    if (!root || root.querySelector('button[type="submit"]')?.disabled || !root.querySelector('li.pc-characters')) return null
    const fateOf = li => [...li.classList].find(c => /^pc-(new|change|same|keep|unset)$/.test(c))?.slice(3) ?? null
    const tally = list => list.reduce((t, f) => ({ ...t, [f]: (t[f] ?? 0) + 1 }), {})
    // The counts line, as the reader's language words it, with none new and none to change.
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const none = new RegExp(esc(game.i18n.format('PUMPKINCOACH.Import.FateCounts', { new: 'NEW', change: 'CHANGE', same: 'SAME', keep: 'KEEP' }))
      .replace('NEW', '0').replace('CHANGE', '0').replace('SAME', '\\d+').replace('KEEP', '\\d+'))
    const tables = [...root.querySelectorAll('li.pc-table:not(.pc-characters)')]
    const folds = [...root.querySelectorAll('li.pc-table.pc-characters')]
    const items = [...root.querySelectorAll('li.pc-table .pc-items')].map(e => e.textContent.trim())
    return {
      tables: tally(tables.map(fateOf)),
      folds: tally(folds.map(fateOf)),
      foldLines: folds.map(li => ({ name: li.querySelector('.pc-name')?.textContent.trim(), line: li.querySelector('.pc-status')?.textContent.trim() ?? '' })),
      foldsNone: folds.filter(li => none.test(li.querySelector('.pc-status')?.textContent ?? '')).length,
      items: items.length,
      itemsNone: items.filter(t => none.test(t)).length
    }
  }
  const counted = await until(page, fateRead, null, { timeout: 15000, every: 500 })
  p.check(counted && !counted.tables.change && !counted.tables.new && counted.tables.keep === 1 && counted.tables.same > 0,
    'drawn after a Build over the world it wrote, the window reads every table unchanged but the GM\'s own, kept', counted && counted.tables)
  p.check(counted && counted.items > 0 && counted.itemsNone === counted.items && counted.foldsNone === Object.values(counted.folds).reduce((a, b) => a + b, 0) && !counted.folds.change && !counted.folds.new,
    'and counts none new and none to change among the things each table makes and every adventure\'s characters', counted && { items: counted.items, itemsNone: counted.itemsNone, folds: counted.folds, foldsNone: counted.foldsNone })
  const spellWas = await page.evaluate(() => {
    const spells = game.items.filter(i => i.type === 'spell' && !i.system.scroll && i.getFlag('pumpkin-coach', 'rulebook'))
    const caster = game.actors.find(a => a.getFlag('pumpkin-coach', 'rulebook') && a.items.some(i => i.type === 'spell' && spells.some(s => s.name === i.name)))
    const spell = caster && spells.find(s => caster.items.some(i => i.type === 'spell' && i.name === s.name))
    if (!spell) return null
    return { id: spell.id, description: spell._source.system.description, caster: caster.name, adventure: caster.getFlag('pumpkin-coach', 'adventure') }
  })
  if (spellWas) {
    p.cleanup(() => page.evaluate(({ id, description }) => game.items.get(id)?.update({ 'system.description': description }), spellWas))
    await page.evaluate(async ({ id, description }) => {
      await game.items.get(id).update({ 'system.description': `${description}<p>Stirred twice.</p>` })
      await foundry.applications.instances.get('pumpkin-coach-import')?.render()
    }, spellWas)
    const after = await until(page, () => {
      const root = document.getElementById('pumpkin-coach-import')
      const folds = [...(root?.querySelectorAll('li.pc-table.pc-characters') ?? [])]
      const changing = folds.filter(li => li.classList.contains('pc-change'))
      return changing.length ? { changing: changing.length, lines: changing.map(li => li.querySelector('.pc-status')?.textContent.trim()) } : null
    }, null, { timeout: 10000, every: 500 })
    p.check(after?.changing >= 1, "with a world spell a caster copies changed by hand, the window counts that caster's character to change", { spell: spellWas.caster, ...after })
    await page.evaluate(({ id, description }) => game.items.get(id)?.update({ 'system.description': description }), spellWas)
  } else p.check(false, "with a world spell a caster copies changed by hand, the window counts that caster's character to change", 'no built caster with a built spell')
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-import')?.close())

  // The characters: in Other Characters, a subfolder per adventure, each with its stats, a picture
  // and (nearly all) an attack with a die; built in place over a world that had them.
  const people = await until(page, (want) => {
    const built = game.actors.filter(a => a.getFlag('pumpkin-coach', 'rulebook'))
    return built.length >= want ? built.length : null
  }, read.blocks, { timeout: 30000 })
  const cast = await page.evaluate(async (wa) => {
    const { atWillOfBlock, characterSealed, giftDiceOfBlock, spellsOfBlock, worldSpellData } = await import(wa)
    const built = game.actors.filter(a => a.getFlag('pumpkin-coach', 'rulebook'))
    const roots = new Set(built.map(a => a.folder?.folder?.getFlag('pumpkin-coach', 'charactersFolder') ? a.folder.folder.id : null))
    // The block as plain text from the notes, a paragraph a line, entities read (a spell's name may hold "&").
    const blockOf = a => {
      const div = document.createElement('div')
      div.innerHTML = String(a._source.system.notes ?? '').replace(/<\/p>/g, '\n')
      return div.textContent
    }
    const world = worldSpellData()
    // Each spell as its name and whether it is cast at will (the user's ask, 2026-12-06): one named both ways is given once, at will.
    const spellNames = a => a.items.filter(i => i.type === 'spell').map(i => `${i.name}:${Boolean(i.system.atWill)}`).sort().join('|')
    const named = a => {
      const free = atWillOfBlock(blockOf(a), world).map(s => s.name)
      const dice = spellsOfBlock(blockOf(a), world).map(s => s.name).filter(n => !free.some(f => f.toLowerCase() === n.toLowerCase()))
      return [...dice.map(n => `${n}:false`), ...free.map(n => `${n}:true`)].sort().join('|')
    }
    return {
      ids: built.map(a => a.id).sort(),
      npc: built.every(a => a.type === 'npc'),
      roots: [...roots],
      folders: new Set(built.map(a => a.folder?.id)).size,
      stats: built.filter(a => a.system.hp.max > 0 && Number.isInteger(a.system.save.value)).length,
      pictures: built.filter(a => a.img.startsWith('systems/pumpkin-coach/art/game-icons/') && a.prototypeToken.texture.src === a.img).length,
      unlinked: built.every(a => a.prototypeToken.actorLink === false),
      attacks: built.filter(a => a.items.some(i => /^d\d+$/.test(i.system.roll?.diceSize ?? ''))).length,
      sealed: built.filter(characterSealed).length,
      // A caster's Gift Dice, read from its block (the user's ask, 2026-12-05; world-actors.mjs giftDiceOfBlock).
      casters: built.filter(a => a._source.system.giftDiceGiven > 0).length,
      dice: built.filter(a => a._source.system.giftDiceGiven === giftDiceOfBlock(String(a._source.system.notes ?? '').replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, ''))).length,
      // A caster's spells: a copy of each world spell its block names (world-actors.mjs spellsOfBlock); the sheet orders rows itself, so the order held is not checked.
      spelled: built.filter(a => spellNames(a) === named(a)).length,
      spellCasters: built.filter(a => a._source.system.giftDiceGiven > 0 && spellNames(a)).length,
      spellsBare: built.filter(a => a._source.system.giftDiceGiven === 0 && a.items.some(i => i.type === 'spell' && !i.system.atWill)).length,
      atWillCasters: built.filter(a => a.items.some(i => i.type === 'spell' && i.system.atWill)).length,
      // How a character that differs differs, in counts only (no name from the books is printed).
      odd: built.filter(a => spellNames(a) !== named(a)).map(a => {
        const have = spellNames(a).split('|').filter(Boolean)
        const want = named(a).split('|').filter(Boolean)
        const known = new Set(world.map(s => s.name))
        return { gd: a._source.system.giftDiceGiven, have: have.length, want: want.length, sameSet: have.length === want.length && have.every(n => want.includes(n)), haveInWorld: have.filter(n => known.has(n.replace(/:(true|false)$/, ''))).length }
      }),
      worldSpells: world.length
    }
  }, wa)
  p.check(people === read.blocks && cast.npc, `Build makes every stat block a character (${people})`, { people, blocks: read.blocks })
  p.check(cast.roots.length === 1 && cast.roots[0] && cast.folders === read.adventures, 'they stand in Other Characters, one subfolder per adventure', { roots: cast.roots.length, folders: cast.folders })
  p.check(cast.stats === people && cast.pictures === people && cast.unlinked, 'each has HP and a SAVE, an icon for portrait and token, and an unlinked token', cast)
  p.check(cast.attacks >= people - 4, 'nearly every character has an attack with a die', { attacks: cast.attacks, people })
  p.check(cast.sealed === people, "every character's digest matches what was written", cast.sealed)
  p.check(cast.dice === people && cast.casters >= 1, 'Build gives each caster the Gift Dice its block tells, and the rest none', { casters: cast.casters, dice: cast.dice, people })
  p.check(cast.spelled === people && cast.spellCasters >= 1 && cast.atWillCasters >= 1 && cast.spellsBare === 0, "Build gives each caster a copy of the world's spells its block names, those cast at will ticked so, and the rest none",
    { spelled: cast.spelled, spellCasters: cast.spellCasters, spellsBare: cast.spellsBare, atWillCasters: cast.atWillCasters, people, odd: cast.odd, worldSpells: cast.worldSpells })
  if (charsBefore.length) p.check(cast.ids.join() === charsBefore.join(), 'a rebuild replaced the characters in place, creating none', { before: charsBefore.length, after: cast.ids.length })

  // A GM's edit to one character survives a rebuild; with the edit undone, it is the book's again.
  const kept = await page.evaluate(async (wa) => {
    const api = await import(wa)
    const actor = game.actors.find(a => a.getFlag('pumpkin-coach', 'rulebook'))
    const was = actor.system.hp.max
    await actor.update({ 'system.hp.max': was + 7 })
    const { characters } = await game.pumpkinCoach.readRulebookTables()
    const adventure = characters.find(c => c.key === actor.getFlag('pumpkin-coach', 'adventure'))
    const report = await api.writeCharacters([{ key: adventure.key, title: 'unused', source: adventure.source, rows: adventure.rows }])
    const after = game.actors.get(actor.id).system.hp.max
    await game.actors.get(actor.id).update({ 'system.hp.max': was })
    return { kept: report.kept.length, replaced: report.replaced.length, created: report.created.length, edit: after === was + 7, status: api.characterStatus(actor.getFlag('pumpkin-coach', 'key')) }
  }, wa)
  p.check(kept.kept === 1 && kept.edit && kept.created === 0, 'a character the GM edited is kept by a rebuild, the others replaced', kept)
  p.check(kept.status === 'replace', 'with the edit undone, the character is the book\'s again', kept.status)

  // Her play is no change (the user's ruling, 2026-12-08; world-actors.mjs asBuilt): a caster who has
  // lost Heart Points, spent a Gift Die, is Sapped, has an Ailment and a curse is still the book's, and
  // a rebuild whose book data differs (her most Heart Points two more) writes it and keeps her play.
  // The book's rows are then built again and her play taken off by hand.
  const play = await page.evaluate(async (wa) => {
    const api = await import(wa)
    const casters = game.actors.filter(a => a.getFlag('pumpkin-coach', 'rulebook') && a.system.giftDiceGiven > 0 && a.system.hp.max >= 2)
    const actor = casters.find(a => a.system.hp.max >= 4) ?? casters[0]
    if (!actor) return null
    const key = actor.getFlag('pumpkin-coach', 'key')
    const max = actor.system.hp.max
    const ailment = Object.keys(actor._source.system.ailments ?? {})[0]
    const lost = max >= 4 ? max - 3 : max - 1
    const playState = { 'system.hp.value': lost, 'system.giftDice.gift1': true, 'system.sapped': true, 'system.curses': [1], ...(ailment ? { [`system.ailments.${ailment}`]: true } : {}) }
    const clear = { 'system.hp.value': max, 'system.giftDice.gift1': false, 'system.sapped': false, 'system.curses': [], ...(ailment ? { [`system.ailments.${ailment}`]: false } : {}) }
    try {
      await actor.update(playState)
      const played = api.characterStatus(key)
      const { characters } = await game.pumpkinCoach.readRulebookTables()
      const adventure = characters.find(c => c.key === actor.getFlag('pumpkin-coach', 'adventure'))
      const rows = adventure.rows.map(r => r.name === actor.name ? { ...r, hp: r.hp + 2 } : r)
      const report = await api.writeCharacters([{ key: adventure.key, title: 'unused', source: adventure.source, rows }])
      const a = game.actors.get(actor.id)
      const after = { max: a.system.hp.max, value: a.system.hp.value, die: a.system.giftDice.gift1, sapped: a.system.sapped, curses: [...a.system.curses], ailment: ailment ? a.system.ailments[ailment] : true, status: api.characterStatus(key) }
      await api.writeCharacters([{ key: adventure.key, title: 'unused', source: adventure.source, rows: adventure.rows }])
      await game.actors.get(actor.id).update(clear)
      return { name: actor.name, max, lost, played, kept: report.kept.length, after, back: game.actors.get(actor.id).system.hp.max === max, status: api.characterStatus(key) }
    } catch (err) {
      await game.actors.get(actor.id)?.update(clear)
      return { error: String(err?.message ?? err) }
    }
  }, wa)
  p.check(play?.played === 'replace', 'a caster who has lost Heart Points, spent a Gift Die, is Sapped, has an Ailment and a curse is still the book\'s', play)
  p.check(play?.kept === 0 && play.after?.max === play.max + 2 && play.after.value === play.lost && play.after.die && play.after.sapped && play.after.curses.includes(1) && play.after.ailment && play.after.status === 'replace',
    'a rebuild with her book data changed writes it and keeps her play: the Heart Points she lost, the die, Sapped, the curse and the Ailment', play && play.after)
  p.check(play?.back && play.status === 'replace', 'built again from the book and her play taken off, she is the book\'s as before', play && { back: play.back, status: play.status })

  // The books' magic things, built before their tables: each table that holds things has its rows
  // linked to them, the items sealed, in the Items folder's subfolders; spells come with scrolls.
  const things = await page.evaluate(async (wi) => {
    const { ITEM_TABLES, itemSealed } = await import(wi)
    const api = game.pumpkinCoach
    const built = game.items.filter(i => i.getFlag('pumpkin-coach', 'rulebook'))
    const tables = Object.keys(ITEM_TABLES).map(k => api.worldTableByKey(k)).filter(Boolean)
    // The armor table's two-piece and no-armor rows link nothing: counted on their own below.
    const rows = tables.filter(t => t !== api.worldTableByKey('armor')).flatMap(t => [...t.results])
    const of = key => built.filter(i => i.getFlag('pumpkin-coach', 'rulebook')?.table === key)
    const described = i => Boolean(i.system.description?.replace(/<[^>]*>/g, '').trim())
    const weapons = of('weapons')
    const armor = of('armor')
    const armorLinks = [...(api.worldTableByKey('armor')?.results ?? [])].filter(r => r.type === CONST.TABLE_RESULT_TYPES.DOCUMENT).length
    const linked = rows.filter(r => r.type === CONST.TABLE_RESULT_TYPES.DOCUMENT)
    const dead = linked.filter(r => !fromUuidSync(r.documentUuid)).length
    const root = game.folders.find(f => f.type === 'Item' && f.getFlag('pumpkin-coach', 'rulebookItemsFolder'))
    return {
      items: built.length,
      tables: tables.length,
      rows: rows.length,
      linked: linked.length,
      dead,
      spells: built.filter(i => i.type === 'spell' && !i.system.scroll).length,
      scrolls: built.filter(i => i.type === 'spell' && i.system.scroll).length,
      relicPages: built.filter(i => i.system.magic?.dice > 0 && i.system.spells?.length).length,
      grimoires: built.filter(i => i.system.grimoire).length,
      giveDie: built.filter(i => i.system.giftDie).length,
      healers: built.filter(i => i.getFlag('pumpkin-coach', 'uses')?.max === 1 && i.system.roll?.diceSize).length,
      filed: Boolean(root) && built.every(i => i.folder?.folder?.id === root.id),
      sealed: built.filter(itemSealed).length,
      api: api.worldItems().length,
      weapons: weapons.length,
      weaponsArmed: weapons.filter(i => /^d\d+$/.test(i.system.roll?.diceSize ?? '') && described(i)).length,
      armor: armor.map(i => [i.system.armor, described(i)]).sort(),
      armorLinks
    }
  }, wi)
  p.check(things.weapons === 12 && things.weaponsArmed === 12, 'Build makes each weapon an item with its die and its text', { weapons: things.weapons, armed: things.weaponsArmed })
  p.check(JSON.stringify(things.armor) === JSON.stringify([[1, false], [1, true], [2, true]]) && things.armorLinks === 2,
    'and the armor: light and heavy with their text, a shield, the one-piece rows linked', { armor: things.armor, links: things.armorLinks })
  p.check(things.tables === 12 && things.items > 0, `Build makes the books' magic things items (${things.items} from ${things.tables} tables)`, things)
  p.check(things.linked >= things.rows - 2 && things.dead === 0, 'nearly every row of those tables links its item, and every link opens one', { rows: things.rows, linked: things.linked, dead: things.dead })
  p.check(things.spells > 0 && things.scrolls === things.spells, 'each spell comes with a scroll of it', { spells: things.spells, scrolls: things.scrolls })
  p.check(things.relicPages > 0, 'a relic holds the spells its text names as pages', things.relicPages)
  p.check(things.grimoires >= 1 && things.giveDie >= 1 && things.healers >= 2, 'the magic gear is a grimoire and a thing that gives a Gift Die; the healing potions heal by their dice', { grimoires: things.grimoires, giveDie: things.giveDie, healers: things.healers })
  p.check(things.filed && things.sealed === things.items && things.api === things.items, "they stand in the Items folder's subfolders, every digest matching", things)
  // Build stamps every Gift ability table with the read format that keeps bold and paragraphs; one with
  // its stamp taken away (as an older version built it) raises the GM's notice, and the stamp put back
  // clears it.
  const stamp = await page.evaluate(async (wt) => {
    const { RICH_FAMILIES, RICH_FORMAT, noticeStaleRich } = await import(wt)
    const rich = game.tables.filter(t => RICH_FAMILIES.includes(t.getFlag('pumpkin-coach', 'family')) && t.getFlag('pumpkin-coach', 'rulebook'))
    const stamped = rich.filter(t => t.getFlag('pumpkin-coach', 'rulebook')?.format === RICH_FORMAT).length
    const one = rich[0]
    const shown = () => [...document.querySelectorAll('#notifications .notification')].filter(n => n.textContent.includes('Pumpkin Coach:')).length
    const before = shown()
    const clean = noticeStaleRich()
    await one.unsetFlag('pumpkin-coach', 'rulebook.format')
    const flagged = noticeStaleRich()
    // Until its notice shows (Foundry review #9: a fixed 300 ms).
    await globalThis.__pcUntil(() => shown() > before, 3000)
    const toasts = shown() - before
    await one.setFlag('pumpkin-coach', 'rulebook.format', RICH_FORMAT)
    const after = noticeStaleRich()
    for (const n of document.querySelectorAll('#notifications .notification')) if (n.textContent.includes('Pumpkin Coach:')) n.remove()
    return { rich: rich.length, stamped, clean, flagged, toasts, after }
  }, wt)
  p.check(stamp.rich >= 22 && stamp.stamped === stamp.rich && stamp.clean === 0, 'Build stamps every Gift ability table with the format that keeps bold and paragraphs', stamp)
  p.check(stamp.flagged === 1 && stamp.toasts >= 1 && stamp.after === 0, 'a Gift ability table without the stamp raises the notice to build again, and the stamp clears it', stamp)

  // The magic gear's Gift Die thing reads whole: its text wraps round a picture on the page.
  const repaired = await page.evaluate((id) => {
    const src = game.items.find(i => i.getFlag('pumpkin-coach', 'rulebook')?.table === 'magic-gear' && i.system.giftDie)
    const ends = html => /[.!?]["')\]]*$/.test(String(html ?? '').replace(/<[^>]*>/g, ' ').trim())
    const copy = game.actors.get(id)?.items.contents[0]
    return { whole: Boolean(src) && ends(src.system.description), copied: Boolean(copy) && copy.system.description === src?.system.description, named: Boolean(copy?.name.endsWith('Renamed Garment')) }
  }, cut?.id)
  p.check(repaired.whole, "the magic gear's Gift Die thing, whose text wraps round a picture, ends its last sentence", repaired)
  p.check(Boolean(cut) && cut.chars >= 40 && repaired.copied && repaired.named, 'a copy a Princess carries with that text cut short is brought up to date by Build, keeping its name', { cut, ...repaired })

  // The Rulebook compendium after the Build.
  const book = await page.evaluate(async ({ wj, bp, uuid, tag }) => {
    const { rulebookPack, worldRulebook, SHEET_CLASS } = await import(wj)
    const { bookPages } = await import(bp)
    const pack = rulebookPack()
    const pages = await worldRulebook()
    const paths = Object.fromEntries(['core', 'dragon', 'bog'].map(id => [id, String(game.settings.get('pumpkin-coach', { core: 'rulebook-pdf', dragon: 'dragon-pdf', bog: 'bog-pdf' }[id])).trim()]))
    const want = Object.fromEntries(Object.keys(paths).map(id => [id, bookPages(id).length]))
    const got = Object.fromEntries(Object.keys(paths).map(id => [id, pages.filter(pg => pg.book === id).length]))
    return {
      exists: Boolean(pack),
      locked: pack?.locked ?? null,
      players: pack?.ownership?.PLAYER ?? null,
      // Each page's default for players (the core book's sections shown; its whole book and adventure,
      // and the other books, hidden), as the Build sets a new page.
      shown: pages.every(pg => pg.shown === (pg.book === 'core' && pg.section !== 'book' && !String(pg.section).startsWith('adventure:'))),
      entries: pack ? (await pack.getDocuments()).length : 0,
      want,
      got,
      keys: new Set(pages.map(pg => pg.key)).size === pages.length,
      sheets: pages.every(pg => pg.sheet === SHEET_CLASS),
      files: pages.every(pg => pg.src === paths[pg.book]),
      kept: (await fromUuid(uuid))?.name === `${tag} renamed`
    }
  }, { wj, bp, uuid: renamed.uuid, tag: PROBE_TAG })
  p.check(book.exists && book.locked === true && book.players === 'OBSERVER', 'Build makes the Rulebook compendium, locked, open to players page by page', { exists: book.exists, locked: book.locked, players: book.players })
  p.check(book.shown, "players read the core book's sections, not its whole book or its adventure, and nothing of the other books", { shown: book.shown })
  p.check(book.entries === 3 && JSON.stringify(book.got) === JSON.stringify(book.want) && book.keys, 'one entry per book, a page per section and the whole book, none doubled', { entries: book.entries, want: book.want, got: book.got })
  p.check(book.sheets && book.files, "every page opens with this system's sheet, on its book's PDF as set", { sheets: book.sheets, files: book.files })
  p.check(book.kept, 'a page the GM renamed is kept by the Build', book.kept)

  // Put the row back: the table reads as the book's again.
  await page.evaluate(({ id, row, was }) => game.tables.get(id).results.get(row).update(was), edited)
  const restored = await page.evaluate(async ({ wt, id }) => (await import(wt)).tableStatus(game.tables.get(id)), { wt, id: edited.id })
  p.check(restored !== 'keep', 'with the row put back, the table is the book\'s again (Build may replace it)', restored)

  // A book whose PDF cannot be opened (#17): the dragon book's path set to a file that is not there (put
  // back after). The read still ends, the book named as failed and its rows unread; the others are read.
  // In the window, Read names it on its row and in a warning. The browser's failed fetch of that one
  // file is the only console error forgiven.
  const missingName = `missing-${PROBE_TAG.replace(/\W+/g, '')}.pdf`
  const dragonWas = await forceSetting(p, page, 'dragon-pdf', `pumpkin-coach/${missingName}`)
  const lost = await page.evaluate(async () => {
    try {
      const { tables, sources, failed } = await game.pumpkinCoach.readRulebookTables()
      const inBook = (t, book) => (t.refs ?? []).length > 0 && t.refs.every(r => r.source === book)
      const gift = tables.find(t => t.gift && inBook(t, 'dragon'))
      return {
        threw: false,
        failed: Object.keys(failed ?? {}),
        sources: Object.keys(sources ?? {}),
        core: tables.some(t => (t.refs ?? []).some(r => r.source === 'core') && t.rows.length > 0),
        gift: gift ? { rows: gift.rows.length, unread: gift.unread?.length ?? 0 } : null
      }
    } catch {
      return { threw: true, failed: [], sources: [] }
    }
  })
  p.check(!lost.threw && lost.failed.includes('dragon') && !lost.sources.includes('dragon') && lost.sources.includes('core'), 'a book whose PDF cannot be opened is named as failed, and the read still ends with the others read', lost)
  p.check(lost.core && lost.gift?.rows === 0 && lost.gift.unread > 0, "the core book's tables have their rows; a Gift table of the failed book has none, its rows unread", { core: lost.core, gift: lost.gift })
  await sidebarTab(page, 'tables')
  await page.locator('#sidebar .pumpkin-coach-import-open').first().click({ timeout: scaled(15000) })
  await app.waitFor({ state: 'visible', timeout: scaled(15000) })
  await page.evaluate(() => ui.notifications.clear())
  await app.locator('button[data-action="read"]').click()
  const named = await until(page, () => {
    const root = document.getElementById('pumpkin-coach-import')
    const row = root?.querySelector('input[name="dragon-pdf"]')?.closest('.pc-book')
    const tail = (key, slot) => game.i18n.localize(key).split(slot).map(s => s.trim()).filter(Boolean).at(-1) ?? ''
    const onRow = Boolean(row) && [...row.querySelectorAll('.pc-warning')].some(w => w.textContent.includes(tail('PUMPKINCOACH.Import.BookFailed', '{book}')))
    if (!onRow) return null
    return { row: onRow, notice: [...document.querySelectorAll('#notifications .notification.warning')].some(n => n.textContent.includes(tail('PUMPKINCOACH.Import.BooksFailed.one', '{books}'))) }
  }, null, { timeout: READ_MS, every: 500 })
  p.check(named?.row && named.notice, "the window's Read names the book that could not be opened on its row, and warns", named)
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-import')?.close())
  await page.evaluate((was) => game.settings.set('pumpkin-coach', 'dragon-pdf', was), dragonWas)
  await page.waitForTimeout(scaled(1000))
  // The 404 of the missing file, logged by the browser for each read: expected, so not a failure.
  for (let i = p.errors.length - 1; i >= 0; i--) if (p.errors[i].includes(missingName)) p.errors.splice(i, 1)
  await page.evaluate(() => { delete globalThis.__pcReadTables })
} catch (err) {
  await p.threw(err)
}
await p.finish()
