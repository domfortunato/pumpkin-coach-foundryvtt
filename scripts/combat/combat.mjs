/* global CONFIG, CONST, document, foundry, game, Hooks, ui */
/**
 * The combat tracker: initiative as the book has it (core page 50), spoken by Foundry's tracker. Air
 * Bladder's tracker (its module/combat.js), ported whole with the WITS test in place of its DEX save
 * (the user's ask, 2026-12-07; docs/design.md, The combat tracker). The rules are pure, in
 * initiative-rules.mjs:
 *
 * - Every Princess, and anyone on a friendly token, tests for initiative when it is rolled: a Princess
 *   her WITS, anyone else the SAVE (the user's pick). A success acts first, a failure acts last, the
 *   enemies in between; they roll nothing and post no card. A natural 1 gives two Actions on her first
 *   turn, said on the card and on her row in the tracker. An Ailment on WITS makes it disadvantage
 *   (the user's pick: no dialog, so Roll All stays one press), and the card names it. A Princess with
 *   the curse that puts her first acts first with no roll, and the card names the curse.
 * - The GM drags rows within a side to set their order (`combatSort`); changing sides is a new roll,
 *   and a roll that brings someone onto a side the GM has ordered puts them last there.
 *   A player who owns a combatant may write its initiative and flags, as core allows: the drag's
 *   GM-only gate is a gesture, not a wall (Air Bladder's accepted deviation, review #13 there).
 *
 * Kept from Air Bladder: the one batched write and one dice sound for a set (core's own shape,
 * documents/combat.mjs rollInitiative, overridden rather than patched after super), a public card
 * whatever the message mode (initiative is table information; a hidden combatant's card is whispered
 * to the GMs), the side as a word with a divider where core shows a number, and the order guard
 * against Dice So Nice's initiative mask. Left out: its monster names in the reader's language (this
 * system has no such names) and its DEX 0 rule (the book has none here). The card is this system's
 * own (roll-cards.mjs `initiative`), drawn again in each reader's language like every roll card.
 */
import { FLAG_SCOPE, SYSTEM_PATH } from '../constants.mjs'
import { COMBAT_SORT, SIDE_VALUE, TWO_ACTIONS, arrivalSorts, compareCombatants, dropOrder, initiativeResult, initiativeSide, showsTwoActions, testsInitiative } from './initiative-rules.mjs'
import { D20, d20Outcome } from '../sheet/attack.mjs'
import { ailmentHint } from '../sheet/damage.mjs'
import { actsFirstCurse } from '../sheet/cursed.mjs'
import { postedCard, rollCard, withBadges } from '../sheet/roll-cards.mjs'

/** Whether a combatant tests for initiative: a Princess, or anyone on a friendly token (initiative-rules.mjs). */
export const testsFor = combatant => testsInitiative(
  { type: combatant?.actor?.type, disposition: combatant?.token?.disposition },
  CONST.TOKEN_DISPOSITIONS.FRIENDLY
)

/** Who speaks a combatant's card: core's speaker for its actor and token, under the combatant's name. */
const speakerFor = combatant => foundry.documents.ChatMessage.implementation.getSpeaker({ actor: combatant.actor, token: combatant.token, alias: combatant.name })

/**
 * The test a combatant makes: a Princess her WITS, with disadvantage while an Ailment weighs on it
 * (damage.mjs ailmentHint, which says nothing while Damage and Wounds is off); anyone else the SAVE.
 */
const testOf = actor => {
  if (actor?.type === 'character') {
    const ailing = ailmentHint(actor, ['wits']).keys.length > 0
    return { virtue: 'wits', value: Number(actor.system.virtues?.wits?.value) || 0, mode: ailing ? 'disadvantage' : 'normal', ailment: ailing ? 'befuddled' : null }
  }
  return { virtue: 'save', value: Number(actor?.system?.save?.value) || 0, mode: 'normal', ailment: null }
}

