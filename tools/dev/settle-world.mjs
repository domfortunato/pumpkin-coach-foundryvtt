#!/usr/bin/env node
/* global game, foundry, document */
// Settle a probe world before its snapshot is taken, so every probe starts from a world set up as a
// Game Master would have it: join as the Gamemaster, check the world runs this system,
// point each book's setting at the GM's PDF in the `pumpkin-coach` folder of the
// user data, build the tables, the books' characters and their magic items through the import window
// (Read, every box ticked, Build) when any is missing, and the Rulebook compendium when it is (a
// world built before it), then wait until the world stops changing (its documents and world settings read the
// same for five seconds running).
//
//   FOUNDRY_URL=http://<host>:<port> node tools/dev/settle-world.mjs
//
// It refuses a world that still holds a probe's leftovers (a document named with PROBE_TAG, or a combat
// with a combatant so named), since a snapshot of it would hand them to every later run. It prints
// counts only, never the books' text.
import { PROBE_TAG, SYSTEM_ID, VIEWPORT, dismissChrome, ensureRulebook, joinAs, systemScript, scaled, until, watchPage } from './lib.mjs'
import { chromium } from 'playwright'

const QUIET_MS = 5000
const SETTLE_MS = 120000
const BUILD_MS = 240000
const LIMIT = scaled(SETTLE_MS + BUILD_MS + 180000)
const timer = setTimeout(() => { console.error(`  FAIL  settle-world exceeded ${LIMIT}ms: treating as a hang`); process.exit(1) }, LIMIT)

/**
 * Every catalogued table, and which of them the world has no built table for; and every adventure of
 * stat blocks, and which of them has no character built (rulebook/world-actors.mjs); and how many of
 * the books' magic items are built (rulebook/world-items.mjs: none means a world built before them).
 */
const tableState = (page) => page.evaluate(async (cat) => {
  const { ALL_SPECS, MONSTER_SPECS, specKey } = await import(cat)
  const api = game.pumpkinCoach
  const missing = ALL_SPECS.filter(s => !api.worldTableByKey(specKey(s)))
  const built = new Set(api.worldCharacters().map(c => c.adventure))
  const adventures = MONSTER_SPECS.filter(s => !built.has(s.key))
  return { specs: ALL_SPECS.length, missing: missing.length, adventures: MONSTER_SPECS.length, unbuilt: adventures.length, characters: api.worldCharacters().length, items: api.worldItems().length }
}, systemScript('rulebook/catalogue.mjs'))

