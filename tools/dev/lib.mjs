/* global CONFIG, game, ui, foundry, document, globalThis, location, Event */
// Helpers for the browser probes in tools/dev (e2e-*.mjs): each is a `dev:<name>` script in
// package.json, run against a Foundry world on this system
// enabled and the GM's books set and built (tools/dev/settle-world.mjs does both):
//
//   FOUNDRY_URL=http://<host>:<port> npm run dev:setup
//
// A probe prints one line per check and a summary line last, and exits 0 only when everything passed:
//
//   "  ok    <what>"  a check that passed     "  FAIL  <what>"  a check that failed
//   "PASS 7/7 checks on <url>" or "FAIL 6/7 checks on <url>"
//
// A probe that hangs is stopped by its watchdog, which says "exceeded <n>ms: treating as a hang".
// MB_TIME_SCALE (a number, default 1) stretches every wait and the watchdog, for slow machines: `until`
// scales its own timeout, as `globalThis.__pcUntil` and `globalThis.__pcSleep` do inside a page
// (pageHelpers), and a Playwright wait takes scaled(n). A wait for something to show is an until on it;
// a fixed sleep is only for a check that nothing happens.
// MB_SHOTS is where screenshots of a failure go (default tools/dev/out).
//
// The rules every probe keeps:
// - It prints no text from the books: counts, keys and the system's own words only. A failing
//   check says what it saw as a number or a key, never a row (CLAUDE.md, "Content policy").
// - It leaves the world as it found it: whatever it makes carries PROBE_TAG in its name, so `sweep`
//   removes what a probe that died left behind. It never deletes or edits the built tables.

import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

export const FOUNDRY_URL = (process.env.FOUNDRY_URL ?? '').replace(/\/$/, '')
if (!FOUNDRY_URL) {
  console.error('FOUNDRY_URL is required: the Foundry server to probe, e.g. FOUNDRY_URL=http://<host>:30000')
  process.exit(2)
}
export const SYSTEM_ID = 'pumpkin-coach'
/** Foundry's minimum supported resolution; below it, it logs a console error. */
export const VIEWPORT = { width: 1600, height: 1000 }
export const TIME_SCALE = Math.max(1, Number(process.env.MB_TIME_SCALE) || 1)
export const SHOTS = process.env.MB_SHOTS ?? path.resolve('tools/dev/out')
/** In the name of everything a probe creates. */
export const PROBE_TAG = '[pc-probe]'

export const scaled = (ms) => Math.round(ms * TIME_SCALE)

/**
 * One probe's checks and summary line.
 *
 *   const p = probe('dev:setup')
 *   p.check(cond, 'what was expected', 'what was seen instead')
 *   await p.finish()   // runs the cleanups, prints the summary, closes the browser, exits
 */
