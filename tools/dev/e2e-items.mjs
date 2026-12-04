#!/usr/bin/env node
/* global CONFIG, DragEvent, Event, game, document, foundry, ChatMessage */
// dev:items: the two plain sheets. A character who is no Princess opens in the system's own sheet:
// it has no Virtues, its SAVE typed is kept, the SAVE's button asks how to roll and posts the test's card, a thing is
// added from the sheet and opens in the item sheet. The item sheet keeps a quantity, gives the
// thing a die and rolls it; its description is cleaned by the server (a script tag never comes
// back). A new item has no die. An emptied number box keeps what it held; a die the list does not
// offer survives another edit; the editors are the toggled kind (never raw text for a viewer); the
// character's rows can be dragged. Magic: a grimoire's page under it, the scroll, grimoire and relic
// casts and what each spends, and the apron's extra Gift Die. A thing built from a book shows the GM
// its page of the Rulebook compendium, at the page it was read from; a loose thing has no such button.
// Their sheet refuses a spell dropped on it and takes a thing; an emptied number box on it is drawn again
// with its number. Invented names only.
import { PROBE_TAG, closeRulebook, ensureRulebook, probe, rulebookOpenAt, scaled, sweep, systemScript, until } from './lib.mjs'

const p = probe('dev:items', { watchdogMs: 240000 })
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

  const before = await page.evaluate(() => Date.now())
  await win.locator('button[data-action="rollSave"]').click()
  await page.locator('.application.pc-dialog button[data-action="normal"]').last().click()
  const tested = await until(page, (since) => {
    const m = game.messages.contents.findLast(m => m.timestamp >= since && m.getFlag('pumpkin-coach', 'roll')?.kind === 'save')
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
  const rollAt = await page.evaluate(() => Date.now())
  await item.locator('button[data-action="rollItem"]').click()
  const rolled = await until(page, (since) => {
    const m = game.messages.contents.findLast(m => m.timestamp >= since && m.rolls.length)
    return m ? m.rolls[0].formula : null
  }, rollAt, { timeout: 15000 })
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

  // What their sheet takes (npc-sheet.mjs _onDropItem): a spell is refused, with a notice, never
  // embedded where the sheet shows nothing of it; a thing is taken. The thing is deleted after, so the
  // rows above stay as they were.
  const dropped = await page.evaluate(async ({ npc, loose, tag }) => {
    const actor = game.actors.get(npc)
    const spell = await foundry.documents.Item.create({ name: `Recipe ${tag}`, type: 'spell' })
    try {
      const refused = await actor.sheet._onDropItem(new DragEvent('drop'), spell)
      const spells = actor.items.filter(i => i.type === 'spell').length
      const teapot = game.items.get(loose)
      const before = actor.items.filter(i => i.type === 'item' && i.name === teapot.name).length
      const taken = await actor.sheet._onDropItem(new DragEvent('drop'), teapot)
      const after = actor.items.filter(i => i.type === 'item' && i.name === teapot.name).length
      if (taken?.parent === actor) await taken.delete()
      return { refused: refused ?? null, spells, taken: taken instanceof foundry.documents.Item && taken.parent === actor, more: after - before }
    } finally {
      await spell.delete()
    }
  }, { npc: made.npc, loose: made.loose, tag: PROBE_TAG })
  p.check(dropped.refused === null && dropped.spells === 0, 'a spell dropped on an NPC sheet is refused, not embedded unseen', { refused: dropped.refused === null, spells: dropped.spells })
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
    const actor = game.actors.find(a => a.getFlag('pumpkin-coach', 'rulebook') && a.items.some(i => /^d\d+$/.test(i.system.roll.diceSize)))
    if (!actor) return null
    const weapon = actor.items.find(i => /^d\d+$/.test(i.system.roll.diceSize))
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
    await sheet.locator(`[data-item-id="${built.item}"] button[data-action="itemRoll"]`).click()
    const attack = await until(page, ({ id, since }) => {
      const m = game.messages.contents.findLast(m => m.timestamp >= since && m.speaker.actor === id && m.rolls.length)
      return m ? m.rolls[0].formula : null
    }, built, { timeout: 15000 })
    p.check(String(attack).startsWith(`1${built.die}`), "the built character's attack rolls its die from the row", { attack, die: built.die })
    const saveAt = await page.evaluate(() => Date.now())
    await sheet.locator('button[data-action="rollSave"]').click()
    await page.locator('.application.pc-dialog button[data-action="normal"]').last().click()
    const save = await until(page, ({ id, since }) => {
      const m = game.messages.contents.findLast(m => m.timestamp >= since && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'save')
      return m ? m.getFlag('pumpkin-coach', 'roll').value : null
    }, { id: built.id, since: saveAt }, { timeout: 15000 })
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
      const end = Date.now() + 3000
      while (Date.now() < end && !measure()?.name) await new Promise(resolve => setTimeout(resolve, 100))
      await new Promise(resolve => setTimeout(resolve, 150))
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

  const castAt = await page.evaluate(() => Date.now())
  await mageSheet.locator('.pc-item', { hasText: 'Sugar Rain' }).locator('[data-action="itemCast"]').click()
  const scroll = await until(page, ({ id, since }) => {
    const m = game.messages.contents.findLast(m => m.timestamp >= since && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'spell')
    const item = game.actors.get(id).items.find(i => i.type === 'spell')
    return m && item?.system.uses.value === 0 ? { dice: m.getFlag('pumpkin-coach', 'roll').dice, source: m.getFlag('pumpkin-coach', 'roll').source } : null
  }, { id: mage.id, since: castAt }, { timeout: 15000 })
  p.check(scroll?.source === 'scroll' && scroll.dice === 1, "a scroll's cast rolls its one die, posts the spell card and uses the scroll up", scroll)

  const bookAt = await page.evaluate(() => Date.now())
  await mageSheet.locator('.pc-item', { hasText: 'Cookbook' }).locator('[data-action="itemCast"]').click()
  await page.locator('.application.pc-dialog button[data-action="cast"]').last().click()
  const book = await until(page, ({ id, since }) => {
    const m = game.messages.contents.findLast(m => m.timestamp >= since && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'spell')
    return m ? { source: m.getFlag('pumpkin-coach', 'roll').source, spell: m.getFlag('pumpkin-coach', 'card')?.data?.spell ?? '' } : null
  }, { id: mage.id, since: bookAt }, { timeout: 15000 })
  p.check(book?.source === 'grimoire' && /Kettle Song/.test(book.spell), "the grimoire's cast asks the page and the dice and posts that page's card", book)

  const relicAt = await page.evaluate(() => Date.now())
  const giftBefore = await page.evaluate((id) => JSON.stringify(game.actors.get(id).system.giftDice), mage.id)
  await mageSheet.locator('.pc-item', { hasText: 'Whisk' }).locator('[data-action="itemCast"]').click()
  await page.locator('.application.pc-dialog button[data-action="cast"]').last().click()
  const relic = await until(page, ({ id, since }) => {
    const m = game.messages.contents.findLast(m => m.timestamp >= since && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'spell')
    return m ? { source: m.getFlag('pumpkin-coach', 'roll').source, faces: m.rolls[0].dice[0].results.map(r => r.result) } : null
  }, { id: mage.id, since: relicAt }, { timeout: 15000 })
  const spentOwn = await until(page, ({ id, want }) => {
    const whisk = game.actors.get(id).items.find(i => i.system.magic?.dice === 2)
    const ticked = ['relic1', 'relic2'].filter(k => whisk.system.relicDice[k]).length
    return ticked === want ? { ticked, gift: JSON.stringify(game.actors.get(id).system.giftDice) } : null
  }, { id: mage.id, want: (relic?.faces ?? []).filter(f => f >= 4).length }, { timeout: 10000 })
  p.check(relic?.source === 'own' && spentOwn && spentOwn.gift === giftBefore, "the relic's cast spends its own dice (4 to 6), never hers", { relic, spentOwn })

  // Sapped (core page 54): the Magic Mishap on double 3s ticks the box beside her Gift Dice and saps
  // the cast that brings it; her own Gift Dice then spend a 3 too, until the box is unticked by hand.
  // The dice are forced by core's random source (0.55 is a 3 on a d6), put back at once.
  const forceThrees = () => page.evaluate(() => { globalThis.__pcUniform = CONFIG.Dice.randomUniform; CONFIG.Dice.randomUniform = () => 0.55 })
  const unforce = () => page.evaluate(() => { if (globalThis.__pcUniform) CONFIG.Dice.randomUniform = globalThis.__pcUniform; delete globalThis.__pcUniform })
  p.cleanup(unforce)
  const freshDice = () => page.evaluate(async (id) => {
    const a = game.actors.get(id)
    await a.items.find(i => i.system.magic?.dice === 2).update({ 'system.relicDice.relic1': false, 'system.relicDice.relic2': false })
    await a.update(Object.fromEntries(Object.keys(a.system.giftDice).map(k => [`system.giftDice.${k}`, false])))
  }, mage.id)
  await freshDice()
  await page.evaluate((id) => game.actors.get(id).update({ 'system.sapped': false }), mage.id)
  const sapAt = await page.evaluate(() => Date.now())
  let sapCast = null
  await forceThrees()
  try {
    await mageSheet.locator('.pc-item', { hasText: 'Whisk' }).locator('[data-action="itemCast"]').click()
    // The picker starts on one die: both of the relic's, for the double.
    const two = page.locator('.application.pc-dialog .pc-dice-picker .pc-pick-die[data-n="2"]').last()
    await two.waitFor({ state: 'visible', timeout: scaled(10000) })
    await two.click()
    await page.locator('.application.pc-dialog button[data-action="cast"]').last().click()
    sapCast = await until(page, ({ id, since }) => {
      const m = game.messages.contents.findLast(m => m.timestamp >= since && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'spell')
      const a = game.actors.get(id)
      const whisk = a.items.find(i => i.system.magic?.dice === 2)
      const ticked = ['relic1', 'relic2'].filter(k => whisk.system.relicDice[k]).length
      const card = m && document.querySelector(`[data-message-id="${m.id}"] .pc-chat-spell`)
      const chip = document.querySelector(`.pc-sheet[id*="${id}"] .pc-own-dice.pc-sapped`)
      if (!card || !a.system.sapped || ticked !== 2 || !chip) return null
      return { faces: m.rolls[0].dice[0].results.map(r => r.result), ticked, lines: card.querySelectorAll('.pc-chat-sapped').length }
    }, { id: mage.id, since: sapAt }, { timeout: 15000 })
  } finally {
    await unforce()
  }
  p.check(Boolean(sapCast) && sapCast.faces.every(f => f === 3) && sapCast.lines === 2,
    "the Magic Mishap on double 3s saps her: the box is ticked, the cast's own 3s are spent, the relic's chip shows it, and the card says so", sapCast)
  await mageSheet.locator('[data-action="tab"][data-tab="gifts"]').click()
  const boxTicked = await until(page, (id) => document.querySelector(`.pc-sheet[id*="${id}"] input[name="system.sapped"]`)?.checked || null, mage.id, { timeout: 10000 })
  p.check(Boolean(boxTicked), 'the Sapped box beside her Gift Dice is ticked', { boxTicked })

  const rollThrees = async () => {
    await freshDice()
    const before = await page.evaluate(() => game.messages.contents.length)
    await forceThrees()
    try {
      await mageSheet.locator('[data-action="rollGiftDice"]').first().click()
      const ok = page.locator('dialog button[data-action="ok"], .application.pc-dialog button[data-action="ok"]').first()
      await ok.waitFor({ state: 'visible', timeout: scaled(10000) })
      // The picker starts on one die: two, for the double.
      await page.locator('dialog .pc-pick-die[data-n="2"], .application.pc-dialog .pc-pick-die[data-n="2"]').first().click()
      await ok.click()
      return await until(page, ({ id, n }) => {
        const m = game.messages.contents.slice(n).find(x => x.speaker.actor === id && x.getFlag('pumpkin-coach', 'roll')?.kind === 'giftDice')
        if (!m) return null
        return { faces: m.rolls[0].dice[0].results.map(r => r.result), ticked: Object.values(game.actors.get(id).system.giftDice).filter(Boolean).length, sapped: game.actors.get(id).system.sapped }
      }, { id: mage.id, n: before }, { timeout: 10000 })
    } finally {
      await unforce()
    }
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