const browser = await chromium.launch()
let settled = false
try {
  const page = await (await browser.newContext({ viewport: VIEWPORT })).newPage()
  const { errors } = watchPage(page)
  await joinAs(page)

  const system = await page.evaluate(() => game.system.id)
  if (system !== SYSTEM_ID) throw new Error(`the world runs ${system}, not ${SYSTEM_ID}`)

  // What lib.mjs sweep deletes: a combat, which has no name, by its combatants (Foundry review #10).
  const leftovers = await page.evaluate((tag) => {
    const named = d => d.name?.includes(tag) || d.speaker?.alias?.includes(tag) || String(d.flavor ?? '').includes(tag)
    return [...game.actors, ...game.items, ...game.scenes, ...game.users, ...game.messages, ...game.tables, ...game.macros, ...game.folders].filter(named).length +
      game.combats.filter(c => c.combatants.some(named)).length
  }, PROBE_TAG)
  if (leftovers) throw new Error(`the world holds ${leftovers} probe leftover(s), so it is no baseline`)

  // The books: each source's setting at its PDF in the data folder, the supplements told apart by name.
  const books = await page.evaluate(async (cat) => {
    const { SOURCES } = await import(cat)
    const FP = foundry.applications.apps.FilePicker.implementation
    const listing = await FP.browse('data', 'pumpkin-coach').catch(() => ({ files: [] }))
    const pdfs = (listing.files ?? []).filter(f => /\.pdf$/i.test(f))
    const pick = {
      dragon: pdfs.find(f => /dragon/i.test(f)),
      bog: pdfs.find(f => /bog/i.test(f))
    }
    pick.core = pdfs.find(f => f !== pick.dragon && f !== pick.bog)
    const set = {}
    for (const [id, source] of Object.entries(SOURCES)) {
      const path = pick[id] ? decodeURIComponent(pick[id]) : ''
      if (!path) continue
      if (game.settings.get('pumpkin-coach', source.settings.pdf) !== path) await game.settings.set('pumpkin-coach', source.settings.pdf, path)
      set[id] = true
    }
    return { found: pdfs.length, set: Object.keys(set).sort() }
  }, systemScript('rulebook/catalogue.mjs'))
  console.log(`  note  ${books.found} PDF(s) in the pumpkin-coach data folder; settings point at: ${books.set.join(', ') || 'none'}`)
  if (!books.set.includes('core')) throw new Error('no core rulebook PDF in the pumpkin-coach data folder: the probes need the GM\'s books (the staged copy\'s Data/pumpkin-coach)')

  let tables = await tableState(page)
  if (tables.missing || tables.unbuilt || !tables.items) {
    console.log(`  note  ${tables.missing} of ${tables.specs} tables, ${tables.unbuilt} of ${tables.adventures} adventures' characters and ${tables.items ? 'none' : 'all'} of the magic items not built: reading and building them through the import window`)
    // The welcome opens on ready and can land after the join's sweep of windows, over the import's
    // buttons: clear the windows again, then bring the import forward.
    await page.waitForTimeout(scaled(1500))
    await dismissChrome(page)
    await page.evaluate(async () => {
      await game.pumpkinCoach.openImport()
      foundry.applications.instances.get('pumpkin-coach-import')?.bringToFront()
    })
    const app = page.locator('#pumpkin-coach-import')
    // A click the pointer cannot make (on two older-build boxes, 2026-12-01, Select all after a Read
    // timed out with nothing said) is told, with what lies over the button, and then made in the page:
    // settling is setup, not a test of the window.
    const click = async (what, locator) => {
      try {
        await locator.click({ timeout: scaled(15000) })
      } catch (err) {
        const why = String(err?.message ?? err).split('\n')[0]
        const seen = await locator.evaluate(el => {
          const r = el.getBoundingClientRect()
          const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          const over = top === el || el.contains(top) ? 'itself' : `${top?.tagName ?? '?'}#${top?.id ?? ''}.${String(top?.className ?? '').split(' ').slice(0, 3).join('.')}`
          return { box: [r.x, r.y, r.width, r.height].map(Math.round), viewport: [window.innerWidth, window.innerHeight], disabled: el.disabled, over }
        }).catch(e => ({ gone: String(e?.message ?? e).split('\n')[0] }))
        console.log(`  note  the import window's ${what} button took no pointer click (${why}): ${JSON.stringify(seen)}; clicked in the page instead`)
        const done = await locator.evaluate(el => { if (el.disabled) return false; el.click(); return true }).catch(() => false)
        if (!done) throw new Error(`the import window's ${what} button could not be clicked: ${why}`)
      }
    }
    await click('Read', app.locator('button[data-action="read"]'))
    const read = await until(page, () => {
      const root = document.getElementById('pumpkin-coach-import')
      return root && root.querySelectorAll('input[name^="build-"]').length > 0 && !root.querySelector('button[data-action="read"]')?.disabled
    }, null, { timeout: BUILD_MS / 2, every: 500 })
    if (!read) throw new Error('the import window never showed the tables it read')
    await click('Select all', app.locator('button[data-action="selectAll"]'))
    await click('Build', app.locator('button[type="submit"]'))
    await until(page, async (cat) => {
      const { ALL_SPECS, MONSTER_SPECS, specKey } = await import(cat)
      const api = game.pumpkinCoach
      const built = new Set(api.worldCharacters().map(c => c.adventure))
      return ALL_SPECS.every(s => api.worldTableByKey(specKey(s))) && MONSTER_SPECS.every(s => built.has(s.key)) && api.worldItems().length > 0
    }, systemScript('rulebook/catalogue.mjs'), { timeout: BUILD_MS / 2, every: 1000 })
    await page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-import')?.close())
    tables = await tableState(page)
  }
  console.log(`  note  ${tables.specs - tables.missing} of ${tables.specs} tables built; ${tables.characters} characters in ${tables.adventures - tables.unbuilt} of ${tables.adventures} adventures; ${tables.items} magic items`)
  if (tables.missing) throw new Error(`${tables.missing} of ${tables.specs} catalogued tables are still not built`)
  if (tables.unbuilt) throw new Error(`${tables.unbuilt} of ${tables.adventures} adventures still have no characters built`)
  if (!tables.items) throw new Error("the books' magic items are still not built")
  // The Rulebook compendium (rulebook/world-journal.mjs): a world built before it has none; it needs
  // no Read, only the books' paths.
  const rulebook = await ensureRulebook(page)
  console.log(`  note  ${rulebook} pages in the Rulebook compendium`)
  if (!rulebook) throw new Error('the Rulebook compendium is still not built')

  // The world's state, cheaply: how many of each document, and every world setting's value.
  const state = () => page.evaluate(() => JSON.stringify({
    docs: ['actors', 'items', 'journal', 'scenes', 'tables', 'folders', 'macros', 'messages', 'playlists', 'cards', 'users']
      .map((c) => game[c]?.size ?? 0),
    settings: [...game.settings.storage.get('world')?.values?.() ?? game.settings.storage.get('world') ?? []]
      .map((s) => `${s.key}=${typeof s.value === 'string' ? s.value : JSON.stringify(s.value)}`).sort()
  }))
  const deadline = Date.now() + scaled(SETTLE_MS)
  let last = await state()
  let quietSince = Date.now()
  while (Date.now() < deadline) {
    await page.waitForTimeout(1000)
    const now = await state()
    if (now !== last) { last = now; quietSince = Date.now(); continue }
    if (Date.now() - quietSince >= QUIET_MS) { settled = true; break }
  }
  const out = await page.evaluate(() => ({
    world: game.world.id, core: game.version, system: `${game.system.id} ${game.system.version}`
  }))
  console.log(`${process.env.FOUNDRY_URL}: ${out.world} on Foundry ${out.core}, ${out.system}; ` +
    `${settled ? `quiet for ${QUIET_MS / 1000} s` : `still changing after ${SETTLE_MS / 1000} s`}`)
  if (!settled) console.error('  FAIL  the world never went quiet, so this is no baseline')
  if (errors.length) console.log(`  note  console errors while settling: ${errors.length}`)
} catch (err) {
  console.error(`  FAIL  settle-world: ${String(err?.message ?? err).split('\n')[0]}`)
  settled = false
} finally {
  clearTimeout(timer)
  await browser.close()
}
process.exit(settled ? 0 : 1)
