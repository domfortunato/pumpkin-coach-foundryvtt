#!/usr/bin/env node
/* global CONFIG, DragEvent, Event, game, document, foundry, ChatMessage, ui */
// dev:items: the two plain sheets. A character who is no Princess opens in the system's own sheet:
// it has no Virtues, its SAVE typed is kept, the SAVE's button asks how to roll and posts the test's card, a thing is
// added from the sheet and opens in the item sheet. The item sheet keeps a quantity, gives the
// thing a die and rolls it; its description is cleaned by the server (a script tag never comes
// back). A new item has no die. An emptied number box keeps what it held; a die the list does not
// offer survives another edit; the editors are the toggled kind (never raw text for a viewer); the
// character's rows can be dragged. Magic: a grimoire's page under it, the scroll, grimoire and relic
// casts and what each spends, and the apron's extra Gift Die; her grimoire's cast keeps its Undo record,
// and a Magic Mishap with Damage and Wounds on brings its follow-ups. A thing built from a book shows the GM
// its page of the Rulebook compendium, at the page it was read from; a loose thing has no such button.
// Their sheet takes a spell dropped on it, shown on a row with its prefix and its cast, and takes a thing;
// an emptied number box on it is drawn again with its number. Their magic, as hers: the GM gives them Gift
// Dice (held to 0 to 4, a 9 typed at 4 drawn back, the ticks past a lowered number going with it); a spell
// they know casts one card with no Undo record, worded as theirs, ticking their dice by the 4 to 6 rule,
// and with none left, or none given, warns in words that say which and posts nothing; a thing's own dice
// and its Recharge, a scroll spent, Into the grimoire, a spell dropped onto their grimoire's row or page
// written in (the fold kept open over a render); a Magic Mishap draws no follow-ups on their card, even
// from a forged flag, and double 3s sap them; the apron gives them the extra die until body armor; the
// GM's "+" gives them the extra die and its "−" takes it away, its tick with it; a goodie is eaten with no
// record. A player who owns them sees no number and no toggle, the block only once they have dice, and
// their crafted number and grant are dropped, a forged toggle doing nothing. An Observer of theirs opens
// a thing's own sheet, read-only, from its row's Edit, and has no Delete or Post (a Delete forged asks
// nothing); the GM's Post on a row speaks that thing's card as them, and the GM's Delete asks, then takes
// that thing away and no other. Invented names only.
import { PROBE_TAG, closeRulebook, dismissChrome, ensureRulebook, forceSetting, markMessages, messagesSince, probe, probeUser, rulebookOpenAt, scaled, sweep, systemScript, until, watchWithin, withDice } from './lib.mjs'