export class PumpkinCombat extends foundry.documents.Combat {
  /**
   * Initiative for the ids given, in one pass: core's shape (documents/combat.mjs rollInitiative), with
   * the same owner skip (a player rolls her own), one batched write with `turnEvents: false` and
   * `updateTurn` honoured, and one dice sound for the set; what changes is what the numbers mean. A
   * combatant not rolled keeps null, which the tracker shows last with its roll button.
   * @override
   */
  async rollInitiative (ids, { formula = null, updateTurn = true, messageMode, messageOptions = {} } = {}) {
    ids = typeof ids === 'string' ? [ids] : ids
    // Core's own shim for the old option (documents/combat.mjs, {since: 14, until: 16}): without it a
    // caller's `rollMode` would be merged into the message data, pruned, and the card posted public.
    if ('rollMode' in messageOptions) {
      foundry.utils.logCompatibilityWarning('The rollMode option of Combat#rollInitiative messageOptions is' +
        ' deprecated in favor of the `messageMode` option, a string key of CONFIG.ChatMessage.modes', { since: 14, until: 16 })
      messageMode = foundry.dice.Roll._mapLegacyRollMode(messageOptions.rollMode)
      delete messageOptions.rollMode
    }
    const Message = foundry.documents.ChatMessage.implementation
    const updates = []
    const messages = []
    for (const id of ids) {
      const combatant = this.combatants.get(id)
      if (!combatant?.isOwner) continue
      const twoActionsPath = `flags.${FLAG_SCOPE}.${TWO_ACTIONS}`
      // The enemies roll nothing and post nothing: a card for no roll says nothing.
      if (!testsFor(combatant)) {
        updates.push({ _id: id, initiative: SIDE_VALUE.enemies, [twoActionsPath]: false })
        continue
      }
      // Public whatever the user's message mode (Air Bladder's ruling, 2026-09-06: the sides are the turn
      // order, which the table sees), unless the caller names one; a hidden combatant's goes to the GMs.
      const mode = messageMode ?? (combatant.hidden ? 'gm' : 'public')
      const actor = combatant.actor
      const curse = actor?.type === 'character' ? actsFirstCurse(actor) : null
      if (curse) {
        const result = initiativeResult({}, { curse: true })
        updates.push({ _id: id, initiative: result.initiative, [twoActionsPath]: false })
        const { html, flag } = await postedCard('initiative', withBadges(actor, 'initiative', { curse }))
        messages.push(Message.applyMode(foundry.utils.mergeObject({ author: game.user.id, speaker: speakerFor(combatant), content: html, flags: { [FLAG_SCOPE]: { card: flag } } }, messageOptions), mode))
        continue
      }
      const test = testOf(actor)
      const roll = combatant.getInitiativeRoll(formula ?? D20[test.mode])
      await roll.evaluate()
      const outcome = d20Outcome(roll.total, test.value)
      const result = initiativeResult(outcome)
      updates.push({ _id: id, initiative: result.initiative, [twoActionsPath]: result.twoActions })
      const data = { ...test, total: roll.total, success: outcome.success, natural: outcome.natural }
      const { flavor, flag } = await rollCard('initiative', withBadges(actor, 'initiative', data))
      const chatData = await roll.toMessage(foundry.utils.mergeObject({
        speaker: speakerFor(combatant),
        flavor,
        // Core's mark of an initiative roll, which Dice So Nice's initiative mask reads (registerCombatOrderGuard).
        // The combatant is named, so spent Pluck can clear its number (chat/pluck-undo.mjs).
        flags: { core: { initiativeRoll: true }, [FLAG_SCOPE]: { card: flag, combatant: combatant.uuid } }
      }, messageOptions), { messageMode: mode, create: false })
      if (messages.some(m => m.rolls?.length)) chatData.sound = null // one dice sound for the set
      messages.push(chatData)
    }
    if (!updates.length) return this
    // An arrival on a side the GM has ordered by drag goes last there; on another side its old drag
    // number is cleared (initiative-rules.mjs arrivalSorts; Foundry review #8).
    const sortPath = `flags.${FLAG_SCOPE}.${COMBAT_SORT}`
    const sorts = arrivalSorts(
      this.combatants.map(c => ({ id: c.id, side: initiativeSide(c.initiative), sort: c.flags?.[FLAG_SCOPE]?.[COMBAT_SORT] })),
      updates.map(u => ({ id: u._id, side: initiativeSide(u.initiative) }))
    )
    for (const u of updates) if (sorts.has(u._id)) u[sortPath] = sorts.get(u._id)
    const updateOptions = { turnEvents: false }
    if (!updateTurn) updateOptions.combatTurn = this.turn
    await this.updateEmbeddedDocuments('Combatant', updates, updateOptions)
    if (messages.length) await Message.create(messages)
    return this
  }