export function probe (label, { watchdogMs = 300000 } = {}) {
  let passed = 0
  let total = 0
  const errors = []
  const warnings = []
  let browser = null
  const pages = []
  const cleanups = []

  const check = (cond, what, seen) => {
    total++
    if (cond) {
      passed++
      console.log(`  ok    ${what}`)
    } else {
      console.log(`  FAIL  ${what}${seen === undefined ? '' : ` (saw: ${typeof seen === 'string' ? seen : JSON.stringify(seen)})`}`)
    }
    return Boolean(cond)
  }

  const summary = () => {
    const good = passed === total && total > 0
    console.log(`\n${good ? 'PASS' : 'FAIL'} ${passed}/${total} checks on ${FOUNDRY_URL} (${label})`)
    return good
  }

  // A cleanup that throws has left something of the probe's in the world, so it fails the run as a
  // check would; the rest still run (Foundry review #8: it had been a note, and the probe could pass).
  async function runCleanups () {
    while (cleanups.length) {
      const fn = cleanups.pop()
      try { await fn() } catch (err) { check(false, `a cleanup ran without throwing: ${String(err?.message ?? err).split('\n')[0]}`) }
    }
  }

  // A hang is the worst failure: it costs the run its time and says nothing. Undo what can be undone,
  // close the browser (a parked GM session would disturb the next probe) and exit with what was seen.
  const ms = scaled(watchdogMs)
  const timer = setTimeout(async () => {
    console.log(`  FAIL  ${label} exceeded ${ms}ms: treating as a hang`)
    total++
    await Promise.race([runCleanups(), new Promise(resolve => setTimeout(resolve, 5000))]).catch(() => {})
    await Promise.race([browser?.close(), new Promise(resolve => setTimeout(resolve, 2000))]).catch(() => {})
    summary()
    process.exit(1)
  }, ms)
  timer.unref()

  async function newPage () {
    browser ??= await chromium.launch()
    const page = await (await browser.newContext({ viewport: VIEWPORT })).newPage()
    watchPage(page, errors, warnings)
    pages.push(page)
    return page
  }

  return {
    check,
    errors,
    warnings,
    /** Something to undo however the probe ends; run last-registered first. */
    cleanup: (fn) => cleanups.push(fn),
    /** A browser page joined to the world as the Gamemaster, watched for errors. */
    async gmPage () {
      const page = await newPage()
      await joinAs(page)
      return page
    },
    /** Another page, in its own browser context (its own session), joined as the named user. */
    async pageAs (name) {
      const page = await newPage()
      await joinAs(page, name)
      // Log this user out before anything deletes it. A probe's temporary user is deleted by a cleanup
      // registered before this page opened, and cleanups run last-first, so this runs ahead of it: close
      // the page, then wait until another page sees the user go inactive. Foundry 14.371's server keeps a
      // user deleted while connected in its active-user list until it restarts, and every /join after that
      // throws (2026-11-27; 14.370 pruned it).
      cleanups.push(async () => {
        await page.context().close().catch(() => {})
        const other = pages.find(pg => pg !== page && !pg.isClosed())
        if (!other) return
        // A failed watch counts as still active: deleting a user the server still lists is what breaks /join.
        const gone = await until(other, (n) => game.users.getName(n)?.active !== true, name, { timeout: 15000 }).catch(() => false)
        if (!gone) console.log(`  note  cleanup: ${name} still shows as active after its page closed; left for the next run's sweep`)
      })
      return page
    },
    /** A screenshot into SHOTS, named for the probe; never fails the probe. */
    async shot (page, name) {
      try {
        fs.mkdirSync(SHOTS, { recursive: true })
        const file = path.join(SHOTS, `${label.replace(/[^a-z0-9-]+/gi, '_')}-${name}.png`)
        await page.screenshot({ path: file })
        console.log(`  note  screenshot ${file}`)
      } catch (err) { console.log(`  note  no screenshot: ${String(err?.message ?? err).split('\n')[0]}`) }
    },
    /** Record a thrown error as a failed check, with a screenshot of every page. */
    async threw (err) {
      const lines = String(err?.message ?? err).split('\n')
      check(false, `the probe ran to the end without throwing: ${err?.name ?? 'Error'}: ${lines[0]}`)
      // Playwright's call log (what it waited for, what was in the way) follows the first line
      for (const l of lines.slice(1, 12)) if (l.trim()) console.log(`        ${l.trim()}`)
      for (const [i, page] of pages.entries()) if (!page.isClosed()) await this.shot(page, `threw-${i}`)
    },
    async finish () {
      clearTimeout(timer)
      await runCleanups()
      if (errors.length) {
        console.log('\nconsole errors:')
        for (const e of errors.slice(0, 10)) console.log(`  ${e}`)
      }
      check(errors.length === 0, 'no console errors, page errors or missing system files', `${errors.length}, listed above`)
      // Every probe and every page: a deprecated call on any path would first show as a break in a later Foundry.
      const deprecated = systemWarnings(warnings)
      if (deprecated.length) {
        console.log('\ndeprecation warnings naming the system:')
        for (const w of deprecated.slice(0, 10)) console.log(`  ${w.split('\n')[0]}`)
      }
      check(deprecated.length === 0, 'no deprecation warning names the system', `${deprecated.length}, listed above`)
      await browser?.close().catch(() => {})
      process.exit(summary() ? 0 : 1)
    }
  }
}

/**
 * Console errors, page errors and any of this system's files that 404, minus what headless Chromium
 * and core always raise; warnings are kept apart (a probe checks the ones it cares about).
 */
