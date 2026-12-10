#!/usr/bin/env node
/* global game, foundry, CONFIG */
// dev:setup: what every other probe assumes. The world runs this system,
// its API, settings and Princess sheet are registered, its files are served, each book's setting
// names a PDF the server serves, every catalogued table is built and flagged, and the world holds no
// probe leftovers. A red here explains the reds in every other probe.
import { SYSTEM_ID, systemScript, probe, sweep } from './lib.mjs'

const p = probe('dev:setup', { watchdogMs: 180000 })
try {
  const page = await p.gmPage()
  const swept = await sweep(page)
  p.check(true, `joined as the Gamemaster (${swept} leftover probe document(s) swept)`)

  const r = await page.evaluate((id) => {
    const sheetOf = (doc, type, name) => Object.values(CONFIG[doc].sheetClasses?.[type] ?? {}).find(s => s.id === `${id}.${name}`)
    const sheets = { princess: sheetOf('Actor', 'character', 'PrincessSheet'), npc: sheetOf('Actor', 'npc', 'NpcSheet'), item: sheetOf('Item', 'item', 'PumpkinItemSheet'), feature: sheetOf('Item', 'feature', 'PumpkinItemSheet') }
    return {
      core: game.version,
      system: game.system.id,
      version: game.system.version,
      api: Object.keys(game.pumpkinCoach ?? {}).sort(),
      settings: [...game.settings.settings.keys()].filter(k => k.startsWith(`${id}.`)).map(k => k.slice(id.length + 1)).sort(),
      sheets: Object.fromEntries(Object.entries(sheets).map(([k, s]) => [k, Boolean(s?.default)])),
      models: { actor: Object.keys(CONFIG.Actor.dataModels ?? {}).sort(), item: Object.keys(CONFIG.Item.dataModels ?? {}).sort() },
      types: { actor: game.documentTypes.Actor.filter(t => t !== 'base').sort(), item: game.documentTypes.Item.filter(t => t !== 'base').sort() },
      template: Boolean(game.system.template ?? game.template),
      queries: Object.keys(CONFIG.queries ?? {}).filter(k => k.startsWith(`${id}.`)).length
    }
  }, SYSTEM_ID)
  console.log(`  note  Foundry ${r.core}, ${r.system} ${r.version}`)
  p.check(r.system === SYSTEM_ID, `the world runs the ${SYSTEM_ID} system`, r.system)
  p.check(r.types.actor.join() === 'character,npc,pile,randomMonster' && r.types.item.join() === 'feature,item,spell' && r.models.actor.join() === r.types.actor.join() && r.models.item.join() === r.types.item.join(),
    'its types are character, npc, pile (Item Piles), randomMonster (never stored), item, feature and spell, each with a data model', { types: r.types, models: r.models })
  const API = ['createBlankPrincess', 'createPrincess', 'openGenerator', 'openImport', 'openMarket', 'offerItem', 'PrincessSheet', 'printPrincess', 'readRulebookTables', 'worldTableByKey']
  p.check(API.every(k => r.api.includes(k)), 'the API is published on ready', API.filter(k => !r.api.includes(k)))
  const SETTINGS = ['rulebook-pdf', 'dragon-pdf', 'bog-pdf', 'chargen', 'player-chargen', 'one-shot', 'start-level', 'sheet-tooltips', 'sheet-popout', 'sheet-rail', 'market', 'player-market', 'give', 'change-log']
  p.check(SETTINGS.every(k => r.settings.includes(k)), 'one setting per feature, and a path per book, are registered', SETTINGS.filter(k => !r.settings.includes(k)))
  p.check(Object.values(r.sheets).every(Boolean), 'the Princess, character and item sheets are registered, each the default of its type', r.sheets)
  p.check(r.queries >= 4, "the offer's user queries are registered", r.queries)

  // The system's own files, and the books' PDFs the settings name.
  const served = await page.evaluate(async (id) => {
    const mod = game.system
    const fonts = ['fonts/display.ttf', 'fonts/body.woff2']
    const files = [...(mod.esmodules ?? []), ...[...(mod.styles ?? [])].map(s => s.src ?? s), ...[...(mod.languages ?? [])].map(l => l.path), ...fonts]
      .map(f => foundry.utils.getRoute(`systems/${id}/${String(f).replace(/^systems\/[^/]+\//, '')}`))
    const status = async (url) => (await fetch(url, { method: 'HEAD' })).status
    const own = await Promise.all(files.map(async f => [f, await status(f)]))
    const books = {}
    for (const key of ['rulebook-pdf', 'dragon-pdf', 'bog-pdf']) {
      const path = game.settings.get(id, key)
      books[key] = path ? await status(foundry.utils.getRoute(path)) : 'unset'
    }
    return { own: own.filter(([, s]) => s !== 200).map(([f, s]) => `${s} ${f}`), count: own.length, books }
  }, SYSTEM_ID)
  p.check(served.count >= 5 && served.own.length === 0, `the system's scripts, styles, language file and fonts are served (${served.count})`, served.own)
  p.check(Object.values(served.books).every(s => s === 200), "each book's setting names a PDF the server serves", served.books)

  // Every catalogued table built, flagged with its key and the digest of its rows as built.
  const t = await page.evaluate(async (cat) => {
    const { ALL_SPECS, specKey } = await import(cat)
    const api = game.pumpkinCoach
    const built = ALL_SPECS.map(s => api.worldTableByKey(specKey(s)))
    return {
      specs: ALL_SPECS.length,
      built: built.filter(Boolean).length,
      empty: built.filter(b => b && !b.results.size).length,
      unhashed: built.filter(b => b && !b.getFlag('pumpkin-coach', 'rulebook')?.hash).length,
      gifts: built.filter(b => b?.getFlag('pumpkin-coach', 'gift')).length
    }
  }, systemScript('rulebook/catalogue.mjs'))
  p.check(t.specs >= 50, `the catalogue lists the books' tables (${t.specs})`, t.specs)
  p.check(t.built === t.specs, `every catalogued table is built in the world (${t.built}/${t.specs})`, t.built)
  p.check(t.empty === 0, 'no built table is empty', t.empty)
  p.check(t.unhashed === 0, 'every built table carries the digest of its rows', t.unhashed)
  p.check(t.gifts === 33, 'each of the eleven Gifts has its three tables, found by flags (33)', t.gifts)
} catch (err) {
  await p.threw(err)
}
await p.finish()
