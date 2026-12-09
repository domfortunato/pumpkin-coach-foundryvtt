#!/usr/bin/env node
/* global DataTransfer, DragEvent, getComputedStyle, game, foundry, document, ui, CONFIG */
// dev:combat: the combat tracker (scripts/combat/), Air Bladder's combat probe ported. Initiative as
// the book has it: every Princess tests her WITS, an ally on a friendly token its SAVE; a success acts
// first, a failure last, the enemies between, with no roll and no card. Stored as 1 / 0 / -1, in one
// batched write and one dice sound, on a public card whatever the message mode (a hidden combatant's
// goes to the GMs, and stays hidden from a player). A natural 1 brings two Actions, on the card and on
// her row until her first turn passes; an Ailment on WITS rolls with disadvantage and the card names
// it; the curse that puts her first acts first with no roll. The tracker shows dividers and words, no
// number boxes, the roll button on rows not rolled, in a popped-out tracker too. A player rolls her own
// and an id she does not own stays unrolled; her tracker draws every row but the hidden one, none of them
// to drag. The GM drags within a side in one write, the rows follow,
// a drop across sides or onto a row not rolled is refused, a reorder mid-fight keeps the turn, and
// another client reads the same order. A roll writes no drag number before a drag; after it, one onto
// the dragged side goes last there, and one onto a side nobody dragged takes 0. A Princess added to a
// combat asks her player, on her client alone, to roll initiative: Roll rolls it and closes the window,
// Later leaves her unrolled, two added together are asked about in one window that the GM's Roll All
// closes, one whose players are all away asks the GM, one whose curse puts her first is told she needs
// no roll, and an NPC, a hidden or a rolled combatant asks nobody, nor does anyone with the setting off. The die is forced throughout (withDice): u 0.5 is a 10,
// u 0.999 a 1, u 0.001 a 20.
import { PROBE_TAG, forceSetting, probe, probeUser, scaled, sweep, until, withDice } from './lib.mjs'