export function watchPage (page, errors = [], warnings = []) {
  const ignore = [
    /requires a screen resolution/i,
    /hardware acceleration/i,
    // A race inside core's notification UI (it re-queries its own card after an animation).
    /Cannot set properties of null \(setting 'hidden'\)[\s\S]*#postNotification/,
    // A race inside core's journal sheet: its IntersectionObserver fires after the sheet has closed.
    /Cannot read properties of null \(reading 'querySelector'\)[\s\S]*JournalEntrySheet\._synchronizeSidebar/,
    // A fault inside core's editor element: a window popped out from the game window is first put back in
    // its place (ApplicationV2#_insertElement replaces it with itself), and an open editor's save on the way
    // out, closing it, runs its queued connectedCallback early; that rebuilds the editor's children and
    // updates the editor it has not yet destroyed, whose menu is gone (HTMLProseMirrorElement#save). Matched
    // by the frames below the four reported, so no other fault in the menu passes.
    /Cannot read properties of null \(reading 'replaceWith'\)[\s\S]*ProseMirrorMenu\.render[\s\S]*\._toggleDisabled[\s\S]*\.connectedCallback/
  ]
  const keep = (t) => !ignore.some(re => re.test(t))
  page.on('console', m => {
    const url = m.location()?.url ?? ''
    const where = url ? ` [${url.replace(FOUNDRY_URL, '')}]` : ''
    // A resource from another site that the box's network could not fetch is the network's
    // trouble: kept as a warning, never failed on. The system itself asks no other site for anything.
    const offsite = /^Failed to load resource: net::/.test(m.text()) && url && !url.startsWith(FOUNDRY_URL)
    if (m.type() === 'error' && offsite) warnings.push(`${m.text()}${where}`)
    else if (m.type() === 'error' && keep(m.text())) errors.push(`${m.text()}${where}`)
    else if (m.type() === 'warning') warnings.push(`${m.text()}${where}`)
  })
  page.on('pageerror', e => {
    const stack = String(e.stack ?? '').split('\n').slice(1).map(s => s.trim())
    const frames = stack.slice(0, 4).join(' <- ')
    const t = `pageerror: ${e.message}${frames ? `\n    at ${frames}` : ''}`
    // Four frames are reported; the patterns read them all.
    if (keep(`${t}\n${stack.join(' <- ')}`)) errors.push(t)
  })
  page.on('response', r => {
    if (r.status() === 404 && r.url().includes(`/systems/${SYSTEM_ID}/`)) errors.push(`404 ${r.url().replace(FOUNDRY_URL, '')}`)
  })
  return { errors, warnings }
}

/** Deprecation warnings that name this system (a deprecation's stack names the file that called it). */
export const systemWarnings = (warnings, since = 0) =>
  warnings.slice(since).filter(w => /pumpkin-coach/i.test(w) && /deprecat|since v?\d+|until v?\d+/i.test(w))

/**
 * Join as the Gamemaster (the role-4 user), or as the user named, whichever join form this build
 * draws: a typed `username` on 14.367 and 14.368, a `userId` dropdown from 14.369 (which disables a
 * user already in the world: that is waited out, since a parked session would skew the probe).
 * It installs the in-page helpers first (pageHelpers), so every page joined has them from its first load.
 */
export async function joinAs (page, name = null) {
  await pageHelpers(page)
  await page.goto(`${FOUNDRY_URL}/join`, { waitUntil: 'networkidle', timeout: scaled(60000) })
  const deadline = Date.now() + scaled(20000)
  for (;;) {
    await page.waitForSelector('select[name="userid" i] option[value]:not([value=""]), input[name="username"]',
      { state: 'attached', timeout: scaled(30000) })
    const r = await page.evaluate((name) => {
      const raw = globalThis.game?.users
      const users = raw?.contents ?? (Array.isArray(raw) ? raw : [])
      const user = name ? users.find(u => u.name === name) : users.find(u => u.role === 4)
      if (!user) return { picked: null }
      const id = user.id ?? user._id
      const select = document.querySelector('select[name="userid" i]')
      if (select) {
        const opt = [...select.options].find(o => o.value === id)
        if (!opt) return { picked: null }
        if (opt.disabled || user.active === true) return { busy: user.name }
        select.value = id
        select.dispatchEvent(new Event('change', { bubbles: true }))
        return { picked: user.name }
      }
      const field = document.querySelector('input[name="username"]')
      if (!field) return { picked: null }
      if (user.active === true) return { busy: user.name }
      field.value = user.name
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.dispatchEvent(new Event('change', { bubbles: true }))
      return { picked: user.name }
    }, name)
    if (r.picked) break
    if (!r.busy) throw new Error(`join: the world has no ${name ? `user "${name}"` : 'Gamemaster user'} to join as`)
    if (Date.now() > deadline) throw new Error(`join: "${r.busy}" already holds a session in this world (a parked tab or an orphaned probe browser)`)
    await page.waitForTimeout(2000)
    await page.goto(`${FOUNDRY_URL}/join`, { waitUntil: 'networkidle', timeout: scaled(60000) })
  }
  await page.locator('button[type="submit"][name="join"], form#join-game button[type="submit"]').first().click({ timeout: scaled(15000) })
  await waitReady(page, 'after the join')
}

