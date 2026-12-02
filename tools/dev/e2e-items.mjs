#!/usr/bin/env node
/* global game, document, foundry, ChatMessage */
// dev:items: the two plain sheets. A character who is no Princess opens in the system's own sheet:
// a Virtue typed is kept, a Virtue's button asks how to roll and posts the test's card, a thing is
// added from the sheet and opens in the item sheet. The item sheet keeps a quantity, gives the
// thing a die and rolls it; its description is cleaned by the server (a script tag never comes
// back). A new item has no die. An emptied number box keeps what it held; a die the list does not
// offer survives another edit; the editors are the toggled kind (never raw text for a viewer); the
// character's rows can be dragged. Invented names only.
import { PROBE_TAG, probe, scaled, sweep, until } from './lib.mjs'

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
  const kept = await until(page, (id) => game.actors.get(id).system.save.value === 13, made.npc, { timeout: scaled(10000) })
  p.check(kept, 'the SAVE typed on the sheet is kept, as a number')

  const before = await page.evaluate(() => Date.now())
  await win.locator('button[data-action="rollSave"]').click()
  await page.locator('.application.pc-dialog button[data-action="normal"]').last().click()
  const tested = await until(page, (since) => {
    const m = game.messages.contents.findLast(m => m.timestamp >= since && m.getFlag('pumpkin-coach', 'roll')?.kind === 'save')
    return m ? { rolls: m.rolls.length, speaker: m.speaker.actor, value: m.getFlag('pumpkin-coach', 'roll').value } : null
  }, before, { timeout: scaled(15000) })
  p.check(tested?.rolls === 1 && tested.speaker === made.npc && tested.value === 13, "the SAVE's button asks how to roll and posts the test's card against it", tested)

  await win.locator('button[data-action="itemCreate"][data-type="item"]').click()
  const thing = await until(page, (id) => {
    const item = game.actors.get(id).items.contents[0]
    return item?.sheet?.rendered ? { id: item.id, sheet: item.sheet.constructor.name, type: item.type } : null
  }, made.npc, { timeout: scaled(15000) })
  p.check(thing?.sheet === 'PumpkinItemSheet' && thing.type === 'item', 'a thing added from the sheet opens in the item sheet', thing)

  const item = page.locator(`.pc-item-sheet[id*="${thing?.id}"]`)
  await item.locator('input[name="system.quantity"]').fill('4')
  await item.locator('input[name="system.quantity"]').press('Tab')
  await item.locator('select[name="system.roll.diceSize"]').selectOption('d6')
  const set = await until(page, ({ npc, id }) => {
    const s = game.actors.get(npc).items.get(id)?.system
    return s?.quantity === 4 && s.roll.diceSize === 'd6'
  }, { npc: made.npc, id: thing?.id }, { timeout: scaled(10000) })
  p.check(set, 'the item sheet keeps a quantity and gives the thing a die')
  const rollAt = await page.evaluate(() => Date.now())
  await item.locator('button[data-action="rollItem"]').click()
  const rolled = await until(page, (since) => {
    const m = game.messages.contents.findLast(m => m.timestamp >= since && m.rolls.length)
    return m ? m.rolls[0].formula : null
  }, rollAt, { timeout: scaled(15000) })
  p.check(/^1d6/.test(String(rolled)), "the item sheet's button rolls the die", rolled)
  const row = await until(page, (id) => document.querySelector(`.pc-npc-sheet[id*="${id}"] .pc-npc-item`)?.innerText.replace(/\s+/g, ' ').trim() ?? null, made.npc, { timeout: scaled(10000) })
  p.check(/4/.test(String(row)) && /1d6/.test(String(row)), "the character's sheet shows the thing with its quantity and die", row)

  // Review #3: an emptied number box keeps what it held, not the field's first value.
  await item.locator('input[name="system.quantity"]').fill('')
  await item.locator('input[name="system.quantity"]').press('Tab')
  await page.waitForTimeout(scaled(1500))
  const quantity = await page.evaluate(({ npc, id }) => game.actors.get(npc).items.get(id)?.system.quantity, { npc: made.npc, id: thing?.id })
  p.check(quantity === 4, 'an emptied number box keeps what it held', quantity)

  // A die the list does not offer (a d3 from a table) is kept through another edit of the sheet.
  await page.evaluate(({ npc, id }) => game.actors.get(npc).items.get(id).update({ 'system.roll.diceSize': 'd3' }), { npc: made.npc, id: thing?.id })
  await until(page, (id) => document.querySelector(`.pc-item-sheet[id*="${id}"] select[name="system.roll.diceSize"]`)?.value === 'd3', thing?.id, { timeout: scaled(10000) })
  await item.locator('input[name="system.quantity"]').fill('5')
  await item.locator('input[name="system.quantity"]').press('Tab')
  const kept3 = await until(page, ({ npc, id }) => {
    const s = game.actors.get(npc).items.get(id)?.system
    return s?.quantity === 5 ? s.roll.diceSize : null
  }, { npc: made.npc, id: thing?.id }, { timeout: scaled(10000) })
  p.check(kept3 === 'd3', 'a die the list does not offer survives another edit', kept3)

  const looks = await page.evaluate(({ npc, id }) => ({
    npcEditor: document.querySelector(`.pc-npc-sheet[id*="${npc}"] prose-mirror`)?.hasAttribute('toggled') ?? null,
    itemEditor: document.querySelector(`.pc-item-sheet[id*="${id}"] prose-mirror`)?.hasAttribute('toggled') ?? null,
    draggable: document.querySelector(`.pc-npc-sheet[id*="${npc}"] .pc-npc-item`)?.classList.contains('draggable') ?? null
  }), { npc: made.npc, id: thing?.id })
  p.check(looks.npcEditor && looks.itemEditor, 'the notes and description editors are the toggled kind, for every viewer', looks)
  p.check(looks.draggable, "the character's rows can be dragged", looks)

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
    }, built, { timeout: scaled(15000) })
    p.check(String(attack).startsWith(`1${built.die}`), "the built character's attack rolls its die from the row", { attack, die: built.die })
    const saveAt = await page.evaluate(() => Date.now())
    await sheet.locator('button[data-action="rollSave"]').click()
    await page.locator('.application.pc-dialog button[data-action="normal"]').last().click()
    const save = await until(page, ({ id, since }) => {
      const m = game.messages.contents.findLast(m => m.timestamp >= since && m.speaker.actor === id && m.getFlag('pumpkin-coach', 'roll')?.kind === 'save')
      return m ? m.getFlag('pumpkin-coach', 'roll').value : null
    }, { id: built.id, since: saveAt }, { timeout: scaled(15000) })
    p.check(save === built.save, "the built character's SAVE is tested against its own", { save, want: built.save })
    await page.evaluate((id) => game.actors.get(id)?.sheet?.close(), built.id)
  }
} catch (err) {
  await p.threw(err)
}
await p.finish()
