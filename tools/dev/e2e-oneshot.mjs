#!/usr/bin/env node
/* global CONFIG, CONST, Event, Hooks, document, foundry, game, ui */
// dev:oneshot: the dashboard's CharGen page, One-Shot Character Mode and a unique party (the user's asks,
// 2026-12-09; dashboard/chargen-page.mjs, chargen/create.mjs, chargen/party-taken.mjs). The probe works
// in a Party folder of its own, the world's set aside while it runs. The CharGen page is on the rail and
// holds players' creation, One-Shot Character Mode and the starting level, each written as it is pressed or
// picked, all off with Create a Princess off. The party's uniqueness is One-Shot Character Mode's rule (the user's
// ruling, 2026-12-10): with it on, Princesses the GM makes at once all differ in Gift, first name, fairy
// godmother, realm and portrait; with it off, the party's Gifts are offered unbadged and the CharGen page
// says nothing of the rule. The GM's pick lists show every Gift and godmother, those another party
// Princess has greyed with who has it (the user's ask, 2026-12-10); a pick of one is refused, a Gift asked
// for that one has is rolled for instead, and a Princess moved out of the Party folder no longer counts.
// Her portrait too: those another party Princess has are greyed and badged on her Creation page's strip and in the picker,
// never clicked, refused when typed, and skipped by the die.
// With One-Shot Character Mode on, two players press Create a Princess at the same moment: each is asked once, gets no
// window, and has a Princess at the starting level, her sheet open, the two unlike each other and the
// party, portraits included. A second press warns; a blank or a second Princess asked by hand is refused, and a typed name,
// pronouns and Gift are left out. One-Shot Character Mode off, Create a Princess opens the window again. Then the party
// is filled: with every Gift held, and then every godmother, no Princess is made for it, by the GM, a
// player, One-Shot Character Mode or core's Create Actor, and the pickers still open, every row greyed and badged; with
// one of each freed, the next Princess gets exactly those (no repeat, ever: the user's pick, 2026-12-10).
// Last, the Game Master in two tabs (scripts/turn.mjs), each asked for a Princess at the same instant: one
// Gift left goes to one of two players, and one player asking twice gets one Princess.
// Counts, keys and ids only.
import { PROBE_TAG, atOnce, deleteWithCards, forceSetting, probe, probeUser, sameUserPage, sidebarTab, sweep, systemScript, until } from './lib.mjs'

const p = probe('dev:oneshot', { watchdogMs: 420000 })

/** Each Princess's four traits from her creation record, as plain lower-case words (and her Gift's number), and her portrait. */
const traitsOf = (page, ids) => page.evaluate((ids) => ids.map(id => {
  const a = game.actors.get(id)
  const r = a?.getFlag('pumpkin-coach', 'chargen')?.record ?? {}
  const low = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase() || null
  const portrait = a?.img && !a.img.startsWith('icons/svg/') ? a.img : null
  return { id, gift: r.gift?.n ?? null, godmother: low(r.godmother), first: low(r.first), realm: low(r.realm), portrait }
}), ids)

/** The traits no two of the party's Princesses share in One-Shot Character Mode. */
const TRAITS = ['gift', 'godmother', 'first', 'realm', 'portrait']

/** Whether every Princess has a value for `key` and no two share one. */
const allDiffer = (list, key) => {
  const values = list.map(t => t[key])
  return values.every(v => v != null) && new Set(values).size === values.length
}

/** What a request to the GM's client came to, for a failing check to show: never a name. */
const answerOf = a => (typeof a?.id === 'string' ? 'made' : a?.refused ?? a?.error ?? null)

/** The traits on which two or more of these Princesses agree, for a failing check to show. */
const clashes = list => Object.fromEntries(TRAITS.map(k => [k, list.length - new Set(list.map(t => t[k])).size]))

/** Every notice a page shows from now, its words as shown, for the checks to read. */
const hearNotices = (page) => page.evaluate(() => {
  globalThis.__pcNotes = []
  for (const kind of ['info', 'warn', 'error']) {
    const was = ui.notifications[kind].bind(ui.notifications)
    ui.notifications[kind] = (message, options) => {
      globalThis.__pcNotes.push(options?.format ? game.i18n.format(message, options.format) : options?.localize ? game.i18n.localize(message) : String(message))
      return was(message, options)
    }
  }
})

/** Whether a page has shown the words of this language key since hearNotices. */
const heard = (page, key) => until(page, (key) => globalThis.__pcNotes?.includes(game.i18n.localize(key)) || null, key, { timeout: 10000 }).catch(() => null)

