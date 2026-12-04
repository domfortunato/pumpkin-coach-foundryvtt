#!/usr/bin/env node
/* global CONFIG, game, foundry */
// dev:chargen: the generator on the built tables. Create a Princess is at the foot of the Actors
// sidebar for the GM and opens its window; Princesses rolled through the API land with every step
// filled (no table skipped), Virtues and Heart Points in the book's dice ranges, a Gift the system
// knows, items each flagged with their step, the record on the actor and a card in the chat. A Gift
// chosen by number (a supplement's) is the one she gets. A blank Princess opens in creation mode with
// nothing rolled, and "roll the rest" fills her in. Her things are in Air Bladder's order (weapons,
// armor, the rest) and a thing added later goes to the bottom. Create submitted twice, and "roll the
// rest" asked twice at once, each do their work once. Counts, keys and ranges only.
import { PROBE_TAG, systemScript, probe, rolledPrincess, scaled, sidebarTab, sweep, until } from './lib.mjs'

const p = probe('dev:chargen', { watchdogMs: 300000 })
const ROLLS = 6
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))

  // The window, from the Actors sidebar.
  await sidebarTab(page, 'actors')
  const opener = page.locator('#sidebar .pumpkin-coach-chargen-open').first()
  await opener.waitFor({ state: 'visible', timeout: scaled(15000) })
  await opener.click()
  const win = await page.waitForFunction(() => [...foundry.applications.instances.values()]
    .some(a => a.constructor.name === 'GeneratorApp' && a.rendered), null, { timeout: scaled(15000) }).then(() => true).catch(() => false)
  p.check(win, 'Create a Princess at the foot of the Actors sidebar opens the generator window')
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

  // A Gift chosen by its number: the tenth, from a supplement.
  const chosen = await page.evaluate(async (name) => {
    const a = await game.pumpkinCoach.createPrincess({ name, gift: 10, sheet: false })
    return a ? { id: a.id, n: a.getFlag('pumpkin-coach', 'chargen')?.gift?.n, gifted: a.items.filter(i => i.getFlag('pumpkin-coach', 'source') === 'gift').length } : null
  }, `${PROBE_TAG} chosen`)
  if (chosen) p.cleanup(() => page.evaluate((id) => game.actors.get(id)?.delete(), chosen.id))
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
    at.rolled = after.items.size
    at.once = first?.length > 0 && Array.isArray(second) && second.length === 0 &&
      after.items.size === (after.getFlag('pumpkin-coach', 'chargen')?.record?.items?.length ?? -1)
    at.gift = Boolean(after.system.giftChoice?.value)
    at.notes = after.getFlag('pumpkin-coach', 'chargen')?.record?.notes?.length ?? -1
    await api.chargen.setMode(after, false)
    at.off = after.getFlag('pumpkin-coach', 'chargen')?.mode === false
    return at
  }, `${PROBE_TAG} blank`)
  if (blank) p.cleanup(() => page.evaluate((id) => game.actors.get(id)?.delete(), blank.id))
  p.check(blank?.mode && blank?.handBuilt && blank?.items === 0, 'a blank Princess starts in creation mode, hand-built, with nothing', blank)
  p.check(blank?.rolled >= 5 && blank?.gift && blank?.notes === 0, '"Roll the rest" fills every step', blank && { items: blank.rolled, gift: blank.gift, notes: blank.notes })
  p.check(blank?.once, '"Roll the rest" twice at once rolls once, and her things match her record', blank)
  p.check(blank?.off, 'creation mode turns off')

  // The picker's Cancel takes nothing: DialogV2 answers a callback that returns null with the button's
  // action, and the word 'cancel' once rolled the step at random.
  const picked = await page.evaluate(async (name) => {
    const api = game.pumpkinCoach
    const a = await api.createBlankPrincess({ name, sheet: false })
    if (!a) return null
    const before = JSON.stringify(api.chargen.recordOf(a))
    const asked = api.chargen.pickField(a, 'armor')
    const end = Date.now() + 8000
    let cancel = null
    while (Date.now() < end && !(cancel = document.querySelector('.application.pc-pick-dialog button[data-action="cancel"]'))) await new Promise(resolve => setTimeout(resolve, 100))
    cancel?.click()
    const result = await asked
    const after = game.actors.get(a.id)
    return { id: a.id, dialog: Boolean(cancel), result: result ?? null, same: JSON.stringify(api.chargen.recordOf(after)) === before, items: after.items.size }
  }, `${PROBE_TAG} pick`)
  if (picked) p.cleanup(() => page.evaluate((id) => game.actors.get(id)?.delete(), picked.id))
  p.check(picked?.dialog && picked.result === null && picked.same && picked.items === 0, "the picker's Cancel takes nothing: the step stays as it was", picked)
  // Core's Create Actor, type Princess, named as core names her: she is asked how to be made, and Randomly
  // Generate rolls every step, her name included (a default name is no name).
  const coreMade = await page.evaluate(async () => {
    const a = await CONFIG.Actor.documentClass.create({ name: 'Princess', type: 'character' })
    const end = Date.now() + 8000
    let roll = null
    while (Date.now() < end && !(roll = document.querySelector('.application.pc-dialog button[data-action="roll"]'))) await new Promise(resolve => setTimeout(resolve, 100))
    roll?.click()
    return { id: a.id, asked: Boolean(roll) }
  })
  if (coreMade?.id) p.cleanup(() => page.evaluate((id) => game.actors.get(id)?.delete(), coreMade.id))
  const coreRolled = await until(page, (id) => {
    const a = game.actors.get(id)
    if (!a || a.name === 'Princess' || a.items.size === 0) return null
    return { name: a.name, items: a.items.size, resolve: a.system.virtues.resolve.value, honorific: a.name.startsWith(game.i18n.localize('PUMPKINCOACH.Chargen.Honorific')) }
  }, coreMade?.id, { timeout: scaled(20000) })
  p.check(coreMade?.asked && Boolean(coreRolled) && coreRolled.honorific, "core's Create Actor asks how to make her, and Randomly Generate gives her a rolled name, her Virtues and her things", { asked: coreMade?.asked, items: coreRolled?.items, honorific: coreRolled?.honorific })
  // Rolled at random, she gets a portrait too, and her token the same or its paired round one.
  const corePortrait = await until(page, (id) => {
    const a = game.actors.get(id)
    return a && a.img && !a.img.startsWith('icons/svg/') && a.prototypeToken.texture.src && !a.prototypeToken.texture.src.startsWith('icons/svg/') ? { img: a.img.split('/').pop(), token: a.prototypeToken.texture.src.split('/').pop() } : null
  }, coreMade?.id, { timeout: scaled(10000) })
  p.check(Boolean(corePortrait), 'Randomly Generate picks her a portrait and its token', corePortrait)
  // The Creation page's strip shows her picture: one from outside it (the system's pile picture, as one
  // picked from a subfolder or by Browse would be) comes first, selected; one far along the strip is
  // scrolled into view.
  const strip = await page.evaluate(async (name) => {
    const a = await game.pumpkinCoach.createBlankPrincess({ name, sheet: false })
    const look = async () => {
      await a.sheet.render({ force: true })
      const end = Date.now() + 8000
      let row = null
      while (Date.now() < end && !(row = a.sheet.element?.querySelector('.pc-strip-row'))) await new Promise(resolve => setTimeout(resolve, 100))
      await new Promise(resolve => setTimeout(resolve, 300))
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
  if (strip?.id) p.cleanup(() => page.evaluate((id) => game.actors.get(id)?.delete(), strip.id))
  p.check(strip?.outside, "a portrait from outside the Creation page's strip shows first in it, selected", strip)
  p.check(strip?.far, 'the portrait picked far along the strip is scrolled into view', strip)
  p.check(strip?.preview, 'her portrait shows at 112px beside the strip, the picture she has', strip)
  // Made as core's Create Actor makes her (the sheet drawn after the creation): the dialog waits for her
  // sheet and opens in front of it, with two buttons, Randomly Generate the default; closing it leaves
  // her blank and marked, and a copy made by core's Duplicate is not asked about.
  const left = await page.evaluate(async () => {
    // Only a dialog that was not open before counts: one left over from an earlier check is not hers.
    const open = () => [...document.querySelectorAll('.application.pc-dialog button[data-action="roll"]')].map(b => b.closest('.application'))
    const wait = async (ms, seen) => {
      const end = Date.now() + ms
      let el = null
      while (Date.now() < end && !(el = open().find(d => !seen.includes(d)))) await new Promise(resolve => setTimeout(resolve, 100))
      return el
    }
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
    const end = Date.now() + 5000
    while (Date.now() < end && !game.actors.get(a.id)?.getFlag('pumpkin-coach', 'chargen')?.left) await new Promise(resolve => setTimeout(resolve, 100))
    await a.sheet.close()
    const copy = await game.actors.get(a.id).clone({ name: 'Princess (copy)' }, { save: true, addSource: true })
    const again = await wait(4000, open())
    again?.querySelector('[data-action="close"]')?.click()
    return { ids: [a.id, copy?.id], asked: Boolean(dialog), inFront, labels, rollDefault, marked: Boolean(game.actors.get(a.id)?.getFlag('pumpkin-coach', 'chargen')?.left), items: game.actors.get(a.id)?.items.size, copyAsked: Boolean(again) }
  })
  for (const id of left?.ids ?? []) if (id) p.cleanup(() => page.evaluate((i) => game.actors.get(i)?.delete(), id))
  const wantLabels = await page.evaluate(() => ['PUMPKINCOACH.Chargen.HowRoll', 'PUMPKINCOACH.Chargen.HowHand'].map(k => game.i18n.localize(k)))
  p.check(left?.asked && left.inFront && left.rollDefault && JSON.stringify(left.labels) === JSON.stringify(wantLabels), 'the new-Princess dialog opens in front of her sheet, with Randomly Generate (the default) and Choose results', left)
  p.check(left?.marked && left.items === 0 && !left.copyAsked, 'closing the dialog leaves her blank and marked, and her copy is not asked about', left)
} catch (err) {
  await p.threw(err)
}
await p.finish()