// A second client and a dozen casts besides the Princess's: a long run.
const p = probe('dev:items', { watchdogMs: 420000 })
try {
  const page = await p.gmPage()
  p.cleanup(() => sweep(page))

  const made = await page.evaluate(async (tag) => {
    const npc = await foundry.documents.Actor.create({ name: `Cook ${tag}`, type: 'npc' })
    const loose = await foundry.documents.Item.create({ name: `Teapot ${tag}`, type: 'item', system: { description: '<p>Chipped</p><script>window.pcProbeRan = true</script>' } })
    await npc.sheet.render({ force: true })
    return {
      npc: npc.id,
      loose: loose.id,
      sheet: npc.sheet.constructor.name,
      linked: npc.prototypeToken.actorLink,
      die: loose.system.roll.diceSize,
      cleaned: !/script/i.test(loose.system.description) && /Chipped/.test(loose.system.description)
    }
  }, PROBE_TAG)
  p.check(made.sheet === 'NpcSheet' && made.linked === false, "a character who is no Princess opens in the system's sheet, her token her own copy", made)
  p.check(made.die === '', 'a new item has no die', made.die)
  p.check(made.cleaned, "the server cleans an item's description: the script is gone, the words stay")

  const win = page.locator(`.pc-npc-sheet[id*="${made.npc}"]`)
  await win.waitFor({ state: 'visible', timeout: scaled(15000) })
  // The core book's monsters have one SAVE and no Virtues.
  const shape = await page.evaluate((id) => ({ virtues: 'virtues' in game.actors.get(id).system, boxes: document.querySelectorAll(`.pc-npc-sheet[id*="${id}"] input[name^="system.virtues"]`).length }), made.npc)
  p.check(!shape.virtues && shape.boxes === 0, 'a character who is no Princess has no Virtues, on the sheet or in the data', shape)
  await win.locator('input[name="system.save.value"]').fill('13')
  await win.locator('input[name="system.save.value"]').press('Tab')
  const kept = await until(page, (id) => game.actors.get(id).system.save.value === 13, made.npc, { timeout: 10000 })
  p.check(kept, 'the SAVE typed on the sheet is kept, as a number')

  const before = await markMessages(page)
  await win.locator('button[data-action="rollSave"]').click()
  await page.locator('.application.pc-dialog button[data-action="normal"]').last().waitFor({ state: 'visible', timeout: scaled(10000) })
  // Its dialog opens with "Testing SAVE against 13:" in bold, as a Virtue test's (the user's ask, 2026-12-10).
  const saveLead = await page.evaluate(() => {
    const strong = [...document.querySelectorAll('.application.pc-dialog .dialog-content > .pc-callout > span > strong')].pop()
    const want = game.i18n.format('PUMPKINCOACH.Sheet.Roll.VirtueAskLead', { virtue: game.i18n.localize('PUMPKINCOACH.Npc.Save'), value: 13 })
    return { text: strong?.textContent ?? null, want, weight: strong ? Number(globalThis.getComputedStyle(strong).fontWeight) : 0 }
  })
  p.check(saveLead.text === saveLead.want && saveLead.weight >= 600, 'the SAVE test\'s dialog opens with "Testing SAVE against 13:" in bold', saveLead)
  await page.locator('.application.pc-dialog button[data-action="normal"]').last().click()
  const tested = await until(page, (before) => {
    const m = game.messages.contents.findLast(m => !before.includes(m.id) && m.getFlag('pumpkin-coach', 'roll')?.kind === 'save')
    return m ? { rolls: m.rolls.length, speaker: m.speaker.actor, value: m.getFlag('pumpkin-coach', 'roll').value } : null
  }, before, { timeout: 15000 })
  p.check(tested?.rolls === 1 && tested.speaker === made.npc && tested.value === 13, "the SAVE's button asks how to roll and posts the test's card against it", tested)

  await win.locator('button[data-action="itemCreate"][data-type="item"]').click()
  const thing = await until(page, (id) => {
    const item = game.actors.get(id).items.contents[0]
    return item?.sheet?.rendered ? { id: item.id, sheet: item.sheet.constructor.name, type: item.type } : null
  }, made.npc, { timeout: 15000 })
  p.check(thing?.sheet === 'PumpkinItemSheet' && thing.type === 'item', 'a thing added from the sheet opens in the item sheet', thing)

  const item = page.locator(`.pc-item-sheet[id*="${thing?.id}"]`)
  await item.locator('input[name="system.quantity"]').fill('4')
  await item.locator('input[name="system.quantity"]').press('Tab')
  await item.locator('select[name="system.roll.diceSize"]').selectOption('d6')
  const set = await until(page, ({ npc, id }) => {
    const s = game.actors.get(npc).items.get(id)?.system
    return s?.quantity === 4 && s.roll.diceSize === 'd6'
  }, { npc: made.npc, id: thing?.id }, { timeout: 10000 })
  p.check(set, 'the item sheet keeps a quantity and gives the thing a die')
  const rollBefore = await markMessages(page)
  await item.locator('button[data-action="rollItem"]').click()
  const rolled = await until(page, (before) => {
    const m = game.messages.contents.findLast(m => !before.includes(m.id) && m.rolls.length)
    return m ? m.rolls[0].formula : null
  }, rollBefore, { timeout: 15000 })
  p.check(/^1d6/.test(String(rolled)), "the item sheet's button rolls the die", rolled)
  const row = await until(page, (id) => document.querySelector(`.pc-npc-sheet[id*="${id}"] .pc-npc-item`)?.innerText.replace(/\s+/g, ' ').trim() ?? null, made.npc, { timeout: 10000 })
  p.check(/4/.test(String(row)) && /1d6/.test(String(row)), "the character's sheet shows the thing with its quantity and die", row)

  // Review #3: an emptied number box keeps what it held, not the field's first value.
  await item.locator('input[name="system.quantity"]').fill('')
  await item.locator('input[name="system.quantity"]').press('Tab')
  await page.waitForTimeout(scaled(1500))
  const quantity = await page.evaluate(({ npc, id }) => game.actors.get(npc).items.get(id)?.system.quantity, { npc: made.npc, id: thing?.id })
  p.check(quantity === 4, 'an emptied number box keeps what it held', quantity)

  // A die the list does not offer (a d3 from a table) is kept through another edit of the sheet.
  await page.evaluate(({ npc, id }) => game.actors.get(npc).items.get(id).update({ 'system.roll.diceSize': 'd3' }), { npc: made.npc, id: thing?.id })
  await until(page, (id) => document.querySelector(`.pc-item-sheet[id*="${id}"] select[name="system.roll.diceSize"]`)?.value === 'd3', thing?.id, { timeout: 10000 })
  await item.locator('input[name="system.quantity"]').fill('5')
  await item.locator('input[name="system.quantity"]').press('Tab')
  const kept3 = await until(page, ({ npc, id }) => {
    const s = game.actors.get(npc).items.get(id)?.system
    return s?.quantity === 5 ? s.roll.diceSize : null
  }, { npc: made.npc, id: thing?.id }, { timeout: 10000 })
  p.check(kept3 === 'd3', 'a die the list does not offer survives another edit', kept3)

  const looks = await page.evaluate(({ npc, id }) => ({
    npcEditor: document.querySelector(`.pc-npc-sheet[id*="${npc}"] prose-mirror`)?.hasAttribute('toggled') ?? null,
    itemEditor: document.querySelector(`.pc-item-sheet[id*="${id}"] prose-mirror`)?.hasAttribute('toggled') ?? null,
    draggable: document.querySelector(`.pc-npc-sheet[id*="${npc}"] .pc-npc-item`)?.classList.contains('draggable') ?? null
  }), { npc: made.npc, id: thing?.id })
  p.check(looks.npcEditor && looks.itemEditor, 'the notes and description editors are the toggled kind, for every viewer', looks)
  p.check(looks.draggable, "the character's rows can be dragged", looks)
  // A ticked box's tick is centred in the item sheet's 20px box (the user's report, 2026-12-15: it sat in the
  // corner). Ticked on screen only, with no change event, so nothing is saved.
  const tick = await page.evaluate((id) => {
    const box = document.querySelector(`.pc-item-sheet[id*="${id}"] input[name="system.giftDie"]`)
    if (!box) return null
    const was = box.checked
    box.checked = true
    const after = globalThis.getComputedStyle(box, '::after')
    const out = { inner: box.clientWidth, left: after.left, transform: after.transform, width: after.width }
    box.checked = was
    return out
  }, thing?.id)
  p.check(Boolean(tick) && tick.left === `${tick.inner / 2}px` && tick.transform !== 'none' && tick.width === '6px', "the item sheet's ticked box has its tick centred", tick)

  // Their curses (curses.mjs): the same closed fold, under the Ailments; a tick writes the row and puts
  // the Cursed chip in the head. Counts only.
  // The thing's sheet opened above may cover the fold: the character's sheet comes to the front first.
  const npcCurses = await page.evaluate((npc) => {
    game.actors.get(npc).sheet.bringToFront()
    const el = document.querySelector(`.pc-npc-sheet[id*="${npc}"]`)
    const wrap = el?.querySelector('.pc-npc-curses')
    return { under: wrap?.previousElementSibling?.classList.contains('pc-npc-ailments') ?? false, closed: wrap?.querySelector('details.pc-curses-fold')?.open === false, ticks: wrap?.querySelectorAll('input.pc-curse-tick').length ?? 0, chip: Boolean(el?.querySelector('.pc-doc-head .pc-cursed-chip')) }
  }, made.npc)
  await win.locator('.pc-curses-fold > summary').first().click()
  await win.locator('.pc-curses-fold .pc-curse-box').first().click()
  const npcCursed = await until(page, (npc) => {
    const rows = [...(game.actors.get(npc)?.system.curses ?? [])]
    return rows.length === 1 && document.querySelector(`.pc-npc-sheet[id*="${npc}"] .pc-doc-head .pc-cursed-chip`) ? rows[0] : null
  }, made.npc, { timeout: 10000 })
  p.check(npcCurses.under && npcCurses.closed && npcCurses.ticks >= 1 && !npcCurses.chip && Number.isInteger(npcCursed),
    'their curses are a closed fold under the Ailments, and a tick puts the Cursed chip in the head', { npcCurses, npcCursed })

  // What their sheet takes (npc-sheet.mjs _onDropItem): a spell is taken and shown on a row of their
  // things, with the spell's prefix and its cast (the maintainer's ruling, 2026-12-04: monsters and NPCs
  // hold spells; review #6 had refused it while no row showed one); a thing is taken. Both are deleted
  // after, so the rows above stay as they were.
  const dropped = await page.evaluate(async ({ npc, loose, tag }) => {
    const actor = game.actors.get(npc)
    const spell = await foundry.documents.Item.create({ name: `Recipe ${tag}`, type: 'spell' })
    try {
      const got = await actor.sheet._onDropItem(new DragEvent('drop'), spell)
      const embedded = got instanceof foundry.documents.Item && got.parent === actor
      const spells = actor.items.filter(i => i.type === 'spell').length
      const rowOf = () => embedded ? document.querySelector(`.pc-npc-sheet[id*="${npc}"] .pc-npc-item[data-item-id="${got.id}"]`) : null
      await globalThis.__pcUntil(() => rowOf()?.querySelector('button[data-action="itemCast"]'), 8000)
      const row = rowOf()
      const shown = { row: Boolean(row), prefix: Boolean(row?.querySelector('.pc-npc-name .pc-item-prefix')), cast: Boolean(row?.querySelector('button[data-action="itemCast"]')) }
      if (embedded) await got.delete()
      const teapot = game.items.get(loose)
      const before = actor.items.filter(i => i.type === 'item' && i.name === teapot.name).length
      const taken = await actor.sheet._onDropItem(new DragEvent('drop'), teapot)
      const after = actor.items.filter(i => i.type === 'item' && i.name === teapot.name).length
      if (taken?.parent === actor) await taken.delete()
      return { embedded, spells, shown, taken: taken instanceof foundry.documents.Item && taken.parent === actor, more: after - before }
    } finally {
      await spell.delete()
    }
  }, { npc: made.npc, loose: made.loose, tag: PROBE_TAG })
  p.check(dropped.embedded && dropped.spells === 1 && dropped.shown.row && dropped.shown.prefix && dropped.shown.cast,
    'a spell dropped on an NPC sheet is taken and shown on a row of their things, with its prefix and its cast', { embedded: dropped.embedded, spells: dropped.spells, shown: dropped.shown })
  p.check(dropped.taken && dropped.more === 1, 'a thing dropped on an NPC sheet is taken', { taken: dropped.taken, more: dropped.more })

  // An emptied number box on their sheet is drawn again with the number it holds (form-numbers.mjs).
  const npcHp = await page.evaluate((npc) => {
    const input = document.querySelector(`.pc-npc-sheet[id*="${npc}"] input[name="system.hp.value"]`)
    if (!input) return false
    input.value = ''
    input.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }, made.npc)
  const npcHpBack = npcHp && await until(page, (npc) => {
    const input = document.querySelector(`.pc-npc-sheet[id*="${npc}"] input[name="system.hp.value"]`)
    const want = game.actors.get(npc)._source.system.hp?.value
    return input && want !== undefined && input.value === String(want) ? input.value : null
  }, made.npc, { timeout: 8000 })
  p.check(Boolean(npcHpBack), 'an emptied number box on an NPC sheet goes back to its number', { box: npcHp, back: Boolean(npcHpBack) })

  // A character built from a book's stat block (the import's Other Characters): its sheet rolls its
  // attack's die from the row and tests its SAVE. Rolls only: the cards it posts are deleted after.
  const built = await page.evaluate(async () => {
    const actor = game.actors.find(a => a.getFlag('pumpkin-coach', 'rulebook') && a.items.some(i => /^d\d+$/.test(i.system.roll?.diceSize ?? '')))
    if (!actor) return null
    const weapon = actor.items.find(i => /^d\d+$/.test(i.system.roll?.diceSize ?? ''))
    await actor.sheet.render({ force: true })
    return { id: actor.id, item: weapon.id, die: weapon.system.roll.diceSize, save: actor.system.save.value, since: Date.now() }
  })
  p.check(Boolean(built), 'the world has a character built from the books with an attack', built)
  if (built) {
    p.cleanup(() => page.evaluate(({ id, since }) => {
      const ids = game.messages.filter(m => m.timestamp >= since && m.speaker.actor === id).map(m => m.id)
      return ids.length ? ChatMessage.deleteDocuments(ids) : null
    }, built))
    const sheet = page.locator(`.pc-npc-sheet[id*="${built.id}"]`)
    await sheet.waitFor({ state: 'visible', timeout: scaled(15000) })
    // Its roll is a bordered pill holding the die of its size (the user's pick, 2026-12-06).
    const pill = await sheet.locator(`[data-item-id="${built.item}"] button[data-action="itemRoll"]`).evaluate(b => {
      const s = window.getComputedStyle(b)
      return { pill: b.classList.contains('pc-roll-pill'), glyph: [...(b.querySelector('i')?.classList ?? [])].find(c => c.startsWith('fa-dice')) ?? null, border: s.borderTopStyle, width: s.borderTopWidth }
    })
    p.check(pill.pill && pill.glyph === `fa-dice-${built.die}` && pill.border === 'solid' && pill.width !== '0px', "the built character's roll is a bordered pill with its die", pill)
    const attackBefore = await markMessages(page)
    await sheet.locator(`[data-item-id="${built.item}"] button[data-action="itemRoll"]`).click()
    const attack = await until(page, ({ id, before }) => {
      const m = game.messages.contents.findLast(m => !before.includes(m.id) && m.speaker.actor === id && m.rolls.length)
      return m ? m.rolls[0].formula : null
    }, { id: built.id, before: attackBefore }, { timeout: 15000 })
    p.check(String(attack).startsWith(`1${built.die}`), "the built character's attack rolls its die from the row", { attack, die: built.die })
    const saveBefore = await markMessages(page)
    await sheet.locator('button[data-action="rollSave"]').click()
    await page.locator('.application.pc-dialog button[data-action="normal"]').last().click()
    const save = await until(page, ({ id, before }) => {
      const m = game.messages.contents.findLast(m => !before.includes(m.id) && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'save')
      return m ? m.getFlag('pumpkin-coach', 'roll').value : null
    }, { id: built.id, before: saveBefore }, { timeout: 15000 })
    p.check(save === built.save, "the built character's SAVE is tested against its own", { save, want: built.save })
    await page.evaluate((id) => game.actors.get(id)?.sheet?.close(), built.id)
  }

  // Magic (sheet/magic.mjs): a throwaway Princess with a grimoire holding one page, a relic with two
  // dice of its own, a scroll and Robes & Hats. Her Purse shows the page under its book; the scroll's
  // cast posts the spell card and uses the scroll up; the grimoire's cast asks the page and the dice;
  // the relic's cast spends its own dice, never hers; the robe gives her the extra Gift Die. Invented
  // kitchen spells only.
  const mage = await page.evaluate(async (tag) => {
    const page = { key: 'kettle-song', name: `Kettle Song ${tag}`, range: '[DICE]', save: 'WITS', text: 'The kettle sings [SUM] notes.' }
    const actor = await foundry.documents.Actor.create({
      name: `Baker ${tag}`,
      type: 'character',
      // A Gift, so her Gifts page shows the Gift Dice and the Sapped box: one whose own Mishap saps her from her next roll on.
      system: { level: { value: 2 }, giftChoice: { value: 'kitchmag' } },
      items: [
        { name: `Cookbook ${tag}`, type: 'item', system: { grimoire: true, spells: [page] } },
        { name: `Whisk ${tag}`, type: 'item', system: { magic: { dice: 2, recharge: 'Stir a cake' }, spells: [{ ...page, key: 'stir', name: `Stir ${tag}` }] } },
        { name: `Sugar Rain ${tag}`, type: 'spell', system: { scroll: true, range: 'Nearby', description: '<p>Sugar falls for [DICE] rounds.</p>' } },
        { name: `Apron ${tag}`, type: 'item', system: { giftDie: true } }
      ]
    })
    await actor.sheet.render({ force: true })
    return { id: actor.id, extra: Boolean(actor.system.extraDice?.fromItem) }
  }, PROBE_TAG)
  p.check(mage.extra, 'an apron that gives a Gift Die, carried with no armor, gives her the extra Gift Die', mage)
  const mageSheet = page.locator(`.pc-sheet[id*="${mage.id}"]`)
  await mageSheet.locator('[data-action="tab"][data-tab="purse"]').click()
  const rows = await until(page, (id) => {
    const root = document.querySelector(`.pc-sheet[id*="${id}"] .pc-tab-purse`)
    if (!root) return null
    return { pages: root.querySelectorAll('.pc-page').length, casts: root.querySelectorAll('[data-action="itemCast"]').length, chips: [...root.querySelectorAll('.pc-own-dice')].map(c => ({ text: c.textContent.trim(), marks: c.querySelectorAll('.pc-dice-marks i.fa-solid').length })) }
  }, mage.id, { timeout: 10000 })
  p.check(rows?.pages === 2 && rows.casts === 3 && rows.chips.some(c => c.text === '2 of 2' && c.marks === 2), "her Purse shows each book's page under it and a cast on the grimoire, the relic and the scroll", rows)

  // The Armor line (the user's ask and pick, 2026-12-10; docs/design.md, The Armor line): a throwaway
  // Princess's armor ends its description with the Armor it gives, read from the thing each time, and a
  // shield with no words has a description holding just its line; its chat card ends with the line too.
  // Invented kitchen things only; she goes with her cards in the sweep.
  const armorer = await page.evaluate(async (tag) => {
    const actor = await foundry.documents.Actor.create({
      name: `Armorer ${tag}`,
      type: 'character',
      items: [
        { name: `Pan plates ${tag}`, type: 'item', system: { armor: 2, equipped: true, weight: 2, description: '<p>Frying pans hammered flat and laced together.</p>' } },
        { name: `Tray ${tag}`, type: 'item', system: { armor: 1, equipped: true, weight: 1 } }
      ]
    })
    await actor.sheet.render({ force: true })
    return { id: actor.id, plates: actor.items.find(i => i.name.startsWith('Pan plates')).id, tray: actor.items.find(i => i.name.startsWith('Tray')).id }
  }, PROBE_TAG)
  const armorerSheet = page.locator(`.pc-sheet[id*="${armorer.id}"]`)
  await armorerSheet.locator('[data-action="tab"][data-tab="purse"]').click()
  const folds = ({ id, plates, tray }) => {
    const root = document.querySelector(`.pc-sheet[id*="${id}"] .pc-tab-purse`)
    const fold = itemId => {
      const row = root?.querySelector(`.pc-item[data-item-id="${itemId}"]`)
      const desc = root?.querySelector(`.pc-item-desc[data-page-of="${itemId}"]`)
      if (!row || !desc) return null
      const paras = [...desc.querySelectorAll(':scope > p')]
      return { glows: row.classList.contains('pc-has-desc') && Boolean(row.querySelector('[data-action="itemDescribe"]')), paras: paras.map(x => x.textContent.trim()), last: paras.at(-1)?.classList.contains('pc-armor-line') ?? false }
    }
    const line = n => game.i18n.format('PUMPKINCOACH.Sheet.ArmorLine', { n })
    return root ? { plates: fold(plates), tray: fold(tray), two: line(2), one: line(1) } : null
  }
  const armorFolds = await until(page, folds, armorer, { timeout: 10000 })
  p.check(armorFolds?.plates?.glows && armorFolds.plates.last && armorFolds.plates.paras.length === 2 && armorFolds.plates.paras[1] === armorFolds.two &&
    armorFolds.plates.paras[0].startsWith('Frying pans'), "an armor's description ends with the Armor it gives, after its own words", armorFolds)
  p.check(armorFolds?.tray?.glows && armorFolds.tray.last && armorFolds.tray.paras.length === 1 && armorFolds.tray.paras[0] === armorFolds.one,
    'a shield with no words has a description holding just its Armor, so its name opens it', armorFolds)
  // Read from the thing each time: its Armor changed, the line says the new number.
  await page.evaluate(({ id, plates }) => game.actors.get(id).items.get(plates).update({ 'system.armor': 1 }), armorer)
  const changed = await until(page, (a) => {
    const root = document.querySelector(`.pc-sheet[id*="${a.id}"] .pc-tab-purse .pc-item-desc[data-page-of="${a.plates}"] .pc-armor-line`)
    return root?.textContent.trim() === game.i18n.format('PUMPKINCOACH.Sheet.ArmorLine', { n: 1 }) || null
  }, armorer, { timeout: 10000 })
  p.check(changed, "the line follows the thing's Armor when it changes", changed)
  const cardBefore = await markMessages(page)
  await armorerSheet.locator(`.pc-item[data-item-id="${armorer.plates}"] button[data-action="itemPost"]`).click()
  const armorCard = await until(page, ({ before, id }) => {
    const m = game.messages.contents.find(x => !before.includes(x.id) && x.speaker?.actor === id)
    const text = m && document.querySelector(`.chat-log [data-message-id="${m.id}"] .pc-chat-item .pc-chat-text`)
    if (!text) return null
    const paras = [...text.querySelectorAll(':scope > p')]
    return { paras: paras.map(x => x.textContent.trim()), last: paras.at(-1)?.classList.contains('pc-armor-line') ?? false, want: game.i18n.format('PUMPKINCOACH.Sheet.ArmorLine', { n: 1 }) }
  }, { before: cardBefore, id: armorer.id }, { timeout: 15000 })
  p.check(armorCard?.last && armorCard.paras.at(-1) === armorCard.want && armorCard.paras[0].startsWith('Frying pans'), "the armor's chat card ends with the Armor it gives", armorCard)
  await page.evaluate((id) => game.actors.get(id)?.sheet?.close(), armorer.id)

  // A chip on the name line (the whisk's "2 of 2") drops to a second line only when the name needs
  // the room, and the name is then not cut short: the whisk's name grows a word at a time until its
  // chip drops, and goes back to a short name, on one line again.
  const wrap = await page.evaluate(async ({ id, tag }) => {
    const a = game.actors.get(id)
    const whisk = a.items.find(i => i.name.startsWith('Whisk'))
    const measure = () => {
      const row = document.querySelector(`.pc-sheet[id*="${id}"] [data-item-id="${whisk.id}"]`)
      const title = row?.querySelector('.pc-item-title')
      const chip = row?.querySelector('.pc-own-dice')
      if (!title || !chip) return null
      const t = title.getBoundingClientRect()
      const c = chip.getBoundingClientRect()
      return { dropped: c.top >= t.bottom - 4, cut: title.scrollWidth > title.clientWidth + 1, height: Math.round(row.getBoundingClientRect().height), name: title.textContent.length }
    }
    const rename = async name => {
      await whisk.update({ name })
      await globalThis.__pcUntil(() => measure()?.name, 3000)
      await globalThis.__pcSleep(150)
      return measure()
    }
    const short = await rename(`Whisk ${tag}`)
    let long = short
    let name = `Whisk ${tag}`
    for (let n = 0; n < 12 && long && !long.dropped; n++) {
      name += ' and ladle'
      long = await rename(name)
    }
    const back = await rename(`Whisk ${tag}`)
    return { short, long, back }
  }, { id: mage.id, tag: PROBE_TAG })
  p.check(wrap.short && !wrap.short.dropped && wrap.short.height <= 31 && wrap.long?.dropped && !wrap.long.cut && wrap.long.height > 31 && wrap.back && !wrap.back.dropped && wrap.back.height <= 31,
    "a thing's Gift Dice chip sits beside a short name and drops to a second line under a long one, the name not cut short", wrap)

  const castBefore = await markMessages(page)
  await mageSheet.locator('.pc-item', { hasText: 'Sugar Rain' }).locator('[data-action="itemCast"]').click()
  const scroll = await until(page, ({ id, before }) => {
    const m = game.messages.contents.findLast(m => !before.includes(m.id) && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'spell')
    const item = game.actors.get(id).items.find(i => i.type === 'spell')
    return m && item?.system.uses.value === 0 ? { dice: m.getFlag('pumpkin-coach', 'roll').dice, source: m.getFlag('pumpkin-coach', 'roll').source, whispered: m.whisper.length } : null
  }, { id: mage.id, before: castBefore }, { timeout: 15000 })
  p.check(scroll?.source === 'scroll' && scroll.dice === 1, "a scroll's cast rolls its one die, posts the spell card and uses the scroll up", scroll)
  p.check(scroll?.whispered === 0, "a Princess's spell card is public, as the user's chat mode has it", scroll)

  const bookBefore = await markMessages(page)
  await mageSheet.locator('.pc-item', { hasText: 'Cookbook' }).locator('[data-action="itemCast"]').click()
  await page.locator('.application.pc-dialog button[data-action="cast"]').last().click()
  const book = await until(page, ({ id, before }) => {
    const m = game.messages.contents.findLast(m => !before.includes(m.id) && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'spell')
    return m ? { source: m.getFlag('pumpkin-coach', 'roll').source, spell: m.getFlag('pumpkin-coach', 'card')?.data?.spell ?? '' } : null
  }, { id: mage.id, before: bookBefore }, { timeout: 15000 })
  p.check(book?.source === 'grimoire' && /Kettle Song/.test(book.spell), "the grimoire's cast asks the page and the dice and posts that page's card", book)

  const relicBefore = await markMessages(page)
  const giftBefore = await page.evaluate((id) => JSON.stringify(game.actors.get(id).system.giftDice), mage.id)
  await mageSheet.locator('.pc-item', { hasText: 'Whisk' }).locator('[data-action="itemCast"]').click()
  await page.locator('.application.pc-dialog button[data-action="cast"]').last().click()
  const relic = await until(page, ({ id, before }) => {
    const m = game.messages.contents.findLast(m => !before.includes(m.id) && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'spell')
    return m ? { source: m.getFlag('pumpkin-coach', 'roll').source, faces: m.rolls[0].dice[0].results.map(r => r.result) } : null
  }, { id: mage.id, before: relicBefore }, { timeout: 15000 })
  const spentOwn = await until(page, ({ id, want }) => {
    const whisk = game.actors.get(id).items.find(i => i.system.magic?.dice === 2)
    const ticked = ['relic1', 'relic2'].filter(k => whisk.system.relicDice[k]).length
    return ticked === want ? { ticked, gift: JSON.stringify(game.actors.get(id).system.giftDice) } : null
  }, { id: mage.id, want: (relic?.faces ?? []).filter(f => f >= 4).length }, { timeout: 10000 })
  p.check(relic?.source === 'own' && spentOwn && spentOwn.gift === giftBefore, "the relic's cast spends its own dice (4 to 6), never hers", { relic, spentOwn })

  // Sapped (core page 54): the Magic Mishap on double 3s ticks the box beside her Gift Dice and saps
  // the cast that brings it; her own Gift Dice then spend a 3 too, until the box is unticked by hand.
  // The dice are forced by core's random source (lib.mjs withDice: 0.55 is a 3 on a d6), put back at once.
  const freshDice = () => page.evaluate(async (id) => {
    const a = game.actors.get(id)
    await a.items.find(i => i.system.magic?.dice === 2).update({ 'system.relicDice.relic1': false, 'system.relicDice.relic2': false })
    await a.update(Object.fromEntries(Object.keys(a.system.giftDice).map(k => [`system.giftDice.${k}`, false])))
  }, mage.id)
  await freshDice()
  await page.evaluate((id) => game.actors.get(id).update({ 'system.sapped': false }), mage.id)
  const sapBefore = await markMessages(page)
  const sapCast = await withDice(page, 0.55, async () => {
    await mageSheet.locator('.pc-item', { hasText: 'Whisk' }).locator('[data-action="itemCast"]').click()
    // The picker starts on one die: both of the relic's, for the double.
    const two = page.locator('.application.pc-dialog .pc-dice-picker .pc-pick-die[data-n="2"]').last()
    await two.waitFor({ state: 'visible', timeout: scaled(10000) })
    await two.click()
    await page.locator('.application.pc-dialog button[data-action="cast"]').last().click()
    return until(page, ({ id, before }) => {
      const m = game.messages.contents.findLast(m => !before.includes(m.id) && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'spell')
      const a = game.actors.get(id)
      const whisk = a.items.find(i => i.system.magic?.dice === 2)
      const ticked = ['relic1', 'relic2'].filter(k => whisk.system.relicDice[k]).length
      const card = m && document.querySelector(`[data-message-id="${m.id}"] .pc-chat-spell`)
      const chip = document.querySelector(`.pc-sheet[id*="${id}"] .pc-own-dice.pc-sapped`)
      if (!card || !a.system.sapped || ticked !== 2 || !chip) return null
      return { faces: m.rolls[0].dice[0].results.map(r => r.result), ticked, lines: card.querySelectorAll('.pc-chat-sapped').length }
    }, { id: mage.id, before: sapBefore }, { timeout: 15000 })
  })
  p.check(Boolean(sapCast) && sapCast.faces.every(f => f === 3) && sapCast.lines === 2,
    "the Magic Mishap on double 3s saps her: the box is ticked, the cast's own 3s are spent, the relic's chip shows it, and the card says so", sapCast)
  await mageSheet.locator('[data-action="tab"][data-tab="gifts"]').click()
  const boxTicked = await until(page, (id) => document.querySelector(`.pc-sheet[id*="${id}"] input[name="system.sapped"]`)?.checked || null, mage.id, { timeout: 10000 })
  p.check(Boolean(boxTicked), 'the Sapped box beside her Gift Dice is ticked', { boxTicked })

  const rollThrees = async () => {
    await freshDice()
    const before = await markMessages(page)
    return withDice(page, 0.55, async () => {
      await mageSheet.locator('[data-action="rollGiftDice"]').first().click()
      const ok = page.locator('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]').first()
      await ok.waitFor({ state: 'visible', timeout: scaled(10000) })
      // The picker starts on one die: two, for the double.
      await page.locator('dialog .pc-pick-die[data-n="2"], .application.pc-dialog .pc-pick-die[data-n="2"]').first().click()
      // Roll waits for a choice (rolls.mjs askGiftDice): Other.
      await page.locator('.application.pc-dialog select[name="ability"]').first().selectOption('other')
      await ok.click()
      return until(page, ({ id, before }) => {
        const m = game.messages.contents.find(x => !before.includes(x.id) && x.speaker.actor === id && x.getFlag('pumpkin-coach', 'roll')?.kind === 'giftDice')
        if (!m) return null
        return { faces: m.rolls[0].dice[0].results.map(r => r.result), ticked: Object.values(game.actors.get(id).system.giftDice).filter(Boolean).length, sapped: game.actors.get(id).system.sapped }
      }, { id: mage.id, before }, { timeout: 10000 })
    })
  }
  const sappedRoll = await rollThrees()
  const spentAll = sappedRoll && await until(page, ({ id, want }) => Object.values(game.actors.get(id).system.giftDice).filter(Boolean).length === want || null, { id: mage.id, want: sappedRoll.faces.length }, { timeout: 8000 })
  p.check(Boolean(spentAll) && sappedRoll.faces.every(f => f === 3), 'sapped, her own Gift Dice spend a 3 too', sappedRoll)
  await mageSheet.locator('input[name="system.sapped"]').click()
  const unticked = await until(page, (id) => game.actors.get(id).system.sapped === false || null, mage.id, { timeout: 8000 })
  const plainRoll = unticked ? await rollThrees() : null
  p.check(Boolean(unticked) && plainRoll?.ticked === 0, 'unticked by hand, a 3 comes back again', plainRoll)
  // Her Gift's own Mishap on double 3s saps her as well (rulebook/gifts.mjs `saps`): this Gift's from her next roll on.
  const giftSapped = plainRoll && await until(page, (id) => game.actors.get(id).system.sapped || null, mage.id, { timeout: 8000 })
  p.check(Boolean(giftSapped), "her Gift's Mishap on double 3s ticks the box, and the roll that brings it keeps its 3s", plainRoll)
  // A Gift whose Mishap counts the roll that brings it (`now`): that roll's 3s are used up at once.
  await page.evaluate((id) => game.actors.get(id).update({ 'system.giftChoice.value': 'powfriend', 'system.sapped': false }), mage.id)
  const nowSap = await rollThrees()
  const nowSpent = nowSap && await until(page, ({ id, want }) => {
    const a = game.actors.get(id)
    return (a.system.sapped && Object.values(a.system.giftDice).filter(Boolean).length === want) || null
  }, { id: mage.id, want: nowSap.faces.length }, { timeout: 8000 })
  p.check(Boolean(nowSpent), "a Gift whose Mishap counts the roll that brings it spends that roll's 3s too", nowSap)

  // Her grimoire's cast keeps the GM's Undo record, and a Magic Mishap with Damage and Wounds on brings its
  // follow-up buttons (magic.mjs, mishap-card.mjs): her side of what an NPC's cast below leaves out. Two
  // dice forced to 5s, whose Mishap asks an Ailment; its buttons are left unclicked, the card goes with her.
  await forceSetting(p, page, 'track-dice', true)
  await forceSetting(p, page, 'damage', true)
  // The dice forced from here on (lib.mjs withDice) on a d6: 0.001 a 6, 0.2 a 5, 0.55 a 3, 0.7 a 2.
  await freshDice()
  await mageSheet.locator('[data-action="tab"][data-tab="purse"]').click()
  const hersAt = await page.evaluate(() => game.messages.contents.map(m => m.id))
  const hers = await withDice(page, [0.2], async () => {
    await mageSheet.locator('.pc-item', { hasText: 'Cookbook' }).locator('[data-action="itemCast"]').click()
    const two = page.locator('.application.pc-dialog .pc-dice-picker .pc-pick-die[data-n="2"]').last()
    await two.waitFor({ state: 'visible', timeout: scaled(10000) })
    await two.click()
    await page.locator('.application.pc-dialog button[data-action="cast"]').last().click()
    return until(page, ({ id, before }) => {
      const m = game.messages.contents.find(x => !before.includes(x.id) && x.speaker?.actor === id && x.getFlag('pumpkin-coach', 'roll')?.kind === 'spell')
      if (!m) return null
      const drawn = [...document.querySelectorAll(`[data-message-id="${m.id}"]`)]
      const out = {
        faces: m.rolls[0].dice[0].results.map(r => r.result),
        undo: Boolean(m.getFlag('pumpkin-coach', 'undo')),
        follow: (m.getFlag('pumpkin-coach', 'follow') ?? []).length,
        undoButton: drawn.some(li => li.querySelector('button.pc-undo')),
        buttons: drawn.reduce((n, li) => n + li.querySelectorAll('button.pc-mishap-follow').length, 0)
      }
      return out.undo && out.undoButton && out.buttons ? out : null
    }, { id: mage.id, before: hersAt }, { timeout: 15000 })
  })
  p.check(Boolean(hers) && hers.faces.every(f => f === 5) && hers.follow >= 1,
    "her grimoire's cast keeps the GM's Undo record, its button drawn, and a Magic Mishap with Damage and Wounds on brings its follow-up buttons", hers)

  // Their magic (the maintainer's ruling, 2026-12-04; docs/design.md, Magic for anyone who is no Princess):
  // a throwaway who is no Princess, with a grimoire of one page, a ladle with two dice of its own, a scroll
  // and a spell they know. Every window is closed first, so their sheet is the one in front.
  await dismissChrome(page)
  const cook = await page.evaluate(async (tag) => {
    const page = { key: 'kettle-song', name: `Kettle Song ${tag}`, range: '[DICE]', save: 'WITS', text: 'The kettle sings [SUM] notes.' }
    const actor = await foundry.documents.Actor.create({
      name: `Scullion ${tag}`,
      type: 'npc',
      items: [
        { name: `Recipe Box ${tag}`, type: 'item', system: { grimoire: true, spells: [page] } },
        { name: `Ladle ${tag}`, type: 'item', system: { magic: { dice: 2, recharge: 'Stir a soup' } } },
        { name: `Sugar Rain ${tag}`, type: 'spell', system: { scroll: true, range: 'Nearby', description: '<p>Sugar falls for [DICE] rounds.</p>' } },
        { name: `Stir ${tag}`, type: 'spell', system: { range: 'Close', description: '<p>The pot stirs itself.</p>' } }
      ]
    })
    await actor.sheet.render({ force: true })
    const of = (name) => actor.items.find(i => i.name === `${name} ${tag}`)?.id ?? null
    return { id: actor.id, book: of('Recipe Box'), ladle: of('Ladle'), scroll: of('Sugar Rain'), known: of('Stir') }
  }, PROBE_TAG)
  const cookSheet = page.locator(`.pc-npc-sheet[id*="${cook.id}"]`)
  await cookSheet.waitFor({ state: 'visible', timeout: scaled(15000) })

  // Their Gift Dice block, as the GM sees it: the GM's number at 0, no dice and the hint that none are
  // given, and the Sapped box. Set to 2 it draws I and II; a number past 4 is held to 4; lowered from 3 to
  // 2, the third die's tick goes with it.
  const gift0 = await until(page, (id) => {
    const el = document.querySelector(`.pc-npc-sheet[id*="${id}"] .pc-npc-gift`)
    const input = el?.querySelector('input[name="system.giftDiceGiven"]')
    if (!input) return null
    return {
      value: input.value,
      dice: el.querySelectorAll('input[name^="system.giftDice."]').length,
      none: el.querySelector('.pc-npc-gift-dice .pc-hint')?.textContent.trim() === game.i18n.localize('PUMPKINCOACH.Npc.NoneGiven'),
      sapped: Boolean(el.querySelector('input[name="system.sapped"]')),
      count: Boolean(el.querySelector('.pc-npc-count'))
    }
  }, cook.id, { timeout: 10000 })
  p.check(gift0?.value === '0' && gift0.dice === 0 && gift0.none && gift0.sapped && !gift0.count, "the GM sees their Gift Dice block: the GM's number at 0, no dice, no count and the hint that none are given, and the Sapped box", gift0)
  const givenBox = cookSheet.locator('input[name="system.giftDiceGiven"]')
  const giveBy = async (n) => {
    await givenBox.fill(String(n))
    await givenBox.press('Tab')
  }
  await giveBy(2)
  const gift2 = await until(page, (id) => {
    const el = document.querySelector(`.pc-npc-sheet[id*="${id}"] .pc-npc-gift`)
    const has = k => Boolean(el?.querySelector(`input[name="system.giftDice.${k}"]`))
    return game.actors.get(id).system.giftDiceGiven === 2 && has('gift1') && has('gift2')
      ? { gift3: has('gift3'), extra: has('extraGift'), hint: Boolean(el.querySelector('.pc-npc-gift-hint')), count: el.querySelector('.pc-npc-list-top .pc-npc-count')?.textContent.trim() ?? null, want: game.i18n.format('PUMPKINCOACH.Sheet.DiceCount', { available: 2 }) }
      : null
  }, cook.id, { timeout: 10000 })
  p.check(gift2 && !gift2.gift3 && !gift2.extra && gift2.hint && gift2.count === gift2.want, 'set to 2 by the GM, their number is kept and draws two dice, I and II, the heading counting 2 available, with the hint of how they are spent', gift2)
  await giveBy(9)
  const held4 = await until(page, (id) => {
    const input = document.querySelector(`.pc-npc-sheet[id*="${id}"] input[name="system.giftDiceGiven"]`)
    return game.actors.get(id).system.giftDiceGiven === 4 && input?.value === '4' ? { boxes: document.querySelectorAll(`.pc-npc-sheet[id*="${id}"] .pc-npc-gift input[name^="system.giftDice."]`).length } : null
  }, cook.id, { timeout: 10000 })
  p.check(held4?.boxes === 4, 'a number past 4 typed is kept as 4, the box reading 4 again', held4)
  // Past 4 typed again while 4 is kept: core's clean holds the 9 to 4 before the sheet's guard reads it,
  // so nothing is written, and the box must still be drawn back to 4, not left reading 9.
  await giveBy(9)
  const back4 = await until(page, (id) => document.querySelector(`.pc-npc-sheet[id*="${id}"] input[name="system.giftDiceGiven"]`)?.value === '4' || null, cook.id, { timeout: 8000 })
  const still4 = await page.evaluate((id) => game.actors.get(id)._source.system.giftDiceGiven, cook.id)
  p.check(Boolean(back4) && still4 === 4, 'typed past 4 again while 4 is kept, nothing is written and the box is drawn back to 4', { back4, still4 })
  await giveBy(3)
  await until(page, (id) => game.actors.get(id).system.giftDiceGiven === 3 && Boolean(document.querySelector(`.pc-npc-sheet[id*="${id}"] input[name="system.giftDice.gift3"]`)) && !document.querySelector(`.pc-npc-sheet[id*="${id}"] input[name="system.giftDice.gift4"]`), cook.id, { timeout: 10000 })
  await cookSheet.locator('input[name="system.giftDice.gift3"]').check()
  const ticked3 = await until(page, (id) => game.actors.get(id).system.giftDice.gift3 === true || null, cook.id, { timeout: 8000 })
  // The heading's count follows the tick: two available, one spent.
  const count3 = await until(page, (id) => {
    const count = document.querySelector(`.pc-npc-sheet[id*="${id}"] .pc-npc-list-top .pc-npc-count`)?.textContent.trim()
    const want = game.i18n.format('PUMPKINCOACH.Sheet.DiceCountSpent', { available: 2, spent: 1 })
    return count === want ? { count } : null
  }, cook.id, { timeout: 8000 }).catch(() => null)
  p.check(Boolean(count3), "with three given and one ticked, the NPC's Gift Dice heading counts 2 available, 1 spent", count3)
  // Each die's tip says what a click does, as on her sheet, and this user's Tooltips on the Princess
  // sheet preference takes them off and puts them back (Foundry review #12: the NPC's ignored it).
  const npcTips = (want) => until(page, ({ id, want }) => {
    const tip = k => document.querySelector(`.pc-npc-sheet[id*="${id}"] input[name="system.giftDice.${k}"]`)?.closest('label')?.dataset.tooltipText ?? null
    const L = k => game.i18n.localize(`PUMPKINCOACH.Tip.${k}`)
    const now = { spent: tip('gift3'), free: tip('gift1') }
    const ok = want ? now.spent === L('dieSpent') && now.free === L('dieAvailable') : now.spent === null && now.free === null
    return ok ? now : null
  }, { id: cook.id, want }, { timeout: 8000 }).catch(() => null)
  const tipsOn = await npcTips(true)
  await forceSetting(p, page, 'sheet-tooltips', false)
  const tipsOff = await npcTips(false)
  await page.evaluate(() => game.settings.set('pumpkin-coach', 'sheet-tooltips', true))
  const tipsBack = await npcTips(true)
  p.check(Boolean(tipsOn && tipsOff && tipsBack), "the NPC's dice tip what a click does, and the tooltip preference turned off takes the tips away, turned on puts them back", { on: Boolean(tipsOn), off: Boolean(tipsOff), back: Boolean(tipsBack) })
  await giveBy(2)
  const lowered = await until(page, (id) => { const a = game.actors.get(id); return a.system.giftDiceGiven === 2 ? { gift3: a._source.system.giftDice.gift3 } : null }, cook.id, { timeout: 10000 })
  p.check(Boolean(ticked3) && lowered?.gift3 === false, 'lowered from 3 to 2, the third die ticked goes unticked with it', { ticked3, lowered })

  /** Their Gift Dice all given back, with `patch` written beside. */
  const cookDice = (patch = {}) => page.evaluate(({ id, patch }) => {
    const a = game.actors.get(id)
    return a.update({ ...Object.fromEntries(Object.keys(a._source.system.giftDice).map(k => [`system.giftDice.${k}`, false])), ...patch })
  }, { id: cook.id, patch })
  /**
   * The spell card spoken by them since `before` (message ids), once drawn: what it keeps and shows, as
   * counts, keys and booleans. `theirWords`: the spent line is theirs (given back by the GM);
   * `restWords`: a Princess's (given back by a Rest).
   */
  const npcCard = ({ id, before, source }) => {
    const spells = game.messages.contents.filter(x => !before.includes(x.id) && x.speaker?.actor === id && x.getFlag('pumpkin-coach', 'card')?.name === 'spell')
    const m = spells.find(x => !source || x.getFlag('pumpkin-coach', 'card').data?.source === source)
    const drawn = m ? [...document.querySelectorAll(`[data-message-id="${m.id}"]`)].filter(li => li.querySelector('.pc-chat-spell')) : []
    if (!drawn.length) return null
    const data = m.getFlag('pumpkin-coach', 'card').data ?? {}
    const text = drawn.map(li => li.querySelector('.pc-chat-spell').textContent).join(' ')
    const words = key => text.includes(game.i18n.format(key, { spent: data.spent, kept: data.kept }))
    return {
      cards: spells.length,
      faces: (m.rolls?.[0]?.dice?.[0]?.results ?? []).map(r => r.result),
      source: data.source ?? null,
      npc: data.npc === true,
      spent: data.spent ?? null,
      kept: data.kept ?? null,
      doubles: drawn.some(li => li.querySelector('.pc-doubles')),
      sappedNow: text.includes(game.i18n.localize('PUMPKINCOACH.Magic.NpcSappedNow')),
      theirWords: words(data.sapped ? 'PUMPKINCOACH.Magic.NpcSpentSapped' : 'PUMPKINCOACH.Magic.NpcSpent'),
      restWords: words('PUMPKINCOACH.Sheet.Roll.GiftSpent') || words('PUMPKINCOACH.Sheet.Roll.GiftSpentSapped'),
      atWillWords: words('PUMPKINCOACH.Magic.AtWillCast'),
      // Whispered to the Game Masters alone (the user's ask, 2026-12-06): every GM, no one else, not blind.
      gmOnly: m.whisper.length > 0 && m.whisper.every(u => game.users.get(u)?.isGM) && game.users.filter(u => u.isGM).every(u => m.whisper.includes(u.id)) && !m.blind,
      undo: Boolean(m.getFlag('pumpkin-coach', 'undo')),
      follow: (m.getFlag('pumpkin-coach', 'follow') ?? []).length,
      undoButton: drawn.some(li => li.querySelector('button.pc-undo')),
      followDrawn: drawn.reduce((n, li) => n + li.querySelectorAll('.pc-mishap-follow').length, 0)
    }
  }
  /**
   * A cast from one of their rows: `n` dice picked in its dialog (a scroll and a goodie ask nothing),
   * core's random source forced until its card is drawn when `uniform` is given. Its card read again a
   * moment later, so an Undo or a follow-up drawn late is seen; null when none came.
   */
  const npcCast = async (itemId, { n = 1, uniform = null, dialog = true, source = null } = {}) => {
    const before = await page.evaluate(() => game.messages.contents.map(m => m.id))
    const drawn = await withDice(page, uniform, async () => {
      await page.evaluate((id) => game.actors.get(id).sheet.bringToFront(), cook.id)
      await cookSheet.locator(`[data-item-id="${itemId}"] button[data-action="itemCast"]`).click()
      if (dialog) {
        if (n > 1) {
          const die = page.locator(`.application.pc-dialog .pc-dice-picker .pc-pick-die[data-n="${n}"]`).last()
          await die.waitFor({ state: 'visible', timeout: scaled(10000) })
          await die.click()
        }
        await page.locator('.application.pc-dialog button[data-action="cast"]').last().click()
      }
      return until(page, npcCard, { id: cook.id, before, source }, { timeout: 15000 })
    })
    if (!drawn) return null
    await page.waitForTimeout(scaled(1000))
    return page.evaluate(npcCard, { id: cook.id, before, source })
  }

  // A spell they know, two dice forced to a 6 and a 2: one card spoken by them, keeping no Undo record (no
  // button even for the GM) and no follow-ups; the 6 ticks one of their Gift Dice, the 2 is kept, and the
  // card says the GM gives them back, never a Rest.
  await cookDice({ 'system.sapped': false })
  const known = await npcCast(cook.known, { n: 2, uniform: [0.001, 0.7], source: 'known' })
  const knownTicks = known && await until(page, ({ id, want }) => Object.values(game.actors.get(id).system.giftDice).filter(Boolean).length === want || null, { id: cook.id, want: known.faces.filter(f => f >= 4).length }, { timeout: 8000 })
  p.check(Boolean(known) && known.cards === 1 && known.npc && !known.undo && !known.undoButton && known.follow === 0 && known.followDrawn === 0,
    'a spell they know casts one card spoken by them, keeping no Undo record (no button even for the GM) and no follow-ups', known)
  p.check(Boolean(known) && known.faces.join() === '6,2' && known.spent === 1 && known.kept === 1 && Boolean(knownTicks) && known.theirWords && !known.restWords,
    'with spent dice kept track of, the 6 ticks one of their Gift Dice and the 2 is kept, and the card says the GM gives them back, never a Rest', { known, knownTicks })
  p.check(Boolean(known) && known.gmOnly, 'a spell card of anyone who is no Princess is whispered to the Game Masters', known)

  /**
   * The GM casts the spell they know where it should be refused: whether the warning of `key`, in their
   * words, came within about 2.5 s (lib.mjs watchWithin), whether the dice dialog came anyway (then
   * cancelled), and how many spell cards they spoke.
   */
  const refusedCast = async (key) => {
    await page.evaluate(() => ui.notifications.clear())
    const fresh = await messagesSince(page)
    const name = await page.evaluate((id) => game.actors.get(id).name, cook.id)
    await page.evaluate((id) => game.actors.get(id).sheet.bringToFront(), cook.id)
    await cookSheet.locator(`[data-item-id="${cook.known}"] button[data-action="itemCast"]`).click()
    const { warned, asked } = await watchWithin(page, { notice: { key, data: { name } }, dialog: '.application.pc-dialog .pc-dice-picker' }, 2500)
    const cards = await page.evaluate(({ id, ids }) => ids.map(m => game.messages.get(m)).filter(x => x?.speaker?.actor === id && x.getFlag('pumpkin-coach', 'card')?.name === 'spell').length, { id: cook.id, ids: await fresh() })
    if (asked) await page.locator('.application.pc-dialog button[data-action="cancel"]').last().click().catch(() => {})
    return { warned, asked, cards }
  }

  // None left: a warning in their words, and no dialog and no card.
  await page.evaluate((id) => game.actors.get(id).update({ 'system.giftDice.gift1': true, 'system.giftDice.gift2': true }), cook.id)
  const empty = await refusedCast('PUMPKINCOACH.Npc.NoGiftDice')
  p.check(empty.warned && !empty.asked && empty.cards === 0, 'with none of their Gift Dice left, a spell they know warns in their words and posts nothing', empty)

  // None given at all (the GM's number at 0): the warning says the GM sets the number, not that their
  // dice are spent; then the two dice come back for the casts below.
  await page.evaluate((id) => game.actors.get(id).update({ 'system.giftDiceGiven': 0 }), cook.id)
  await until(page, (id) => !document.querySelector(`.pc-npc-sheet[id*="${id}"] input[name="system.giftDice.gift1"]`) || null, cook.id, { timeout: 8000 })
  const none = await refusedCast('PUMPKINCOACH.Npc.NoGiftDiceGiven')
  p.check(none.warned && !none.asked && none.cards === 0, 'with no Gift Dice given, a spell they know warns that the GM sets the number and posts nothing', none)

  // A spell cast at will (the user's ask, 2026-12-06), with no Gift Dice given and the old ticks still
  // stored: its row says so, it asks nothing and is never refused, rolls two dice (forced to a 6 and a
  // 5) and uses up neither, ticking nothing, and its card says no die is used up.
  const hum = await page.evaluate(async ({ id, tag }) => {
    const [item] = await game.actors.get(id).createEmbeddedDocuments('Item', [{ name: `Kettle Hum ${tag}`, type: 'spell', system: { atWill: true, range: 'Close', description: '<p>The kettle hums.</p>' } }])
    return item.id
  }, { id: cook.id, tag: PROBE_TAG })
  const humRow = await until(page, ({ id, item }) => {
    const row = document.querySelector(`.pc-npc-sheet[id*="${id}"] [data-item-id="${item}"]`)
    return row?.querySelector('button[data-action="itemCast"]') ? { prefix: row.querySelector('.pc-item-prefix')?.textContent ?? '', want: game.i18n.localize('PUMPKINCOACH.Magic.AtWillPrefix') } : null
  }, { id: cook.id, item: hum }, { timeout: 8000 })
  const ticksBefore = await page.evaluate((id) => JSON.stringify(game.actors.get(id)._source.system.giftDice), cook.id)
  const atWill = await npcCast(hum, { dialog: false, uniform: [0.001, 0.2], source: 'atWill' })
  const atWillAfter = await page.evaluate((id) => ({ ticks: JSON.stringify(game.actors.get(id)._source.system.giftDice), asked: Boolean(document.querySelector('.application.pc-dialog .pc-dice-picker')) }), cook.id)
  p.check(Boolean(humRow) && humRow.prefix === humRow.want, 'a spell cast at will says so before its name on their row', humRow)
  p.check(Boolean(atWill) && atWill.cards === 1 && atWill.faces.join() === '6,5' && atWill.atWillWords && atWill.spent === null && atWill.gmOnly && !atWillAfter.asked && atWillAfter.ticks === ticksBefore,
    'a spell cast at will, with no Gift Dice given, asks nothing, rolls two dice and uses up neither, even a 6 and a 5, and its card, whispered to the Game Masters, says so', { atWill, atWillAfter, ticksBefore })
  await page.evaluate((id) => game.actors.get(id).update({ 'system.giftDiceGiven': 2 }), cook.id)
  await until(page, (id) => Boolean(document.querySelector(`.pc-npc-sheet[id*="${id}"] input[name="system.giftDice.gift2"]`)) || null, cook.id, { timeout: 8000 })

  // The ladle's own two dice, forced to a 6 and a 2: its chip reads 2 of 2, then 1 of 2, the 6 ticking one
  // of its own and none of their Gift Dice; its Recharge, then shown, gives the die back and goes.
  await cookDice()
  const chipWords = await page.evaluate(() => [2, 1].map(left => game.i18n.format('PUMPKINCOACH.Magic.OwnDiceChip', { left, max: 2 })))
  const chipBefore = await until(page, ({ id, item, want }) => {
    const text = document.querySelector(`.pc-npc-sheet[id*="${id}"] [data-item-id="${item}"] .pc-own-dice`)?.textContent.trim()
    return text === want || null
  }, { id: cook.id, item: cook.ladle, want: chipWords[0] }, { timeout: 8000 })
  const giftWas = await page.evaluate((id) => JSON.stringify(game.actors.get(id)._source.system.giftDice), cook.id)
  const ladleCast = await npcCast(cook.ladle, { n: 2, uniform: [0.001, 0.7], source: 'own' })
  const relicSpent = ladleCast && await until(page, ({ id, item, gift, want }) => {
    const a = game.actors.get(id)
    const ticked = ['relic1', 'relic2'].filter(k => a.items.get(item)?.system.relicDice?.[k]).length
    const row = document.querySelector(`.pc-npc-sheet[id*="${id}"] [data-item-id="${item}"]`)
    const recharge = Boolean(row?.querySelector('button[data-action="itemRecharge"]'))
    return ticked === 1 && recharge && row.querySelector('.pc-own-dice')?.textContent.trim() === want ? { ticked, giftKept: JSON.stringify(a._source.system.giftDice) === gift } : null
  }, { id: cook.id, item: cook.ladle, gift: giftWas, want: chipWords[1] }, { timeout: 10000 })
  p.check(Boolean(chipBefore) && ladleCast?.faces.join() === '6,2' && !ladleCast.undo && Boolean(relicSpent?.giftKept),
    "their ladle's own dice cast as hers do: its chip 2 of 2, the 6 ticks one of its own and none of their Gift Dice, the chip then 1 of 2, and no Undo record", { chipBefore, ladleCast, relicSpent })
  await cookSheet.locator(`[data-item-id="${cook.ladle}"] button[data-action="itemRecharge"]`).click()
  const recharged = await until(page, ({ id, item }) => {
    const dice = game.actors.get(id).items.get(item)?.system.relicDice ?? {}
    const row = document.querySelector(`.pc-npc-sheet[id*="${id}"] [data-item-id="${item}"]`)
    return !dice.relic1 && !dice.relic2 && row && !row.querySelector('button[data-action="itemRecharge"]') ? true : null
  }, { id: cook.id, item: cook.ladle }, { timeout: 8000 })
  p.check(Boolean(recharged), "its Recharge gives the ladle's own dice back, and goes", { recharged })

  // The scroll: cast with no dialog and used up, its row faded with the Spent chip and Throw away, no cast left.
  const scrollCast = await npcCast(cook.scroll, { dialog: false, source: 'scroll' })
  const spentRow = scrollCast && await until(page, ({ id, item }) => {
    const row = document.querySelector(`.pc-npc-sheet[id*="${id}"] .pc-npc-item[data-item-id="${item}"]`)
    const uses = game.actors.get(id).items.get(item)?.system.uses?.value
    return uses === 0 && row?.classList.contains('pc-spent') ? { tag: Boolean(row.querySelector('.pc-spent-tag')), throwAway: Boolean(row.querySelector('button.pc-throw-away')), cast: Boolean(row.querySelector('button[data-action="itemCast"]')) } : null
  }, { id: cook.id, item: cook.scroll }, { timeout: 10000 })
  p.check(Boolean(scrollCast) && !scrollCast.undo && spentRow?.tag && spentRow.throwAway && !spentRow.cast,
    'their scroll casts with no dialog and is spent: its row faded, with the Spent chip and Throw away, and no cast left', { scrollCast, spentRow })

  // Into the grimoire: the spell they know written into their grimoire as a page, the loose spell used up.
  await page.evaluate((id) => game.actors.get(id).sheet.bringToFront(), cook.id)
  await cookSheet.locator(`[data-item-id="${cook.known}"] button[data-action="itemInto"]`).click()
  const into = await until(page, ({ id, book, known, tag }) => {
    const a = game.actors.get(id)
    const pages = a.items.get(book)?.system.spells ?? []
    return !a.items.has(known) && pages.some(pg => pg.name === `Stir ${tag}`) ? { pages: pages.length } : null
  }, { id: cook.id, book: cook.book, known: cook.known, tag: PROBE_TAG }, { timeout: 10000 })
  p.check(into?.pages === 2, 'Into the grimoire writes the spell they know into their grimoire as a page and uses the loose spell up', into)

  // World spells dropped onto their grimoire (npc-sheet.mjs _onDropItem, magic.mjs writeIn): onto its row,
  // then onto one of its page folds, each written in as a page and never embedded as a loose spell, the
  // world's spell copied and kept. A page's fold opened stays open over a render (core's details[data-sync]).
  const written = await page.evaluate(async ({ id, book, tag }) => {
    const a = game.actors.get(id)
    const wait = globalThis.__pcSleep
    const root = () => document.querySelector(`.pc-npc-sheet[id*="${id}"]`)
    const until = fn => globalThis.__pcUntil(fn, 8000).then(Boolean)
    // A drop whose target is inside the row or the fold: the sheet finds the thing it lands on from it.
    const dropOn = (el, spell) => {
      const event = new DragEvent('drop')
      Object.defineProperty(event, 'target', { value: el })
      return a.sheet._onDropItem(event, spell)
    }
    const pages = () => (a.items.get(book)?.system.spells ?? []).map(pg => pg.name)
    const folds = () => root()?.querySelectorAll(`details.pc-page[data-page-of="${book}"]`).length ?? 0
    const made = [
      await foundry.documents.Item.create({ name: `Whisk Charm ${tag}`, type: 'spell', system: { range: 'Close', description: '<p>The whisk hums.</p>' } }),
      await foundry.documents.Item.create({ name: `Pan Chant ${tag}`, type: 'spell', system: { range: 'Close', description: '<p>The pan rings.</p>' } })
    ]
    try {
      await until(() => folds() === pages().length)
      const row = root()?.querySelector(`.pc-npc-item[data-item-id="${book}"] .pc-npc-name`)
      if (row) await dropOn(row, made[0])
      const onRow = Boolean(row) && await until(() => pages().includes(made[0].name) && folds() === pages().length)
      const fold = root()?.querySelector(`details.pc-page[data-page-of="${book}"] summary`)
      if (fold) await dropOn(fold, made[1])
      const onPage = Boolean(fold) && await until(() => pages().includes(made[1].name) && folds() === pages().length)
      const loose = a.items.filter(i => i.type === 'spell' && made.some(s => s.name === i.name)).length
      const kept = made.every(s => game.items.has(s.id))
      // A fold opened, then the sheet drawn again: it stays open.
      const open = root()?.querySelector(`details.pc-page[data-page-of="${book}"]`)
      const key = open?.dataset.sync ?? ''
      if (open) open.open = true
      await a.sheet.render()
      await wait(300)
      const stays = Boolean(open) && await until(() => root()?.querySelector(`details.pc-page[data-sync="${key}"]`)?.open === true)
      return { onRow, onPage, loose, kept, stays, pages: pages().length, folds: folds() }
    } finally {
      for (const s of made) await s.delete().catch(() => {})
    }
  }, { id: cook.id, book: cook.book, tag: PROBE_TAG })
  p.check(written.onRow && written.onPage && written.loose === 0 && written.kept && written.pages === 4,
    "a world spell dropped onto their grimoire's row, or onto one of its pages, is written in as a page, never a loose spell, and the world's is kept", written)
  p.check(written.stays, "a page's fold opened under their grimoire stays open when the sheet is drawn again", { stays: written.stays })

  // A Magic Mishap on their grimoire's cast, two dice forced to 5s (whose Mishap would ask a Princess for
  // an Ailment): the card shows the doubles, keeps no follow-ups and draws no button; both 5s are spent.
  await cookDice({ 'system.sapped': false })
  const fives = await npcCast(cook.book, { n: 2, uniform: [0.2], source: 'grimoire' })
  const fivesSpent = fives && await until(page, (id) => Object.values(game.actors.get(id).system.giftDice).filter(Boolean).length === 2 || null, cook.id, { timeout: 8000 })
  p.check(Boolean(fives) && fives.faces.join() === '5,5' && fives.doubles && fives.follow === 0 && fives.followDrawn === 0 && !fives.undo && Boolean(fivesSpent),
    "a Magic Mishap on their grimoire's cast shows the doubles but keeps no follow-ups and draws no button, and both 5s are spent", { fives, fivesSpent })
  // A card spoken by them that carries follow-ups all the same (a forged flag): none is drawn, and its
  // follow-up run by hand changes nothing.
  const forgedFollow = await page.evaluate(async ({ id, mc }) => {
    const a = game.actors.get(id)
    const Message = foundry.utils.getDocumentClass('ChatMessage')
    const was = a._source.system.ailments.weary
    const m = await Message.create({ speaker: Message.getSpeaker({ actor: a }), content: '<div class="pc-chat pc-chat-probe"></div>', flags: { 'pumpkin-coach': { follow: [{ face: 4, name: '', kind: 'ailment', ailment: 'weary' }] } } })
    try {
      await globalThis.__pcUntil(() => document.querySelector(`[data-message-id="${m.id}"] .pc-chat-probe`), 8000)
      await globalThis.__pcSleep(300)
      const drawn = Boolean(document.querySelector(`[data-message-id="${m.id}"] .pc-chat-probe`))
      const follow = document.querySelectorAll(`[data-message-id="${m.id}"] .pc-mishap-follow`).length
      const ran = await (await import(mc)).runFollowUp(m, 0)
      return { drawn, follow, ran: ran === null || ran === undefined ? null : 'ran', weary: a._source.system.ailments.weary === was, done: Boolean(m.getFlag('pumpkin-coach', 'followDone0')) }
    } finally {
      await m.delete()
    }
  }, { id: cook.id, mc: systemScript('sheet/mishap-card.mjs') })
  p.check(forgedFollow.drawn && forgedFollow.follow === 0 && forgedFollow.ran === null && forgedFollow.weary && !forgedFollow.done,
    'a card of theirs carrying follow-ups all the same draws none, and running one changes nothing', forgedFollow)

  // Double 3s on their cast (core page 54): the Mishap saps them, the box ticked and the cast's own 3s
  // spent too, the card saying so in their words, and their ladle's chip sapped with them.
  await cookDice({ 'system.sapped': false })
  const threes = await npcCast(cook.book, { n: 2, uniform: [0.55], source: 'grimoire' })
  const sappedNpc = threes && await until(page, ({ id, item }) => {
    const a = game.actors.get(id)
    const el = document.querySelector(`.pc-npc-sheet[id*="${id}"]`)
    const chip = el?.querySelector(`[data-item-id="${item}"] .pc-own-dice.pc-sapped`)
    const box = el?.querySelector('.pc-npc-gift input[name="system.sapped"]')?.checked
    const ticked = Object.values(a.system.giftDice).filter(Boolean).length
    return a.system.sapped && ticked === 2 && chip && box ? { ticked } : null
  }, { id: cook.id, item: cook.ladle }, { timeout: 10000 })
  p.check(Boolean(threes) && threes.faces.join() === '3,3' && threes.sappedNow && threes.theirWords && Boolean(sappedNpc),
    "double 3s on their cast sap them: the box ticked, both 3s spent, the card says so in their words, and their ladle's chip is sapped", { threes, sappedNpc })

  // An apron that gives a Gift Die, carried while they wear no body armor, gives them the extra die, drawn
  // with a lock and no toggle for the GM (the GM's "+" is for a die nothing gives them); a lid named a
  // shield takes nothing away, a pan of Armor 1 does, and the GM's "+" is back.
  await cookDice({ 'system.sapped': false, 'system.giftDiceGiven': 1, 'system.extraDice.gift': false })
  const apron = await page.evaluate(async ({ id, tag, diceTrack }) => {
    const a = game.actors.get(id)
    const { giftKeys } = await import(diceTrack)
    const root = () => document.querySelector(`.pc-npc-sheet[id*="${id}"]`)
    const until = fn => globalThis.__pcUntil(fn, 8000).then(Boolean)
    const extraBox = () => root()?.querySelector('.pc-npc-gift input[name="system.giftDice.extraGift"]')
    const toggle = () => root()?.querySelector('.pc-npc-gift [data-action="extraToggle"]')
    const plus = () => root()?.querySelector('.pc-npc-gift button.pc-extra-add[data-action="extraToggle"]')
    const rowOf = item => root()?.querySelector(`[data-item-id="${item.id}"]`)
    const made = []
    const make = async (name, system) => {
      const [item] = await a.createEmbeddedDocuments('Item', [{ name, type: 'item', system }])
      made.push(item)
      return item
    }
    try {
      const apron = await make(`Apron ${tag}`, { giftDie: true })
      const given = await until(() => rowOf(apron) && extraBox()?.closest('label')?.querySelector('.fa-lock') && !toggle()) && giftKeys(a).join() === 'gift1,extraGift' && a.system.extraDice?.fromItem === true
      const lid = await make(`Lid shield ${tag}`, { armor: 1 })
      const shield = await until(() => rowOf(lid) && extraBox()) && giftKeys(a).join() === 'gift1,extraGift'
      const pan = await make(`Pan armor ${tag}`, { armor: 1 })
      const armored = await until(() => rowOf(pan) && !extraBox() && plus()) && giftKeys(a).join() === 'gift1' && a.system.extraDice?.fromItem === false
      // A thing's own Armor never takes its own Gift Die away (the maintainer's ruling, 2026-12-15): a crown of
      // Armor 1 that gives one gives the extra die with the apron and the pan gone; a pan again takes it away.
      await a.deleteEmbeddedDocuments('Item', [apron.id, pan.id])
      const crown = await make(`Crown ${tag}`, { giftDie: true, armor: 1 })
      const ownArmor = await until(() => rowOf(crown) && !rowOf(pan) && extraBox()?.closest('label')?.querySelector('.fa-lock')) && giftKeys(a).join() === 'gift1,extraGift' && a.system.extraDice?.fromItem === true
      const pot = await make(`Pot armor ${tag}`, { armor: 1 })
      const otherArmor = await until(() => rowOf(pot) && !extraBox() && plus()) && a.system.extraDice?.fromItem === false
      return { given, shield, armored, ownArmor, otherArmor }
    } finally {
      const left = made.map(i => i.id).filter(x => a.items.has(x))
      if (left.length) await a.deleteEmbeddedDocuments('Item', left)
    }
  }, { id: cook.id, tag: PROBE_TAG, diceTrack: systemScript('sheet/dice-track.mjs') })
  p.check(apron.given && apron.shield && apron.armored, "an apron that gives a Gift Die gives them the extra die, with a lock and no toggle for the GM, while they wear no body armor: a shield keeps it, armor takes it away and the GM's plus returns", apron)
  p.check(apron.ownArmor && apron.otherArmor, 'a crown of Armor 1 that gives a Gift Die gives it, its own Armor not taking it away; other armor still does', apron)

  // The GM's grant of the extra die (the maintainer's ruling, 2026-12-04: a GM-only "+" on their row, for
  // a fifth die by the GM's word; docs/design.md, Magic for anyone who is no Princess). The "+" after their
  // last die gives the extra box, unspent, with no lock and one more die to cast with; ticked, it is
  // spent like any other; the "−" on its corner takes it away and its tick with it, and the "+" is back.
  await cookDice({ 'system.sapped': false, 'system.giftDiceGiven': 1, 'system.extraDice.gift': false })
  /**
   * Their Gift Dice block as the GM sees it, once it reads as `want` ('give': the "+" alone; 'on': the
   * grant with its box and "−"; 'off': the grant gone, the "+" back), with the keys a cast would use
   * (dice-track.mjs giftKeys); null until then.
   */
  const extraState = (want, timeout) => until(page, async ({ id, diceTrack, want }) => {
    const a = game.actors.get(id)
    const el = document.querySelector(`.pc-npc-sheet[id*="${id}"] .pc-npc-gift`)
    if (!el) return null
    const box = el.querySelector('input[name="system.giftDice.extraGift"]')
    const s = {
      granted: a._source.system.extraDice?.gift === true,
      tick: a._source.system.giftDice.extraGift === true,
      keys: (await import(diceTrack)).giftKeys(a).join(),
      box: Boolean(box),
      checked: Boolean(box?.checked),
      lock: Boolean(box?.closest('label')?.querySelector('.fa-lock')),
      plus: Boolean(el.querySelector('button.pc-extra-add[data-action="extraToggle"]')),
      minus: Boolean(el.querySelector('.pc-extra-die button.pc-extra-on[data-action="extraToggle"]'))
    }
    const plusAlone = s.plus && !s.box && !s.minus
    const reads = { give: plusAlone, on: s.granted && s.box && s.minus && !s.plus, off: !s.granted && plusAlone }[want]
    return reads ? s : null
  }, { id: cook.id, diceTrack: systemScript('sheet/dice-track.mjs'), want }, { timeout })
  const plusFirst = await extraState('give', 8000)
  if (plusFirst) await cookSheet.locator('.pc-npc-gift button.pc-extra-add[data-action="extraToggle"]').click()
  const extraOn = plusFirst && await extraState('on', 10000)
  p.check(plusFirst?.keys === 'gift1' && Boolean(extraOn) && extraOn.keys === 'gift1,extraGift' && !extraOn.checked && !extraOn.tick && !extraOn.lock,
    "the GM's plus after their last die gives them the extra die: its box drawn unspent with the minus on it and no lock, one more die to cast with, the plus gone", { plusFirst, extraOn })
  if (extraOn) await cookSheet.locator('input[name="system.giftDice.extraGift"]').check()
  const extraSpent = extraOn && await until(page, (id) => game.actors.get(id)._source.system.giftDice.extraGift === true || null, cook.id, { timeout: 8000 })
  if (extraSpent) await cookSheet.locator('.pc-npc-gift .pc-extra-die button.pc-extra-on[data-action="extraToggle"]').click()
  const extraOff = extraSpent && await extraState('off', 10000)
  p.check(Boolean(extraSpent) && Boolean(extraOff) && !extraOff.tick && extraOff.keys === 'gift1',
    "the extra die ticked is spent like any other; the GM's minus takes it away and unticks it, and the plus returns", { extraSpent, extraOff })

  // A goodie they carry (goodies.mjs bakeGoodie): its cast eats it, the spell's card posted with no Undo record.
  const goodieId = await page.evaluate(async ({ id, goodies }) => (await (await import(goodies)).bakeGoodie(game.actors.get(id), { spell: { name: 'Ladle Light', range: '', save: '', text: '' }, sum: 4, dice: 1 }))?.id ?? null, { id: cook.id, goodies: systemScript('sheet/goodies.mjs') })
  const goodieRow = goodieId && await until(page, ({ id, item }) => Boolean(document.querySelector(`.pc-npc-sheet[id*="${id}"] [data-item-id="${item}"] button[data-action="itemCast"]`)) || null, { id: cook.id, item: goodieId }, { timeout: 8000 })
  const eaten = goodieRow ? await npcCast(goodieId, { dialog: false, source: 'goodie' }) : null
  const goodieGone = eaten && await until(page, ({ id, item }) => !game.actors.get(id).items.has(item) || null, { id: cook.id, item: goodieId }, { timeout: 8000 })
  p.check(Boolean(eaten) && !eaten.undo && !eaten.undoButton && Boolean(goodieGone), 'a goodie they carry is eaten: the spell card posted with no Undo record, the goodie gone', { goodieRow, eaten, goodieGone })

  // A player who owns them: no number to set, and no block while they have no dice and are not Sapped;
  // two boxes once the GM gives two. A number slipped into their form beside a tick is dropped, the tick kept.
  const cookOwner = await probeUser(p, page, 'npc-owner')
  await cookDice({ [`ownership.${cookOwner.id}`]: 3, 'system.giftDiceGiven': 0, 'system.sapped': false, 'system.extraDice.gift': false })
  const player = await p.pageAs(cookOwner.name)
  await player.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), cook.id)
  await player.locator(`.pc-npc-sheet[id*="${cook.id}"]`).waitFor({ state: 'visible', timeout: scaled(15000) })
  const unshown = await player.evaluate((id) => {
    const el = document.querySelector(`.pc-npc-sheet[id*="${id}"]`)
    return { block: Boolean(el?.querySelector('.pc-npc-gift')), number: Boolean(el?.querySelector('input[name="system.giftDiceGiven"]')), editable: Boolean(game.actors.get(id).sheet.isEditable) }
  }, cook.id)
  await page.evaluate((id) => game.actors.get(id).update({ 'system.giftDiceGiven': 2 }), cook.id)
  const shownTwo = await until(player, (id) => {
    const el = document.querySelector(`.pc-npc-sheet[id*="${id}"]`)
    const boxes = el?.querySelectorAll('.pc-npc-gift input[name^="system.giftDice."]').length ?? 0
    return boxes === 2 ? { boxes, number: Boolean(el.querySelector('input[name="system.giftDiceGiven"]')), toggle: Boolean(el.querySelector('[data-action="extraToggle"]')) } : null
  }, cook.id, { timeout: 10000 })
  p.check(unshown.editable && !unshown.block && !unshown.number && Boolean(shownTwo) && !shownTwo.number && !shownTwo.toggle,
    "a player who owns them sees no Gift Dice block while they have none, then two boxes once the GM gives two, and never the GM's number or the GM's plus", { unshown, shownTwo })
  await player.evaluate((id) => {
    const el = document.querySelector(`.pc-npc-sheet[id*="${id}"]`)
    const tick = el?.querySelector('input[name="system.giftDice.gift1"]')
    const input = document.createElement('input')
    input.type = 'number'
    input.name = 'system.giftDiceGiven'
    input.value = '4'
    el?.querySelector('.window-content')?.append(input)
    if (tick) tick.checked = true
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, cook.id)
  const slipped = await until(page, (id) => {
    const s = game.actors.get(id)._source.system
    return s.giftDice.gift1 === true ? { given: s.giftDiceGiven } : null
  }, cook.id, { timeout: 10000 })
  p.check(slipped?.given === 2, "a number a player slips into the form is dropped, the GM's kept, while the tick beside it is written", slipped)

  // The GM's grant of the extra die, seen by that player: a box of theirs to tick, with no toggle. The grant
  // is a Game Master's alone (the maintainer's ruling, 2026-12-04): a toggle forged into their sheet and
  // pressed does nothing, and a grant slipped into their form is dropped while the tick beside it is written.
  await page.evaluate((id) => game.actors.get(id).update({ 'system.extraDice.gift': true }), cook.id)
  const playerExtra = await until(player, (id) => {
    const el = document.querySelector(`.pc-npc-sheet[id*="${id}"]`)
    const box = el?.querySelector('.pc-npc-gift input[name="system.giftDice.extraGift"]')
    if (!box) return null
    return {
      boxes: el.querySelectorAll('.pc-npc-gift input[name^="system.giftDice."]').length,
      toggle: Boolean(el.querySelector('[data-action="extraToggle"]')),
      lock: Boolean(box.closest('label')?.querySelector('.fa-lock'))
    }
  }, cook.id, { timeout: 10000 })
  await player.evaluate((id) => {
    const el = document.querySelector(`.pc-npc-sheet[id*="${id}"]`)
    const content = el?.querySelector('.window-content')
    const forged = document.createElement('button')
    forged.type = 'button'
    forged.dataset.action = 'extraToggle'
    content?.append(forged)
    forged.click()
    const tick = el?.querySelector('input[name="system.giftDice.gift2"]')
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.name = 'system.extraDice.gift'
    input.checked = false
    content?.append(input)
    if (tick) tick.checked = true
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, cook.id)
  const extraHeld = await until(page, (id) => {
    const s = game.actors.get(id)._source.system
    return s.giftDice.gift2 === true ? { granted: s.extraDice.gift } : null
  }, cook.id, { timeout: 10000 })
  p.check(playerExtra?.boxes === 3 && !playerExtra.toggle && !playerExtra.lock && extraHeld?.granted === true,
    "a player who owns them sees the GM's extra die as a box of theirs with no toggle; a toggle forged and pressed does nothing, and a grant slipped into their form is dropped while the tick beside it is written", { playerExtra, extraHeld })

  // A row's Edit, Post and Delete (npc-sheet.mjs): a throwaway who is no Princess with two things, the
  // player above given Observer on them. Their sheet is read-only for that player: a row's Edit still
  // opens the thing's own sheet, read-only, and there is no Delete or Post (row-edit.hbs draws Delete
  // for an editor only); a Delete forged into the row and pressed asks nothing. The GM's Post speaks
  // the thing's card as them; the GM's Delete asks first, and its Yes takes that thing away, no other.
  const pantry = await page.evaluate(async ({ tag, user }) => {
    const actor = await foundry.documents.Actor.create({
      name: `Pantry Maid ${tag}`,
      type: 'npc',
      ownership: { [user]: foundry.CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
      items: [{ name: `Butter Knife ${tag}`, type: 'item' }, { name: `Pie Tin ${tag}`, type: 'item' }]
    })
    const of = (name) => actor.items.find(i => i.name === `${name} ${tag}`)?.id ?? null
    return { id: actor.id, knife: of('Butter Knife'), tin: of('Pie Tin') }
  }, { tag: PROBE_TAG, user: cookOwner.id })
  const pantryReached = await until(player, (id) => Boolean(game.actors.get(id)) || null, pantry.id, { timeout: 10000 })
  if (pantryReached) await player.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), pantry.id)
  const viewed = await until(player, ({ id, knife }) => {
    const root = document.querySelector(`.pc-npc-sheet[id*="${id}"]`)
    const row = root?.querySelector(`.pc-npc-item[data-item-id="${knife}"]`)
    // Core disables every field of a sheet its viewer cannot edit as the render ends, and the sheet then
    // enables its Edit buttons again: the name box disabled says both have run.
    if (!row || !root.querySelector('input[name="name"]')?.disabled) return null
    const edit = row.querySelector('[data-action="itemEdit"]')
    const del = row.querySelector('[data-action="itemDelete"]')
    return {
      editable: game.actors.get(id).sheet.isEditable,
      edit: Boolean(edit) && !edit.disabled,
      del: del ? (del.disabled ? 'disabled' : 'live') : 'none',
      post: Boolean(row.querySelector('[data-action="itemPost"]'))
    }
  }, { id: pantry.id, knife: pantry.knife }, { timeout: 10000 })
  p.check(viewed && !viewed.editable && viewed.edit, "an Observer of an NPC has a live Edit on a thing's row, the sheet read-only for them", { pantryReached, viewed })
  p.check(viewed && viewed.del !== 'live' && !viewed.post, "an Observer of an NPC has no live Delete and no Post on a thing's row", viewed)
  const forgedDelete = await player.evaluate(async ({ id, knife }) => {
    const row = document.querySelector(`.pc-npc-sheet[id*="${id}"] .pc-npc-item[data-item-id="${knife}"]`)
    if (!row) return null
    const dialogs = () => document.querySelectorAll('.application.dialog').length
    const had = dialogs()
    const forged = document.createElement('button')
    forged.type = 'button'
    forged.dataset.action = 'itemDelete'
    row.append(forged)
    forged.click()
    const asked = Boolean(await globalThis.__pcUntil(() => dialogs() > had, 2000))
    forged.remove()
    return { asked, kept: game.actors.get(id).items.has(knife) }
  }, { id: pantry.id, knife: pantry.knife })
  if (forgedDelete?.asked) await player.locator('.application.dialog button[data-action="no"]').last().click().catch(() => {})
  p.check(forgedDelete && !forgedDelete.asked && forgedDelete.kept, "a Delete forged into an Observer's row of an NPC and pressed asks nothing and deletes nothing", forgedDelete)
  if (pantryReached) await player.evaluate((id) => game.actors.get(id).sheet.bringToFront(), pantry.id)
  const editClicked = await player.locator(`.pc-npc-sheet[id*="${pantry.id}"] [data-item-id="${pantry.knife}"] [data-action="itemEdit"]`)
    .click({ timeout: scaled(10000) }).then(() => true, () => false)
  const knifeSheet = editClicked && await until(player, ({ id, knife }) => {
    const item = game.actors.get(id)?.items.get(knife)
    const name = document.querySelector(`.pc-item-sheet[id*="${knife}"] input[name="name"]`)
    return item?.sheet?.rendered && name && (item.sheet.isEditable || name.disabled) ? { editable: item.sheet.isEditable, disabled: name.disabled } : null
  }, { id: pantry.id, knife: pantry.knife }, { timeout: 10000 })
  p.check(Boolean(knifeSheet) && !knifeSheet.editable && knifeSheet.disabled, "an Observer's Edit on an NPC's row opens the thing's own sheet, read-only", { editClicked, knifeSheet })
  await player.evaluate(async ({ id, knife }) => {
    const a = game.actors.get(id)
    await a?.items.get(knife)?.sheet.close({ animate: false })
    await a?.sheet.close({ animate: false })
  }, { id: pantry.id, knife: pantry.knife })

  await page.evaluate((id) => game.actors.get(id).sheet.render({ force: true }), pantry.id)
  const pantrySheet = page.locator(`.pc-npc-sheet[id*="${pantry.id}"]`)
  await pantrySheet.waitFor({ state: 'visible', timeout: scaled(15000) })
  const postMark = await markMessages(page)
  await pantrySheet.locator(`[data-item-id="${pantry.knife}"] [data-action="itemPost"]`).click()
  const posted = await until(page, ({ id, knife, mark }) => {
    const m = game.messages.contents.find(x => !mark.includes(x.id) && x.getFlag('pumpkin-coach', 'item'))
    return m ? { speaker: m.speaker?.actor === id, item: m.getFlag('pumpkin-coach', 'item') === game.actors.get(id)?.items.get(knife)?.uuid } : null
  }, { id: pantry.id, knife: pantry.knife, mark: postMark }, { timeout: 10000 })
  p.check(posted?.speaker && posted.item, "the GM's Post on an NPC's row posts that thing's card, spoken as them", posted)
  await pantrySheet.locator(`[data-item-id="${pantry.tin}"] [data-action="itemDelete"]`).click()
  const yes = page.locator('.application.dialog button[data-action="yes"]').last()
  const asked = await yes.waitFor({ state: 'visible', timeout: scaled(10000) }).then(() => true, () => false)
  const heldWhileAsked = await page.evaluate(({ id, tin }) => game.actors.get(id).items.has(tin), { id: pantry.id, tin: pantry.tin })
  if (asked) await yes.click()
  const deleted = asked && await until(page, ({ id, knife, tin }) => {
    const a = game.actors.get(id)
    const row = (item) => Boolean(document.querySelector(`.pc-npc-sheet[id*="${id}"] [data-item-id="${item}"]`))
    return a && !a.items.has(tin) && !row(tin) ? { knife: a.items.has(knife), knifeRow: row(knife) } : null
  }, { id: pantry.id, knife: pantry.knife, tin: pantry.tin }, { timeout: 10000 })
  p.check(asked && heldWhileAsked && Boolean(deleted) && deleted.knife && deleted.knifeRow,
    "the GM's Delete on an NPC's row asks first, and its Yes takes that thing away, its row with it, and no other", { asked, heldWhileAsked, deleted })
  await page.evaluate((id) => game.actors.get(id)?.sheet.close({ animate: false }), pantry.id)

  // A thing built from a book: the title bar's book shows its Rulebook page at its own page.
  const pages = await ensureRulebook(page)
  p.cleanup(() => closeRulebook(page))
  const weapon = await page.evaluate(async ({ loose, rd }) => {
    const { sourceOffset } = await import(rd)
    // A weapon when the world has them as items (built since 2026-12-03), else any thing built from a book.
    const built = game.items.filter(i => i.getFlag('pumpkin-coach', 'rulebook')?.source && Number.isFinite(i.getFlag('pumpkin-coach', 'rulebook')?.page))
    const thing = built.find(i => i.getFlag('pumpkin-coach', 'rulebook').table === 'weapons') ?? built[0]
    if (!thing) return null
    const f = thing.getFlag('pumpkin-coach', 'rulebook')
    await thing.sheet.render({ force: true })
    await game.items.get(loose).sheet.render({ force: true })
    return { id: thing.id, want: f.page + sourceOffset(f.source) }
  }, { loose: made.loose, rd: systemScript('rulebook/reader.mjs') })
  const buttons = await until(page, ({ id, loose }) => {
    const has = i => document.querySelector(`.pc-item-sheet[id*="${i}"] .window-header [data-action="showPage"]`)
    const open = i => document.querySelector(`.pc-item-sheet[id*="${i}"]`)
    return open(id) && open(loose) ? { built: Boolean(has(id)), loose: Boolean(has(loose)) } : null
  }, { id: weapon?.id, loose: made.loose }, { timeout: 10000 })
  p.check(pages > 0 && buttons?.built && !buttons.loose, "a built thing's sheet has the book's button, a loose thing's none", { pages, buttons })
  // The loose thing's sheet opens over the built one's: closed first, so the click lands.
  await page.evaluate(async (loose) => game.items.get(loose)?.sheet.close({ animate: false }), made.loose)
  await page.locator(`.pc-item-sheet[id*="${weapon?.id}"] .window-header [data-action="showPage"]`).click()
  const at = await rulebookOpenAt(page, weapon?.want)
  p.check(at === weapon?.want, 'it opens the Rulebook page with the PDF at the page the thing was read from', { want: weapon?.want, at })
  await closeRulebook(page)
  await page.evaluate(({ id, loose }) => { game.items.get(id)?.sheet.close(); game.items.get(loose)?.sheet.close() }, { id: weapon?.id, loose: made.loose })

  // Create Actor's Random Monster: a character rolled from the GM's Monster Maker tables, with the
  // system's dice for its numbers; no actor of that type is ever kept. A name typed is kept.
  await page.evaluate((tag) => foundry.documents.Actor.create({ name: `Beast ${tag}`, type: 'randomMonster' }), PROBE_TAG)
  const monster = await until(page, (tag) => {
    const a = game.actors.find(x => x.name === `Beast ${tag}` && x.getFlag('pumpkin-coach', 'randomMonster'))
    if (!a) return null
    const weapon = a.items.find(i => i.system.roll?.diceSize)
    return {
      type: a.type,
      hp: a.system.hp.max,
      save: a.system.save.value,
      armor: a.system.armor.value,
      die: weapon?.system.roll.diceSize ?? null,
      paragraphs: (a.system.notes.match(/<p>/g) ?? []).length,
      icon: a.img.includes('/art/game-icons/'),
      unlinked: a.prototypeToken.actorLink === false,
      kept: game.actors.filter(x => x.type === 'randomMonster').length,
      sheet: Boolean(a.sheet.rendered)
    }
  }, PROBE_TAG, { timeout: 15000 })
  await page.evaluate((tag) => game.actors.find(x => x.name === `Beast ${tag}`)?.sheet.close(), PROBE_TAG)
  p.check(monster?.type === 'npc' && monster.kept === 0 && monster.sheet, 'Random Monster in Create Actor makes a character, opens its sheet, and keeps no actor of that type', monster)
  p.check(monster && monster.hp >= 2 && monster.hp <= 12 && monster.save >= 5 && monster.save <= 15 && monster.armor >= 0 && monster.armor <= 3,
    "its Heart Points, SAVE and Armor are the system's dice: 2d6, 2d6+3, d4-1", monster)
  p.check(['d4', 'd6', 'd8', 'd10', 'd12'].includes(monster?.die) && monster.paragraphs >= 4 && monster.icon && monster.unlinked,
    'it carries a weapon with a damage die, notes of its attack, lair, wants and lore, an icon, and an unlinked token', monster)

  // The same through core's Create Actor dialog, as the sidebar opens it: core renders the sheet of what
  // the creation returns, so a creation that returned nothing left the dialog stuck (review #5).
  await page.evaluate(() => { globalThis.__pcCreated = CONFIG.Actor.documentClass.createDialog({ folder: null }, {}, {}).then(a => a ? { id: a.id, type: a.type } : null, e => ({ error: String(e?.message ?? e) })) })
  const typeSelect = page.locator('.application select[name="type"]').last()
  await typeSelect.waitFor({ state: 'visible', timeout: scaled(10000) })
  const offered = await typeSelect.evaluate(el => [...el.options].some(o => o.value === 'randomMonster'))
  await typeSelect.selectOption('randomMonster')
  await page.locator('.application input[name="name"]').last().fill(`Dialog Beast ${PROBE_TAG}`)
  await page.locator('.application button[data-action="ok"]').last().click()
  const viaDialog = await until(page, async (tag) => {
    const made = await Promise.race([globalThis.__pcCreated, new Promise(resolve => setTimeout(() => resolve(undefined), 200))])
    if (made === undefined) return null
    const a = made?.id ? game.actors.get(made.id) : null
    return {
      made,
      named: a?.name === `Dialog Beast ${tag}`,
      flagged: Boolean(a?.getFlag('pumpkin-coach', 'randomMonster')),
      sheet: Boolean(a?.sheet.rendered)
    }
  }, PROBE_TAG, { timeout: 15000 })
  // Core opens the sheet without waiting for it to draw: give it the moment.
  if (viaDialog?.made?.id) viaDialog.sheet = Boolean(await until(page, (id) => game.actors.get(id)?.sheet.rendered || null, viaDialog.made.id, { timeout: 8000 }))
  // The dialog closes once its callback is done, after a fade: wait for it to go.
  if (viaDialog) viaDialog.dialogOpen = !(await until(page, () => document.querySelector('.application select[name="type"]') ? null : true, null, { timeout: 5000 }))
  await page.evaluate((tag) => game.actors.find(x => x.name === `Dialog Beast ${tag}`)?.sheet.close(), PROBE_TAG)
  p.check(offered && viaDialog?.made?.type === 'npc' && viaDialog.named && viaDialog.flagged && viaDialog.sheet && !viaDialog.dialogOpen,
    "core's Create Actor dialog offers Random Monster, makes the character with the name typed, opens its sheet and closes", { offered, viaDialog })
} catch (err) {
  await p.threw(err)
}
await p.finish()