  /**
   * By side (1, 0, -1, then the unrolled), then the GM's drag order, then core's id tiebreak
   * (initiative-rules.mjs compareCombatants). No flag reads 0, so a combat nobody dragged keeps core's order.
   * @override
   */
  _sortCombatants (a, b) {
    return compareCombatants(
      { id: a.id, initiative: a.initiative, sort: a.flags?.[FLAG_SCOPE]?.[COMBAT_SORT] },
      { id: b.id, initiative: b.initiative, sort: b.flags?.[FLAG_SCOPE]?.[COMBAT_SORT] }
    )
  }
}

/**
 * A combatant's own roll goes through its combat's (core's Combatant#rollInitiative writes the bare d20
 * total, which would read as a side: anything above 0 acts first). Core's tracker never calls it; a
 * macro or a module may.
 */
export class PumpkinCombatant extends foundry.documents.Combatant {
  /** @override */
  async rollInitiative (formula) {
    await this.parent?.rollInitiative([this.id], { formula })
    return this
  }
}

/* -------------------------------------------- */
/*  The tracker                                 */
/* -------------------------------------------- */

/** The word on each side's rows, and its divider's label. */
const SIDE_WORD = { first: 'PUMPKINCOACH.Initiative.First', enemies: 'PUMPKINCOACH.Initiative.Enemies', last: 'PUMPKINCOACH.Initiative.Last' }
const SIDE_HEADER = { first: 'PUMPKINCOACH.Initiative.ActFirst', enemies: 'PUMPKINCOACH.Initiative.EnemiesHeader', last: 'PUMPKINCOACH.Initiative.ActLast' }

/**
 * The tracker with words where core shows numbers (CONFIG.ui.combat). Only the tracker part's template
 * is copied (templates/sidebar/combat-tracker.hbs, from core's tracker.hbs, the same in 14.369 and
 * 14.371): each side opens with a divider, a rolled row shows its side's word and no number box, a
 * row not rolled keeps core's roll button, and a Princess with two Actions to come wears a mark. Nothing
 * pins the copy to a core version: compare it with core's at every verified bump.
 */
export class PumpkinCombatTracker extends foundry.applications.sidebar.tabs.CombatTracker {
  /** @override */
  static PARTS = {
    ...super.PARTS,
    tracker: { template: `${SYSTEM_PATH}/templates/sidebar/combat-tracker.hbs`, scrollable: [''] }
  }

  /**
   * The side is read off the stored initiative, not worked out again, so a number typed by hand still
   * lands on a side.
   * @override
   */
  async _prepareTurnContext (combat, combatant, index) {
    const turn = await super._prepareTurnContext(combat, combatant, index)
    turn.side = initiativeSide(combatant.initiative)
    turn.sideWord = turn.side ? game.i18n.localize(SIDE_WORD[turn.side]) : null
    turn.twoActions = showsTwoActions({
      twoActions: combatant.flags?.[FLAG_SCOPE]?.[TWO_ACTIONS] === true,
      side: turn.side,
      started: combat.started,
      round: combat.round,
      turn: combat.turn,
      index
    })
    return turn
  }

  /** The first row of each side carries its divider; a row not rolled has none. @override */
  async _prepareTrackerContext (context, options) {
    await super._prepareTrackerContext(context, options)
    let prev = null
    for (const turn of context.turns ?? []) {
      if (turn.side && turn.side !== prev) turn.sideHeader = game.i18n.localize(SIDE_HEADER[turn.side])
      if (turn.side) prev = turn.side
    }
  }

  /** @override */
  async _onRender (context, options) {
    await super._onRender(context, options)
    this.#bindDragReorder()
  }

  /** The combatant a drag picked up, between dragstart and drop. */
  #dragId = null

