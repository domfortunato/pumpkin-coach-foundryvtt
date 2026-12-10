#!/usr/bin/env node
/* global Event, document, foundry, game, ui */
// dev:oneshot: the dashboard's CharGen page, One-shot Princesses and a unique party (the user's asks,
// 2026-12-09; dashboard/chargen-page.mjs, chargen/create.mjs, chargen/party-taken.mjs). The probe works
// in a Party folder of its own, the world's set aside while it runs. The CharGen page is on the rail and
// holds players' creation, One-shot Princesses and the starting level, each written as it is pressed or
// picked, all off with Create a Princess off. Princesses the GM makes at once all differ in Gift, first
// name, fairy godmother and realm. The GM's pick lists leave out the Gifts and godmothers another party
// Princess has, a pick of one is refused, a Gift asked for that one has is rolled for instead, and a
// Princess moved out of the Party folder no longer counts. With One-shot on, two players press Create a
// Princess at the same moment: each is asked once, gets no window, and has a Princess at the starting
// level, her sheet open, the two unlike each other and the party. A second press warns; a blank or a
// second Princess asked by hand is refused, and a typed name, pronouns and Gift are left out. One-shot
// off, Create a Princess opens the window again. Counts, keys and ids only.
import { PROBE_TAG, deleteWithCards, forceSetting, probe, probeUser, sidebarTab, sweep, systemScript, until } from './lib.mjs'

const p = probe('dev:oneshot', { watchdogMs: 300000 })

/** Each Princess's four traits from her creation record, as plain lower-case words (and her Gift's number). */
const traitsOf = (page, ids) => page.evaluate((ids) => ids.map(id => {
  const a = game.actors.get(id)
  const r = a?.getFlag('pumpkin-coach', 'chargen')?.record ?? {}
  const low = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase() || null
  return { id, gift: r.gift?.n ?? null, godmother: low(r.godmother), first: low(r.first), realm: low(r.realm) }
}), ids)

/** Whether every Princess has a value for `key` and no two share one. */
const allDiffer = (list, key) => {
  const values = list.map(t => t[key])
  return values.every(v => v != null) && new Set(values).size === values.length
}

/** The traits on which two or more of these Princesses agree, for a failing check to show. */
const clashes = list => Object.fromEntries(['gift', 'godmother', 'first', 'realm'].map(k => [k, list.length - new Set(list.map(t => t[k])).size]))

/** Every notice a page shows from now, its words as shown, for the checks to read. */
const hearNotices = (page) => page.evaluate(() => {
  globalThis.__pcNotes = []
  for (const kind of ['info', 'warn', 'error']) {
    const was = ui.notifications[kind].bind(ui.notifications)
    ui.notifications[kind] = (message, options) => {
      globalThis.__pcNotes.push(options?.localize ? game.i18n.localize(message) : String(message))
      return was(message, options)
    }
  }
})

/** Whether a page has shown the words of this language key since hearNotices. */
const heard = (page, key) => until(page, (key) => globalThis.__pcNotes?.includes(game.i18n.localize(key)) || null, key, { timeout: 10000 }).catch(() => null)

