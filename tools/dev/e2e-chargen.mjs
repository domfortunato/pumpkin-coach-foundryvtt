#!/usr/bin/env node
/* global CONFIG, CONST, Event, Node, document, game, getComputedStyle, foundry, ui */
// dev:chargen: the generator on the built tables. Create a Princess is at the foot of the Actors
// sidebar for the GM and opens its window, which keeps what was typed and picked when it is opened
// again while open; Princesses rolled through the API land with every step
// filled (no table skipped), Virtues and Heart Points in the book's dice ranges, a Gift the system
// knows, items each flagged with their step, the record on the actor and a card in the chat. A Gift
// chosen by number (a supplement's) is the one she gets. A blank Princess opens in creation mode with
// nothing rolled, and "roll the rest" fills her in. Her things are in Air Bladder's order (weapons,
// armor, the rest) and a thing added later goes to the bottom; things made at once (a batch, or a
// step rolled again in creation mode) land there in the batch's order, on a Princess only, and a
// thing named as a shield made with no Armor takes a shield's. Create submitted twice, and "roll the
// rest" asked twice at once, each do their work once. Two tabs of one GM: a level raise posts its
// card once (sent with noHook too), and core's Create Actor asks how to make her in the tab that made
// her only. At a starting level of 2, both ways of making her at random roll her level 2 at once.
// The creation and level cards carry her Virtues' and Heart Points' rolls, so their dice are thrown
// with core's dice sound; a step with no such roll carries none. The Gift picker lists Random and every
// Gift with its tagline, its panel following the row checked; Choose, Cancel and Random do what they say,
// in creation mode and in the generator; the GM's eye switches a Gift off, and rolls and the generator
// then leave it out, the last one never off. The CharGen page's switch lets players create: a player core
// lets create no actor has their Princess made by the GM's client, and switched off, is refused. The
// Character Creation settings for the Virtues: at 3d4+3 the generator's Virtues fall between 6 and 15,
// each step rolled on it and the Creation page's Roll naming it; with the re-roll off, three Virtues
// forced low stay low; on, the roll in creation mode that completes the three rolls all three again
// and her card counts it, and the generator on dice forced low rolls hers again too, her card counting
// it, and she has a Virtue of 10 or more, her card's dice still hers. A Princess made under core's default
// name keeps it, so one made in another language is unnamed here until a name is typed. Counts, keys
// and ranges only. It runs with no Party folder in the world, where no Princess is compared with another
// (chargen/party-taken.mjs): it makes more Princesses than the books have Gifts. dev:oneshot checks the
// party's uniqueness and One-Shot Character Mode.
import { FOUNDRY_URL, PROBE_TAG, VIEWPORT, deleteWithCards, forceSetting, pageHelpers, systemScript, probe, probeUser, rolledPrincess, scaled, sidebarTab, sweep, until, waitReady, watchPage, withDice } from './lib.mjs'

const p = probe('dev:chargen', { watchdogMs: 300000 })
const ROLLS = 6

/**
 * A second page joined as the very Gamemaster the probe's page is: two tabs of one user, the second in
 * a browser context of its own (a session of its own), watched for errors with the probe's pages and
 * closed when the probe ends. Core's /join (a `userId` dropdown from 14.369) disables the option of a
 * user already in the world, so it is enabled again first, as Base Knavery's join helper does; 14.367
 * and 14.368 take the name typed.
 */
async function sameGmPage (p, page) {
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
  if (!picked) throw new Error('join: the second tab found no option for the Gamemaster of the first')
  await tab.locator('button[type="submit"][name="join"], form#join-game button[type="submit"]').first().click({ timeout: scaled(15000) })
  await waitReady(tab, 'after the second tab joined')
  return tab
}

/** The raise cards about actor `id` in a page's chat log, by the card's flag (sheet/level-up.mjs postRaise). */
const raiseCount = (id) => game.messages.filter(m => {
  const card = m.getFlag('pumpkin-coach', 'card')
  return card?.name === 'level-up' && card.data?.kind === 'raise' && card.data?.actorId === id
}).length

/**
 * A new Princess at level 1, raised to 2 from the page `from` (one of the two tabs) with `options`:
 * waited for in both tabs (each sees her at level 2 and a raise card), then counted in each after a
 * moment, so a second card, from the tab that did not raise her, would be there too. `preHooked` says
 * whether a preUpdateActor hook ran in the raising tab (noHook skips the pre-hooks alone).
 */
async function raiseIn (p, page, tab, from, name, options = {}) {
  const id = await page.evaluate(async (name) => (await CONFIG.Actor.documentClass.create({ name, type: 'character', system: { level: { value: 1 } } }, { pcSilent: true })).id, name)
  p.cleanup(() => deleteWithCards(page, id))
  await until(tab, (id) => Boolean(game.actors.get(id)), id, { timeout: 10000 })
  const preHooked = await from.evaluate(async ({ id, options }) => {
    let called = false
    const hook = Hooks.on('preUpdateActor', (actor) => { if (actor.id === id) called = true })
    try {
      await game.actors.get(id).update({ 'system.level.value': 2 }, options)
    } finally {
      Hooks.off('preUpdateActor', hook)
    }
    return called
  }, { id, options })
  for (const pg of [page, tab]) {
    await until(pg, (id) => game.actors.get(id)?.system.level.value === 2, id, { timeout: 10000 })
    await until(pg, raiseCount, id, { timeout: 8000 })
  }
  await page.waitForTimeout(scaled(1500))
  return { preHooked, first: await page.evaluate(raiseCount, id), second: await tab.evaluate(raiseCount, id) }
}