  /**
   * The GM's drag to order a side (Air Bladder's ruling, 2026-08-08). A drop writes the side's order
   * in one batch and the render draws it (enforceTurnOrder puts the rows back in the turns' order after
   * every render, so a drag that only moved rows would be undone). The listeners sit on the list,
   * which each render makes again, so none pile up.
   */
  #bindDragReorder () {
    if (!game.user.isGM) return
    const ol = this.element.querySelector('ol.combat-tracker')
    if (!ol) return
    const clearMarks = () => {
      for (const el of ol.querySelectorAll('.pc-drop-above, .pc-drop-below, .pc-dragging')) el.classList.remove('pc-drop-above', 'pc-drop-below', 'pc-dragging')
    }
    ol.addEventListener('dragstart', ev => {
      const row = ev.target.closest?.('li.combatant[draggable="true"]')
      if (!row) return
      this.#dragId = row.dataset.combatantId
      ev.dataTransfer?.setData('text/plain', this.#dragId)
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'
      row.classList.add('pc-dragging')
    })
    ol.addEventListener('dragover', ev => {
      if (!this.#dragId) return
      const row = ev.target.closest?.('li.combatant[data-combatant-id]')
      for (const el of ol.querySelectorAll('.pc-drop-above, .pc-drop-below')) el.classList.remove('pc-drop-above', 'pc-drop-below')
      if (!row || row.dataset.combatantId === this.#dragId) return
      ev.preventDefault() // a drop may land here; whether it is allowed is decided on the drop
      const rect = row.getBoundingClientRect()
      row.classList.add(ev.clientY > rect.top + rect.height / 2 ? 'pc-drop-below' : 'pc-drop-above')
    })
    ol.addEventListener('drop', ev => {
      ev.preventDefault()
      const sourceId = this.#dragId ?? ev.dataTransfer?.getData('text/plain')
      this.#dragId = null
      const row = ev.target.closest?.('li.combatant[data-combatant-id]')
      clearMarks()
      if (sourceId && row) this.#onDropReorder(sourceId, row, ev.clientY)
    })
    ol.addEventListener('dragend', () => {
      this.#dragId = null
      clearMarks()
    })
  }

  /**
   * A drop: refused across sides or onto a row not rolled (changing sides is a new roll), else the
   * side's order written in one batch. The turn stays with whoever had it: core's Combatant
   * _preUpdateOperation works out the turns as they will stand and keeps the turn on the current
   * combatant, with no turn events, for every combatant update (Foundry review #8: a follow-up
   * update here never ran).
   */
  async #onDropReorder (sourceId, targetRow, clientY) {
    const combat = this.viewed
    if (!combat?.combatants.get(sourceId)) return
    const rect = targetRow.getBoundingClientRect()
    const turns = combat.turns.map(c => ({ id: c.id, side: initiativeSide(c.initiative) }))
    const order = dropOrder(turns, sourceId, targetRow.dataset.combatantId, clientY > rect.top + rect.height / 2)
    if (!order) {
      if (sourceId !== targetRow.dataset.combatantId) ui.notifications.warn('PUMPKINCOACH.Initiative.DragSide', { localize: true })
      return
    }
    await combat.updateEmbeddedDocuments('Combatant', order.map(o => ({ _id: o.id, [`flags.${FLAG_SCOPE}.${COMBAT_SORT}`]: o.sort })), { turnEvents: false })
  }
}

/**
 * Put the tracker's rows back in the order the render meant: the dividers made again and each row
 * appended in turn order (append moves a live row, so nothing in it is touched). Does nothing when the
 * rows are in order already.
 */
const enforceTurnOrder = (element, context) => {
  const ol = element?.querySelector?.('ol.combat-tracker')
  if (!ol || !context?.turns?.length) return
  for (const stray of ol.querySelectorAll('.pc-side-divider')) stray.remove()
  for (const turn of context.turns) {
    if (turn.sideHeader) {
      const li = document.createElement('li')
      li.className = 'pc-side-divider'
      li.textContent = turn.sideHeader
      ol.append(li)
    }
    const row = ol.querySelector(`li.combatant[data-combatant-id="${turn.id}"]`)
    if (row) ol.append(row)
  }
}

/**
 * Take the tracker's order back from Dice So Nice (Air Bladder's finding): its initiative mask, a
 * renderCombatTracker hook keyed on messages flagged as initiative rolls, appends every combatant row
 * again in the previous render's order and strands the dividers at the top. Here there is no number
 * to hide, the side's word is the outcome, so only its shuffle is undone. Registered at ready: modules
 * register theirs at init, and hooks run in the order they were registered, so this one runs after it.
 */
export const registerCombatOrderGuard = () => {
  Hooks.on('renderCombatTracker', (_app, element, context) => enforceTurnOrder(element, context))
}

/** The combat and combatant documents and the tracker, set at init (main.mjs). */
export const registerCombat = () => {
  CONFIG.Combat.documentClass = PumpkinCombat
  CONFIG.Combatant.documentClass = PumpkinCombatant
  CONFIG.ui.combat = PumpkinCombatTracker
}