/** Wait for game.ready and the system's API; on a timeout, say what the page showed. */
export async function waitReady (page, when) {
  try {
    await page.waitForFunction((id) => globalThis.game?.ready === true && (game.system.id !== id || Boolean(game.pumpkinCoach)),
      SYSTEM_ID, { timeout: scaled(90000) })
  } catch (err) {
    const shown = await page.evaluate(() => `${location.pathname}: ${document.title}: ${document.body?.innerText?.replace(/\s+/g, ' ').slice(0, 300)}`).catch(() => '?')
    throw new Error(`the world never became ready ${when}; the page showed ${shown}`)
  }
  await dismissChrome(page)
}

/** Tours, notifications and framed windows (the system's welcome) cover the page; clear them. */
export async function dismissChrome (page) {
  // The welcome opens by itself at each GM's login (a moment after ready): wait for it while it is
  // due, then close it; closing it leaves the world setting alone. Air Bladder's way.
  await page.evaluate(async () => {
    try {
      if (!globalThis.game?.pumpkinCoach?.welcomeDue?.()) return
      const get = () => foundry.applications.instances.get('pumpkin-coach-welcome')
      // joinAs installed __pcUntil (pageHelpers) before the page's first load; a page made another way
      // has none, and does not wait for the welcome.
      await globalThis.__pcUntil?.(get, 8000)
      await get()?.close({ animate: false })
    } catch { /* the setup page has no game */ }
  }).catch(() => {})
  await page.evaluate(async () => {
    try { for (const t of globalThis.game?.tours?.contents ?? []) if (t.status === 'in-progress') t.exit() } catch { /* no tours */ }
    document.querySelectorAll('.tour-overlay, .tour.active').forEach(e => e.remove())
    try { globalThis.ui?.notifications?.clear?.() } catch { /* pre-ready */ }
    document.querySelectorAll('#notifications > li').forEach(e => e.remove())
    for (const app of [...(globalThis.foundry?.applications?.instances?.values() ?? [])]) {
      if (app.hasFrame && app.rendered) await app.close({ animate: false }).catch(() => {})
    }
  }).catch(() => {})
}

/**
 * Poll in the page until fn(arg) returns a truthy value, or give up and return it falsy. `timeout` is
 * nominal: until scales it by MB_TIME_SCALE itself, so a caller passes a bare number, never scaled(n)
 * (that would stretch the wait by the square). Playwright's own waits do not scale: they take scaled(n).
 */
export async function until (page, fn, arg, { timeout = 15000, every = 150 } = {}) {
  const end = Date.now() + scaled(timeout)
  let v
  do {
    v = await page.evaluate(fn, arg)
    if (v) return v
    await page.waitForTimeout(every)
  } while (Date.now() < end)
  return v
}

const helped = new WeakSet()

/**
 * until() for code inside page.evaluate, which cannot reach Node's helpers: installed once per page (a
 * WeakSet keeps the pages done), every document the page loads from then on, reloads included, has
 * `globalThis.__pcUntil(fn, ms = 5000, every = 100)`. It awaits fn every `every` ms until fn gives a truthy
 * value or `ms` runs out, and returns the last value fn gave (a DOM node, say: wrap it in Boolean before it
 * goes into what evaluate returns). `ms` is nominal, as until's timeout is: scaled by MB_TIME_SCALE in the
 * page, so a caller passes a bare number, never scaled(n). `globalThis.__pcSleep(ms)` waits `ms`, scaled
 * the same way: for a check that nothing happens, or a moment to settle, never ahead of a read that
 * something did (an until is). joinAs calls this before its first load, so every page gmPage, pageAs and
 * settle-world make has both.
 */
