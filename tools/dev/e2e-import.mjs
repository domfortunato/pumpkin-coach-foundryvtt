#!/usr/bin/env node
/* global game, document, foundry */
// dev:import: the import window on the GM's three books, from the button at the foot of the Rollable
// Tables sidebar. Read finds every catalogued table complete (nothing missing, nothing unread,
// nothing doubled); a Build over the built world replaces each table in place (no new table, the same
// documents, digests that match their rows); and a table the GM has edited is shown kept, locked and
// unticked, and is left as the GM made it by the next Build. The edited row is put back afterwards.
// Counts and keys only: nothing read from the books is printed.
import { PROBE_TAG, systemScript, probe, scaled, sidebarTab, until } from './lib.mjs'

const p = probe('dev:import', { watchdogMs: 420000 })
const READ_MS = 150000
try {
  const page = await p.gmPage()
  const cat = systemScript('rulebook/catalogue.mjs')
  const wt = systemScript('rulebook/world-tables.mjs')

  // The read itself, through the API: every table complete.
  const read = await page.evaluate(async () => {
    const { tables, sources } = await game.pumpkinCoach.readRulebookTables()
    return {
      sources: Object.fromEntries(Object.entries(sources).map(([id, s]) => [id, s.pages])),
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

  // The window, from the sidebar's button: Read, then Build with everything it allows.
  await sidebarTab(page, 'tables')
  const opener = page.locator('#sidebar .pumpkin-coach-import-open').first()
  await opener.waitFor({ state: 'visible', timeout: scaled(15000) })
  p.check(true, 'the Rollable Tables sidebar has the import button for the GM')
  await opener.click()
  const app = page.locator('#pumpkin-coach-import')
  await app.waitFor({ state: 'visible', timeout: scaled(15000) })
  const paths = await app.locator('input[type="text"], input:not([type])').evaluateAll(els => els.filter(e => /\.pdf$/i.test(e.value)).length)
  p.check(paths === 3, 'the window shows the three books\' paths', paths)
  await app.locator('button[data-action="read"]').click()
  const shown = await until(page, () => {
    const root = document.getElementById('pumpkin-coach-import')
    const boxes = root ? [...root.querySelectorAll('input[name^="build-"]')] : []
    return boxes.length && !root.querySelector('button[data-action="read"]')?.disabled
      ? { boxes: boxes.length, locked: boxes.filter(b => b.disabled).length, ticked: boxes.filter(b => b.checked).length }
      : null
  }, null, { timeout: READ_MS, every: 500 })
  p.check(shown?.boxes === read.tables, `Read shows every table for review (${shown?.boxes})`, shown)
  p.check(shown?.locked === 1, "exactly the GM's edited table is locked as kept", shown?.locked)
  p.check(shown?.ticked === read.tables - 1, 'every other table is ticked to build', shown?.ticked)

  await app.locator('button[type="submit"]').click()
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
  await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-import')?.close())

  // Put the row back: the table reads as the book's again.
  await page.evaluate(({ id, row, was }) => game.tables.get(id).results.get(row).update(was), edited)
  const restored = await page.evaluate(async ({ wt, id }) => (await import(wt)).tableStatus(game.tables.get(id)), { wt, id: edited.id })
  p.check(restored !== 'keep', 'with the row put back, the table is the book\'s again (Build may replace it)', restored)
} catch (err) {
  await p.threw(err)
}
await p.finish()