const p = probe('dev:combat', { watchdogMs: 300000 })
try {
  const gm = await p.gmPage()
  p.cleanup(() => sweep(gm))
  const tag = PROBE_TAG
  // A combat a probe that died left behind: its combatants carry the tag.
  await gm.evaluate(async (tag) => {
    for (const c of game.combats.filter(c => c.combatants.some(x => x.name?.includes(tag)))) await c.delete()
  }, tag)
  // Ailments weigh on rolls only under Damage and Wounds (on by default), put back as it was found.
  await forceSetting(p, gm, 'damage', true)
  // No window asking for initiative while the tracker is checked (combat/initiative-prompt.mjs): check 9
  // switches it on. Put back as it was found.
  await forceSetting(p, gm, 'initiative-prompt', false)
  const player = await probeUser(p, gm, 'Combat Player')

  // The fixtures: a scene, the actors on it as tokens, and one combat holding them, never viewed (the
  // tracker is pointed at it instead), so nobody's own scene or encounter changes.
  const priorActive = await gm.evaluate(() => game.combats.filter(c => c.active).map(c => c.id))
  p.cleanup(() => gm.evaluate(async (ids) => { for (const id of ids) await game.combats.get(id)?.update({ active: true }) }, priorActive))
  const made = await gm.evaluate(async ({ tag, playerId }) => {
    const scene = await foundry.documents.Scene.create({ name: `${tag} Combat`, width: 2000, height: 1000 })
    const ids = {}
    const tokens = {}
    const mk = async (key, type, system, { disposition = 1, ownership = null } = {}, x = 100) => {
      const a = await CONFIG.Actor.documentClass.create({ name: `${tag} ${key}`, type, system, ...(ownership ? { ownership } : {}), prototypeToken: { disposition } })
      const [t] = await scene.createEmbeddedDocuments('Token', [await a.getTokenDocument({ x, y: 100 })])
      ids[key] = a.id
      tokens[key] = t.id
    }
    const wits = (value, extra = {}) => ({ virtues: { wits: { value } }, ...extra })
    await mk('Pass', 'character', wits(12), {}, 100)
    await mk('Fail', 'character', wits(5), {}, 200)
    // A Princess on a neutral token still tests: a disguised Princess is still one.
    await mk('Neutral', 'character', wits(12), { disposition: 0 }, 300)
    await mk('Foe', 'npc', { save: { value: 10 } }, { disposition: -1 }, 400)
    await mk('Hidden', 'character', wits(12), {}, 500)
    await mk('Ally', 'npc', { save: { value: 12 } }, { disposition: 1 }, 600)
    await mk('Mine', 'character', wits(12), { ownership: { default: 0, [playerId]: 3 } }, 700)
    await mk('Unrolled', 'character', wits(12), {}, 800)
    await mk('Lucky', 'character', wits(0), {}, 900)
    await mk('Ailing', 'character', wits(12, { ailments: { befuddled: true } }), {}, 1000)
    await mk('Cursed', 'character', wits(0, { curses: [11] }), {}, 1100)
    const combat = await CONFIG.Combat.documentClass.create({ scene: scene.id })
    const keys = Object.keys(ids)
    const specs = keys.map(k => ({ actorId: ids[k], tokenId: tokens[k], sceneId: scene.id, hidden: k === 'Hidden' }))
    const combatants = await combat.createEmbeddedDocuments('Combatant', specs)
    const cid = Object.fromEntries(keys.map(k => [k, combatants.find(c => c.actorId === ids[k]).id]))
    return { sceneId: scene.id, combatId: combat.id, cid }
  }, { tag, playerId: player.id })
  p.cleanup(() => gm.evaluate((id) => game.combats.get(id)?.delete(), made.combatId))
  const { cid, combatId } = made

  // 1. The roll: sides, cards, one batched write, one sound.
  const roll = await withDice(gm, 0.5, () => gm.evaluate(async ({ combatId, cid }) => {
    const combat = game.combats.get(combatId)
    let batches = 0
    let perDoc = 0
    const own = combat.updateEmbeddedDocuments.bind(combat)
    combat.updateEmbeddedDocuments = (...a) => { batches++; return own(...a) }
    const Combatant = CONFIG.Combatant.documentClass
    const update = Combatant.prototype.update
    Combatant.prototype.update = function (...a) { perDoc++; return update.apply(this, a) }
    const before = new Set(game.messages.map(m => m.id))
    try {
      await combat.rollInitiative(['Pass', 'Fail', 'Neutral', 'Foe', 'Hidden', 'Ally'].map(k => cid[k]))
    } finally {
      Combatant.prototype.update = update
      delete combat.updateEmbeddedDocuments
    }
    const init = k => combat.combatants.get(cid[k])?.initiative ?? null
    const fresh = game.messages.filter(m => !before.has(m.id))
    const cardOf = k => fresh.find(m => m.speaker?.alias === combat.combatants.get(cid[k]).name)
    const facts = k => {
      const m = cardOf(k)
      const card = m?.getFlag('pumpkin-coach', 'card')
      return m ? { id: m.id, name: card?.name, virtue: card?.data?.virtue, success: card?.data?.success, whisper: m.whisper.length, initiativeRoll: m.getFlag('core', 'initiativeRoll') === true, rolls: m.rolls.length } : null
    }
    return {
      batches,
      perDoc,
      init: Object.fromEntries(['Pass', 'Fail', 'Neutral', 'Foe', 'Hidden', 'Ally', 'Mine', 'Unrolled'].map(k => [k, init(k)])),
      cards: fresh.length,
      sounds: fresh.filter(m => m.sound).length,
      pass: facts('Pass'),
      fail: facts('Fail'),
      hidden: facts('Hidden'),
      ally: facts('Ally'),
      foeCard: Boolean(cardOf('Foe'))
    }
  }, { combatId, cid }))
  p.check(roll.init.Pass === 1 && roll.init.Fail === -1, 'a WITS test passed acts first (1) and one failed acts last (-1)', roll.init)
  p.check(roll.init.Neutral === 1, 'a Princess on a neutral token still tests', roll.init.Neutral)
  p.check(roll.init.Foe === 0 && !roll.foeCard, 'an enemy takes the middle (0), with no roll and no card', { foe: roll.init.Foe, card: roll.foeCard })
  p.check(roll.init.Ally === 1 && roll.ally?.virtue === 'save', 'an ally on a friendly token tests its SAVE and acts with the Princesses', roll.ally)
  p.check(roll.pass?.name === 'initiative' && roll.pass.virtue === 'wits' && roll.pass.success === true && roll.fail?.success === false && roll.pass.initiativeRoll && roll.pass.rolls === 1,
    "the card is the system's initiative card: WITS, its outcome, core's initiative mark and the roll", { pass: roll.pass, fail: roll.fail })
  p.check(roll.hidden?.whisper > 0 && roll.pass?.whisper === 0 && roll.init.Hidden === 1, "a hidden combatant's card goes to the GMs, a visible one's to everyone", { hidden: roll.hidden?.whisper, pass: roll.pass?.whisper })
  p.check(roll.batches === 1 && roll.perDoc === 0, 'one batched write and no write per combatant', { batches: roll.batches, perDoc: roll.perDoc })
  p.check(roll.cards === 5 && roll.sounds === 1, 'five cards for the five who tested, and one dice sound for the set', { cards: roll.cards, sounds: roll.sounds })
  p.check(roll.init.Mine === null && roll.init.Unrolled === null, 'a combatant not rolled keeps no initiative', roll.init)

  // 2. The rules beyond the side: two Actions on a 1, disadvantage for an Ailment on WITS, the curse.
  const rules = await gm.evaluate(() => ({ before: game.messages.map(m => m.id) }))
  await withDice(gm, 0.999, () => gm.evaluate(({ combatId, id }) => game.combats.get(combatId).rollInitiative([id]), { combatId, id: cid.Lucky }))
  await withDice(gm, 0.5, () => gm.evaluate(({ combatId, ids }) => game.combats.get(combatId).rollInitiative(ids), { combatId, ids: [cid.Ailing, cid.Cursed] }))
  const ruled = await gm.evaluate(({ combatId, cid, before }) => {
    const combat = game.combats.get(combatId)
    const fresh = game.messages.filter(m => !before.includes(m.id))
    const of = k => {
      const c = combat.combatants.get(cid[k])
      const m = fresh.find(m => m.speaker?.alias === c.name)
      const card = m?.getFlag('pumpkin-coach', 'card')
      return { init: c.initiative, two: c.getFlag('pumpkin-coach', 'twoActions') ?? null, data: card?.data ?? null, rolls: m?.rolls.length ?? -1, formula: m?.rolls[0]?.formula ?? '', html: m ? String(m.content) + String(m.flavor) : '' }
    }
    return { lucky: of('Lucky'), ailing: of('Ailing'), cursed: of('Cursed') }
  }, { combatId, cid, before: rules.before })
  p.check(ruled.lucky.init === 1 && ruled.lucky.two === true && ruled.lucky.data?.natural === 1 && ruled.lucky.html.includes('pc-chat-two-actions'),
    'a natural 1 succeeds even at WITS 0, marks two Actions on the combatant and says them on the card', { init: ruled.lucky.init, two: ruled.lucky.two, natural: ruled.lucky.data?.natural })
  p.check(ruled.ailing.init === 1 && ruled.ailing.data?.mode === 'disadvantage' && ruled.ailing.data?.ailment === 'befuddled' && /2d20kh/.test(ruled.ailing.formula),
    'an Ailment on WITS rolls initiative with disadvantage, and the card names it', { mode: ruled.ailing.data?.mode, ailment: ruled.ailing.data?.ailment, formula: ruled.ailing.formula })
  p.check(ruled.cursed.init === 1 && ruled.cursed.rolls === 0 && ruled.cursed.data?.curse?.row === 11 && ruled.cursed.two === false,
    'the curse that puts her first acts first with no roll, and the card names the curse by its row', { init: ruled.cursed.init, rolls: ruled.cursed.rolls, row: ruled.cursed.data?.curse?.row })

  // 3. Initiative is table information: the GM's message mode left on private still posts it for all.
  // The die is forced here too: a real 1 would give her two Actions and spoil the tracker's checks.
  const privateMode = await withDice(gm, 0.5, () => gm.evaluate(async ({ combatId, id }) => {
    const was = game.settings.get('core', 'messageMode')
    const before = new Set(game.messages.map(m => m.id))
    try {
      await game.settings.set('core', 'messageMode', 'gm')
      await game.combats.get(combatId).rollInitiative([id])
    } finally {
      await game.settings.set('core', 'messageMode', was)
    }
    const m = game.messages.find(m => !before.has(m.id))
    return m ? { whisper: m.whisper.length, blind: m.blind } : null
  }, { combatId, id: cid.Pass }))
  p.check(privateMode?.whisper === 0 && privateMode.blind === false, 'a private message mode still posts the initiative card for everyone', privateMode)
  // A combatant's own roll (a macro's way) goes through the combat's: a 10 against WITS 5 acts last, not 10.
  const own = await withDice(gm, 0.5, () => gm.evaluate(async ({ combatId, id }) => {
    const c = game.combats.get(combatId).combatants.get(id)
    await c.rollInitiative()
    return c.initiative
  }, { combatId, id: cid.Fail }))
  p.check(own === -1, "a combatant's own initiative roll is the WITS test too, not the bare d20", own)

  // 4. The tracker: dividers, words, no number boxes, the roll button, the two Actions mark, the popout.
  // Drawn once its rows are the turns this user may see, in order, each side under its divider (Foundry
  // review #9: a fixed 600 ms, unscaled, came before every read of the tracker).
  const view = async (page) => page.evaluate(async (combatId) => {
    const combat = game.combats.get(combatId)
    ui.combat.viewed = combat
    ui.sidebar.changeTab('combat', 'primary')
    if (!ui.sidebar.expanded) ui.sidebar.expand()
    await ui.combat.render({ force: true })
    const want = combat.turns.filter(c => c.visible)
    const sides = new Set(want.map(c => c.initiative).filter(i => i !== null && i !== undefined)).size
    await globalThis.__pcUntil(() => JSON.stringify([...document.querySelectorAll('#combat li.combatant')].map(li => li.dataset.combatantId)) === JSON.stringify(want.map(c => c.id)) &&
      document.querySelectorAll('#combat .pc-side-divider').length === sides, 5000)
  }, combatId)
  await view(gm)
  const short = name => name.replace(`${tag} `, '')
  const dom = await gm.evaluate((tag) => {
    const root = document.querySelector('#combat')
    const row = el => {
      const name = el.querySelector('.name')?.textContent.trim().replace(`${tag} `, '')
      const word = el.querySelector('.pc-side-word')?.textContent.trim()
      return `${name}: ${word ?? (el.querySelector('button[data-action="rollInitiative"]') ? '(roll)' : '(nothing)')}`
    }
    return {
      tracker: ui.combat.constructor.name,
      sequence: [...(root?.querySelectorAll('.pc-side-divider, li.combatant') ?? [])].map(el => el.classList.contains('pc-side-divider') ? `# ${el.textContent.trim()}` : row(el)),
      inputs: root?.querySelectorAll('input.initiative-input').length ?? -1,
      two: [...(root?.querySelectorAll('li.combatant') ?? [])].filter(li => li.querySelector('.pc-two-actions')).map(li => li.querySelector('.name')?.textContent.trim().replace(`${tag} `, '')),
      labels: ['ActFirst', 'EnemiesHeader', 'ActLast', 'First', 'Enemies', 'Last'].map(k => game.i18n.localize(`PUMPKINCOACH.Initiative.${k}`))
    }
  }, tag)
  const [actFirst, enemiesHeader, actLast, first, enemies, last] = dom.labels
  const tokens = dom.sequence.map(s => s.startsWith('# ') ? s : s.split(': ').at(-1))
  const want = [`# ${actFirst}`, ...Array(7).fill(first), `# ${enemiesHeader}`, enemies, `# ${actLast}`, last, '(roll)', '(roll)']
  p.check(dom.tracker === 'PumpkinCombatTracker', "the system's tracker is the one drawn", dom.tracker)
  p.check(JSON.stringify(tokens) === JSON.stringify(want), 'the sides open with their dividers in order, each rolled row wears its word, the unrolled come last with the roll button', dom.sequence)
  p.check(dom.inputs === 0, 'no number box where core shows the initiative', dom.inputs)
  p.check(JSON.stringify(dom.two) === JSON.stringify(['Lucky']), 'only the Princess who rolled a 1 wears the two-Actions mark in the tracker', dom.two)
  const pop = await gm.evaluate(async () => {
    await ui.combat.renderPopout()
    // Drawn once it has every row the tracker has, and a divider.
    const rows = ui.combat.viewed.turns.filter(c => c.visible).length
    await globalThis.__pcUntil(() => ui.combat.popout?.element?.querySelectorAll('li.combatant').length === rows && ui.combat.popout.element.querySelector('.pc-side-divider'), 5000)
    const el = ui.combat.popout?.element
    const div = el?.querySelector('.pc-side-divider')
    const word = el?.querySelector('.pc-side-word')
    const out = {
      id: el?.id ?? null,
      display: div ? getComputedStyle(div).display : null,
      caps: word ? getComputedStyle(word).fontVariant : null,
      rolls: el?.querySelectorAll('button[data-action="rollInitiative"]').length ?? -1,
      inputs: el?.querySelectorAll('input.initiative-input').length ?? -1
    }
    await ui.combat.popout?.close()
    return out
  })
  p.check(pop.display === 'flex' && /small-caps/.test(pop.caps ?? ''), 'a popped-out tracker draws its dividers and words styled too', pop)
  // The popout is the tracker's own parts drawn again: the roll button on each row not rolled, and no
  // number box (Foundry review #8: the header said so, and only the styles were read).
  const unrolled = want.filter(t => t === '(roll)').length
  p.check(pop.rolls === unrolled && pop.inputs === 0, `a popped-out tracker has the roll button on the ${unrolled} rows not rolled, and no number box`, { rolls: pop.rolls, inputs: pop.inputs })

  // 5. A player: a hidden combatant's card stays hidden from her, she rolls her own, and an id she does
  // not own stays unrolled.
  const pl = await p.pageAs(player.name)
  const seen = await until(pl, ({ hidden, pass }) => {
    const card = id => Boolean(document.querySelector(`#sidebar [data-message-id="${id}"] .pc-chat-initiative`))
    return card(pass) ? { pass: true, hidden: card(hidden) } : null
  }, { hidden: roll.hidden?.id, pass: roll.pass?.id }, { timeout: 10000 })
  p.check(seen?.pass === true && seen.hidden === false, "a player sees a visible combatant's initiative card and not a hidden one's", seen)
  const mine = await withDice(pl, 0.5, () => pl.evaluate(async ({ combatId, cid }) => {
    const combat = game.combats.get(combatId)
    let threw = null
    try { await combat.rollInitiative([cid.Mine, cid.Unrolled]) } catch (err) { threw = `${err.name}: ${err.message}` }
    return { threw, isGM: game.user.isGM, owns: combat.combatants.get(cid.Mine).isOwner, ownsOther: combat.combatants.get(cid.Unrolled).isOwner }
  }, { combatId, cid }))
  const afterPlayer = await until(gm, ({ combatId, cid }) => {
    const c = game.combats.get(combatId).combatants
    return c.get(cid.Mine).initiative === 1 ? { mine: 1, other: c.get(cid.Unrolled).initiative } : null
  }, { combatId, cid }, { timeout: 8000 })
  p.check(!mine.threw && !mine.isGM && mine.owns && !mine.ownsOther && afterPlayer?.mine === 1 && afterPlayer.other === null,
    'a player rolls her own initiative, and an id she does not own stays unrolled', { ...mine, afterPlayer })
  // Her tracker draws the rows she may see, the GM's order without the hidden one (core's Combatant#visible),
  // none of them draggable. The rows are counted first, so a tracker drawn empty cannot pass for one with
  // nothing to drag (Foundry review #8); check 8 reads the documents' order, this the rows drawn.
  const shown = await gm.evaluate(({ combatId, hidden }) => {
    const turns = game.combats.get(combatId).turns
    return { visible: turns.filter(c => !c.hidden).map(c => c.id), hiddenIn: turns.some(c => c.id === hidden && c.hidden) }
  }, { combatId, hidden: cid.Hidden })
  await view(pl)
  await until(pl, (want) => JSON.stringify([...document.querySelectorAll('#combat li.combatant')].map(li => li.dataset.combatantId)) === JSON.stringify(want), shown.visible, { timeout: 8000 })
  const playerRows = await pl.evaluate(() => ({
    ids: [...document.querySelectorAll('#combat li.combatant')].map(li => li.dataset.combatantId),
    drag: document.querySelectorAll('#combat li.combatant[draggable="true"]').length
  }))
  p.check(playerRows.ids.length > 0 && playerRows.drag === 0, 'a player has no rows to drag, though her tracker draws rows', { rows: playerRows.ids.length, drag: playerRows.drag })
  p.check(shown.hiddenIn && JSON.stringify(playerRows.ids) === JSON.stringify(shown.visible) && !playerRows.ids.includes(cid.Hidden),
    "a player's tracker draws the GM's rows in the GM's order, all but the hidden one", { drawn: playerRows.ids.length, want: shown.visible.length, hidden: playerRows.ids.includes(cid.Hidden) })

  // Every roll so far, the player's too, came before any drag: a first roll onto a side, or a roll again
  // that kept the side. None writes a drag number (initiative-rules.mjs arrivalSorts; Foundry review #8),
  // so core's order by id holds until the GM drags.
  const sortedEarly = await gm.evaluate((combatId) => game.combats.get(combatId).combatants.filter(c => c.getFlag('pumpkin-coach', 'combatSort') !== undefined).length, combatId)
  p.check(sortedEarly === 0, 'the rolls before any drag leave every drag number unset', sortedEarly)

  // 6. The GM's drag within a side.
  await view(gm)
  const drag = await gm.evaluate(async ({ combatId, cid, tag }) => {
    const sleep = globalThis.__pcSleep
    const combat = game.combats.get(combatId)
    const root = document.querySelector('#combat')
    const rowOf = id => root.querySelector(`li.combatant[data-combatant-id="${id}"]`)
    const firstIds = () => combat.turns.filter(c => c.initiative === 1).map(c => c.id)
    const drive = (sourceId, targetId, below = true) => {
      const src = rowOf(sourceId)
      const dst = rowOf(targetId)
      const dt = new DataTransfer()
      const rect = dst.getBoundingClientRect()
      const y = below ? rect.bottom - 2 : rect.top + 2
      src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }))
      dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt, clientY: y }))
      dst.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt, clientY: y }))
      src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }))
    }
    const r = {}
    // Every row is rolled now but Unrolled: it alone is not draggable.
    r.rolledDraggable = rowOf(cid.Pass)?.getAttribute('draggable') === 'true'
    r.unrolledDraggable = rowOf(cid.Unrolled)?.getAttribute('draggable') ?? null
    r.before = firstIds()
    let batches = 0
    const own = combat.updateEmbeddedDocuments.bind(combat)
    combat.updateEmbeddedDocuments = (...a) => { batches++; return own(...a) }
    drive(r.before[0], r.before.at(-1), true)
    for (let i = 0; i < 40 && firstIds().at(-1) !== r.before[0]; i++) await sleep(150)
    delete combat.updateEmbeddedDocuments
    r.batches = batches
    r.after = firstIds()
    r.sorts = combat.turns.filter(c => c.initiative === 1).map(c => c.getFlag('pumpkin-coach', 'combatSort') ?? null)
    const drawnFirst = () => [...document.querySelectorAll('#combat li.combatant')].map(li => li.dataset.combatantId).slice(0, r.after.length)
    await globalThis.__pcUntil(() => JSON.stringify(drawnFirst()) === JSON.stringify(r.after), 5000)
    r.domFirst = drawnFirst()
    // Across sides, and onto a row not rolled: refused, with the warning, and nothing written.
    const warned = []
    const warn = ui.notifications.warn
    ui.notifications.warn = (m, ...rest) => { warned.push(String(m)); return warn.call(ui.notifications, m, ...rest) }
    const snapshot = () => JSON.stringify(combat.turns.map(c => `${c.id}:${c.initiative}:${c.getFlag('pumpkin-coach', 'combatSort') ?? ''}`))
    const was = snapshot()
    drive(cid.Foe, r.after[0], false)
    await sleep(1000)
    r.crossUnchanged = snapshot() === was
    drive(r.after[0], cid.Unrolled, true)
    await sleep(1000)
    r.anchorUnchanged = snapshot() === was
    ui.notifications.warn = warn
    r.warned = warned.filter(m => m === 'PUMPKINCOACH.Initiative.DragSide').length
    // Once the fight has started, a reorder keeps the turn on whoever had it.
    await combat.startCombat()
    await sleep(400)
    const side = firstIds()
    await combat.update({ turn: 1 })
    await sleep(300)
    const active = combat.combatant?.id
    r.activeBefore = active === combat.turns[1].id
    drive(combat.turns[0].id, side.at(-1), true)
    for (let i = 0; i < 40 && !(combat.turns[0]?.id === active && combat.combatant?.id === active); i++) await sleep(150)
    r.activeKept = combat.combatant?.id === active && combat.turn === 0
    r.tag = tag
    return r
  }, { combatId, cid, tag })
  p.check(drag.rolledDraggable && drag.unrolledDraggable !== 'true', 'a rolled row is draggable for the GM and one not rolled is not', { rolled: drag.rolledDraggable, unrolled: drag.unrolledDraggable })
  p.check(drag.after.length === drag.before.length && drag.after.at(-1) === drag.before[0] && drag.batches === 1,
    "a drag moves a row to its side's end in one write", { before: drag.before.length, moved: drag.after.at(-1) === drag.before[0], batches: drag.batches })
  p.check(JSON.stringify(drag.sorts) === JSON.stringify(drag.sorts.map((_, i) => (i + 1) * 10)), 'the drop numbers the whole side', drag.sorts)
  p.check(JSON.stringify(drag.domFirst) === JSON.stringify(drag.after), 'the drawn rows follow the order written', { dom: drag.domFirst.length, turns: drag.after.length })
  p.check(drag.crossUnchanged && drag.anchorUnchanged && drag.warned === 2, 'a drop across sides or onto a row not rolled is refused with a warning, and writes nothing', { cross: drag.crossUnchanged, anchor: drag.anchorUnchanged, warned: drag.warned })
  p.check(drag.activeBefore && drag.activeKept, 'a reorder once the fight has started keeps the turn on whoever had it', { before: drag.activeBefore, kept: drag.activeKept })

  // A roll after the drag (combat.mjs rollInitiative, initiative-rules.mjs arrivalSorts; Foundry review #8:
  // an arrival read as sort 0 and landed anywhere on a dragged side, often at its top). A friend joining
  // the fight, rolled to succeed (a 10 against WITS 12), goes last on the first side, one step (10) past its
  // highest number. A Princess of that side whose turn it is not, rolled again to fail (a 20), goes to the
  // last side, which nobody has dragged, with 0, in id order there. Lucky keeps her place for check 7.
  const joined = await gm.evaluate(async ({ combatId, sceneId, tag }) => {
    const scene = game.scenes.get(sceneId)
    const a = await CONFIG.Actor.documentClass.create({ name: `${tag} Latecomer`, type: 'character', system: { virtues: { wits: { value: 12 } } }, prototypeToken: { disposition: 1 } })
    const [t] = await scene.createEmbeddedDocuments('Token', [await a.getTokenDocument({ x: 1200, y: 100 })])
    const [c] = await game.combats.get(combatId).createEmbeddedDocuments('Combatant', [{ actorId: a.id, tokenId: t.id, sceneId }])
    return c.id
  }, { combatId, sceneId: made.sceneId, tag })
  const late = await withDice(gm, 0.5, () => gm.evaluate(async ({ combatId, id }) => {
    const combat = game.combats.get(combatId)
    const sortOf = c => c.getFlag('pumpkin-coach', 'combatSort') ?? null
    const top = Math.max(0, ...combat.combatants.filter(c => c.initiative === 1).map(c => sortOf(c) ?? 0))
    await combat.rollInitiative([id])
    const c = combat.combatants.get(id)
    return { init: c.initiative, sort: sortOf(c), top, last: combat.turns.filter(t => t.initiative === 1).at(-1)?.id === id }
  }, { combatId, id: joined }))
  p.check(late.init === 1 && late.top >= 10 && late.last && late.sort === late.top + 10, "a friend rolled into the fight after the drag goes last on the first side, one step past the side's highest number", late)
  const moved = await withDice(gm, 0.001, () => gm.evaluate(async ({ combatId, cid }) => {
    const combat = game.combats.get(combatId)
    const sortOf = c => c.getFlag('pumpkin-coach', 'combatSort') ?? null
    const id = [cid.Pass, cid.Neutral].find(id => id !== combat.combatant?.id)
    const was = sortOf(combat.combatants.get(id))
    await combat.rollInitiative([id])
    const c = combat.combatants.get(id)
    const last = combat.turns.filter(t => t.initiative === -1).map(t => t.id)
    return { init: c.initiative, was, sort: sortOf(c), last: last.length, inLast: last.includes(id), byId: JSON.stringify(last) === JSON.stringify([...last].sort((a, b) => (a > b ? 1 : -1))) }
  }, { combatId, cid }))
  p.check(moved.init === -1 && moved.was > 0 && moved.sort === 0 && moved.inLast && moved.last >= 2 && moved.byId,
    'a Princess of the dragged side rolled again to fail goes to the last side with 0, in id order there', moved)

  // 7. Two Actions show on her first turn only.
  const marks = await gm.evaluate(async ({ combatId, id }) => {
    const sleep = globalThis.__pcSleep
    const combat = game.combats.get(combatId)
    const marked = async () => {
      ui.combat.viewed = combat
      await ui.combat.render({ force: true })
      await sleep(300)
      return Boolean(document.querySelector(`#combat li.combatant[data-combatant-id="${id}"] .pc-two-actions`))
    }
    const at = combat.turns.findIndex(c => c.id === id)
    await combat.update({ round: 1, turn: at })
    const onHerTurn = await marked()
    await combat.update({ round: 1, turn: at + 1 })
    const afterHerTurn = await marked()
    await combat.update({ round: 2, turn: 0 })
    const roundTwo = await marked()
    return { onHerTurn, afterHerTurn, roundTwo }
  }, { combatId, id: cid.Lucky })
  p.check(marks.onHerTurn && !marks.afterHerTurn && !marks.roundTwo, 'Two Actions stay on her row through her first turn and go once it has passed', marks)

  // 8. Another client reads the same order off the documents.
  const order = async (page) => page.evaluate((combatId) => game.combats.get(combatId).turns.map(c => c.id), combatId)
  const gmOrder = await order(gm)
  const plOrder = await until(pl, ({ combatId, want }) => JSON.stringify(game.combats.get(combatId).turns.map(c => c.id)) === JSON.stringify(want), { combatId, want: gmOrder }, { timeout: 8000 })
  p.check(Boolean(plOrder), "a player's client reads the GM's order", short(String(plOrder)))

  // 9. Asking for initiative (combat/initiative-prompt.mjs; the user's ask and answers, 2026-12-08): a
  // combat of its own on the same scene, a Princess at a time added by the GM. Her player's client asks;
  // the GM's does not while her player is on.
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'initiative-prompt', true))
  const ASK = '.application.pc-initiative-ask'
  const asking = page => page.evaluate((sel) => [...document.querySelectorAll(sel)].map(d => d.querySelector('.pc-callout')?.textContent ?? ''), ASK)
  const prompt = await gm.evaluate(async ({ sceneId, tag, playerId }) => {
    const scene = game.scenes.get(sceneId)
    const combat = await CONFIG.Combat.documentClass.create({ scene: sceneId })
    const actors = {}
    for (const [key, owned, x] of [['AskOne', true, 100], ['AskTwo', true, 200], ['AskThree', true, 300], ['AskFour', true, 400], ['AskAway', false, 500], ['AskShy', true, 600], ['AskDone', true, 700], ['AskOff', true, 800]]) {
      const a = await CONFIG.Actor.documentClass.create({ name: `${tag} ${key}`, type: 'character', system: { virtues: { wits: { value: 12 } } }, ...(owned ? { ownership: { default: 0, [playerId]: 3 } } : {}), prototypeToken: { disposition: 1 } })
      const [t] = await scene.createEmbeddedDocuments('Token', [await a.getTokenDocument({ x, y: 400 })])
      actors[key] = { actorId: a.id, tokenId: t.id, sceneId }
    }
    const foe = await CONFIG.Actor.documentClass.create({ name: `${tag} AskFoe`, type: 'npc', system: { save: { value: 10 } }, prototypeToken: { disposition: -1 } })
    const [ft] = await scene.createEmbeddedDocuments('Token', [await foe.getTokenDocument({ x: 900, y: 400 })])
    actors.AskFoe = { actorId: foe.id, tokenId: ft.id, sceneId }
    // The curse that puts her first, and an Ailment on WITS beside it.
    const cursed = await CONFIG.Actor.documentClass.create({ name: `${tag} AskCursed`, type: 'character', system: { virtues: { wits: { value: 12 } }, ailments: { befuddled: true }, curses: [11] }, ownership: { default: 0, [playerId]: 3 }, prototypeToken: { disposition: 1 } })
    const [ct] = await scene.createEmbeddedDocuments('Token', [await cursed.getTokenDocument({ x: 1000, y: 400 })])
    actors.AskCursed = { actorId: cursed.id, tokenId: ct.id, sceneId }
    return { combatId: combat.id, actors }
  }, { sceneId: made.sceneId, tag, playerId: player.id })
  p.cleanup(() => gm.evaluate((id) => game.combats.get(id)?.delete(), prompt.combatId))
  const add = (keys, extra = {}) => gm.evaluate(async ({ combatId, specs }) => {
    const made = await game.combats.get(combatId).createEmbeddedDocuments('Combatant', specs)
    return made.map(c => c.id)
  }, { combatId: prompt.combatId, specs: keys.map(k => ({ ...prompt.actors[k], ...(extra[k] ?? {}) })) })
  const initiativeOf = id => gm.evaluate(({ combatId, id }) => game.combats.get(combatId)?.combatants.get(id)?.initiative ?? null, { combatId: prompt.combatId, id })
  const named = (texts, ...keys) => texts.length === 1 && keys.every(k => texts[0].includes(`${tag} ${k}`))

  // Roll: her initiative rolled on her client (a 10 against WITS 12 succeeds), its card posted, the window closed.
  const [oneId] = await add(['AskOne'])
  const askedOne = await until(pl, (sel) => document.querySelectorAll(sel).length > 0, ASK, { timeout: 10000 })
  const oneTexts = await asking(pl)
  const gmQuiet = await asking(gm)
  const rolledOne = await withDice(pl, 0.5, async () => {
    await pl.locator(`${ASK} button[data-action="roll"]`).first().click()
    return until(gm, ({ combatId, id }) => game.combats.get(combatId)?.combatants.get(id)?.initiative === 1, { combatId: prompt.combatId, id: oneId }, { timeout: 10000 })
  })
  const oneCard = await until(gm, (actorId) => game.messages.contents.some(m => m.getFlag('pumpkin-coach', 'card')?.name === 'initiative' && m.speaker?.actor === actorId), prompt.actors.AskOne.actorId, { timeout: 8000 })
  const oneGone = await until(pl, (sel) => !document.querySelector(sel), ASK, { timeout: 8000 })
  p.check(Boolean(askedOne) && named(oneTexts, 'AskOne') && gmQuiet.length === 0 && Boolean(rolledOne) && Boolean(oneCard) && Boolean(oneGone),
    'a Princess added to a combat asks her player alone; Roll rolls her initiative, posts its card and closes the window', { oneTexts, gm: gmQuiet.length, rolled: Boolean(rolledOne), card: Boolean(oneCard), gone: Boolean(oneGone) })

  // Later: the window closes and she stays unrolled, under the tracker's roll button.
  const [twoId] = await add(['AskTwo'])
  await until(pl, (sel) => document.querySelectorAll(sel).length > 0, ASK, { timeout: 10000 })
  await pl.locator(`${ASK} button[data-action="later"]`).first().click()
  const twoGone = await until(pl, (sel) => !document.querySelector(sel), ASK, { timeout: 8000 })
  await pl.waitForTimeout(scaled(500))
  const twoInit = await initiativeOf(twoId)
  p.check(Boolean(twoGone) && twoInit === null, 'Later closes the window and leaves her unrolled', { gone: Boolean(twoGone), initiative: twoInit })

  // Two added together: one window naming both; the GM's Roll All closes it.
  const pairIds = await add(['AskThree', 'AskFour'])
  const pairAsked = await until(pl, (sel) => document.querySelectorAll(sel).length > 0, ASK, { timeout: 10000 })
  await pl.waitForTimeout(scaled(600))
  const pairTexts = await asking(pl)
  await withDice(gm, 0.5, () => gm.evaluate((id) => game.combats.get(id).rollAll(), prompt.combatId))
  const pairGone = await until(pl, (sel) => !document.querySelector(sel), ASK, { timeout: 8000 })
  const pairInit = await Promise.all(pairIds.map(initiativeOf))
  p.check(Boolean(pairAsked) && named(pairTexts, 'AskThree', 'AskFour') && Boolean(pairGone) && pairInit.every(i => i === 1),
    "two Princesses added together are asked about in one window, which the GM's Roll All closes", { pairTexts, gone: Boolean(pairGone), pairInit })

  // Her players all away: the active GM is asked, and the player is not.
  await add(['AskAway'])
  const awayAsked = await until(gm, (sel) => document.querySelectorAll(sel).length > 0, ASK, { timeout: 10000 })
  const awayTexts = await asking(gm)
  const awayPlayer = await asking(pl)
  await gm.locator(`${ASK} button[data-action="later"]`).first().click()
  await until(gm, (sel) => !document.querySelector(sel), ASK, { timeout: 8000 })
  p.check(Boolean(awayAsked) && named(awayTexts, 'AskAway') && awayPlayer.length === 0,
    'a Princess none of whose players is on asks the GM, and nobody else', { awayTexts, player: awayPlayer.length })

  // The curse that puts her first: the window says she needs no roll, and gives no Ailment line for her
  // WITS, which the roll never tests (combat.mjs rollInitiative; Foundry review #10). Read in the page, so
  // the curse's name, the GM's row's, is never printed.
  await add(['AskCursed'])
  const cursedAsked = await until(pl, (sel) => document.querySelectorAll(sel).length > 0, ASK, { timeout: 10000 })
  const cursedAsk = await pl.evaluate(({ sel, name }) => {
    const d = document.querySelector(sel)
    const [before, after] = game.i18n.format('PUMPKINCOACH.Initiative.AskCursed', { name, curse: '\u0001' }).split('\u0001')
    const lines = [...(d?.querySelectorAll('.pc-cursed-first') ?? [])].map(e => e.textContent.trim())
    return { lines: lines.length, worded: lines.length === 1 && lines[0].startsWith(before) && lines[0].endsWith(after), ailing: d?.querySelectorAll('.pc-ailing:not(.pc-cursed-first)').length ?? -1 }
  }, { sel: ASK, name: `${tag} AskCursed` })
  await pl.locator(`${ASK} button[data-action="later"]`).first().click()
  await until(pl, (sel) => !document.querySelector(sel), ASK, { timeout: 8000 })
  p.check(Boolean(cursedAsked) && cursedAsk.worded && cursedAsk.ailing === 0,
    'a Princess whose curse puts her first is told she needs no roll, with no Ailment line', cursedAsk)

  // Nobody is asked about an NPC, a hidden combatant or one already rolled.
  await add(['AskFoe', 'AskShy', 'AskDone'], { AskShy: { hidden: true }, AskDone: { initiative: 1 } })
  await pl.waitForTimeout(scaled(1500))
  const quiet = { player: (await asking(pl)).length, gm: (await asking(gm)).length }
  p.check(quiet.player === 0 && quiet.gm === 0, 'an NPC, a hidden combatant and one already rolled ask nobody', quiet)

  // The setting off: nobody is asked.
  await gm.evaluate(() => game.settings.set('pumpkin-coach', 'initiative-prompt', false))
  await add(['AskOff'])
  await pl.waitForTimeout(scaled(1500))
  const off = { player: (await asking(pl)).length, gm: (await asking(gm)).length }
  p.check(off.player === 0 && off.gm === 0, 'with the setting off, a Princess added to a combat asks nobody', off)
  await pl.waitForTimeout(scaled(200))
} catch (err) {
  await p.threw(err)
}
await p.finish()