try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))

  // The world's Party folder set aside while this runs (renamed, its mark turned off; both put back), so
  // nothing here is steered from another Princess's Gift, name, godmother or realm. Its new name carries
  // no PROBE_TAG, so no sweep deletes it should the put-back fail.
  const parked = await page.evaluate(async () => {
    const names = [game.i18n.localize('PUMPKINCOACH.Dashboard.Party.FolderName'), 'Party'].map(n => n.toLowerCase())
    const folders = game.folders.filter(f => f.type === 'Actor' && (f.getFlag('pumpkin-coach', 'party') || names.includes(f.name.trim().toLowerCase())))
    const was = folders.map(f => ({ id: f.id, name: f.name, flag: f.getFlag('pumpkin-coach', 'party') ?? null }))
    if (was.length) await foundry.documents.Folder.updateDocuments(was.map(f => ({ _id: f.id, name: `${f.name} (set aside by dev:chargen)`, 'flags.pumpkin-coach.party': false })))
    return was
  })
  p.cleanup(() => page.evaluate(async (was) => {
    const back = was.filter(f => game.folders.get(f.id)).map(f => ({ _id: f.id, name: f.name, ...(f.flag ? { 'flags.pumpkin-coach.party': f.flag } : {}) }))
    if (back.length) await foundry.documents.Folder.updateDocuments(back)
  }, parked))

  // The window, from the Actors sidebar.
  await sidebarTab(page, 'actors')
  const opener = page.locator('#sidebar .pumpkin-coach-chargen-open').first()
  await opener.waitFor({ state: 'visible', timeout: scaled(15000) })
  await opener.click()
  const win = await page.waitForFunction(() => [...foundry.applications.instances.values()]
    .some(a => a.constructor.name === 'GeneratorApp' && a.rendered), null, { timeout: scaled(15000) }).then(() => true).catch(() => false)
  p.check(win, 'Create a Princess at the foot of the Actors sidebar opens the generator window')
  // Its two buttons stand apart (they had touched, with no gap between them).
  const apart = await page.evaluate(() => {
    const form = [...foundry.applications.instances.values()].find(a => a.constructor.name === 'GeneratorApp')?.element
    const blank = form?.querySelector('.pc-foot button[data-action="createBlank"]')?.getBoundingClientRect()
    const create = form?.querySelector('.pc-foot button[type="submit"]')?.getBoundingClientRect()
    return blank && create ? Math.round(create.left - blank.right) : null
  })
  p.check(apart !== null && apart >= 4, "the generator's A blank Princess and Roll and create buttons stand apart", { gap: apart })
  // Themed whole as the Attack dialog is, in the user's own theme (the user's ask, 2026-12-15): the accent's
  // title bar, its title and labels in the heading face (the user's pick of a mock-up, A); Roll and create
  // focused on opening, so Enter takes it, and filled with the accent's wash as a dialog's default, A blank
  // Princess not.
  const look = await page.evaluate(() => {
    const el = [...foundry.applications.instances.values()].find(a => a.constructor.name === 'GeneratorApp')?.element
    if (!el) return null
    const theme = game.settings.get('pumpkin-coach', 'dashboard-theme')
    const accent = getComputedStyle(el).getPropertyValue('--pc-accent').trim()
    const probe = document.createElement('span')
    probe.style.color = accent
    el.append(probe)
    const accentRgb = getComputedStyle(probe).color
    probe.remove()
    const create = el.querySelector('.pc-foot button[type="submit"]')
    const blank = el.querySelector('.pc-foot button[data-action="createBlank"]')
    const label = el.querySelector('.form-group > label')
    return {
      themed: el.classList.contains('pc-themed') && el.classList.contains(`pc-theme-${theme}`),
      bar: getComputedStyle(el.querySelector('.window-header')).backgroundColor === accentRgb,
      title: getComputedStyle(el.querySelector('.window-title')).fontFamily.startsWith('"PC Display"'),
      label: Boolean(label) && getComputedStyle(label).fontFamily.startsWith('"PC Display"'),
      focused: document.activeElement === create,
      filled: Boolean(create && blank) && getComputedStyle(create).backgroundColor !== getComputedStyle(blank).backgroundColor && getComputedStyle(create).fontWeight === '700'
    }
  })
  p.check(look && Object.values(look).every(Boolean), "Create a Princess wears the user's theme as the Attack dialog does, its labels in the heading face, Roll and create focused and filled as the default", look)

  // Create, submitted twice at once (a double click), makes one Princess, not two.
  const twice = `${PROBE_TAG} twice`
  await page.evaluate((name) => {
    const form = [...foundry.applications.instances.values()].find(a => a.constructor.name === 'GeneratorApp')?.element
    if (!form) return
    form.querySelector('input[name="name"]').value = name
    form.querySelector('input[name="sheet"]').checked = false
    form.requestSubmit()
    form.requestSubmit()
  }, twice)
  p.cleanup(() => page.evaluate((name) => Promise.all(game.actors.filter(a => a.name.includes(name)).map(a => a.delete())), twice))
  await until(page, (name) => game.actors.some(a => a.name.includes(name)) || null, twice, { timeout: 15000 })
  await page.waitForTimeout(scaled(2000))
  const made = await page.evaluate((name) => game.actors.filter(a => a.name.includes(name)).length, twice)
  p.check(made === 1, 'Create, submitted twice at once, makes one Princess', made)
  await page.evaluate(() => [...foundry.applications.instances.values()].filter(a => a.constructor.name === 'GeneratorApp').forEach(a => a.close()))

  // Opened again while open (to see tables built since, say), the window keeps what was typed and picked
  // (Foundry review #8: the redraw cleared the form): a name, pronouns, a Gift and the open-sheet box
  // unticked. Nothing is submitted, so no Princess is made; the window is closed after. Opened once the
  // window above has gone: one still closing would take the redraw and then vanish.
  await until(page, () => !foundry.applications.instances.get('pumpkin-coach-generator'), null, { timeout: 5000 })
  const keptName = `${PROBE_TAG} Copper Kettle`
  const keptForm = await page.evaluate(async (name) => {
    const win = () => foundry.applications.instances.get('pumpkin-coach-generator')
    await game.pumpkinCoach.openGenerator()
    const form = win()?.element
    const select = form?.querySelector('select[name="gift"]')
    // The last Gift on the list: not the first option, which rolls one.
    const gift = [...(select?.options ?? [])].map(o => o.value).filter(Boolean).at(-1)
    if (!form || !gift) return null
    const old = form.querySelector('input[name="name"]')
    old.value = name
    form.querySelector('input[name="pronouns"]').value = 'they/them'
    select.value = gift
    form.querySelector('input[name="sheet"]').checked = false
    await game.pumpkinCoach.openGenerator()
    const again = win()?.element
    const out = {
      redrawn: Boolean(again) && again.querySelector('input[name="name"]') !== old,
      name: again?.querySelector('input[name="name"]')?.value === name,
      pronouns: again?.querySelector('input[name="pronouns"]')?.value === 'they/them',
      gift: again?.querySelector('select[name="gift"]')?.value === gift,
      sheet: again?.querySelector('input[name="sheet"]')?.checked === false
    }
    await win()?.close()
    return out
  }, keptName)
  await page.waitForTimeout(scaled(1000))
  const keptMade = await page.evaluate((name) => game.actors.filter(a => a.name.includes(name)).length, keptName)
  p.check(keptForm?.redrawn && keptForm.name && keptForm.pronouns && keptForm.gift && keptForm.sheet,
    'the generator opened again while open keeps the name, the pronouns, the Gift picked and the open-sheet box unticked', keptForm)
  p.check(keptMade === 0, 'and closing it makes no Princess', keptMade)

  // Rolled Princesses.
  const ids = []
  for (let i = 1; i <= ROLLS; i++) {
    const id = await rolledPrincess(p, page, `chargen ${i}`)
    if (id) ids.push(id)
  }
  p.check(ids.length === ROLLS, `the generator made ${ROLLS} Princesses`, ids.length)
  const seen = await page.evaluate(async ({ ids, rules }) => {
    const { GIFT_KEYS, VIRTUES } = await import(rules)
    return ids.map(id => {
      const a = game.actors.get(id)
      const s = a.system
      const flag = a.getFlag('pumpkin-coach', 'chargen') ?? {}
      const items = a.items.contents
      return {
        type: a.type,
        virtues: VIRTUES.map(v => Number(s.virtues?.[v]?.value)),
        hp: [Number(s.hp?.value), Number(s.hp?.max)],
        gift: GIFT_KEYS.includes(s.giftChoice?.value),
        giftN: flag.gift?.n ?? null,
        notes: flag.record?.notes?.length ?? -1,
        items: items.length,
        unflagged: items.filter(i => !i.getFlag('pumpkin-coach', 'source')).length,
        sources: [...new Set(items.map(i => i.getFlag('pumpkin-coach', 'source')))].sort(),
        card: game.messages.some(m => m.speaker?.actor === id),
        // The creation card keeps its facts, so each reader draws it in their own language (sheet/roll-cards.mjs).
        cardFacts: game.messages.some(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'chargen-card' && (m.getFlag('pumpkin-coach', 'card').data?.steps?.length ?? 0) > 0),
        // Her Virtues' and Heart Points' rolls ride on the card, so Dice So Nice throws them and core
        // sounds its dice once (chargen/fields.mjs thrownRolls): the totals are hers, in the book's order.
        thrown: (() => {
          const m = game.messages.find(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'chargen-card')
          return m ? { rolls: m.rolls.length, dice: m.rolls.every(r => r.dice.length > 0), sound: m.sound === CONFIG.sounds.dice, totals: m.rolls.map(r => r.total), want: [...VIRTUES.map(v => Number(s.virtues?.[v]?.value)), Number(s.hp?.max)] } : null
        })(),
        sheet: a.sheet?.constructor?.name
      }
    })
  }, { ids, rules: systemScript('chargen/rules.mjs') })
  const all = (fn) => seen.length > 0 && seen.every(fn)
  p.check(all(s => s.type === 'character'), 'each is a character')
  p.check(all(s => s.virtues.every(v => v >= 4 && v <= 16)), 'each Virtue is in 4d4\'s range', seen.map(s => s.virtues))
  p.check(all(s => s.hp[0] === s.hp[1] && s.hp[1] >= 5 && s.hp[1] <= 8), 'Heart Points are d4 + 4, full', seen.map(s => s.hp))
  p.check(all(s => s.gift && s.giftN >= 1 && s.giftN <= 11), "each has a Gift the system knows, and the Gift's number on the record", seen.map(s => [s.gift, s.giftN]))
  p.check(all(s => s.notes === 0), 'no step was skipped for a missing table', seen.map(s => s.notes))
  p.check(all(s => s.items >= 5 && s.unflagged === 0), 'each has her things, every one flagged with its step', seen.map(s => [s.items, s.unflagged]))
  const SOURCES = ['armor', 'gift', 'kit', 'purse', 'weapon']
  p.check(SOURCES.every(src => seen.some(s => s.sources.includes(src))), 'the kit, purse, weapon, armor and Gift steps all gave items', [...new Set(seen.flatMap(s => s.sources))])
  p.check(all(s => s.card), 'each has a creation card in the chat')
  p.check(all(s => s.cardFacts), "each creation card keeps its steps' facts, for every reader's own language", seen.map(s => s.cardFacts))
  p.check(all(s => s.thrown && s.thrown.rolls === s.thrown.want.length && s.thrown.dice && s.thrown.sound && JSON.stringify(s.thrown.totals) === JSON.stringify(s.thrown.want)),
    "each creation card carries her Virtues' and Heart Points' rolls, its dice to throw, with core's dice sound", seen.map(s => s.thrown))
  p.check(all(s => s.sheet === 'PrincessSheet'), "each opens in the system's Princess sheet", seen.map(s => s.sheet))

  // Air Bladder's order: weapons first, then armor and shields, the rest, the lights, the food; a thing added later goes to the bottom.
  const order = await page.evaluate(async ({ ids, orderJs, tag }) => {
    const { orderBand } = await import(orderJs)
    const bands = ids.map(id => game.actors.get(id).items.filter(i => i.type === 'item').sort((a, b) => a.sort - b.sort).map(i => orderBand(i)))
    const a = game.actors.get(ids[0])
    const [added] = await a.createEmbeddedDocuments('Item', [{ name: `${tag} added`, type: 'item' }])
    const last = Math.max(...a.items.filter(i => i.id !== added.id).map(i => i.sort ?? 0))
    const out = { banded: bands.every(b => b.every((x, i) => i === 0 || x >= b[i - 1])), weaponFirst: bands.filter(b => b.includes(0)).every(b => b[0] === 0), bottom: added.sort > last }
    await added.delete()
    return out
  }, { ids, orderJs: systemScript('chargen/order.mjs'), tag: PROBE_TAG })
  p.check(order.banded && order.weaponFirst, "her things are in Air Bladder's order: weapons, armor and shields, the rest, lights, food", order)
  p.check(order.bottom, 'a thing added later goes to the bottom of her list', order.bottom)

  // Things made at once: a batch lands at the bottom of a Princess's list, counting on in its own order
  // (documents.mjs, PumpkinItem._preCreateOperation, by chargen/order.mjs appendSorts); an NPC's or an
  // Item Pile's keeps core's sort, 0, the bottom place being a Princess's alone. A thing named as a
  // shield, made with no Armor, takes a shield's Armor on any of them (PumpkinItem._preCreate).
  const batch = await page.evaluate(async ({ id, tag, fieldsJs }) => {
    const { ARMOR_VALUES } = await import(fieldsJs)
    const things = ['colander', 'ladle', 'trivet shield', 'sieve'].map(n => ({ name: `${tag} ${n}`, type: 'item' }))
    const shield = (i) => i.name.endsWith('shield')
    const armored = (made) => made.some(shield) && made.filter(shield).every(i => i.system.armor === ARMOR_VALUES.shield) &&
      made.filter(i => !shield(i)).every(i => !(Number(i.system.armor) > 0))
    const a = game.actors.get(id)
    if (!a) return null
    const last = Math.max(0, ...a.items.map(i => i.sort ?? 0))
    const made = await a.createEmbeddedDocuments('Item', things)
    // Read by name in the batch's order: the order core hands the made things back in is its own.
    const sorts = things.map(t => made.find(i => i.name === t.name)?.sort)
    const out = {
      n: made.length,
      returned: made.map(i => i.name.slice(tag.length + 1)),
      all: sorts.every(s => typeof s === 'number'),
      bottom: sorts[0] > last,
      rising: sorts.every((s, k) => k === 0 || s > sorts[k - 1]),
      byBatch: sorts,
      shield: { character: armored(made) },
      sorts: {}
    }
    await a.deleteEmbeddedDocuments('Item', made.map(i => i.id))
    for (const type of ['npc', 'pile']) {
      const host = await CONFIG.Actor.documentClass.create({ name: `${tag} pantry ${type}`, type })
      const placed = await host.createEmbeddedDocuments('Item', things)
      out.sorts[type] = placed.map(i => i.sort ?? 0)
      out.shield[type] = armored(placed)
      await host.delete()
    }
    return out
  }, { id: ids[0], tag: PROBE_TAG, fieldsJs: systemScript('system-fields.mjs') })
  p.check(batch?.n === 4 && batch.all && batch.bottom && batch.rising, "things made at once on a Princess land at the bottom of her list, rising in the batch's own order", batch)
  p.check(['npc', 'pile'].every(t => batch?.sorts[t]?.length === 4 && batch.sorts[t].every(s => s === 0)), "on an NPC and an Item Pile things made at once keep core's sort, 0: the bottom place is a Princess's alone", batch?.sorts)
  p.check(batch && ['character', 'npc', 'pile'].every(t => batch.shield[t] === true), "a thing named as a shield, made with no Armor, takes a shield's Armor on a Princess, an NPC and a pile, and the other things of its batch none", batch?.shield)

  // A step rolled again in creation mode (sheet/chargen-mode.mjs replaceActorItems): its things are made
  // in one batch, which lands at the bottom of her list in its own order (each read as it is made, by
  // the createItem hook), then her things are banded once more (reorderInventory), so in each band the
  // new things come after the older ones, in the batch's order. A thing of her own goes on first, so the
  // rest has an older thing for certain. Lights aside: a fuel goes straight under the light it feeds.
  const rerolled = await page.evaluate(async ({ id, tag, orderJs }) => {
    const { BANDS, orderBand } = await import(orderJs)
    const api = game.pumpkinCoach
    const a = game.actors.get(id)
    if (!a) return null
    await api.chargen.setMode(a, true)
    await a.createEmbeddedDocuments('Item', [{ name: `${tag} colander`, type: 'item' }])
    const before = new Set(a.items.map(i => i.id))
    const last = Math.max(0, ...a.items.map(i => i.sort ?? 0))
    // The batch's own order is the names handed to core's create, read by a wrapper on this actor for
    // the step alone: the order core hands back the made things (and fires createItem) in is its own.
    const made = []
    let batch = null
    const create = a.createEmbeddedDocuments
    a.createEmbeddedDocuments = function (name, data, ...rest) {
      if (name === 'Item' && !batch) batch = data.map(d => d.name)
      return create.call(this, name, data, ...rest)
    }
    const hook = Hooks.on('createItem', (item) => { if (item.parent?.id === id) made.push({ id: item.id, name: item.name, sort: item.sort }) })
    try {
      await api.chargen.applyField(a, 'kit')
    } finally {
      Hooks.off('createItem', hook)
      delete a.createEmbeddedDocuments
    }
    made.sort((x, y) => x.sort - y.sort)
    const fresh = made.map(m => m.id)
    const gear = game.actors.get(id).items.filter(i => i.type === 'item').sort((x, y) => x.sort - y.sort)
    const bands = gear.map(i => orderBand(i))
    const out = {
      made: made.length,
      bottom: made.length > 0 && made[0].sort > last,
      rising: made.every((m, k) => k === 0 || m.sort > made[k - 1].sort) && JSON.stringify(made.map(m => m.name)) === JSON.stringify(batch ?? []),
      banded: bands.every((b, k) => k === 0 || b >= bands[k - 1]),
      shared: 0,
      afterOld: true,
      inOrder: true
    }
    for (const band of new Set(bands)) {
      if (band === BANDS.light) continue
      const row = gear.filter(i => orderBand(i) === band)
      const old = row.filter(i => before.has(i.id))
      const mine = row.filter(i => fresh.includes(i.id))
      if (mine.map(i => i.id).join() !== fresh.filter(f => mine.some(i => i.id === f)).join()) out.inOrder = false
      if (!old.length || !mine.length) continue
      out.shared++
      if (mine[0].sort <= old.at(-1).sort) out.afterOld = false
    }
    return out
  }, { id: ids[1], tag: PROBE_TAG, orderJs: systemScript('chargen/order.mjs') })
  p.check(rerolled?.made >= 2 && rerolled.bottom && rerolled.rising, "a step rolled again in creation mode makes its things at once, at the bottom of her list in the batch's order", rerolled)
  p.check(rerolled?.banded && rerolled.shared >= 1 && rerolled.afterOld && rerolled.inOrder, "then her things are banded once more, in each band the step's new things after her older ones, in the batch's order", rerolled)

  // A Gift chosen by its number: the tenth, from a supplement.
  const chosen = await page.evaluate(async (name) => {
    const a = await game.pumpkinCoach.createPrincess({ name, gift: 10, sheet: false })
    return a ? { id: a.id, n: a.getFlag('pumpkin-coach', 'chargen')?.gift?.n, gifted: a.items.filter(i => i.getFlag('pumpkin-coach', 'source') === 'gift').length } : null
  }, `${PROBE_TAG} chosen`)
  if (chosen) p.cleanup(() => deleteWithCards(page, chosen.id))
  p.check(chosen?.n === 10 && chosen?.gifted >= 1, "a Gift chosen by number is hers, with that Gift's items", chosen && { n: chosen.n, gifted: chosen.gifted })

  // A blank Princess, in creation mode, then the rest rolled.
  const blank = await page.evaluate(async (name) => {
    const api = game.pumpkinCoach
    const a = await api.createBlankPrincess({ name, sheet: false })
    if (!a) return null
    const flag = a.getFlag('pumpkin-coach', 'chargen') ?? {}
    const at = { id: a.id, mode: flag.mode === true, handBuilt: flag.handBuilt === true, items: a.items.size }
    // Twice at once, as a double click would: the second waits, then finds nothing left to roll.
    const [first, second] = await Promise.all([api.chargen.rollRest(a), api.chargen.rollRest(a)])
    const after = game.actors.get(a.id)
    const cards = () => game.messages.filter(m => m.speaker?.actor === a.id && m.getFlag('pumpkin-coach', 'card')?.name === 'chargen-card')
    const restCard = cards().at(-1)
    at.restDice = restCard ? { rolls: restCard.rolls.length, sound: restCard.sound === CONFIG.sounds.dice } : null
    // A step that rolls no Virtue or Heart Points (her first name, rolled again) throws no dice.
    await api.chargen.applyField(after, 'first')
    const nameCard = cards().at(-1)
    at.nameDice = nameCard && nameCard !== restCard ? { rolls: nameCard.rolls.length, sound: nameCard.sound ?? null } : null
    at.rolled = after.items.size
    at.once = first?.length > 0 && Array.isArray(second) && second.length === 0 &&
      after.items.size === (after.getFlag('pumpkin-coach', 'chargen')?.record?.items?.length ?? -1)
    at.gift = Boolean(after.system.giftChoice?.value)
    at.notes = after.getFlag('pumpkin-coach', 'chargen')?.record?.notes?.length ?? -1
    await api.chargen.setMode(after, false)
    at.off = after.getFlag('pumpkin-coach', 'chargen')?.mode === false
    return at
  }, `${PROBE_TAG} blank`)
  if (blank) p.cleanup(() => deleteWithCards(page, blank.id))
  p.check(blank?.mode && blank?.handBuilt && blank?.items === 0, 'a blank Princess starts in creation mode, hand-built, with nothing', blank)
  p.check(blank?.rolled >= 5 && blank?.gift && blank?.notes === 0, '"Roll the rest" fills every step', blank && { items: blank.rolled, gift: blank.gift, notes: blank.notes })
  p.check(blank?.once, '"Roll the rest" twice at once rolls once, and her things match her record', blank)
  p.check(blank?.restDice?.rolls === 4 && blank.restDice.sound && blank?.nameDice?.rolls === 0 && !blank.nameDice.sound,
    '"Roll the rest" throws the dice of her Virtues and Heart Points with the dice sound; her name rolled again throws none', blank && { rest: blank.restDice, name: blank.nameDice })
  p.check(blank?.off, 'creation mode turns off')

  // The Character Creation settings for the Virtues (the user's asks, 2026-12-08). The formula first:
  // a world that picked 3d4 + 4 before it became 3d4 + 3 is moved to it by the active GM (the user's
  // ask, 2026-12-10; gift-switch.mjs upgradeVirtueDice).
  await forceSetting(p, page, 'virtue-dice', 'plus4')
  const upgraded = await page.evaluate(async (url) => {
    const { upgradeVirtueDice } = await import(url)
    await upgradeVirtueDice()
    return game.settings.get('pumpkin-coach', 'virtue-dice')
  }, systemScript('chargen/gift-switch.mjs'))
  p.check(upgraded === 'plus3', 'a world that had picked 3d4+4 is moved to 3d4+3 by the active GM', upgraded)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'virtue-dice', 'plus3'))
  await forceSetting(p, page, 'virtue-reroll', false)
  const plus = []
  for (let i = 1; i <= 3; i++) {
    const id = await rolledPrincess(p, page, `chargen plus ${i}`)
    if (id) plus.push(id)
  }
  const virtueFacts = ({ ids, rules, mode }) => page.evaluate(async ({ ids, rules, mode }) => {
    const { VIRTUES } = await import(rules)
    const { chargenView } = await import(mode)
    return ids.map(id => {
      const a = game.actors.get(id)
      const card = game.messages.find(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'chargen-card')
      const steps = card?.getFlag('pumpkin-coach', 'card')?.data?.steps ?? []
      const virtues = VIRTUES.map(v => Number(a.system.virtues[v].value))
      return {
        virtues,
        formulas: steps.filter(s => VIRTUES.includes(s.key)).map(s => s.formula),
        stepRolls: steps.filter(s => VIRTUES.includes(s.key)).map(s => s.roll),
        thrown: card ? card.rolls.map(r => r.total) : [],
        want: [...virtues, Number(a.system.hp.max)],
        rerolled: steps.find(s => s.key === 'rerolled')?.roll ?? 0,
        label: chargenView(a).rows.find(r => r.key === 'resolve')?.rollLabel ?? ''
      }
    })
  }, { ids, rules, mode })
  const facts = { rules: systemScript('chargen/rules.mjs'), mode: systemScript('sheet/chargen-mode.mjs') }
  const plusSeen = await virtueFacts({ ids: plus, ...facts })
  p.check(plus.length === 3 && plusSeen.every(s => s.virtues.every(v => v >= 6 && v <= 15)), 'at 3d4+3, each Virtue the generator rolls is between 6 and 15', plusSeen.map(s => s.virtues))
  p.check(plusSeen.length === 3 && plusSeen.every(s => s.formulas.length === 3 && s.formulas.every(f => f === '3d4 + 3')), "...each Virtue's step on her card rolled 3d4 + 3", plusSeen.map(s => s.formulas))
  p.check(plusSeen.length > 0 && plusSeen.every(s => s.label.includes('3d4 + 3')), "...and the Creation page's Roll for a Virtue names it", plusSeen[0]?.label)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'virtue-dice', 'book'))

  // The re-roll, in creation mode, on dice forced to 1s for the first three Virtues and 4s after them.
  const lowThenHigh = [...Array(12).fill(0.999), ...Array(12).fill(0.001)]
  const rerollRun = async (name, reroll) => {
    const id = await page.evaluate(async ({ name, reroll }) => {
      await game.settings.set('pumpkin-coach', 'virtue-reroll', reroll)
      return (await game.pumpkinCoach.createBlankPrincess({ name, sheet: false }))?.id ?? null
    }, { name: `${PROBE_TAG} ${name}`, reroll })
    if (!id) return null
    p.cleanup(() => deleteWithCards(page, id))
    return withDice(page, lowThenHigh, () => page.evaluate(async ({ id, rules, cards }) => {
      const { VIRTUES } = await import(rules)
      const { cardView, i18nHere } = await import(cards)
      for (const v of VIRTUES) await game.pumpkinCoach.chargen.applyField(game.actors.get(id), v)
      const a = game.actors.get(id)
      const card = game.messages.filter(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'chargen-card').at(-1)
      const data = card?.getFlag('pumpkin-coach', 'card')?.data
      return {
        sheet: VIRTUES.map(v => a.system.virtues[v].value),
        record: VIRTUES.map(v => a.getFlag('pumpkin-coach', 'chargen')?.record?.virtues?.[v] ?? null),
        steps: (data?.steps ?? []).map(s => [s.key, s.roll]),
        thrown: card ? card.rolls.map(r => r.total) : [],
        line: data ? cardView('chargen-card', data, i18nHere()).steps.at(-1)?.text ?? '' : '',
        expected: game.i18n.format('PUMPKINCOACH.Chargen.Rerolled.one', { n: 1, least: 10 })
      }
    }, { id, rules: facts.rules, cards: systemScript('sheet/roll-cards.mjs') }))
  }
  const rerollOff = await rerollRun('reroll off', false)
  p.check(JSON.stringify(rerollOff?.sheet) === '[4,4,4]' && !rerollOff?.steps.some(([k]) => k === 'rerolled'), 'with the re-roll off, three Virtues all 9 or less stay as rolled', rerollOff)
  const rerollOn = await rerollRun('reroll on', true)
  p.check(JSON.stringify(rerollOn?.sheet) === '[16,16,16]' && JSON.stringify(rerollOn?.record) === '[16,16,16]',
    'on, the roll in creation mode that completes three Virtues all 9 or less rolls all three again, on her sheet and her record', rerollOn && { sheet: rerollOn.sheet, record: rerollOn.record })
  p.check(JSON.stringify(rerollOn?.steps) === JSON.stringify([['resolve', 16], ['grace', 16], ['wits', 16], ['rerolled', 1]]) && JSON.stringify(rerollOn?.thrown) === '[16,16,16]',
    '...her card shows the Virtues kept, their dice thrown, and a line of the count', rerollOn && { steps: rerollOn.steps, thrown: rerollOn.thrown })
  p.check(Boolean(rerollOn?.line) && rerollOn.line === rerollOn.expected, "...that line in the reader's words", rerollOn?.line)

  // On, the generator rolls them again too (createPrincess reads the setting through creationServices):
  // on dice forced to 1s for long enough to cover every step before her Virtues and their first roll,
  // then 4s, her card counts the rolls again, she has a Virtue of 10 or more, and her card's dice are still
  // hers. On unforced dice a Virtue above the line came most of the time with no re-roll (Foundry review #10).
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'virtue-reroll', true))
  const lowLong = [...Array(120).fill(0.999), ...Array(120).fill(0.001)]
  const high = await withDice(page, lowLong, () => rolledPrincess(p, page, 'chargen high'))
  const [highSeen] = high ? await virtueFacts({ ids: [high], ...facts }) : []
  p.check(highSeen?.rerolled >= 1 && Math.max(...highSeen.virtues) >= 10,
    'with the re-roll on, the generator on dice forced low rolls her Virtues again, her card counts it, and she has a Virtue of 10 or more', highSeen && { virtues: highSeen.virtues, rerolled: highSeen.rerolled })
  p.check(Boolean(highSeen) && JSON.stringify(highSeen.stepRolls) === JSON.stringify(highSeen.virtues) && JSON.stringify(highSeen.thrown) === JSON.stringify(highSeen.want),
    "...her card's Virtue steps and thrown dice are the Virtues she kept", highSeen && { steps: highSeen.stepRolls, thrown: highSeen.thrown, want: highSeen.want })
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'virtue-reroll', false))

  // The picker's Cancel takes nothing: DialogV2 answers a callback that returns null with the button's
  // action, and the word 'cancel' once rolled the step at random.
  const picked = await page.evaluate(async (name) => {
    const api = game.pumpkinCoach
    const a = await api.createBlankPrincess({ name, sheet: false })
    if (!a) return null
    const before = JSON.stringify(api.chargen.recordOf(a))
    const asked = api.chargen.pickField(a, 'armor')
    const cancel = await globalThis.__pcUntil(() => document.querySelector('.application.pc-pick-dialog button[data-action="cancel"]'), 8000)
    cancel?.click()
    const result = await asked
    const after = game.actors.get(a.id)
    return { id: a.id, dialog: Boolean(cancel), result: result ?? null, same: JSON.stringify(api.chargen.recordOf(after)) === before, items: after.items.size }
  }, `${PROBE_TAG} pick`)
  if (picked) p.cleanup(() => deleteWithCards(page, picked.id))
  p.check(picked?.dialog && picked.result === null && picked.same && picked.items === 0, "the picker's Cancel takes nothing: the step stays as it was", picked)

  // The Gift picker's windows, for the three blocks below. `opened(ask)` runs ask and finds the
  // window it opened as the one that was not in the page before: a picker just answered stays in the page
  // while it fades out, and a click on it does nothing. `answer(promise, stage, el, out)` awaits a
  // picker's answer with a cap, so one that never answers fails its check, naming the step, and is
  // cancelled, rather than stopping the probe.
  await page.evaluate(() => {
    const STALL = Symbol('stall')
    const all = () => [...document.querySelectorAll('.application.pc-gift-pick-dialog')]
    globalThis.__pcGiftPicker = {
      opened: async ask => {
        const old = new Set(all())
        const asked = ask()
        const el = await globalThis.__pcUntil(() => all().find(d => !old.has(d) && d.querySelector('input[name="gift"]')) ?? null, 8000)
        return { asked, el }
      },
      answer: async (promise, stage, el, out) => {
        // The cap scaled as every wait is (Foundry review #9: a bare 15 s).
        const got = await Promise.race([promise, globalThis.__pcSleep(15000).then(() => STALL)])
        if (got !== STALL) return got
        out.stall ??= stage
        el?.querySelector('button[data-action="cancel"]')?.click()
        return undefined
      }
    }
  })

  // The Gift picker (sheet/gift-picker.mjs; Air Bladder's background picker, ported, the user's ask,
  // 2026-12-08): Random first and checked while she has no Gift, then every Gift of the GM's table under
  // its book, each with the first sentence of its introduction; the panel follows the row checked; Choose
  // takes that Gift with its items, Cancel nothing, Random rolls; opened again, her Gift is checked. The
  // words are compared in the page; only counts and facts are printed.
  const giftPick = await page.evaluate(async (name) => {
    const api = game.pumpkinCoach
    const { opened, answer } = globalThis.__pcGiftPicker
    const a = await api.createBlankPrincess({ name, sheet: false })
    if (!a) return null
    const open = () => opened(() => api.chargen.pickField(game.actors.get(a.id), 'gift'))
    const out = { id: a.id }
    let { asked, el } = await open()
    if (!el) {
      out.stall = 'opened'
      return out
    }
    const radios = [...el.querySelectorAll('input[name="gift"]')]
    const rows = radios.filter(r => r.value !== 'random')
    out.randomFirst = radios[0]?.value === 'random' && radios[0].checked
    out.gifts = rows.length
    out.groups = el.querySelectorAll('.pc-gift-pick-group').length
    out.taglines = rows.every(r => r.closest('label').querySelector('.pc-gift-pick-tag'))
    out.eyes = el.querySelectorAll('.pc-gift-pick-eye').length === rows.length
    const panel = el.querySelector('.pc-gift-pick-desc')
    const randomText = panel.textContent.trim()
    const pick = rows[1] ?? rows[0]
    pick.checked = true
    pick.dispatchEvent(new Event('change'))
    const tag = pick.closest('label').querySelector('.pc-gift-pick-tag').textContent.trim()
    const text = panel.textContent.trim()
    out.follows = Boolean(text) && text !== randomText && (!tag || text.startsWith(tag))
    el.querySelector('button[data-action="choose"]').click()
    const chosen = await answer(asked, 'choose', el, out)
    let after = game.actors.get(a.id)
    out.chosen = Number(pick.value)
    out.took = Array.isArray(chosen) && api.chargen.recordOf(after).gift?.n === out.chosen
    out.gifted = after.items.filter(i => i.getFlag('pumpkin-coach', 'source') === 'gift').length
    // Opened again: her Gift is checked; Cancel changes nothing.
    ;({ asked, el } = await open())
    out.current = el?.querySelector('input[name="gift"]:checked')?.value === String(out.chosen)
    const before = JSON.stringify(api.chargen.recordOf(game.actors.get(a.id)))
    el?.querySelector('button[data-action="cancel"]')?.click()
    out.cancel = (await answer(asked, 'cancel', el, out)) === null && JSON.stringify(api.chargen.recordOf(game.actors.get(a.id))) === before
    // Random rolls the step.
    ;({ asked, el } = await open())
    const random = el?.querySelector('input[name="gift"][value="random"]')
    if (random) {
      random.checked = true
      random.dispatchEvent(new Event('change'))
    }
    el?.querySelector('button[data-action="choose"]')?.click()
    const rolled = await answer(asked, 'random', el, out)
    after = game.actors.get(a.id)
    out.random = Array.isArray(rolled) && rolled.some(s => s.key === 'gift') && api.chargen.recordOf(after).gift?.n >= 1
    return out
  }, `${PROBE_TAG} giftpick`)
  if (giftPick) p.cleanup(() => deleteWithCards(page, giftPick.id))
  if (giftPick?.stall) await p.shot(page, `gift-picker-${giftPick.stall}`)
  p.check(!giftPick?.stall, 'the Gift picker answers every time: opened, Choose, Cancel and Random', giftPick && { stall: giftPick.stall ?? null })
  p.check(giftPick?.randomFirst && giftPick.gifts >= 8 && giftPick.groups >= 1 && giftPick.taglines,
    'the Gift picker lists Random first, checked, then every Gift under its book with its tagline', giftPick && { gifts: giftPick.gifts, groups: giftPick.groups, randomFirst: giftPick.randomFirst })
  p.check(giftPick?.follows, "the Gift picker's panel follows the row checked, with that Gift's introduction", giftPick && { follows: giftPick.follows })
  p.check(giftPick?.eyes, 'the GM sees an eye on every Gift in the picker', giftPick && { eyes: giftPick.eyes })
  p.check(giftPick?.took && giftPick.gifted >= 1, 'Choose in the Gift picker takes the Gift checked, with its items', giftPick && { took: giftPick.took, gifted: giftPick.gifted })
  p.check(giftPick?.current && giftPick.cancel, 'opened again the Gift picker has her Gift checked, and Cancel changes nothing', giftPick && { current: giftPick.current, cancel: giftPick.cancel })
  p.check(giftPick?.random, 'Random in the Gift picker rolls her Gift', giftPick && { random: giftPick.random })

  // The GM switches a Gift off with its eye (Air Bladder's Warden eye, ported; the user's "yes" the same
  // day): the row greys and its radio is disabled. With every Gift but one switched off, each roll of the
  // Gift lands on the one left, the generator offers only that one, and its eye is refused (one must stay
  // on). The setting is put back after.
  await forceSetting(p, page, 'disabled-gifts', [])
  const giftSwitch = await page.evaluate(async (name) => {
    const api = game.pumpkinCoach
    const offNow = () => game.settings.get('pumpkin-coach', 'disabled-gifts') ?? []
    const a = await api.createBlankPrincess({ name, sheet: false })
    if (!a) return null
    const out = { id: a.id }
    const { opened, answer } = globalThis.__pcGiftPicker
    const open = () => opened(() => api.chargen.pickField(game.actors.get(a.id), 'gift'))
    let { asked, el } = await open()
    if (!el?.querySelector('.pc-gift-pick-eye')) {
      out.stall = 'opened'
      await game.settings.set('pumpkin-coach', 'disabled-gifts', [])
      return out
    }
    const rows = [...el.querySelectorAll('input[name="gift"]')].map(r => r.value).filter(v => v !== 'random').map(Number)
    const eye = el.querySelector('.pc-gift-pick-eye')
    eye.click()
    const switched = await globalThis.__pcUntil(() => (offNow().length === 1 ? true : null), 5000)
    const row = eye.closest('.pc-gift-pick-row')
    out.greyed = Boolean(switched) && row.classList.contains('pc-gift-pick-off') && row.querySelector('input').disabled
    el.querySelector('button[data-action="cancel"]').click()
    await answer(asked, 'cancel after the eye', el, out)
    // Every Gift but the last switched off, by number.
    const left = rows.at(-1)
    await game.settings.set('pumpkin-coach', 'disabled-gifts', rows.slice(0, -1).map(n => `#${n}`))
    const got = []
    for (let i = 0; i < 4; i++) {
      await api.chargen.applyField(game.actors.get(a.id), 'gift')
      got.push(api.chargen.recordOf(game.actors.get(a.id)).gift?.n)
    }
    out.skips = got.every(n => n === left)
    // The generator's select offers only the Gift left on.
    await game.pumpkinCoach.openGenerator()
    const gen = foundry.applications.instances.get('pumpkin-coach-generator')
    const offered = [...(gen?.element?.querySelector('select[name="gift"]')?.options ?? [])].map(o => o.value).filter(Boolean)
    out.generator = offered.length === 1 && Number(offered[0]) === left
    await gen?.close()
    // The last Gift on: the GM still sees every Gift, the others greyed; its eye is refused.
    ;({ asked, el } = await open())
    out.gmSeesAll = el?.querySelectorAll('input[name="gift"]:not([value="random"])').length === rows.length
    const before = JSON.stringify(offNow())
    el?.querySelector(`.pc-gift-pick-eye[data-n="${left}"]`)?.click()
    await globalThis.__pcSleep(400)
    out.lastKept = JSON.stringify(offNow()) === before && !el?.querySelector(`input[name="gift"][value="${left}"]`)?.disabled
    el?.querySelector('button[data-action="cancel"]')?.click()
    await answer(asked, 'cancel with one Gift on', el, out)
    await game.settings.set('pumpkin-coach', 'disabled-gifts', [])
    return out
  }, `${PROBE_TAG} giftswitch`)
  if (giftSwitch) p.cleanup(() => deleteWithCards(page, giftSwitch.id))
  if (giftSwitch?.stall) await p.shot(page, `gift-switch-${giftSwitch.stall.replace(/\W+/g, '-')}`)
  p.check(!giftSwitch?.stall, 'the Gift picker answers every time the GM opens it to switch Gifts off', giftSwitch && { stall: giftSwitch.stall ?? null })
  p.check(giftSwitch?.greyed, "the GM's eye switches a Gift off: its row greys and can't be checked", giftSwitch && { greyed: giftSwitch.greyed })
  p.check(giftSwitch?.skips, 'with every Gift but one switched off, the Gift is rolled again until it lands on the one left', giftSwitch && { skips: giftSwitch.skips })
  p.check(giftSwitch?.generator, "the generator's Gift list leaves out the Gifts switched off", giftSwitch && { generator: giftSwitch.generator })
  p.check(giftSwitch?.gmSeesAll && giftSwitch.lastKept, 'the GM still sees the Gifts switched off, and the last Gift on cannot be switched off', giftSwitch && { gmSeesAll: giftSwitch.gmSeesAll, lastKept: giftSwitch.lastKept })

  // The generator's list icon opens the Gift picker, and the Gift chosen goes into its select.
  const genPick = await page.evaluate(async () => {
    await game.pumpkinCoach.openGenerator()
    const gen = foundry.applications.instances.get('pumpkin-coach-generator')
    const form = gen?.element
    const { el } = await globalThis.__pcGiftPicker.opened(() => form?.querySelector('.pc-gift-pick-open')?.click())
    if (!el) {
      await gen?.close()
      return { opened: false }
    }
    const pick = [...el.querySelectorAll('input[name="gift"]')].filter(r => r.value !== 'random').at(-1)
    pick.checked = true
    el.querySelector('button[data-action="choose"]').click()
    const set = await globalThis.__pcUntil(() => (form.querySelector('select[name="gift"]').value === pick.value ? true : null), 5000)
    await gen.close()
    return { opened: true, set: Boolean(set) }
  })
  p.check(genPick?.opened && genPick.set, "the generator's list icon opens the Gift picker, and the Gift chosen is set in its select", genPick)
  // A Princess made at random gets one of Lydia Comer's portraits only (the user's ask, 2026-12-15): the GM's
  // folder is given pictures for her rolls (its cached list, put back after), which she must never get.
  const gmFolder = await page.evaluate(() => game.settings.get('pumpkin-coach', 'portrait-folder'))
  const gmPictures = ['spoons/ladle.webp', 'spoons/whisk.webp', 'pots/kettle.webp'].map(n => `${gmFolder}/${n}`)
  const listWas = await forceSetting(p, page, 'portrait-list', gmPictures)
  // Core's Create Actor, type Princess, named as core names her: she is asked how to be made, and Randomly
  // Generate rolls every step, her name included (a default name is no name).
  const coreMade = await page.evaluate(async () => {
    const a = await CONFIG.Actor.documentClass.create({ name: 'Princess', type: 'character' })
    const roll = await globalThis.__pcUntil(() => document.querySelector('.application.pc-dialog button[data-action="roll"]'), 8000)
    roll?.click()
    return { id: a.id, asked: Boolean(roll) }
  })
  // Her creation card names her by the name she was rolled, with no tag: it goes with her.
  if (coreMade?.id) p.cleanup(() => deleteWithCards(page, coreMade.id))
  const coreRolled = await until(page, (id) => {
    const a = game.actors.get(id)
    if (!a || a.name === 'Princess' || a.items.size === 0) return null
    return { items: a.items.size, resolve: a.system.virtues.resolve.value, honorific: a.name.startsWith(game.i18n.localize('PUMPKINCOACH.Chargen.Honorific')) }
  }, coreMade?.id, { timeout: 20000 })
  p.check(coreMade?.asked && Boolean(coreRolled) && coreRolled.honorific, "core's Create Actor asks how to make her, and Randomly Generate gives her a rolled name, her Virtues and her things", { asked: coreMade?.asked, items: coreRolled?.items, honorific: coreRolled?.honorific })
  // Rolled at random, she gets a portrait too, and her token the same or its paired round one.
  const corePortrait = await until(page, (id) => {
    const a = game.actors.get(id)
    return a && a.img && !a.img.startsWith('icons/svg/') && a.prototypeToken.texture.src && !a.prototypeToken.texture.src.startsWith('icons/svg/') ? { img: a.img.split('/').pop(), token: a.prototypeToken.texture.src.split('/').pop() } : null
  }, coreMade?.id, { timeout: 10000 })
  p.check(Boolean(corePortrait), 'Randomly Generate picks her a portrait and its token', corePortrait)
  const lydia = await page.evaluate((id) => game.actors.get(id)?.img ?? '', coreMade?.id)
  p.check(lydia.startsWith('systems/pumpkin-coach/art/lydia-comer/portraits/'), "with pictures in the GM's folder, Randomly Generate still gives her one of Lydia Comer's portraits", lydia)
  // The die shares the rule: from no picture, the default or one of Lydia's, her gallery; from one of the GM's,
  // that picture's own subfolder.
  const die = await page.evaluate(async ({ picker, own }) => {
    const { randomPortrait } = await import(picker)
    const draws = from => Array.from({ length: 40 }, () => randomPortrait(from))
    const gallery = src => src?.startsWith('systems/pumpkin-coach/art/lydia-comer/portraits/')
    return {
      none: draws(null).every(gallery),
      blank: draws('icons/svg/mystery-man.svg').every(gallery),
      lydia: draws('systems/pumpkin-coach/art/lydia-comer/portraits/Femme05.webp').every(gallery),
      own: [...new Set(draws(own[0]))]
    }
  }, { picker: systemScript('portraits/picker.mjs'), own: gmPictures })
  p.check(die.none && die.blank && die.lydia && JSON.stringify(die.own) === JSON.stringify([gmPictures[1]]),
    "the die rolls Lydia Comer's portraits from no picture, the default or one of hers, and from one of the GM's another of its own subfolder", die)
  await page.evaluate((was) => game.settings.set('pumpkin-coach', 'portrait-list', was), listWas)
  // The Creation page's strip shows her picture: one from outside it (the system's pile picture, as one
  // picked from a subfolder or by Browse would be) comes first, selected; one far along the strip is
  // scrolled into view.
  const strip = await page.evaluate(async (name) => {
    const a = await game.pumpkinCoach.createBlankPrincess({ name, sheet: false })
    const look = async () => {
      await a.sheet.render({ force: true })
      const row = await globalThis.__pcUntil(() => a.sheet.element?.querySelector('.pc-strip-row'), 8000)
      // Her picture selected and scrolled into the strip's view.
      await globalThis.__pcUntil(() => {
        const r = row?.getBoundingClientRect()
        const c = row?.querySelector(`.pc-strip-choice.pc-selected[data-src="${a.img}"]`)?.getBoundingClientRect()
        return r && c && c.width > 0 && c.left >= r.left - 1 && c.right <= r.right + 1
      }, 3000)
      const chosen = row?.querySelector('.pc-strip-choice.pc-selected')
      const r = row?.getBoundingClientRect()
      const c = chosen?.getBoundingClientRect()
      const shown = a.sheet.element?.querySelector('.pc-chargen-portrait-img')
      const box = shown?.getBoundingClientRect()
      return { preview: shown?.getAttribute('src') === a.img && Math.round(box?.width ?? 0) === 112 && box.right <= (r?.left ?? 0), first: row?.querySelector('.pc-strip-choice')?.dataset.src ?? null, chosen: chosen?.dataset.src ?? null, inView: Boolean(r && c && c.left >= r.left - 1 && c.right <= r.right + 1), srcs: [...(row?.querySelectorAll('.pc-strip-choice') ?? [])].map(b => b.dataset.src) }
    }
    const outside = 'systems/pumpkin-coach/art/game-icons/stack.svg'
    await a.update({ img: outside })
    const one = await look()
    const last = one.srcs.at(-1)
    await a.update({ img: last })
    const two = await look()
    await a.sheet.close({ animate: false })
    return { id: a.id, preview: one.preview && two.preview, outside: one.first === outside && one.chosen === outside, far: two.chosen === last && two.inView, count: one.srcs.length }
  }, `${PROBE_TAG} strip`)
  if (strip?.id) p.cleanup(() => deleteWithCards(page, strip.id))
  p.check(strip?.outside, "a portrait from outside the Creation page's strip shows first in it, selected", strip)
  p.check(strip?.far, 'the portrait picked far along the strip is scrolled into view', strip)
  p.check(strip?.preview, 'her portrait shows at 112px beside the strip, the picture she has', strip)
  // Made as core's Create Actor makes her (the sheet drawn after the creation): the dialog waits for her
  // sheet and opens in front of it, with two buttons, Randomly Generate the default; closing it leaves
  // her blank and marked, and a copy made by core's Duplicate is not asked about.
  const left = await page.evaluate(async () => {
    // Only a dialog that was not open before counts: one left over from an earlier check is not hers.
    const open = () => [...document.querySelectorAll('.application.pc-dialog button[data-action="roll"]')].map(b => b.closest('.application'))
    const wait = (ms, seen) => globalThis.__pcUntil(() => open().find(d => !seen.includes(d)), ms)
    const before = open()
    const a = await CONFIG.Actor.documentClass.create({ name: 'Princess', type: 'character' }, { renderSheet: false })
    a.sheet.render(true)
    const dialog = await wait(8000, before)
    const z = el => Number(window.getComputedStyle(el).zIndex) || 0
    const sheetEl = a.sheet.element
    const buttons = [...(dialog?.querySelectorAll('footer button') ?? [])]
    const labels = buttons.map(b => b.textContent.trim())
    const rollDefault = Boolean(dialog?.querySelector('button[data-action="roll"]')?.classList.contains('default') || dialog?.querySelector('button[data-action="roll"]')?.autofocus)
    const inFront = Boolean(dialog && sheetEl && a.sheet.rendered && z(dialog) > z(sheetEl))
    dialog?.querySelector('[data-action="close"]')?.click()
    await globalThis.__pcUntil(() => game.actors.get(a.id)?.getFlag('pumpkin-coach', 'chargen')?.left, 5000)
    await a.sheet.close()
    const copy = await game.actors.get(a.id).clone({ name: 'Princess (copy)' }, { save: true, addSource: true })
    const again = await wait(4000, open())
    again?.querySelector('[data-action="close"]')?.click()
    return { ids: [a.id, copy?.id], asked: Boolean(dialog), inFront, labels, rollDefault, marked: Boolean(game.actors.get(a.id)?.getFlag('pumpkin-coach', 'chargen')?.left), items: game.actors.get(a.id)?.items.size, copyAsked: Boolean(again) }
  })
  for (const id of left?.ids ?? []) if (id) p.cleanup(() => deleteWithCards(page, id))
  const wantLabels = await page.evaluate(() => ['PUMPKINCOACH.Chargen.HowRoll', 'PUMPKINCOACH.Chargen.HowHand'].map(k => game.i18n.localize(k)))
  p.check(left?.asked && left.inFront && left.rollDefault && JSON.stringify(left.labels) === JSON.stringify(wantLabels), 'the new-Princess dialog opens in front of her sheet, with Randomly Generate (the default) and Choose results', left)
  p.check(left?.marked && left.items === 0 && !left.copyAsked, 'closing the dialog leaves her blank and marked, and her copy is not asked about', left)
  // Made under core's default name, she keeps it in a flag (documents.mjs), so one made on a client in
  // another language (the flag as that client writes it) is unnamed here: creation mode rolls her a
  // name. A name typed since is hers (Foundry review #10).
  const madeAs = await page.evaluate(async ({ mode, id, tag }) => {
    const { recordOf } = await import(mode)
    const own = game.actors.get(id)?.getFlag('pumpkin-coach', 'madeAs') ?? null
    // `chargen.left`, so core's Create Actor dialog does not ask about her. Tagged until she is named
    // (Foundry review #11), so a probe that dies before her cleanup is set leaves her to the sweep.
    const as = `${tag} Teekanne`
    const a = await CONFIG.Actor.documentClass.create({ name: as, type: 'character', flags: { 'pumpkin-coach': { madeAs: as, chargen: { left: true } } } }, { renderSheet: false })
    const unnamed = recordOf(a).first === null
    await a.update({ name: 'Marmalade' })
    return { id: a.id, own, unnamed, named: recordOf(game.actors.get(a.id)).first }
  }, { mode: systemScript('sheet/chargen-mode.mjs'), id: left?.ids?.[0] ?? null, tag: PROBE_TAG })
  if (madeAs?.id) p.cleanup(() => deleteWithCards(page, madeAs.id))
  p.check(madeAs?.own === 'Princess' && madeAs.unnamed && madeAs.named === 'Marmalade',
    "a Princess made under core's default name keeps it, so one made in another language is unnamed here until a name is typed", madeAs)
  // A new Princess's token is linked, Friendly, shows her name to everyone and can see, and every player
  // is Observer on her (documents.mjs, system-fields.mjs princessTokenDefaults and ownershipDefault; the
  // maintainer's asks, 2026-12-09), whether made by core's Create Actor or by code; one made with her
  // own keeps it, and an NPC keeps the defaults core gives. Prototype Token Overrides, read where
  // documents.mjs reads them, win: the probe world sets none. A rename took her prototype token's name along
  // (madeAs above was renamed Marmalade). A hand-made pile, then an NPC: the NPC still starts at None,
  // the pile's Limited replacing the ownership object rather than writing into it. Whether a write into
  // it would leak on this build (Air Bladder measured that it did on an earlier one) is noted, not checked.
  // Each made with the probe's tag (Foundry review #11): their cleanups are set only once this returns.
  const tokens = await page.evaluate(async ({ ids, tag }) => {
    const T = CONST.TOKEN_DISPOSITIONS
    const D = CONST.TOKEN_DISPLAY_MODES
    const O = CONST.DOCUMENT_OWNERSHIP_LEVELS
    const Actor = CONFIG.Actor.documentClass
    // The fault the pile's old spelling had, on this build, in memory only: a write through a new
    // document's ownership, read by the next one made, then put back in the same breath.
    const a1 = new Actor({ name: 'Teekanne Measure', type: 'npc' })
    a1.updateSource({ 'ownership.default': O.LIMITED })
    const oldSpellingLeaks = new Actor({ name: 'Teekanne Measure Two', type: 'npc' }).ownership.default === O.LIMITED
    a1.updateSource({ 'ownership.default': O.NONE })
    const both = await Actor.createDocuments([
      { name: `${tag} Teekanne Hostile`, type: 'character', prototypeToken: { disposition: T.HOSTILE, displayName: D.HOVER, sight: { enabled: false } }, ownership: { default: O.NONE }, flags: { 'pumpkin-coach': { chargen: { left: true } } } },
      { name: `${tag} Teekanne NPC`, type: 'npc' }
    ], { renderSheet: false })
    // Found by name: the server may answer a create of several in another order than asked.
    const kept = both.find(x => x.name === `${tag} Teekanne Hostile`) ?? null
    const npc = both.find(x => x.name === `${tag} Teekanne NPC`) ?? null
    const pile = await Actor.create({ name: `${tag} Teekanne Pile`, type: 'pile' }, { renderSheet: false })
    const after = await Actor.create({ name: `${tag} Teekanne NPC After`, type: 'npc' }, { renderSheet: false })
    const of = a => (a
      ? { link: a.prototypeToken.actorLink, disposition: a.prototypeToken.disposition, displayName: a.prototypeToken.displayName, sight: a.prototypeToken.sight.enabled, seen: a.ownership.default ?? 0, name: a.prototypeToken.name }
      : null)
    const o = game.settings.get('core', 'prototypeTokenOverrides')
    const fields = o?.schema?.fields ?? {}
    const anySet = ['disposition', 'displayName', 'sight.enabled'].some(path => [o?.character, o?.base].some(x => foundry.utils.getProperty(x ?? {}, path) != null))
    return {
      ids: [kept?.id, npc?.id, pile?.id, after?.id],
      made: ids.map(id => of(game.actors.get(id))),
      kept: of(kept),
      npc: of(npc),
      pile: of(pile),
      after: of(after),
      oldSpellingLeaks,
      readable: Boolean(fields.character?.fields?.disposition && fields.base?.fields?.displayName && fields.base?.fields?.sight?.fields?.enabled),
      set: anySet,
      T,
      D,
      O
    }
  }, { ids: [left?.ids?.[0], madeAs?.id].filter(Boolean), tag: PROBE_TAG })
  for (const id of tokens?.ids ?? []) if (id) p.cleanup(() => deleteWithCards(page, id))
  const verdict = tokens?.oldSpellingLeaks ? 'changes' : 'leaves'
  console.log(`  note  on this build a write into a new actor's ownership ${verdict} the next actor's (the pile's old spelling)`)
  p.check(tokens?.readable && tokens.set === false, "the probe world's Prototype Token Overrides read as documents.mjs reads them, with none of the defaults set", tokens)
  p.check(tokens?.made?.length === 2 && tokens.made.every(t => t?.link === true && t.disposition === tokens.T.FRIENDLY && t.displayName === tokens.D.ALWAYS && t.sight === true && t.seen === tokens.O.OBSERVER),
    "a new Princess, from core's Create Actor or from code, has a linked, Friendly token that shows her name to everyone and can see, and every player may see her", tokens)
  p.check(tokens?.made?.[1]?.name === 'Marmalade', "a rename took her prototype token's name along", tokens?.made?.[1])
  p.check(tokens?.kept?.link === true && tokens.kept.disposition === tokens.T.HOSTILE && tokens.kept.displayName === tokens.D.HOVER && tokens.kept.sight === false && tokens.kept.seen === tokens.O.NONE,
    'a Princess made with her own disposition, name display, sight and ownership keeps them', tokens?.kept)
  p.check(tokens?.npc?.disposition === tokens?.T?.HOSTILE && tokens.npc.displayName === tokens.D.NONE && tokens.npc.sight === false && tokens.npc.seen === tokens.O.NONE,
    "an NPC keeps core's defaults", tokens?.npc)
  p.check(tokens?.pile?.seen === tokens?.O?.LIMITED && tokens.after?.seen === tokens.O.NONE,
    'a hand-made pile is Limited, and the NPC made after it still starts at None', { pile: tokens?.pile, after: tokens?.after })

  // The GM's starting level at 2 (chargen/level-fields.mjs rollLevels, sheet/level-up.mjs rollStartLevels;
  // the user's ruling, 2026-12-07): a Princess made at random, by the generator or by core's Create
  // Actor's Randomly Generate, has every level rolled at once: level 2, nothing pending, level 2 done,
  // her Heart Points full at a level-2 most, the level's ability chosen, one level card, and no New level
  // page. A Princess made by hand keeps level 2 pending (dev:sheet). The setting is put back after.
  const startWas = await forceSetting(p, page, 'start-level', 2)
  const atLevel2 = (id) => until(page, (id) => {
    const a = game.actors.get(id)
    const up = a?.getFlag('pumpkin-coach', 'levelUp')
    if (!a || (up?.pending ?? []).length || !(up?.done ?? []).includes(2)) return null
    return {
      level: a.system.level.value,
      done: up.done,
      hp: a.system.hp.value,
      max: a.system.hp.max,
      ability: Boolean(a.getFlag('pumpkin-coach', 'abilities')?.[2]),
      cards: game.messages.filter(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'level-up').length,
      // The level's d4 and d20s ride on its card, to be thrown with the dice sound.
      levelDice: game.messages.filter(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'level-up').map(m => [m.rolls.length, m.sound === CONFIG.sounds.dice]),
      page: Boolean(a.sheet?.rendered && a.sheet.element?.querySelector('.pc-tab-levelup'))
    }
  }, id, { timeout: 20000 })
  // Her level cards, read again once posted: how many, and each one's rolls and sound.
  const levelCards = (id) => page.evaluate((id) => {
    const cards = game.messages.filter(m => m.speaker?.actor === id && m.getFlag('pumpkin-coach', 'card')?.name === 'level-up')
    return { cards: cards.length, levelDice: cards.map(m => [m.rolls.length, m.sound === CONFIG.sounds.dice]) }
  }, id)
  const levelled = s => Boolean(s) && s.level === 2 && JSON.stringify(s.done) === '[2]' && s.hp === s.max && s.max >= 6 && s.max <= 12 && s.ability && s.cards === 1 && !s.page && JSON.stringify(s.levelDice) === '[[4,true]]'
  const genAt2 = await rolledPrincess(p, page, 'level two')
  const genLevelled = genAt2 ? await atLevel2(genAt2) : null
  await page.waitForTimeout(scaled(800))
  if (genLevelled) Object.assign(genLevelled, await levelCards(genAt2))
  p.check(levelled(genLevelled), 'at a starting level of 2, the generator rolls her level 2 at once: nothing pending, Heart Points full, its ability chosen, one level card', genLevelled)
  const coreAt2 = await page.evaluate(async () => {
    const a = await CONFIG.Actor.documentClass.create({ name: 'Princess', type: 'character' })
    const roll = await globalThis.__pcUntil(() => document.querySelector('.application.pc-dialog button[data-action="roll"]'), 8000)
    roll?.click()
    return { id: a.id, asked: Boolean(roll) }
  })
  if (coreAt2?.id) p.cleanup(() => deleteWithCards(page, coreAt2.id))
  const coreLevelled = coreAt2?.asked ? await atLevel2(coreAt2.id) : null
  await page.waitForTimeout(scaled(800))
  if (coreLevelled) Object.assign(coreLevelled, await levelCards(coreAt2.id))
  p.check(levelled(coreLevelled), "at a starting level of 2, core's Create Actor's Randomly Generate rolls her level 2 at once, as the generator does", coreLevelled)
  if (coreAt2?.id) await page.evaluate((id) => game.actors.get(id)?.sheet?.close({ animate: false }), coreAt2.id)
  await page.evaluate((was) => game.settings.set('pumpkin-coach', 'start-level', was), startWas)

  // Two tabs of one Gamemaster (tab-mark.mjs): a document hook's userId is the same in both, and both get
  // the operation's options, so only the tab whose mark is in them may act. A raise made in one tab
  // posts its card once. One sent with noHook still posts it, once: core's client backend then skips
  // the preUpdate hooks alone (the tab-mark pre-hook among them) and still runs updateActor, and the
  // model's _preUpdate (data/models.mjs) puts the mark in beside the raise. Core's Create Actor asks how
  // to make her in the tab that made her only. Last, so the second tab disturbs no check above.
  const tab = await sameGmPage(p, page)
  const users = await Promise.all([page, tab].map(pg => pg.evaluate(() => ({ id: game.user.id, gm: game.user.isGM }))))
  const tabbed = [p.check(users[0].id === users[1].id && users[1].gm, 'a second tab joins the world as the same Gamemaster', users)]
  const raised = await raiseIn(p, page, tab, tab, `${PROBE_TAG} Whisk`)
  tabbed.push(p.check(raised.first === 1 && raised.second === 1, 'a level raise made in one of two tabs of one GM posts its card once in the world', raised))
  const quiet = await raiseIn(p, page, tab, page, `${PROBE_TAG} Teacup`, { noHook: true })
  tabbed.push(p.check(!quiet.preHooked && quiet.first === 1 && quiet.second === 1, 'a raise sent with noHook, which runs no preUpdateActor hook, still posts its card, once', quiet))
  // The other tab watches the whole while: the dialog waits up to 3 s for her sheet, which a creation
  // through the API draws nowhere, so one asked there would come as late as the making tab's.
  const watching = tab.evaluate((ms) => new Promise(resolve => {
    const end = Date.now() + ms
    const look = () => {
      if (document.querySelector('.application.pc-dialog button[data-action="roll"]')) resolve(true)
      else if (Date.now() > end) resolve(false)
      else setTimeout(look, 100)
    }
    look()
  }), scaled(8000)).catch(() => null)
  const inOne = await page.evaluate(async (name) => {
    const open = () => [...document.querySelectorAll('.application.pc-dialog button[data-action="roll"]')].map(b => b.closest('.application'))
    const before = open()
    const a = await CONFIG.Actor.documentClass.create({ name, type: 'character' })
    const dialog = await globalThis.__pcUntil(() => open().find(d => !before.includes(d)), 8000)
    dialog?.querySelector('[data-action="close"]')?.click()
    if (dialog) await globalThis.__pcUntil(() => game.actors.get(a.id)?.getFlag('pumpkin-coach', 'chargen')?.left, 5000)
    return { id: a.id, asked: Boolean(dialog) }
  }, `${PROBE_TAG} Saucepan`)
  if (inOne?.id) p.cleanup(() => deleteWithCards(page, inOne.id))
  const elsewhere = await watching
  tabbed.push(p.check(inOne?.asked && elsewhere === false, "core's Create Actor made in one of two tabs of one GM asks how to make her in that tab only", { asked: inOne?.asked, otherTab: elsewhere }))
  if (elsewhere) await tab.evaluate(() => document.querySelectorAll('.application.pc-dialog [data-action="close"]').forEach(b => b.click()))
  if (!tabbed.every(Boolean)) await p.shot(tab, 'second-tab')

  // Players create Princesses (the user's ask, 2026-12-08). The switch on the dashboard's CharGen page sets
  // player-chargen (moved there from the Party page, the user's ask, 2026-12-09). A player whose role core lets create no actor (a Player, by core's default) has their
  // Princess made by the active GM's client and owned by them alone: a rolled one with her card, a blank
  // one in creation mode. Switched off, their button goes, and a request sent anyway is refused.
  await forceSetting(p, page, 'player-chargen', false)
  const chargenPlayer = await probeUser(p, page, 'Chargen Player')
  const canCreate = await page.evaluate((id) => game.users.get(id)?.can('ACTOR_CREATE') ?? null, chargenPlayer.id)
  p.check(canCreate === false, "core lets the probe's player create no actor, as by its default", canCreate)
  const flip = (pressed) => until(page, (was) => {
    const b = document.querySelector('#pumpkin-coach-dashboard .pc-chargen-page #pc-chargen-players')
    if (!b || b.disabled || b.getAttribute('aria-checked') !== was) return null
    b.click()
    return true
  }, pressed, { timeout: 10000 })
  const reads = (on) => until(page, (on) => (game.settings.get('pumpkin-coach', 'player-chargen') === on && document.querySelector('#pumpkin-coach-dashboard #pc-chargen-players')?.getAttribute('aria-checked') === String(on)) || null, on, { timeout: 10000 })
  await page.evaluate(() => game.pumpkinCoach.openDashboard({ page: 'chargen' }))
  const turnedOn = await flip('false') && await reads(true)
  p.check(Boolean(turnedOn), "the CharGen page's switch, Off, turns players' creation on and then reads On", turnedOn)
  const pl = await p.pageAs(chargenPlayer.name)
  await sidebarTab(pl, 'actors')
  // At the top of the tab: the system's row stands before core's own header (main.mjs directoryActions).
  const button = await until(pl, () => {
    const b = ui.actors.element?.querySelector('.pumpkin-coach-chargen-open')
    const row = b?.closest('header.pc-directory-actions')
    const core = ui.actors.element?.querySelector('.directory-header:not(.pc-directory-actions)')
    return (row && core && Boolean(row.compareDocumentPosition(core) & Node.DOCUMENT_POSITION_FOLLOWING)) || null
  }, null, { timeout: 10000 })
  const asked = await pl.evaluate(async (tag) => {
    const api = game.pumpkinCoach
    const facts = a => a && {
      id: a.id,
      owner: a.ownership[game.user.id] === CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER,
      // Core's server adds the creating GM as Owner too, as for anything a GM makes: only players count.
      others: Object.keys(a.ownership).filter(k => k !== game.user.id && k !== 'default' && !game.users.get(k)?.isGM).length,
      seenByAll: (a.ownership.default ?? 0) === CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER,
      items: a.items.size,
      mode: Boolean(a.getFlag('pumpkin-coach', 'chargen')?.mode)
    }
    const rolled = facts(await api.createPrincess({ name: `${tag} Crumpet`, sheet: false }))
    const blank = facts(await api.createBlankPrincess({ name: `${tag} Teacake`, sheet: false }))
    return { rolled, blank }
  }, PROBE_TAG)
  for (const made of [asked?.rolled, asked?.blank]) if (made?.id) p.cleanup(() => deleteWithCards(page, made.id))
  const cardOf = ({ id, user }) => {
    const m = game.messages.contents.find(x => x.getFlag('pumpkin-coach', 'chargen')?.actorId === id)
    return m ? { gmWrote: game.users.get(m.author?.id ?? m.author)?.isGM === true, toPlayer: m.whisper.includes(user) } : null
  }
  const card = asked?.rolled?.id && await until(page, cardOf, { id: asked.rolled.id, user: chargenPlayer.id }, { timeout: 10000 })
  p.check(Boolean(button), 'switched on, the player has Create a Princess at the top of their Actors tab, above core\'s own buttons', button)
  p.check(asked?.rolled?.owner && asked.rolled.others === 0 && asked.rolled.seenByAll && asked.rolled.items > 0 && !asked.rolled.mode && card?.gmWrote && card.toPlayer,
    "a player core lets create no actor rolls a Princess: the GM's client makes her with her things, the player her one player owner and every other player Observer, and her card goes to the player", { rolled: asked?.rolled, card })
  p.check(asked?.blank?.owner && asked.blank.others === 0 && asked.blank.seenByAll && asked.blank.mode,
    'and a blank one, made the same way, is in creation mode', asked?.blank)
  const turnedOff = await flip('true') && await reads(false)
  const gone = await until(pl, () => !ui.actors.element?.querySelector('.pumpkin-coach-chargen-open') || null, null, { timeout: 10000 })
  const forged = await pl.evaluate(async ({ relay, tag }) => {
    const { QUERIES, queryUser } = await import(relay)
    const answer = await queryUser(game.users.activeGM, QUERIES.createPrincess, { kind: 'blank', name: `${tag} Scone` }).catch(err => ({ error: String(err?.message ?? err) }))
    await globalThis.__pcSleep(1000)
    return { answer, made: game.actors.some(a => a.name.includes(`${tag} Scone`)) }
  }, { relay: systemScript('give/relay.mjs'), tag: PROBE_TAG })
  p.check(Boolean(turnedOff) && Boolean(gone), "switched off on the CharGen page, the player's Create a Princess goes", { turnedOff, gone })
  p.check(forged?.answer?.refused === 'notAllowed' && !forged.made, "a request the player's client sends anyway while it is off is refused, and nothing is made", forged)
} catch (err) {
  await p.threw(err)
}
await p.finish()