export async function pageHelpers (page) {
  if (helped.has(page)) return
  helped.add(page)
  await page.addInitScript((scale) => {
    globalThis.__pcUntil = async (fn, ms = 5000, every = 100) => {
      const end = Date.now() + ms * scale
      let v
      while (!(v = await fn()) && Date.now() < end) await new Promise(resolve => setTimeout(resolve, every))
      return v
    }
    // Foundry review #9: the probes' bare sleeps had not been stretched by MB_TIME_SCALE.
    globalThis.__pcSleep = ms => new Promise(resolve => setTimeout(resolve, ms * scale))
  }, TIME_SCALE)
}

/**
 * Watch the page for `ms` for a notice of `type` whose words are game.i18n.format(key, data), and for
 * anything matching the `dialog` selector; returns { warned, asked }, each true if it was there at any
 * moment. It watches the whole window, stopping at neither, so a dialog that comes after the notice still
 * counts. `ms` is nominal, scaled here as until scales its timeout: a caller passes a bare number.
 */
export const watchWithin = (page, { notice: { type = 'warning', key, data = {} }, dialog }, ms) => page.evaluate(async ({ type, key, data, dialog, ms }) => {
  const want = game.i18n.format(key, data)
  let warned = false
  let asked = false
  const end = Date.now() + ms
  while (Date.now() < end) {
    warned ||= [...document.querySelectorAll(`#notifications .notification.${type}`)].some(n => (n.querySelector('p')?.textContent ?? n.textContent).trim() === want)
    asked ||= Boolean(document.querySelector(dialog))
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return { warned, asked }
}, { type, key, data, dialog, ms: scaled(ms) })

/**
 * Delete every chat message, Combat, Actor, world Item, Scene, RollTable, Macro, Folder and User a probe
 * made (PROBE_TAG in its name, or in the speaker's name or the flavor for a message: a card with no
 * speaker, such as the dashboard's damage roll, carries the tag only in what it is from; a combat, which
 * has no name, when a combatant carries it). Combats go before the actors and scenes they hold, folders
 * after what was in them (Foundry review #10: the folders, tables, macro and combats were left to each
 * probe's own cleanup, which a probe that died never ran). An actor in a probe's folder goes too, with
 * its cards (Foundry review #12: a Princess rolled whole carries a rolled name, not the tag, and one
 * whose cleanup was not yet registered when the probe died was left behind, out of its swept folder).
 * Returns how many went.
 */
export async function sweep (page) {
  return page.evaluate(async (tag) => {
    let n = 0
    const named = (d) => d.name?.includes(tag) || d.speaker?.alias?.includes(tag) || String(d.flavor ?? '').includes(tag)
    const mine = (d) => (d.documentName === 'Combat' ? d.combatants.some(named) : named(d))
    const filed = game.actors.filter(a => !named(a) && a.folder?.name?.includes(tag)).map(a => a.id)
    if (filed.length) {
      const held = new Set(filed)
      const cards = game.messages.filter(m => held.has(m.speaker?.actor) || held.has(m.getFlag('pumpkin-coach', 'chargen')?.actorId)).map(m => m.id)
      if (cards.length) await foundry.documents.ChatMessage.deleteDocuments(cards)
      await foundry.documents.Actor.deleteDocuments(filed)
      n += cards.length + filed.length
    }
    for (const coll of [game.messages, game.combats, game.actors, game.items, game.scenes, game.tables, game.macros, game.folders, game.users]) {
      // A user still shown as connected is left for a later sweep: Foundry 14.371 keeps a user deleted while
      // connected in its active-user list until it restarts, and every /join after that throws.
      const ids = coll.filter(d => mine(d) && !(coll === game.users && (d.id === game.user.id || d.active))).map(d => d.id)
      if (ids.length) {
        await coll.documentClass.deleteDocuments(ids)
        n += ids.length
      }
    }
    return n
  }, PROBE_TAG)
}

/** The route of one of the system's own script files, for `await import(...)` inside page.evaluate. */
export const systemScript = (rel) => `/systems/${SYSTEM_ID}/scripts/${rel}`

/**
 * The Rulebook compendium made when a world has none (a world settled before it; rulebook/
 * world-journal.mjs), and its pages' count.
 */
export const ensureRulebook = (page) => page.evaluate(async (wj) => {
  const { worldRulebook, writeRulebook } = await import(wj)
  if (!(await worldRulebook()).length) await writeRulebook()
  return (await worldRulebook()).length
}, systemScript('rulebook/world-journal.mjs'))

/**
 * Wait for a Rulebook page's viewer: the PDF viewer's address in an open journal of the Rulebook
 * pack, ending in `#page=<want>`; returns the page it opens at, or null.
 */
export const rulebookOpenAt = (page, want) => until(page, (want) => {
  const frames = [...document.querySelectorAll('iframe[src*="pdfjs/web/viewer.html"]')]
  const at = frames.map(f => Number(/#page=(\d+)$/.exec(f.getAttribute('src') ?? '')?.[1])).filter(Boolean)
  return at.includes(want) ? want : null
}, want, { timeout: 15000 })

/** Close every open sheet of the Rulebook pack's journals. */
export const closeRulebook = (page) => page.evaluate(async () => {
  for (const app of [...foundry.applications.instances.values()]) {
    if (app.document?.pack === 'world.pumpkin-coach-rulebook') await app.close({ animate: false }).catch(() => {})
  }
})

/**
 * A Princess rolled by the system's generator, named with PROBE_TAG, deleted (with her chat cards:
 * deleteWithCards) when the probe ends; `owner` (a user id) gets OWNER on her. Returns her id, or null.
 */
export async function rolledPrincess (p, page, name, { owner = null } = {}) {
  const id = await page.evaluate(async ({ name, owner }) => {
    const actor = await game.pumpkinCoach.createPrincess({ name, sheet: false })
    if (!actor) return null
    if (owner) await actor.update({ [`ownership.${owner}`]: 3 })
    return actor.id
  }, { name: `${PROBE_TAG} ${name}`, owner })
  if (id) p.cleanup(() => deleteWithCards(page, id))
  return id
}

/**
 * Delete an actor a probe made with the chat cards about her: those spoken as her, and her creation
 * cards (`flags.pumpkin-coach.chargen.actorId`). A card's speaker carries her name as it was when it
 * was posted, so one made before she was named, or never named with PROBE_TAG, is not `sweep`'s to find.
 */
export const deleteWithCards = (page, id) => page.evaluate(async (id) => {
  const cards = game.messages.filter(m => m.speaker?.actor === id || m.getFlag('pumpkin-coach', 'chargen')?.actorId === id).map(m => m.id)
  if (cards.length) await foundry.documents.ChatMessage.deleteDocuments(cards)
  await game.actors.get(id)?.delete()
}, id)

/**
 * A world setting (or this browser's own) set for a probe, its value first saved and put back when
 * the probe ends, however it ends. Returns the value it had.
 */
export async function forceSetting (p, page, key, value) {
  const was = await page.evaluate((key) => game.settings.get('pumpkin-coach', key), key)
  p.cleanup(() => page.evaluate(({ key, was }) => game.settings.set('pumpkin-coach', key, was), { key, was }))
  await page.evaluate(({ key, value }) => game.settings.set('pumpkin-coach', key, value), { key, value })
  return was
}

/**
 * Run fn with core's random source in `page` forced to give `values` in turn (one number, or an array
 * cycled through), put back when fn ends, however it ends; returns what fn returns. With `values` null
 * nothing is forced. Core's mapRandomFace makes a face ceil((1 - u) * faces), so 0.999 is a 1 and
 * 0.001 the top face (a 20 on a d20, a 6 on a d6). Never nest one call in another: the inner one would
 * put the real source back while the outer one still wants its values.
 */
export async function withDice (page, values, fn) {
  if (values == null) return fn()
  await page.evaluate((values) => {
    globalThis.__pcUniform ??= CONFIG.Dice.randomUniform
    let i = 0
    CONFIG.Dice.randomUniform = () => values[i++ % values.length]
  }, [values].flat())
  try {
    return await fn()
  } finally {
    await page.evaluate(() => {
      if (globalThis.__pcUniform) CONFIG.Dice.randomUniform = globalThis.__pcUniform
      delete globalThis.__pcUniform
    })
  }
}

/**
 * A temporary Player user named with PROBE_TAG, deleted when the probe ends (its page, opened later
 * with pageAs, is logged out first). Returns { id, name }.
 */
export async function probeUser (p, page, name) {
  const full = `${PROBE_TAG} ${name}`
  const id = await page.evaluate(async (name) => (await foundry.documents.User.create({ name, role: 1 })).id, full)
  // Not while it still shows as connected (see pageAs): the next run's sweep takes it then.
  p.cleanup(() => page.evaluate((id) => { const u = game.users.get(id); return u && !u.active ? u.delete() : null }, id))
  return { id, name: full }
}

/**
 * The ids of every chat message in `page`'s log now: a mark taken before a click, for a poll on the same
 * page to find what the click posted with `!mark.includes(m.id)` (the mark passed in as the argument).
 * Ids, not a count or a time: a message deleted meanwhile shifts a count, and the server stamps a
 * message's time by its own clock, not the browser's.
 */
export const markMessages = (page) => page.evaluate(() => game.messages.map(m => m.id))

/**
 * The ids of chat messages posted from now on: `const fresh = await messagesSince(page)`, later
 * `await fresh()`; `fresh.mark` is the mark it took (markMessages), for a poll of its own.
 */
export async function messagesSince (page) {
  const mark = await markMessages(page)
  return Object.assign(() => page.evaluate((mark) => game.messages.filter(m => !mark.includes(m.id)).map(m => m.id), mark), { mark })
}

/**
 * Open a sidebar tab, expanded: a fresh world's sidebar starts collapsed, which leaves a tab's
 * buttons and chat cards off the screen, where nothing can click them.
 */
export async function sidebarTab (page, tab) {
  await page.evaluate(async (tab) => {
    ui.sidebar.changeTab(tab, 'primary')
    if (!ui.sidebar.expanded) ui.sidebar.expand()
  }, tab)
  await until(page, () => ui.sidebar.expanded, null, { timeout: 5000 })
  await page.waitForTimeout(scaled(500))
}

/**
 * A second page joined as the very user `page` is joined as, a Game Master or a player: two tabs of one
 * user, the second in a browser context (a session) of its own, watched for errors with the probe's pages and
 * closed when the probe ends. Core's /join (a `userId` dropdown from 14.369) disables the option of a
 * user already in the world, so it is enabled again first, as Base Knavery's join helper does; 14.367
 * and 14.368 take the name typed.
 */
export async function sameUserPage (p, page) {
  const me = await page.evaluate(() => ({ id: game.user.id, name: game.user.name }))
  const context = await page.context().browser().newContext({ viewport: VIEWPORT })
  p.cleanup(() => context.close())
  const tab = await context.newPage()
  watchPage(tab, p.errors, p.warnings)
  await pageHelpers(tab)
  await tab.goto(`${FOUNDRY_URL}/join`, { waitUntil: 'networkidle', timeout: scaled(60000) })
  await tab.waitForSelector('select[name="userid" i] option[value]:not([value=""]), input[name="username"]', { state: 'attached', timeout: scaled(30000) })
  const picked = await tab.evaluate(({ id, name }) => {
    const select = document.querySelector('select[name="userid" i]')
    if (select) {
      const opt = [...select.options].find(o => o.value === id)
      if (!opt) return false
      opt.disabled = false
      select.value = id
      select.dispatchEvent(new Event('change', { bubbles: true }))
      return select.value === id
    }
    const field = document.querySelector('input[name="username"]')
    if (!field) return false
    field.value = name
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }, me)
  if (!picked) throw new Error('join: the second tab found no option for the user of the first')
  await tab.locator('button[type="submit"][name="join"], form#join-game button[type="submit"]').first().click({ timeout: scaled(15000) })
  await waitReady(tab, 'after the second tab joined')
  return tab
}

/**
 * `run` in every one of `pages` at one instant, with `args` and which page it is (`n`): for what two tabs
 * of one user do together. What each gave, in the order of the pages.
 */
export const atOnce = (pages, run, args = {}) => {
  const at = Date.now() + scaled(1500)
  return Promise.all(pages.map(async (page, n) => {
    await page.evaluate((at) => new Promise(resolve => setTimeout(resolve, Math.max(0, at - Date.now()))), at)
    return page.evaluate(run, { ...args, n })
  }))
}