try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))
  const url = { rows: systemScript('rulebook/world-rows.mjs'), rules: systemScript('chargen/rules.mjs'), relay: systemScript('give/relay.mjs'), picker: systemScript('portraits/picker.mjs'), mode: systemScript('sheet/chargen-mode.mjs') }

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
  // The party's uniqueness is One-Shot Character Mode's rule (the user's ruling, 2026-12-10): on for the party made below.
  await forceSetting(p, page, 'one-shot', true)
  await forceSetting(p, page, 'start-level', 1)
  await forceSetting(p, page, 'disabled-gifts', [])
  await forceSetting(p, page, 'one-godmother', 0)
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
  p.check(TRAITS.every(key => allDiffer(party, key)),
    'in One-Shot Character Mode, no two of them share a Gift, a first name, a fairy godmother, a realm or a portrait', clashes(party))

  /* ---- One-Shot Character Mode off: the party may share anything (the user's ruling, 2026-12-10) ---- */
  const loose = await page.evaluate(async () => {
    await game.settings.set('pumpkin-coach', 'one-shot', false)
    await game.pumpkinCoach.openGenerator()
    const gen = foundry.applications.instances.get('pumpkin-coach-generator')
    const options = [...(gen?.element?.querySelector('select[name="gift"]')?.options ?? [])].filter(o => o.value)
    const word = game.i18n.format('PUMPKINCOACH.Chargen.Taken', { name: '' }).trim()
    const seen = { offered: options.length, greyed: options.filter(o => o.disabled).length, badged: options.filter(o => o.textContent.includes(word)).length }
    await gen?.close()
    return seen
  })
  p.check(loose.offered > 0 && loose.greyed === 0 && loose.badged === 0, "with One-Shot Character Mode off, the generator's Gift list offers every Gift unbadged, the party's included", loose)

  /* ---- The CharGen page ---- */
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'chargen' }))
  p.cleanup(() => page.evaluate(() => foundry.applications.instances.get('pumpkin-coach-dashboard')?.close()))
  const shown = await until(page, () => {
    const app = foundry.applications.instances.get('pumpkin-coach-dashboard')
    const el = app?.element?.querySelector('.pc-chargen-page')
    if (!el?.classList.contains('active')) return null
    return {
      rail: [...app.element.querySelectorAll('.pc-tab-rail button[data-group="page"]')].map(b => b.dataset.tab),
      players: el.querySelector('#pc-chargen-players')?.getAttribute('aria-checked') ?? null,
      oneShot: el.querySelector('#pc-chargen-one-shot')?.getAttribute('aria-checked') ?? null,
      level: el.querySelector('select[name="startLevel"]')?.value ?? null,
      levels: el.querySelectorAll('select[name="startLevel"] option').length,
      live: [...el.querySelectorAll('button, select')].every(b => !b.disabled),
      unique: Boolean(el.querySelector('.pc-chargen-unique')),
      partySwitch: Boolean(app.element.querySelector('.pc-party [data-action="playerChargen"]'))
    }
  }, null, { timeout: 15000 })
  p.check(shown?.rail?.[1] === 'chargen', 'the CharGen page stands on the rail after Party', shown?.rail)
  p.check(shown?.players === 'false' && shown.oneShot === 'false' && shown.level === '1' && shown.levels >= 4 && shown.live && !shown.unique,
    "it holds players' creation and One-Shot Character Mode, both off, the starting level at 1, all live, and no line on the party's uniqueness while One-Shot Character Mode is off", shown)
  p.check(shown && !shown.partySwitch, "the Party page no longer has players' switch", shown?.partySwitch)
  const press = (id, was) => until(page, ({ id, was }) => {
    const b = document.querySelector(`#pumpkin-coach-dashboard .pc-chargen-page #${id}`)
    if (!b || b.disabled || b.getAttribute('aria-checked') !== was) return null
    b.click()
    return true
  }, { id, was }, { timeout: 10000 }).catch(() => null)
  const reads = (key, value, id) => until(page, ({ key, value, id }) => (game.settings.get('pumpkin-coach', key) === value &&
    (!id || document.querySelector(`#pumpkin-coach-dashboard #${id}`)?.getAttribute('aria-checked') === String(value))) || null, { key, value, id }, { timeout: 10000 }).catch(() => null)
  const playersOn = await press('pc-chargen-players', 'false') && await reads('player-chargen', true, 'pc-chargen-players')
  const oneShotOn = await press('pc-chargen-one-shot', 'false') && await reads('one-shot', true, 'pc-chargen-one-shot')
  const uniqueShown = await until(page, () => (document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page .pc-chargen-unique .fa-users') ? true : null), null, { timeout: 5000 }).catch(() => null)
  await page.evaluate(() => {
    const select = document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page select[name="startLevel"]')
    select.value = '2'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const levelSet = await reads('start-level', 2)
  const levelShown = levelSet && await until(page, () => document.querySelector('#pumpkin-coach-dashboard select[name="startLevel"]')?.value === '2' || null, null, { timeout: 5000 }).catch(() => null)
  p.check(Boolean(playersOn && oneShotOn && levelSet && levelShown), "pressed and picked there, players' creation and One-Shot Character Mode turn on and the starting level becomes 2, and the page shows it",
    { playersOn: Boolean(playersOn), oneShotOn: Boolean(oneShotOn), levelSet: Boolean(levelSet), levelShown: Boolean(levelShown) })
  p.check(Boolean(uniqueShown), "with One-Shot Character Mode on, the page shows the line on the party's uniqueness", { uniqueShown: Boolean(uniqueShown) })
  // Create a Princess off: the controls go off and the page says why; on again, they are back.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'chargen', false))
  const dead = await until(page, () => {
    const el = document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page')
    const controls = [...(el?.querySelectorAll('button, select') ?? [])]
    return (controls.length === 4 && controls.every(c => c.disabled) && el.querySelector('.pc-callout .fa-circle-info')) ? true : null
  }, null, { timeout: 10000 }).catch(() => null)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'chargen', true))
  const alive = await until(page, () => [...(document.querySelectorAll('#pumpkin-coach-dashboard .pc-chargen-page button, #pumpkin-coach-dashboard .pc-chargen-page select'))].every(c => !c.disabled) || null, null, { timeout: 10000 }).catch(() => null)
  p.check(Boolean(dead && alive), 'with Create a Princess off, the four controls are off and the page says why; on again, they are live', { dead: Boolean(dead), alive: Boolean(alive) })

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
    const sorted = list => [...list].sort((x, y) => x - y)
    const gmWord = game.i18n.localize('PUMPKINCOACH.Chargen.TakenGm')
    // The Gift picker lists every Gift; those the party's other Princesses have are greyed, each with who has it.
    const giftsListed = async () => {
      const asked = api.chargen.pickField(game.actors.get(a.id), 'gift')
      const el = await globalThis.__pcUntil(() => document.querySelector('.application.pc-gift-pick-dialog input[name="gift"]')?.closest('.application'), 8000)
      const radios = [...(el?.querySelectorAll('input[name="gift"]') ?? [])].filter(r => r.value !== 'random')
      const seen = {
        listed: sorted(radios.map(r => Number(r.value))),
        open: sorted(radios.filter(r => !r.disabled).map(r => Number(r.value))),
        badges: radios.filter(r => r.disabled).map(r => r.closest('label')?.querySelector('.pc-gift-pick-badge')?.textContent ?? '')
      }
      el?.querySelector('button[data-action="cancel"]')?.click()
      await asked
      await globalThis.__pcUntil(() => !document.querySelector('.application.pc-gift-pick-dialog'), 3000)
      return seen
    }
    const allGifts = sorted(gifts.map(r => r.range[0]))
    const wantGifts = () => allGifts.filter(n => !partyGifts().includes(n))
    const g = await giftsListed()
    out.gifts = { listed: g.listed, all: allGifts, open: g.open, want: wantGifts(), badged: g.badges.length === allGifts.length - g.open.length && g.badges.every(b => b.includes(gmWord)) }
    // The godmother's pick list shows every row; the party's greyed, each with its badge.
    const asked = api.chargen.pickField(game.actors.get(a.id), 'godmother')
    const dialog = await globalThis.__pcUntil(() => document.querySelector('.application.pc-pick-dialog input[name="pick"]')?.closest('.application'), 8000)
    const entries = [...(dialog?.querySelectorAll('input[name="pick"]') ?? [])].filter(r => r.value !== 'random')
    // By row number: a row whose words hold "or" is listed once for each part (sheet/pick-list.mjs pickEntries).
    const rowsOf = list => [...new Set(list.map(r => Number(r.value.split(':')[0])))]
    const offered = rowsOf(entries)
    const greyed = rowsOf(entries.filter(r => r.disabled))
    const badged = entries.filter(r => r.disabled).every(r => r.closest('label')?.querySelector('.pc-pick-badge')?.textContent?.includes(gmWord))
    dialog?.querySelector('button[data-action="cancel"]')?.click()
    await asked
    const nameAt = n => low(godmothers.find(r => r.range[0] <= n && n <= r.range[1])?.name)
    out.godmothers = { offered: offered.length, all: godmothers.length, greyed: greyed.length, theirs: greyed.filter(n => partyGodmothers.includes(nameAt(n))).length, want: new Set(partyGodmothers).size, badged }
    // A pick of one the party has, by number, is refused and leaves her as she was.
    const takenGift = record(partyIds[0]).gift?.n
    const takenGodmother = godmothers.find(r => low(r.name) === partyGodmothers[0])?.range[0]
    out.giftRefused = (await api.chargen.applyField(game.actors.get(a.id), 'gift', { value: takenGift })) === null && api.chargen.recordOf(game.actors.get(a.id)).gift == null
    out.godmotherRefused = (await api.chargen.applyField(game.actors.get(a.id), 'godmother', { value: takenGodmother })) === null && !api.chargen.recordOf(game.actors.get(a.id)).godmother
    // Her portrait (the user's ask, 2026-12-10): those another party Princess has greyed and badged on her Creation
    // page's strip and in the picker, never clicked; one typed is refused; the die skips them.
    const isDefault = s => !s || String(s).startsWith('icons/svg/')
    const partyImgs = new Set(partyIds.map(id => game.actors.get(id)?.img).filter(s => !isDefault(s)))
    const her = game.actors.get(a.id)
    await her.sheet.render({ force: true })
    const strip = await globalThis.__pcUntil(() => her.sheet.element?.querySelector('.pc-portrait-strip'), 8000)
    const thumbs = [...(strip?.querySelectorAll('.pc-strip-choice') ?? [])]
    const takenThumbs = thumbs.filter(b => b.classList.contains('pc-strip-taken'))
    out.strip = {
      shown: thumbs.length,
      taken: takenThumbs.length,
      right: thumbs.length > 0 && thumbs.every(b => b.classList.contains('pc-strip-taken') === partyImgs.has(b.dataset.src)),
      inert: takenThumbs.every(b => !b.dataset.action && b.getAttribute('aria-disabled') === 'true' && (b.dataset.tooltipText ?? '').includes(gmWord))
    }
    strip?.querySelector('.pc-strip-col [data-action="editPortrait"]')?.click()
    const picker = (await globalThis.__pcUntil(() => document.querySelector('.application.pc-portrait-dialog .pc-portrait-grid'), 8000))?.closest('.application')
    const choices = [...(picker?.querySelectorAll('.pc-portrait-choice') ?? [])]
    const framed = choices.filter(img => img.closest('.pc-portrait-taken'))
    const imgBefore = her.img
    framed[0]?.click()
    await globalThis.__pcSleep(300)
    const unclicked = her.img === imgBefore && Boolean(picker?.isConnected)
    const input = picker?.querySelector('.pc-portrait-url-input')
    if (input) input.value = `/${[...partyImgs][0]}`
    picker?.querySelector('.pc-portrait-url-set')?.click()
    const refusedWords = game.i18n.format('PUMPKINCOACH.Portrait.Taken', { badge: game.i18n.format('PUMPKINCOACH.Chargen.Taken', { name: gmWord }) })
    const refused = await globalThis.__pcUntil(() => globalThis.__pcNotes.includes(refusedWords) || null, 5000)
    out.picker = {
      shown: choices.length,
      taken: framed.length,
      right: choices.length > 0 && choices.every(img => Boolean(img.closest('.pc-portrait-taken')) === partyImgs.has(img.dataset.src)),
      badged: framed.every(img => (img.closest('.pc-portrait-taken').dataset.tooltipText ?? '').includes(gmWord)),
      unclicked,
      typedRefused: Boolean(refused) && her.img === imgBefore && Boolean(picker?.isConnected)
    }
    picker?.querySelector('button[data-action="close"]')?.click()
    // The die: a hundred of its rolls, and two presses of the sheet's, never land on a taken portrait.
    const { randomPortrait } = await import(url.picker)
    const { takenFor } = await import(url.mode)
    const held = takenFor(her)?.portrait
    const rolled = Array.from({ length: 100 }, () => randomPortrait(her.img, held))
    const pressed = []
    for (let i = 0; i < 2; i++) {
      const was = her.img
      her.sheet.element?.querySelector('[data-action="rollPortrait"]')?.click()
      pressed.push(await globalThis.__pcUntil(() => (her.img !== was ? her.img : null), 5000))
    }
    out.die = { held: held?.size ?? 0, party: partyImgs.size, rolledTaken: rolled.filter(s => partyImgs.has(s)).length, pressedTaken: pressed.filter(s => !s || partyImgs.has(s)).length }
    await her.sheet.close()
    // The generator's window lists them too, the party's greyed, and its picker stays on.
    const genList = async () => {
      await api.openGenerator()
      const gen = foundry.applications.instances.get('pumpkin-coach-generator')
      const options = [...(gen?.element?.querySelector('select[name="gift"]')?.options ?? [])].filter(o => o.value)
      const seen = {
        offered: sorted(options.map(o => Number(o.value))),
        open: sorted(options.filter(o => !o.disabled).map(o => Number(o.value))),
        picker: gen?.element?.querySelector('.pc-gift-pick-open')?.disabled === false
      }
      await gen?.close()
      return seen
    }
    out.generator = { ...(await genList()), all: allGifts, want: wantGifts() }
    // A Princess moved out of the Party folder no longer counts: her Gift is open again, and back in, it is not.
    const outsider = game.actors.get(partyIds[0])
    await outsider.update({ folder: null })
    out.outside = { gift: takenGift, listed: (await giftsListed()).open.includes(takenGift), generator: (await genList()).open.includes(takenGift) }
    await outsider.update({ folder })
    out.backIn = !(await giftsListed()).open.includes(takenGift)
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
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
  p.check(picks?.inParty && same(picks.gifts.listed, picks.gifts.all) && same(picks.gifts.open, picks.gifts.want) && picks.gifts.want.length >= 3 && picks.gifts.badged,
    "in the GM's own CharGen Mode, the Gift picker lists every Gift, those the party's other Princesses have greyed, each badged with the Game Master", picks?.gifts)
  p.check(picks?.godmothers?.offered === picks?.godmothers?.all && picks.godmothers.greyed === picks.godmothers.want && picks.godmothers.theirs === picks.godmothers.want && picks.godmothers.badged,
    "and the godmother's pick list shows every row, the party's greyed with their badge", picks?.godmothers)
  p.check(picks?.giftRefused && picks.godmotherRefused, 'a pick of a Gift or a godmother another party Princess has is refused, for the GM too, and she is left as she was', picks && { gift: picks.giftRefused, godmother: picks.godmotherRefused })
  p.check(picks?.strip?.taken > 0 && picks.strip.right && picks.strip.inert,
    "on her Creation page's strip, exactly the portraits other party Princesses have are greyed, badged with the Game Master and not to be picked", picks?.strip)
  p.check(picks?.picker?.taken > 0 && picks.picker.right && picks.picker.badged && picks.picker.unclicked && picks.picker.typedRefused,
    'in the portrait picker, exactly those are greyed and badged, a click on one does nothing, and one typed is refused with a warning naming who has it', picks?.picker)
  p.check(picks?.die?.held === picks.die.party && picks.die.party > 0 && picks.die.rolledTaken === 0 && picks.die.pressedTaken === 0,
    "the portrait's die never lands on one another party Princess has, for the GM too", picks?.die)
  p.check(picks && same(picks.generator.offered, picks.generator.all) && same(picks.generator.open, picks.generator.want) && picks.generator.picker,
    "the generator's Gift list shows every Gift, the party's greyed, and its picker is on", picks?.generator)
  p.check(picks?.outside?.listed && picks.outside.generator && picks.backIn, 'a Princess moved out of the Party folder no longer counts: her Gift is offered again, and once she is back, it is not', picks && { outside: picks.outside, backIn: picks.backIn })
  p.check(picks?.asked && picks.asked.n !== picks.outside?.gift && picks.asked.warned, "the GM's Create a Princess asking for a Gift the party has rolls another, and says so", picks?.asked)

  /* ---- One-Shot Character Mode: two players at the same moment ---- */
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
  // The confirm's title and words (the user's, 2026-12-10).
  const askWords = await pages[0].evaluate((y) => {
    const app = document.querySelector(y)?.closest('.application')
    return {
      title: app?.querySelector('.window-title')?.textContent.trim() ?? '',
      text: app?.querySelector('.window-content p')?.textContent.trim() ?? '',
      want: game.i18n.localize('PUMPKINCOACH.Chargen.OneShotAsk')
    }
  }, confirmYes)
  p.check(askWords.title === 'Create your Princess' && askWords.text === askWords.want && askWords.text.startsWith('Create your Princess now?'), "One-Shot Character Mode's confirm is titled Create your Princess and asks in the user's words", askWords)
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
  p.check(bothReady.every(Boolean) && asked.every(Boolean), 'with One-Shot Character Mode on, both players have Create a Princess, and pressing it asks each of them once', { ready: bothReady.map(Boolean), asked: asked.map(Boolean) })
  p.check(theirs.every((t, i) => t?.level === 2 && t.owners.length === 1 && t.owners[0] === players[i].id),
    "each gets a Princess of their own, at the starting level of 2 with her level rolled, made on the GM's client and filed in the Party folder", theirs)
  p.check(seen.every(s => s?.sheet && !s.window), 'with no generator window: her sheet opens on their screen', seen)

  // The star in the Actors sidebar (owned-star.mjs; the user's picks, 2026-12-10): a player's on her own
  // Princess only; the GM's on each player's, the player's name beside it; drawn again as ownership changes.
  const alderStars = await until(pages[0], (mine) => {
    const rows = [...(ui.actors?.element?.querySelectorAll('li.directory-item.entry') ?? [])]
    const marked = rows.filter(r => r.querySelector('.pc-own-star')).map(r => r.dataset.entryId)
    const own = rows.find(r => r.dataset.entryId === mine)
    if (marked.length !== 1 || marked[0] !== mine) return null
    return { marked: marked.length, noName: !own.querySelector('.pc-own-who'), label: own.querySelector('.pc-own-star').getAttribute('aria-label') === game.i18n.localize('PUMPKINCOACH.Sidebar.OwnedByYou') }
  }, theirs[0]?.id, { timeout: 10000 }).catch(() => null)
  p.check(Boolean(alderStars?.noName && alderStars.label), "a player's Actors tab stars her own Princess and no other, with no name beside it", alderStars)
  const gmStars = await until(page, ({ ids, gmOnly }) => {
    const row = id => ui.actors?.element?.querySelector(`li.directory-item.entry[data-entry-id="${id}"]`)
    const rows = ids.map(row)
    if (rows.some(r => !r?.querySelector('.pc-own-star'))) return null
    return { who: rows.map(r => r.querySelector('.pc-own-who')?.textContent.trim() ?? null), gmOnly: !row(gmOnly)?.querySelector('.pc-own-star, .pc-own-who') }
  }, { ids: theirs.map(t => t?.id), gmOnly: partyIds[0] }, { timeout: 10000 }).catch(() => null)
  p.check(Boolean(gmStars?.gmOnly) && gmStars.who.every((w, i) => w === players[i].name), "the GM's Actors tab stars each player's Princess with the player's name, and not the GM's own", { ...gmStars, players: players.map(u => u.name) })
  // Her sheet's title bar is "Princess: " and her players' names, not her name; with no player, "Princess: Game
  // Master" (the user's ask and picks, 2026-12-16).
  // Compared in the page: a failing check prints no rolled name.
  const titles = await page.evaluate(async ({ mine, gmOnly, player }) => {
    const label = game.i18n.localize('TYPES.Actor.character')
    const titleIs = async (id, who) => {
      const a = game.actors.get(id)
      await a?.sheet?.render({ force: true })
      await globalThis.__pcUntil(() => a?.sheet?.rendered || null, 8000)
      return Boolean(a) && a.sheet?.element?.querySelector('.window-title')?.textContent.trim() === `${label}: ${who}`
    }
    const own = await titleIs(mine, player)
    const gm = await titleIs(gmOnly, game.i18n.localize('PUMPKINCOACH.Sheet.TitleNoPlayer'))
    await game.actors.get(gmOnly)?.sheet?.close()
    await game.actors.get(mine)?.sheet?.close()
    return { own, gm }
  }, { mine: theirs[0]?.id, gmOnly: partyIds[0], player: players[0].name })
  p.check(titles.own && titles.gm,
    "a player's Princess's sheet is titled Princess: and the player's name, one no player plays Princess: Game Master", titles)
  const before = await page.evaluate(async ({ id, user }) => {
    const a = game.actors.get(id)
    await a.sheet.render({ force: true })
    await globalThis.__pcUntil(() => a.sheet.rendered || null, 8000)
    const was = foundry.utils.deepClone(a.ownership)
    await a.update({ ownership: { [user]: 3 } })
    return was
  }, { id: theirs[1]?.id, user: players[0].id })
  const lent = await until(pages[0], (id) => ui.actors?.element?.querySelector(`li.directory-item.entry[data-entry-id="${id}"] .pc-own-star`) ? true : null, theirs[1]?.id, { timeout: 10000 }).catch(() => null)
  const lentTitle = await until(page, ({ id, names }) => {
    const t = game.actors.get(id)?.sheet?.element?.querySelector('.window-title')?.textContent ?? ''
    return names.every(n => t.includes(n)) || null
  }, { id: theirs[1]?.id, names: players.map(u => u.name) }, { timeout: 10000 }).catch(() => null)
  await page.evaluate(({ id, was }) => game.actors.get(id)?.update({ ownership: was }, { diff: false, recursive: false }), { id: theirs[1]?.id, was: before })
  const back = await until(pages[0], (id) => !ui.actors?.element?.querySelector(`li.directory-item.entry[data-entry-id="${id}"] .pc-own-star`) || null, theirs[1]?.id, { timeout: 10000 }).catch(() => null)
  const backTitle = await until(page, ({ id, want }) => {
    const t = game.actors.get(id)?.sheet?.element?.querySelector('.window-title')?.textContent.trim() ?? ''
    return t === `${game.i18n.localize('TYPES.Actor.character')}: ${want}` || null
  }, { id: theirs[1]?.id, want: players[1].name }, { timeout: 10000 }).catch(() => null)
  await page.evaluate((id) => game.actors.get(id)?.sheet?.close(), theirs[1]?.id)
  p.check(Boolean(lent && back), "given Owner on another's Princess, the player's tab stars her at once, and unstars her when it is taken back", { lent: Boolean(lent), back: Boolean(back) })
  p.check(Boolean(lentTitle && backTitle), "her open sheet's title bar follows: both players named while lent, her own player alone once taken back", { lentTitle: Boolean(lentTitle), backTitle: Boolean(backTitle) })
  // Her player renamed: her open sheet's title takes the new name, with neither the sheet nor her
  // Configure Ownership window drawn again (owned-star.mjs; Foundry review #12: every window of hers was).
  const renamed = await page.evaluate(async ({ id, user }) => {
    const a = game.actors.get(id)
    const u = game.users.get(user)
    await a.sheet.render({ force: true })
    const config = new foundry.applications.apps.DocumentOwnershipConfig({ document: a })
    await config.render({ force: true })
    await globalThis.__pcUntil(() => (a.sheet.rendered && config.rendered) || null, 8000)
    const drawn = new Set()
    const hook = Hooks.on('renderApplicationV2', app => { if (app === a.sheet || app === config) drawn.add(app === config ? 'config' : 'sheet') })
    const was = u.name
    const now = `${was} Renamed`
    try {
      await u.update({ name: now })
      const titled = await globalThis.__pcUntil(() => (a.sheet.element?.querySelector('.window-title')?.textContent.trim() === `${game.i18n.localize('TYPES.Actor.character')}: ${now}`) || null, 8000)
      await globalThis.__pcSleep(300)
      return { titled: Boolean(titled), drawn: [...drawn] }
    } finally {
      Hooks.off('renderApplicationV2', hook)
      await u.update({ name: was })
      await config.close()
      await a.sheet.close()
    }
  }, { id: theirs[1]?.id, user: players[1].id })
  p.check(renamed.titled && !renamed.drawn.length, "her player renamed, her open sheet's title takes the new name, and neither it nor her Configure Ownership window is drawn again", renamed)
  // Assigned a Princess as their character in User Configuration, a player plays her without Owner on her by name
  // (the user's pick, 2026-12-16): her open sheet's title names them, and both Actors tabs star her; unassigned,
  // all goes back. Observer by name first, as core offers only a Princess the player may see, and it alone counts
  // for nothing.
  const lentTo = players[1]
  const assignWas = await page.evaluate(({ id, user }) => ({ ownership: foundry.utils.deepClone(game.actors.get(id).ownership), character: game.users.get(user).character?.id ?? null }), { id: partyIds[0], user: lentTo.id })
  p.cleanup(() => page.evaluate(async ({ id, user, was }) => {
    await game.users.get(user)?.update({ character: was.character })
    await game.actors.get(id)?.update({ ownership: was.ownership }, { diff: false, recursive: false })
  }, { id: partyIds[0], user: lentTo.id, was: assignWas }))
  const assigned = await page.evaluate(async ({ id, user }) => {
    const a = game.actors.get(id)
    const u = game.users.get(user)
    const label = game.i18n.localize('TYPES.Actor.character')
    const titleNow = () => a.sheet.element?.querySelector('.window-title')?.textContent.trim() ?? ''
    await a.sheet.render({ force: true })
    await globalThis.__pcUntil(() => a.sheet.rendered || null, 8000)
    await a.update({ ownership: { [user]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER } })
    await globalThis.__pcSleep(300)
    const observer = titleNow() === `${label}: ${game.i18n.localize('PUMPKINCOACH.Sheet.TitleNoPlayer')}`
    await u.update({ character: id })
    const titled = Boolean(await globalThis.__pcUntil(() => titleNow() === `${label}: ${u.name}` || null, 8000))
    const gmStar = Boolean(await globalThis.__pcUntil(() => ui.actors?.element?.querySelector(`li.directory-item.entry[data-entry-id="${id}"] .pc-own-who`)?.textContent.trim() === u.name || null, 8000))
    return { observer, titled, gmStar }
  }, { id: partyIds[0], user: lentTo.id })
  const theirStar = await until(pages[1], (id) => ui.actors?.element?.querySelector(`li.directory-item.entry[data-entry-id="${id}"] .pc-own-star`) ? true : null, partyIds[0], { timeout: 10000 }).catch(() => null)
  p.check(assigned.observer && assigned.titled && assigned.gmStar && Boolean(theirStar),
    'assigned a Princess as their character, a player is named in her title bar and starred beside her in both Actors tabs; Observer by name alone names no one', { ...assigned, theirStar: Boolean(theirStar) })
  const unassigned = await page.evaluate(async ({ id, user }) => {
    const a = game.actors.get(id)
    await game.users.get(user).update({ character: null })
    const want = `${game.i18n.localize('TYPES.Actor.character')}: ${game.i18n.localize('PUMPKINCOACH.Sheet.TitleNoPlayer')}`
    const titled = Boolean(await globalThis.__pcUntil(() => a.sheet.element?.querySelector('.window-title')?.textContent.trim() === want || null, 8000))
    const gmStar = Boolean(await globalThis.__pcUntil(() => !ui.actors?.element?.querySelector(`li.directory-item.entry[data-entry-id="${id}"] .pc-own-star`) || null, 8000))
    await a.sheet.close()
    return { titled, gmStar }
  }, { id: partyIds[0], user: lentTo.id })
  const theirsGone = await until(pages[1], (id) => !ui.actors?.element?.querySelector(`li.directory-item.entry[data-entry-id="${id}"] .pc-own-star`) || null, partyIds[0], { timeout: 10000 }).catch(() => null)
  p.check(unassigned.titled && unassigned.gmStar && Boolean(theirsGone), 'unassigned, her title bar says Princess: Game Master again and neither tab stars her', { ...unassigned, theirsGone: Boolean(theirsGone) })
  await page.evaluate(({ id, was }) => game.actors.get(id)?.update({ ownership: was }, { diff: false, recursive: false }), { id: partyIds[0], was: assignWas.ownership })
  const everyone = await traitsOf(page, [...partyIds, ...theirs.map(t => t?.id)].filter(Boolean))
  p.check(theirs.every(Boolean) && TRAITS.every(key => allDiffer(everyone, key)),
    'pressed at the same moment, their two Princesses share no Gift, first name, fairy godmother, realm or portrait with each other or with the party', clashes(everyone))

  // A second press: a warning, no question, nothing made.
  const [alder, birch] = pages
  await alder.evaluate(() => { globalThis.__pcNotes = [] })
  await alder.evaluate((b) => document.querySelector(b)?.click(), button)
  // The warning names her (the user's ask, 2026-12-10).
  const warned = await until(alder, (id) => globalThis.__pcNotes?.includes(game.i18n.format('PUMPKINCOACH.Chargen.OneShotHaveName', { name: game.actors.get(id)?.name ?? '' })) || null, theirs[0]?.id, { timeout: 10000 }).catch(() => null)
  const quiet = await alder.evaluate((y) => !document.querySelector(y), confirmYes)
  p.check(Boolean(warned) && quiet, 'pressed again, it warns that the player already has a Princess, naming her, and asks nothing', { warned: Boolean(warned), quiet })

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
  // Whether the refusal names hers, read in the page: a failing check prints no rolled name.
  const againNamed = await page.evaluate(({ names, id }) => Array.isArray(names) && names.includes(game.actors.get(id)?.name), { names: againAsked?.names ?? null, id: theirs[1]?.id })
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
  p.check(blankAsked?.refused === 'oneShot' && againAsked?.refused === 'oneShotHave' && againNamed, 'asked by hand, a blank Princess is refused, and so is a second one, the refusal naming hers', { blank: answerOf(blankAsked), again: answerOf(againAsked), named: againNamed })
  p.check(made && !made.typedName && !made.pronouns && made.giftRolled, 'with hers out of the party, one asked by hand is made, rolled whole: the name, pronouns and Gift sent are left out', { answer: answerOf(typed), made })

  /* ---- One-Shot Character Mode off: Create a Princess opens the window again ---- */
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'chargen' }))
  const oneShotOff = await press('pc-chargen-one-shot', 'true') && await reads('one-shot', false, 'pc-chargen-one-shot')
  await until(alder, () => game.settings.get('pumpkin-coach', 'one-shot') === false || null, null, { timeout: 10000 }).catch(() => null)
  await alder.evaluate((b) => document.querySelector(b)?.click(), button)
  const windowBack = await until(alder, () => foundry.applications.instances.get('pumpkin-coach-generator')?.rendered || null, null, { timeout: 10000 }).catch(() => null)
  await alder.evaluate(() => foundry.applications.instances.get('pumpkin-coach-generator')?.close())
  p.check(Boolean(oneShotOff && windowBack), "One-Shot Character Mode turned off on the CharGen page, the player's Create a Princess opens the window again", { off: Boolean(oneShotOff), window: Boolean(windowBack) })
  // On again: a full party is One-Shot Character Mode's, like the rest of the party's uniqueness.
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'one-shot', true))
  await until(birch, () => game.settings.get('pumpkin-coach', 'one-shot') === true || null, null, { timeout: 10000 }).catch(() => null)

  /* ---- A full party: no repeat, ever ---- */
  // Birch's typed Princess moved out too, so Birch has none in the party; then every Gift still open is
  // given to a Princess made straight into the Party folder (a folder chosen: no refusal for her).
  url.taken = systemScript('chargen/party-taken.mjs')
  url.dash = systemScript('dashboard/dashboard-app.mjs')
  await page.evaluate((id) => game.actors.get(id)?.update({ folder: null }), typed?.id)
  const gifted = await page.evaluate(async ({ tag, url, folder }) => {
    const { realRows } = await import(url.rows)
    const { TABLES, giftKeyFor } = await import(url.rules)
    const { openGifts, partyFull, partyTaken } = await import(url.taken)
    const gifts = realRows(TABLES.gift).map(r => ({ key: giftKeyFor(r.name), n: r.range[0] }))
    const open = openGifts(gifts, new Set(), partyTaken().gift)
    const made = await CONFIG.Actor.documentClass.createDocuments(open.map((g, i) => ({
      name: `${tag} Gift holder ${i}`,
      type: 'character',
      folder,
      system: { giftChoice: { value: g.key ?? '' } },
      flags: { 'pumpkin-coach': { chargen: { record: { gift: { n: g.n, key: g.key } }, gift: { n: g.n } } } }
    })))
    return { ids: made.map(a => a.id), holders: made.map(a => ({ id: a.id, n: a.getFlag('pumpkin-coach', 'chargen').gift.n })), full: partyFull() }
  }, { tag: PROBE_TAG, url, folder: setup.folder })
  for (const id of gifted.ids) p.cleanup(() => deleteWithCards(page, id))
  await page.evaluate(() => { globalThis.__pcNotes = [] })
  const giftFull = await page.evaluate(async ({ tag, pantry, alderId, alderName, folder }) => {
    const api = game.pumpkinCoach
    const out = {}
    const before = game.actors.size
    out.created = Boolean(await api.createPrincess({ name: `${tag} Too many`, sheet: false }))
    // Core's Create Actor with no folder chosen: refused at its creation.
    out.core = Boolean(await CONFIG.Actor.documentClass.create({ name: `${tag} Core made`, type: 'character' }))
    // Core's Create Actor with the Party folder chosen: refused too.
    out.coreInto = Boolean(await CONFIG.Actor.documentClass.create({ name: `${tag} Core into`, type: 'character', folder }))
    out.made = game.actors.size - before
    // Core's Duplicate of a Party Princess (the directory's own clone, which keeps her folder): made,
    // but out of the Party folder, where she would repeat her Gift.
    const copy = await game.actors.get(alderId)?.clone({ name: `${tag} Copy` }, { save: true, addSource: true, discardInvalidEmbedded: true })
    out.copy = { made: Boolean(copy), out: Boolean(copy) && copy.folder?.id !== folder }
    await copy?.delete()
    // Every Gift greyed in the picker, the players' by name and the GM's as the Game Master.
    const asked = api.chargen.pickField(game.actors.get(pantry), 'gift')
    const el = await globalThis.__pcUntil(() => document.querySelector('.application.pc-gift-pick-dialog input[name="gift"]')?.closest('.application'), 8000)
    const radios = [...(el?.querySelectorAll('input[name="gift"]') ?? [])].filter(r => r.value !== 'random')
    const badgeOf = n => radios.find(r => Number(r.value) === n)?.closest('label')?.querySelector('.pc-gift-pick-badge')?.textContent ?? ''
    const alderGift = game.actors.get(alderId)?.getFlag('pumpkin-coach', 'chargen')?.gift?.n
    const gmGift = game.folders.get(folder).contents.find(a => !a.hasPlayerOwner && a.getFlag('pumpkin-coach', 'chargen')?.gift?.n != null)?.getFlag('pumpkin-coach', 'chargen').gift.n
    out.picker = {
      rows: radios.length,
      greyed: radios.filter(r => r.disabled).length,
      player: badgeOf(alderGift).includes(alderName),
      gm: badgeOf(gmGift).includes(game.i18n.localize('PUMPKINCOACH.Chargen.TakenGm'))
    }
    el?.querySelector('button[data-action="cancel"]')?.click()
    await asked
    // The generator is titled "Party is full!" with the crown and shows only why, what to do and
    // Close: no field, no picker, no button to make one. Close closes it.
    await api.openGenerator()
    const app = foundry.applications.instances.get('pumpkin-coach-generator')
    const gen = app?.element
    const L = k => game.i18n.localize(k)
    const text = s => gen?.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim()
    const buttons = [...(gen?.querySelectorAll('.window-content button') ?? [])]
    out.generator = {
      title: text('.window-title') === L('PUMPKINCOACH.Chargen.FullTitle'),
      crown: Boolean(gen?.querySelector('.window-icon.fa-crown') && gen?.querySelector('.pc-full-badge .fa-crown')),
      why: text('.pc-full-why') === L('PUMPKINCOACH.Chargen.FullGift'),
      room: text('.pc-full-room') === L('PUMPKINCOACH.Chargen.FullRoom'),
      only: gen?.querySelector('.pc-body')?.children.length === 1,
      fields: (gen?.querySelectorAll('input, select').length ?? 1) === 0,
      close: buttons.length === 1 && buttons[0].dataset.action === 'close',
      wide: (gen?.offsetWidth ?? 0) >= 500
    }
    buttons[0]?.click()
    out.generator.closes = Boolean(await globalThis.__pcUntil(() => (!app?.rendered) || null, 5000))
    if (app?.rendered) await app.close()
    return out
  }, { tag: PROBE_TAG, pantry: picks?.id, alderId: theirs[0]?.id, alderName: players[0].name, folder: setup.folder })
  const giftWarned = await heard(page, 'PUMPKINCOACH.Chargen.PartyFullGift')
  p.check(gifted.full === 'gift' && !giftFull.created && !giftFull.core && !giftFull.coreInto && giftFull.made === 0 && Boolean(giftWarned),
    "with every Gift held in the Party folder, neither the GM's Create a Princess nor core's Create Actor, with no folder or the Party folder chosen, makes one, and the GM is told why", { full: gifted.full, ...giftFull, warned: Boolean(giftWarned) })
  p.check(giftFull.copy.made && giftFull.copy.out, "core's Duplicate of a Party Princess is made, but left out of the Party folder", giftFull.copy)
  p.check(giftFull.picker.rows > 0 && giftFull.picker.greyed === giftFull.picker.rows && giftFull.picker.player && giftFull.picker.gm,
    "the Gift picker still opens, every Gift greyed, a player's badged with the player's name and the GM's with the Game Master", giftFull.picker)
  p.check(Object.values(giftFull.generator).every(Boolean), 'the generator is titled Party is full! with the crown, shows only why, what to do and one Close that closes it, and is wider', giftFull.generator)
  // A player's request: refused by the GM's client (Birch's: Birch has none in the party, which One-Shot Character Mode would refuse first).
  const playerAsked = await ask(birch, { kind: 'rolled' })
  p.check(playerAsked?.refused === 'partyFullGift', "a player's request is refused by the GM's client as a full party", answerOf(playerAsked))
  // One-Shot Character Mode: Birch, with no Princess in the party, is told the party is full and gets none (asked
  // first only when Birch's client can't read the tables, and so learns it from the GM's client).
  await birch.evaluate(() => { globalThis.__pcNotes = [] })
  await birch.evaluate((b) => document.querySelector(b)?.click(), button)
  const birchAsked = await until(birch, (y) => document.querySelector(y) || globalThis.__pcNotes.length || null, confirmYes, { timeout: 10000 }).catch(() => null)
  const birchConfirm = await birch.evaluate((y) => { const b = document.querySelector(y); b?.click(); return Boolean(b) }, confirmYes)
  const birchWarned = await heard(birch, 'PUMPKINCOACH.Chargen.PartyFullGift')
  const birchNone = await page.evaluate(({ user, folder }) => !game.folders.get(folder).contents.some(a => (a.ownership?.[user] ?? 0) >= 3), { user: players[1].id, folder: setup.folder })
  p.check(Boolean(birchAsked && birchWarned) && birchNone, "One-Shot Character Mode's Create a Princess on a full party: the player is told why, and nothing is made", { confirm: birchConfirm, warned: Boolean(birchWarned), none: birchNone })

  // One Gift freed, every godmother held: full by godmothers; the list shows every one greyed.
  const freed = gifted.holders[0]
  await deleteWithCards(page, freed.id)
  const godded = await page.evaluate(async ({ tag, url, folder }) => {
    const { realRows } = await import(url.rows)
    const { TABLES } = await import(url.rules)
    const { openGodmothers, partyFull, partyTaken } = await import(url.taken)
    const open = openGodmothers(realRows(TABLES.godmother), partyTaken().godmother)
    const html = s => `<p>${foundry.utils.escapeHTML(s)}</p>`
    const made = await CONFIG.Actor.documentClass.createDocuments(open.map((r, i) => ({ name: `${tag} Godmother holder ${i}`, type: 'character', folder, system: { fairyGodmother: html(r.name) } })))
    // Each holder found by her name, never by the order created (several made at once may come back in
    // another); the first one's godmother kept in the page for the last check, so no row is printed.
    const ids = open.map((r, i) => made.find(a => a.name === `${tag} Godmother holder ${i}`)?.id ?? null)
    globalThis.__pcFreedGodmother = String(open[0]?.name ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
    return { ids, full: partyFull() }
  }, { tag: PROBE_TAG, url, folder: setup.folder })
  for (const id of godded.ids) if (id) p.cleanup(() => deleteWithCards(page, id))
  await page.evaluate(() => { globalThis.__pcNotes = [] })
  const godFull = await page.evaluate(async ({ tag, pantry }) => {
    const api = game.pumpkinCoach
    const created = Boolean(await api.createPrincess({ name: `${tag} No godmother left`, sheet: false }))
    const asked = api.chargen.pickField(game.actors.get(pantry), 'godmother')
    const dialog = await globalThis.__pcUntil(() => document.querySelector('.application.pc-pick-dialog input[name="pick"]')?.closest('.application'), 8000)
    const entries = [...(dialog?.querySelectorAll('input[name="pick"]') ?? [])].filter(r => r.value !== 'random')
    const list = { rows: entries.length, greyed: entries.filter(r => r.disabled).length, badged: entries.every(r => r.closest('label')?.querySelector('.pc-pick-badge')), random: dialog?.querySelector('input[value="random"]')?.checked === true }
    dialog?.querySelector('button[data-action="cancel"]')?.click()
    await asked
    // The generator gives the godmothers as the reason.
    await api.openGenerator()
    const app = foundry.applications.instances.get('pumpkin-coach-generator')
    const why = app?.element?.querySelector('.pc-full-why')?.textContent.replace(/\s+/g, ' ').trim() === game.i18n.localize('PUMPKINCOACH.Chargen.FullGodmother')
    await app?.close()
    return { created, list, why }
  }, { tag: PROBE_TAG, pantry: picks?.id })
  const godWarned = await heard(page, 'PUMPKINCOACH.Chargen.PartyFullGodmother')
  p.check(godded.full === 'godmother' && !godFull.created && Boolean(godWarned) && godFull.why, 'with a Gift freed but every godmother held, the party is still full, and the GM is told why, the generator too', { full: godded.full, created: godFull.created, warned: Boolean(godWarned), generator: godFull.why })
  p.check(godFull.list.rows > 0 && godFull.list.greyed === godFull.list.rows && godFull.list.badged && godFull.list.random, 'the godmother list still opens, every row greyed and badged, Random ticked', godFull.list)

  // One Fairy Godmother chosen for every new Princess (the one-godmother setting; the user's ask and pick of
  // mock-ups, 2026-12-14), while every godmother is held: the party shares her, so it is no longer full over
  // godmothers; the next Princess gets her, and her Creation page has a lock for Roll and Pick, Pick taking
  // her with no list. The CharGen page's select shows her, its lines leave the Godmother out, and choosing
  // the book's way there writes the setting back. The Princess made is deleted at once: she took the Gift
  // that was freed, which the checks below hand out again.
  const chose = await page.evaluate(async ({ tag, url }) => {
    const { worldServices } = await import(url.rows)
    const { TABLES } = await import(url.rules)
    const { partyFull } = await import(url.taken)
    const norm = s => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
    const rows = worldServices().rows(TABLES.godmother) ?? []
    const row = rows[1] ?? rows[0]
    if (!row) return null
    await game.settings.set('pumpkin-coach', 'one-godmother', row.range[0])
    const full = partyFull()
    const a = await game.pumpkinCoach.createPrincess({ name: `${tag} Godmother for all`, sheet: false })
    const got = Boolean(a) && norm(a.getFlag('pumpkin-coach', 'chargen')?.record?.godmother) === norm(row.name) && norm(a.system.fairyGodmother) === norm(row.name)
    if (!a) return { n: row.range[0], full, id: null, got }
    // Her Creation page: a lock where Roll and Pick stood, its tooltip set; the other steps keep their Pick.
    await game.pumpkinCoach.chargen.setMode(a, true)
    await a.sheet.render({ force: true })
    const step = await globalThis.__pcUntil(() => document.querySelector(`.pc-sheet[id*="${a.id}"] .pc-step[data-field="godmother"]`), 8000)
    const lock = {
      lock: Boolean(step?.querySelector('.pc-step-lock[data-tooltip-text]')),
      noRoll: !step?.querySelector('[data-action="chargenRoll"]'),
      noPick: !step?.querySelector('[data-action="chargenPick"]'),
      others: Boolean(document.querySelector(`.pc-sheet[id*="${a.id}"] .pc-step[data-field="first"] [data-action="chargenPick"]`))
    }
    // Pick asked for anyway (the API): no list opens, and she keeps the chosen one.
    await game.pumpkinCoach.chargen.pickField(a, 'godmother')
    await globalThis.__pcSleep(300)
    const picked = { noList: !document.querySelector('.application.pc-pick-dialog'), kept: norm(game.actors.get(a.id)?.system.fairyGodmother) === norm(row.name) }
    await a.sheet.close()
    // The CharGen page: her row picked, the party's line and the One-Shot words without the Godmother.
    await game.pumpkinCoach.openDashboard({ page: 'chargen' })
    const select = await globalThis.__pcUntil(() => document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page select[name="godmother"]'), 8000)
    const pageEl = document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page')
    const text = el => el?.textContent.replace(/\s+/g, ' ').trim()
    const dash = {
      value: select?.value === String(row.range[0]),
      options: select?.options.length === rows.length + 1 && select?.options[0]?.value === '0',
      unique: text(pageEl?.querySelector('.pc-chargen-unique span')) === game.i18n.localize('PUMPKINCOACH.Dashboard.CharGen.UniqueShared'),
      oneShot: [...(pageEl?.querySelectorAll('.pc-chargen-text') ?? [])].some(t => text(t) === game.i18n.localize('PUMPKINCOACH.Settings.OneShotHintShared'))
    }
    // The book's way chosen there: the setting is 0 again, and the page's lines name the Godmother again.
    select.value = '0'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    dash.written = Boolean(await globalThis.__pcUntil(() => game.settings.get('pumpkin-coach', 'one-godmother') === 0 || null, 5000))
    dash.back = Boolean(await globalThis.__pcUntil(() => text(document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page .pc-chargen-unique span')) === game.i18n.localize('PUMPKINCOACH.Dashboard.CharGen.Unique') || null, 5000))
    await (await import(url.dash)).currentDashboard()?.close()
    return { n: row.range[0], full, id: a.id, got, lock, picked, dash }
  }, { tag: PROBE_TAG, url })
  if (chose?.id) await deleteWithCards(page, chose.id)
  // She gone, her Gift is free again and every godmother is still held: full over godmothers.
  const fullAgain = await page.evaluate(async (taken) => (await import(taken)).partyFull(), url.taken)
  p.check(Boolean(chose) && chose.full === null && chose.got, 'with a Fairy Godmother chosen for all, a party holding every godmother is not full, and the next Princess gets her', chose && { full: chose.full, got: chose.got })
  p.check(Boolean(chose?.lock) && Object.values(chose.lock).every(Boolean) && Object.values(chose.picked).every(Boolean),
    'her Creation page shows a lock for Roll and Pick on the Fairy Godmother step, and Pick by the API opens no list and keeps her', chose && { lock: chose.lock, picked: chose.picked })
  p.check(Boolean(chose?.dash) && Object.values(chose.dash).every(Boolean) && fullAgain === 'godmother',
    "the CharGen page's select shows her among the book's way and every row, its lines leave the Godmother out, and choosing the book's way writes it back, the party full over godmothers again", { dash: chose?.dash, fullAgain })

  // One godmother freed too: the same generator window, opened again, is Create a Princess once more.
  await deleteWithCards(page, godded.ids[0])
  const reopened = await page.evaluate(async () => {
    await game.pumpkinCoach.openGenerator()
    const app = foundry.applications.instances.get('pumpkin-coach-generator')
    const gen = app?.element
    const out = {
      title: gen?.querySelector('.window-title')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Chargen.Title'),
      icon: Boolean(gen?.querySelector('.window-icon.fa-wand-magic-sparkles')),
      form: Boolean(gen?.querySelector('input[name="name"]') && gen?.querySelector('button[type="submit"]')),
      notice: !gen?.querySelector('.pc-chargen-full'),
      width: (gen?.offsetWidth ?? 999) < 500
    }
    await app?.close()
    return out
  })
  p.check(Object.values(reopened).every(Boolean), 'with room again, the generator reopens as Create a Princess with its wand, its form and its own width', reopened)
  // The next Princess gets exactly the Gift and the godmother freed.
  const last = await page.evaluate(async (tag) => {
    const a = await game.pumpkinCoach.createPrincess({ name: `${tag} Last one`, sheet: false })
    const r = a?.getFlag('pumpkin-coach', 'chargen')?.record
    const godmother = String(r?.godmother ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
    return a ? { id: a.id, gift: r?.gift?.n ?? null, godmother: Boolean(godmother) && godmother === globalThis.__pcFreedGodmother } : null
  }, PROBE_TAG)
  if (last?.id) p.cleanup(() => deleteWithCards(page, last.id))
  p.check(last && last.gift === freed.n && last.godmother, 'with one of each freed, the next Princess gets exactly that Gift and that godmother', { last, gift: freed.n })

  /* ---- The Game Master in two tabs, each the one elected for a request at the same instant ---- */
  const tab = await sameUserPage(p, page)
  const cherry = await probeUser(p, page, 'Cherry')
  const createJs = systemScript('chargen/create.mjs')
  const gone = (id) => until(tab, (id) => !game.actors.has(id) || null, id, { timeout: 8000 })
  if (last?.id) {
    await deleteWithCards(page, last.id)
    await gone(last.id)
  }
  // Two requests at once, the Princesses they made (their Gifts read, then deleted), and how many more the party held.
  const askTwice = async (users) => {
    const said = await atOnce([page, tab], async ({ createJs, users, n }) => (await import(createJs)).serveCreate({ kind: 'rolled' }, { user: game.users.get(users[n]) }), { createJs, users })
    const ids = said.map(s => s?.id).filter(id => typeof id === 'string')
    const gifts = (await traitsOf(page, ids)).map(t => t.gift)
    for (const id of ids) {
      await deleteWithCards(page, id)
      await gone(id)
    }
    return { said: said.map(answerOf).sort().join(), differ: new Set(gifts).size === gifts.length }
  }
  const forOne = []
  for (let i = 0; i < 3; i++) forOne.push(await askTwice([players[1].id, cherry.id]))
  p.check(forOne.every(r => r.said === 'made,partyFullGift' || r.said === 'made,partyFullGodmother'), 'two players asking in the same instant for a Princess with the last free Gift, answered by two tabs of the Game Master: one is made, and the other is told the party is full', forOne)
  // Two more of each freed: room enough for two, and still one Princess for one player.
  for (const id of [...gifted.holders.slice(1, 3).map(h => h.id), ...godded.ids.slice(1, 3)].filter(Boolean)) {
    await deleteWithCards(page, id)
    await gone(id)
  }
  const forTwo = []
  for (let i = 0; i < 3; i++) forTwo.push(await askTwice([players[1].id, cherry.id]))
  p.check(forTwo.every(r => r.said === 'made,made' && r.differ), 'with room for both, two players asking in the same instant each get a Princess, their Gifts unlike', forTwo)
  const forSame = []
  for (let i = 0; i < 3; i++) forSame.push(await askTwice([cherry.id, cherry.id]))
  p.check(forSame.every(r => r.said === 'made,oneShotHave'), 'one player asking twice in the same instant gets one Princess', forSame)
  const turnsLeft = await Promise.all([page, tab].map(pg => pg.evaluate(() => Object.keys(game.user.flags['pumpkin-coach']?.turns ?? {}).length)))
  p.check(turnsLeft.join() === '0,0', 'no turn is left standing once all is done', turnsLeft)
} catch (err) {
  await p.threw(err)
}
await p.finish()