try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))
  const url = { rows: systemScript('rulebook/world-rows.mjs'), rules: systemScript('chargen/rules.mjs'), relay: systemScript('give/relay.mjs') }

  // The world's Party folder set aside (renamed, its mark turned off; both put back; the name carries no
  // PROBE_TAG, so no sweep deletes it), and a Party folder of the probe's own, which the sweep takes.
  const setup = await page.evaluate(async (tag) => {
    const names = [game.i18n.localize('PUMPKINCOACH.Dashboard.Party.FolderName'), 'Party'].map(n => n.toLowerCase())
    const folders = game.folders.filter(f => f.type === 'Actor' && (f.getFlag('pumpkin-coach', 'party') || names.includes(f.name.trim().toLowerCase())))
    const was = folders.map(f => ({ id: f.id, name: f.name, flag: f.getFlag('pumpkin-coach', 'party') ?? null }))
    if (was.length) await foundry.documents.Folder.updateDocuments(was.map(f => ({ _id: f.id, name: `${f.name} (set aside by dev:oneshot)`, 'flags.pumpkin-coach.party': false })))
    const folder = await foundry.documents.Folder.create({ name: `${tag} Party`, type: 'Actor', flags: { 'pumpkin-coach': { party: true } } })
    return { was, folder: folder.id }
  }, PROBE_TAG)
  p.cleanup(() => page.evaluate(async (was) => {
    const back = was.filter(f => game.folders.get(f.id)).map(f => ({ _id: f.id, name: f.name, ...(f.flag ? { 'flags.pumpkin-coach.party': f.flag } : {}) }))
    if (back.length) await foundry.documents.Folder.updateDocuments(back)
  }, setup.was))
  await forceSetting(p, page, 'chargen', true)
  await forceSetting(p, page, 'player-chargen', false)
  await forceSetting(p, page, 'one-shot', false)
  await forceSetting(p, page, 'start-level', 1)
  await forceSetting(p, page, 'disabled-gifts', [])
  await hearNotices(page)

  // How many Gifts and godmothers the world's tables have: the party made below leaves three of each free.
  const sizes = await page.evaluate(async (url) => {
    const { realRows } = await import(url.rows)
    const { TABLES } = await import(url.rules)
    return { gifts: realRows(TABLES.gift).length, godmothers: realRows(TABLES.godmother).length }
  }, url)
  const k = Math.min(sizes.gifts, sizes.godmothers) - 3
  if (k < 2) throw new Error(`the world's tables have too few Gifts or godmothers for a party (${JSON.stringify(sizes)})`)

  /* ---- The GM makes several at once: one queue, no two alike ---- */
  const partyIds = await page.evaluate(async (k) => {
    const made = await Promise.all(Array.from({ length: k }, () => game.pumpkinCoach.createPrincess({ sheet: false })))
    return made.map(a => a?.id ?? null)
  }, k)
  for (const id of partyIds) if (id) p.cleanup(() => deleteWithCards(page, id))
  const party = await traitsOf(page, partyIds.filter(Boolean))
  const filed = await page.evaluate(({ ids, folder }) => ids.every(id => game.actors.get(id)?.folder?.id === folder), { ids: partyIds, folder: setup.folder })
  p.check(partyIds.every(Boolean) && filed, `the GM's ${k} Princesses, asked for at once, are made and filed in the Party folder`, { made: partyIds.filter(Boolean).length, filed })
  p.check(['gift', 'godmother', 'first', 'realm'].every(key => allDiffer(party, key)),
    'no two of them share a Gift, a first name, a fairy godmother or a realm', clashes(party))

  /* ---- The CharGen page ---- */
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'chargen' }))
  p.cleanup(() => page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-dashboard')?.close()))
  const shown = await until(page, () => {
    const app = foundry.applications.instances.get('pumpkin-coach-dashboard')
    const el = app?.element?.querySelector('.pc-chargen-page')
    if (!el?.classList.contains('active')) return null
    return {
      rail: [...app.element.querySelectorAll('.pc-tab-rail button[data-group="page"]')].map(b => b.dataset.tab),
      players: el.querySelector('#pc-chargen-players')?.getAttribute('aria-pressed') ?? null,
      oneShot: el.querySelector('#pc-chargen-one-shot')?.getAttribute('aria-pressed') ?? null,
      level: el.querySelector('select[name="startLevel"]')?.value ?? null,
      levels: el.querySelectorAll('select[name="startLevel"] option').length,
      live: [...el.querySelectorAll('button, select')].every(b => !b.disabled),
      unique: Boolean(el.querySelector('.pc-callout .fa-users')),
      partySwitch: Boolean(app.element.querySelector('.pc-party [data-action="playerChargen"]'))
    }
  }, null, { timeout: 15000 })
  p.check(shown?.rail?.[1] === 'chargen', 'the CharGen page stands on the rail after Party', shown?.rail)
  p.check(shown?.players === 'false' && shown.oneShot === 'false' && shown.level === '1' && shown.levels >= 4 && shown.live && shown.unique,
    "it holds players' creation and One-shot Princesses, both off, the starting level at 1, all live, and the line on the party's uniqueness", shown)
  p.check(shown && !shown.partySwitch, "the Party page no longer has players' switch", shown?.partySwitch)
  const press = (id, was) => until(page, ({ id, was }) => {
    const b = document.querySelector(`#pumpkin-coach-dashboard .pc-chargen-page #${id}`)
    if (!b || b.disabled || b.getAttribute('aria-pressed') !== was) return null
    b.click()
    return true
  }, { id, was }, { timeout: 10000 }).catch(() => null)
  const reads = (key, value, id) => until(page, ({ key, value, id }) => (game.settings.get('pumpkin-coach', key) === value &&
    (!id || document.querySelector(`#pumpkin-coach-dashboard #${id}`)?.getAttribute('aria-pressed') === String(value))) || null, { key, value, id }, { timeout: 10000 }).catch(() => null)
  const playersOn = await press('pc-chargen-players', 'false') && await reads('player-chargen', true, 'pc-chargen-players')
  const oneShotOn = await press('pc-chargen-one-shot', 'false') && await reads('one-shot', true, 'pc-chargen-one-shot')
  await page.evaluate(() => {
    const select = document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page select[name="startLevel"]')
    select.value = '2'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const levelSet = await reads('start-level', 2)
  const levelShown = levelSet && await until(page, () => document.querySelector('#pumpkin-coach-dashboard select[name="startLevel"]')?.value === '2' || null, null, { timeout: 5000 }).catch(() => null)
  p.check(Boolean(playersOn && oneShotOn && levelSet && levelShown), "pressed and picked there, players' creation and One-shot Princesses turn on and the starting level becomes 2, and the page shows it",
    { playersOn: Boolean(playersOn), oneShotOn: Boolean(oneShotOn), levelSet: Boolean(levelSet), levelShown: Boolean(levelShown) })
  // Create a Princess off: the controls go off and the page says why; on again, they are back.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'chargen', false))
  const dead = await until(page, () => {
    const el = document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page')
    const controls = [...(el?.querySelectorAll('button, select') ?? [])]
    return (controls.length === 3 && controls.every(c => c.disabled) && el.querySelector('.pc-callout .fa-circle-info')) ? true : null
  }, null, { timeout: 10000 }).catch(() => null)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'chargen', true))
  const alive = await until(page, () => [...(document.querySelectorAll('#pumpkin-coach-dashboard .pc-chargen-page button, #pumpkin-coach-dashboard .pc-chargen-page select'))].every(c => !c.disabled) || null, null, { timeout: 10000 }).catch(() => null)
  p.check(Boolean(dead && alive), 'with Create a Princess off, the three controls are off and the page says why; on again, they are live', { dead: Boolean(dead), alive: Boolean(alive) })

  /* ---- The GM's picks: the party's Gifts and godmothers are left out and refused ---- */
  const picks = await page.evaluate(async ({ tag, url, partyIds, folder }) => {
    const api = game.pumpkinCoach
    const { realRows } = await import(url.rows)
    const { TABLES } = await import(url.rules)
    const gifts = realRows(TABLES.gift)
    const godmothers = realRows(TABLES.godmother)
    const low = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
    const record = id => game.actors.get(id)?.getFlag('pumpkin-coach', 'chargen')?.record ?? {}
    const partyGifts = () => partyIds.filter(id => game.actors.get(id)?.folder?.id === folder).map(id => record(id).gift?.n)
    const partyGodmothers = partyIds.map(id => low(record(id).godmother))
    const out = {}
    const a = await api.createBlankPrincess({ name: `${tag} Pantry`, sheet: false })
    if (!a) return null
    out.id = a.id
    out.inParty = a.folder?.id === folder
    // The Gift picker lists every Gift but the party's.
    const giftsListed = async () => {
      const asked = api.chargen.pickField(game.actors.get(a.id), 'gift')
      const el = await globalThis.__pcUntil(() => document.querySelector('.application.pc-gift-pick-dialog input[name="gift"]')?.closest('.application'), 8000)
      const listed = [...(el?.querySelectorAll('input[name="gift"]') ?? [])].map(r => r.value).filter(v => v !== 'random').map(Number).sort((x, y) => x - y)
      el?.querySelector('button[data-action="cancel"]')?.click()
      await asked
      await globalThis.__pcUntil(() => !document.querySelector('.application.pc-gift-pick-dialog'), 3000)
      return listed
    }
    const wantGifts = () => gifts.map(r => r.range[0]).filter(n => !partyGifts().includes(n)).sort((x, y) => x - y)
    out.gifts = { listed: await giftsListed(), want: wantGifts() }
    // The godmother's pick list leaves out the party's.
    const asked = api.chargen.pickField(game.actors.get(a.id), 'godmother')
    const dialog = await globalThis.__pcUntil(() => document.querySelector('.application.pc-pick-dialog input[name="pick"]')?.closest('.application'), 8000)
    // By row number: a row whose words hold "or" is listed once for each part (sheet/pick-list.mjs pickEntries).
    const offered = [...new Set([...(dialog?.querySelectorAll('input[name="pick"]') ?? [])].map(r => r.value).filter(v => v !== 'random').map(v => Number(v.split(':')[0])))]
    dialog?.querySelector('button[data-action="cancel"]')?.click()
    await asked
    const nameAt = n => low(godmothers.find(r => r.range[0] <= n && n <= r.range[1])?.name)
    out.godmothers = { offered: offered.length, theirs: offered.filter(n => partyGodmothers.includes(nameAt(n))).length, want: godmothers.length - new Set(partyGodmothers).size }
    // A pick of one the party has, by number, is refused and leaves her as she was.
    const takenGift = record(partyIds[0]).gift?.n
    const takenGodmother = godmothers.find(r => low(r.name) === partyGodmothers[0])?.range[0]
    out.giftRefused = (await api.chargen.applyField(game.actors.get(a.id), 'gift', { value: takenGift })) === null && api.chargen.recordOf(game.actors.get(a.id)).gift == null
    out.godmotherRefused = (await api.chargen.applyField(game.actors.get(a.id), 'godmother', { value: takenGodmother })) === null && !api.chargen.recordOf(game.actors.get(a.id)).godmother
    // The generator's window leaves the party's Gifts out of its list too.
    const genList = async () => {
      await api.openGenerator()
      const gen = foundry.applications.instances.get('pumpkin-coach-generator')
      const offered = [...(gen?.element?.querySelector('select[name="gift"]')?.options ?? [])].map(o => o.value).filter(Boolean).map(Number).sort((x, y) => x - y)
      await gen?.close()
      return offered
    }
    out.generator = { offered: await genList(), want: wantGifts() }
    // A Princess moved out of the Party folder no longer counts: her Gift is offered again, and back in, it is not.
    const outsider = game.actors.get(partyIds[0])
    await outsider.update({ folder: null })
    out.outside = { gift: takenGift, listed: (await giftsListed()).includes(takenGift), generator: (await genList()).includes(takenGift) }
    await outsider.update({ folder })
    out.backIn = !(await giftsListed()).includes(takenGift)
    // The GM's own Create a Princess asking for a Gift the party has: another is rolled, and she is told.
    const asking = await api.createPrincess({ name: `${tag} Asked`, gift: takenGift, sheet: false })
    out.asked = asking ? { n: asking.getFlag('pumpkin-coach', 'chargen')?.gift?.n ?? null, warned: globalThis.__pcNotes.includes(game.i18n.localize('PUMPKINCOACH.Chargen.GiftTaken')) } : null
    if (asking) {
      const cards = game.messages.filter(m => m.getFlag('pumpkin-coach', 'chargen')?.actorId === asking.id || m.speaker?.actor === asking.id).map(m => m.id)
      if (cards.length) await foundry.documents.ChatMessage.deleteDocuments(cards)
      await asking.delete()
    }
    return out
  }, { tag: PROBE_TAG, url, partyIds, folder: setup.folder })
  if (picks?.id) p.cleanup(() => deleteWithCards(page, picks.id))
  p.check(picks?.inParty && JSON.stringify(picks.gifts.listed) === JSON.stringify(picks.gifts.want) && picks.gifts.want.length >= 3,
    "in the GM's own creation mode, the Gift picker lists every Gift but those the party's other Princesses have", picks?.gifts)
  p.check(picks?.godmothers?.offered === picks?.godmothers?.want && picks.godmothers.theirs === 0, "and the godmother's pick list leaves out theirs", picks?.godmothers)
  p.check(picks?.giftRefused && picks.godmotherRefused, 'a pick of a Gift or a godmother another party Princess has is refused, for the GM too, and she is left as she was', picks && { gift: picks.giftRefused, godmother: picks.godmotherRefused })
  p.check(picks && JSON.stringify(picks.generator.offered) === JSON.stringify(picks.generator.want), "the generator's Gift list leaves out the party's Gifts", picks?.generator)
  p.check(picks?.outside?.listed && picks.outside.generator && picks.backIn, 'a Princess moved out of the Party folder no longer counts: her Gift is offered again, and once she is back, it is not', picks && { outside: picks.outside, backIn: picks.backIn })
  p.check(picks?.asked && picks.asked.n !== picks.outside?.gift && picks.asked.warned, "the GM's Create a Princess asking for a Gift the party has rolls another, and says so", picks?.asked)

  /* ---- One-shot Princesses: two players at the same moment ---- */
  const players = [await probeUser(p, page, 'One-shot Alder'), await probeUser(p, page, 'One-shot Birch')]
  const pages = []
  for (const u of players) {
    const pl = await p.pageAs(u.name)
    await sidebarTab(pl, 'actors')
    await hearNotices(pl)
    pages.push(pl)
  }
  const button = '.pumpkin-coach-chargen-open'
  const confirmYes = '.application.pc-dialog button[data-action="yes"]'
  const bothReady = await Promise.all(pages.map(pl => until(pl, (b) => document.querySelector(b) || null, button, { timeout: 15000 }).catch(() => null)))
  // Both press; both are asked; both say yes at once.
  await Promise.all(pages.map(pl => pl.evaluate((b) => document.querySelector(b).click(), button)))
  const asked = await Promise.all(pages.map(pl => until(pl, (y) => document.querySelector(y) || null, confirmYes, { timeout: 10000 }).catch(() => null)))
  await Promise.all(pages.map(pl => pl.evaluate((y) => document.querySelector(y)?.click(), confirmYes)))
  // Each player's Princess, found on the GM's client: owned by that player by name, in the Party folder, her level 2 done.
  const theirs = await Promise.all(players.map(u => until(page, ({ user, folder }) => {
    const a = game.actors.find(x => x.type === 'character' && x.folder?.id === folder && (x.ownership?.[user] ?? 0) >= 3)
    const up = a?.getFlag('pumpkin-coach', 'levelUp')
    if (!a || (up?.pending ?? []).length || !(up?.done ?? []).includes(2)) return null
    return { id: a.id, level: a.system.level.value, owners: Object.keys(a.ownership).filter(k => k !== 'default' && !game.users.get(k)?.isGM) }
  }, { user: u.id, folder: setup.folder }, { timeout: 60000 }).catch(() => null)))
  for (const t of theirs) if (t?.id) p.cleanup(() => deleteWithCards(page, t.id))
  const seen = await Promise.all(pages.map((pl, i) => theirs[i]?.id
    ? until(pl, (id) => (game.actors.get(id)?.sheet?.rendered ? { sheet: true, window: Boolean(foundry.applications.instances.get('pumpkin-coach-generator')) } : null), theirs[i].id, { timeout: 15000 }).catch(() => null)
    : null))
  p.check(bothReady.every(Boolean) && asked.every(Boolean), 'with One-shot on, both players have Create a Princess, and pressing it asks each of them once', { ready: bothReady.map(Boolean), asked: asked.map(Boolean) })
  p.check(theirs.every((t, i) => t?.level === 2 && t.owners.length === 1 && t.owners[0] === players[i].id),
    "each gets a Princess of their own, at the starting level of 2 with her level rolled, made on the GM's client and filed in the Party folder", theirs)
  p.check(seen.every(s => s?.sheet && !s.window), 'with no generator window: her sheet opens on their screen', seen)
  const everyone = await traitsOf(page, [...partyIds, ...theirs.map(t => t?.id)].filter(Boolean))
  p.check(theirs.every(Boolean) && ['gift', 'godmother', 'first', 'realm'].every(key => allDiffer(everyone, key)),
    'pressed at the same moment, their two Princesses share no Gift, first name, fairy godmother or realm with each other or with the party', clashes(everyone))

  // A second press: a warning, no question, nothing made.
  const [alder, birch] = pages
  await alder.evaluate(() => { globalThis.__pcNotes = [] })
  await alder.evaluate((b) => document.querySelector(b)?.click(), button)
  const warned = await heard(alder, 'PUMPKINCOACH.Chargen.OneShotHave')
  const quiet = await alder.evaluate((y) => !document.querySelector(y), confirmYes)
  p.check(Boolean(warned) && quiet, 'pressed again, it warns that the player already has a Princess, and asks nothing', { warned: Boolean(warned), quiet })

  // Asked by hand of the GM's client: a blank one is refused; a second one is refused; with hers moved
  // out of the party, one is made, but rolled whole: no typed name, pronouns or Gift.
  const freeGift = await page.evaluate(async ({ url, folder }) => {
    const { realRows } = await import(url.rows)
    const { TABLES } = await import(url.rules)
    const held = game.folders.get(folder).contents.map(a => a.getFlag('pumpkin-coach', 'chargen')?.record?.gift?.n)
    return realRows(TABLES.gift).map(r => r.range[0]).find(n => !held.includes(n)) ?? null
  }, { url, folder: setup.folder })
  const ask = (pl, data) => pl.evaluate(async ({ relay, data }) => {
    const { QUERIES, queryUser } = await import(relay)
    return queryUser(game.users.activeGM, QUERIES.createPrincess, data, { timeout: 60000 }).catch(err => ({ error: String(err?.message ?? err) }))
  }, { relay: url.relay, data })
  const blankAsked = await ask(birch, { kind: 'blank', name: `${PROBE_TAG} Scone` })
  const againAsked = await ask(birch, { kind: 'rolled' })
  await page.evaluate((id) => game.actors.get(id)?.update({ folder: null }), theirs[1]?.id)
  const typed = await ask(birch, { kind: 'rolled', name: `${PROBE_TAG} Typed`, pronouns: 'xe/xem', gift: freeGift })
  if (typeof typed?.id === 'string') p.cleanup(() => deleteWithCards(page, typed.id))
  // Her name, pronouns, and whether her card shows her Gift rolled (a Gift taken as sent shows no roll).
  const facts = (id) => {
    const a = game.actors.get(id)
    const card = game.messages.find(m => m.getFlag('pumpkin-coach', 'chargen')?.actorId === id)?.getFlag('pumpkin-coach', 'card')
    if (!a || !card) return null
    const giftStep = (card.data?.steps ?? []).find(s => s.key === 'gift')
    return { typedName: a.name.includes('Typed'), pronouns: a.system.pronouns?.value ?? '', giftRolled: Number.isInteger(giftStep?.roll) }
  }
  const made = typeof typed?.id === 'string' ? await until(page, facts, typed.id, { timeout: 30000 }).catch(() => null) : null
  p.check(blankAsked?.refused === 'oneShot' && againAsked?.refused === 'oneShotHave', 'asked by hand, a blank Princess is refused, and so is a second one', { blank: blankAsked, again: againAsked })
  p.check(made && !made.typedName && !made.pronouns && made.giftRolled, 'with hers out of the party, one asked by hand is made, rolled whole: the name, pronouns and Gift sent are left out', { answer: typed?.id ? 'made' : typed, made })

  /* ---- One-shot off: Create a Princess opens the window again ---- */
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'chargen' }))
  const oneShotOff = await press('pc-chargen-one-shot', 'true') && await reads('one-shot', false, 'pc-chargen-one-shot')
  await until(alder, () => game.settings.get('pumpkin-coach', 'one-shot') === false || null, null, { timeout: 10000 }).catch(() => null)
  await alder.evaluate((b) => document.querySelector(b)?.click(), button)
  const windowBack = await until(alder, () => foundry.applications.instances.get('pumpkin-coach-generator')?.rendered || null, null, { timeout: 10000 }).catch(() => null)
  await alder.evaluate(() => foundry.applications.instances.get('pumpkin-coach-generator')?.close())
  p.check(Boolean(oneShotOff && windowBack), "One-shot turned off on the CharGen page, the player's Create a Princess opens the window again", { off: Boolean(oneShotOff), window: Boolean(windowBack) })
} catch (err) {
  await p.threw(err)
}
await p.finish()
