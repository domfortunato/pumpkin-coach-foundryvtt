#!/usr/bin/env node
/* global game, document, foundry */
// dev:items: the two plain sheets. A character who is no Princess opens in the system's own sheet:
// a Virtue typed is kept, a Virtue's button asks how to roll and posts the test's card, a thing is
// added from the sheet and opens in the item sheet. The item sheet keeps a quantity, gives the
// thing a die and rolls it; its description is cleaned by the server (a script tag never comes
// back). A new item has no die. No deprecation warning names the system. Invented names only.
import { PROBE_TAG, probe, scaled, sweep, systemWarnings, until } from './lib.mjs'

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
  await win.locator('input[name="system.virtues.grace.value"]').fill('13')
  await win.locator('input[name="system.virtues.grace.value"]').press('Tab')
  const kept = await until(page, (id) => game.actors.get(id).system.virtues.grace.value === 13, made.npc, { timeout: scaled(10000) })
  p.check(kept, 'a Virtue typed on the sheet is kept, as a number')

  const before = await page.evaluate(() => Date.now())
  await win.locator('button[data-action="rollVirtue"][data-virtue="grace"]').click()
  await page.locator('.application.pc-dialog button[data-action="normal"]').last().click()
  const tested = await until(page, (since) => {
    const m = game.messages.contents.findLast(m => m.timestamp >= since && m.getFlag('pumpkin-coach', 'roll')?.kind === 'virtue')
    return m ? { rolls: m.rolls.length, speaker: m.speaker.actor } : null
  }, before, { timeout: scaled(15000) })
  p.check(tested?.rolls === 1 && tested.speaker === made.npc, "a Virtue's button asks how to roll and posts the test's card", tested)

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

  const deprecated = systemWarnings(p.warnings ?? [])
  p.check(deprecated.length === 0, 'no deprecation warning names the system', deprecated)
} catch (err) {
  await p.threw(err)
}
await p.finish()
