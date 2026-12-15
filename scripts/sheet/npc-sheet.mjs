/* global foundry, game */
/**
 * The sheet of anyone who is not a Princess (`npc`): one page of the SAVE (tested as a Princess's
 * Virtues are; the core book gives monsters this one stat and no Virtues), Heart Points, armor,
 * level, the Ailments and the curses (curses.mjs), the Gift Dice the GM gives them, what they carry
 * and can do, and notes. Its rolls and cards are the Princess sheet's (rolls.mjs). Their magic works
 * as hers (the maintainer's ruling, 2026-12-04; docs/design.md, Magic for anyone who is no Princess):
 * their things list holds things and spells together, each row as her Purse draws it (item-rows.mjs),
 * cast, recharged and written into a grimoire by the same code (magic.mjs), through the same actions
 * (sheet-actions.mjs).
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { bySortThenName } from '../chargen/order.mjs'
import { AILMENTS, GIFT_DICE, ITEM_TYPES, MAX_GIVEN_GIFT, dieGlyph, givenGiftOf, hasExtra, rollFormula } from '../system-fields.mjs'
import { countPlan, extraTogglePatch, giftKeys } from './dice-track.mjs'
import { saveTest } from './rolls.mjs'
import { bindCurseTicks, cursesView } from './curses.mjs'
import { applyTooltips, tipKey } from './tooltips.mjs'
import { PlainSheetMixin, proseView } from './plain-sheet.mjs'
import { grimoiresOf, writeIn } from './magic.mjs'
import { takesPages } from './magic-rules.mjs'
import { magicRow, ownerDiceMarks } from './item-rows.mjs'
import { ROMAN, diceCount } from './print-layout.mjs'
import { curseRoll, curseShare, editable, itemCast, itemCreateOf, itemDelete, itemEdit, itemInto, itemPost, itemRecharge, itemRoll, openImport, rollD20, rowItem } from './sheet-actions.mjs'
import { pickPortrait } from '../portraits/picker.mjs'
import { setPortrait } from '../portraits/set-portrait.mjs'
import { mayShowPortrait, showPortrait } from '../portraits/show.mjs'

const { ActorSheetV2 } = foundry.applications.sheets
const L = k => game.i18n.localize(k)
const F = (k, data) => game.i18n.format(k, data)

/**
 * The Item types the sheet takes: every one of the system's (a thing, a feature, a spell; the
 * maintainer's ruling, 2026-12-04: monsters and NPCs hold spells, relics and magic things). Review #6
 * had refused a spell, which then had no row; its things list shows spells now. Named one by one, so
 * a type added later is not taken unseen.
 */
const NPC_TYPES = [ITEM_TYPES.gear, ITEM_TYPES.feature, ITEM_TYPES.spell]

export class NpcSheet extends PlainSheetMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ['pc-npc-sheet', 'pc-theme-default'],
    position: { width: 560, height: 640 },
    actions: {
      rollSave: editable(NpcSheet.#onRollSave),
      rollD20: editable(rollD20),
      itemCreate: editable(itemCreateOf(NPC_TYPES)),
      itemEdit,
      itemDelete: editable(itemDelete),
      itemPost: editable(itemPost),
      itemRoll: editable(itemRoll),
      itemCast: editable(itemCast),
      itemRecharge: editable(itemRecharge),
      itemInto: editable(itemInto),
      curseRoll: editable(curseRoll),
      curseShare: editable(curseShare),
      extraToggle: editable(NpcSheet.#onExtraToggle),
      editPortrait: editable(NpcSheet.#onEditPortrait),
      showPortrait: NpcSheet.#onShowPortrait,
      openImport
    }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/npc-sheet.hbs`, scrollable: [''] }
  }

  /**
   * The GM's number of Gift Dice is held to 0 to 4 and written only by a Game Master (a crafted form
   * from anyone else is dropped); lowered, the ticks of the boxes past it go with it. The GM's grant
   * of the extra die is a Game Master's alone too: no field of the form carries it (the toggle is an
   * action), so one a crafted form from anyone else carries is dropped.
   * A change dropped here or in _processFormData is drawn back when no update redraws the sheet
   * (plain-sheet.mjs, form-numbers.mjs submitRestoring). Both guards run, whatever the first found.
   */
  _refusedSubmit (form, submitData) {
    const given = this.#guardGiven(form, submitData)
    const extra = this.#guardExtra(submitData)
    return given || extra
  }

  /**
   * The guard on the GM's grant of the extra die (the maintainer's ruling, 2026-12-04; docs/design.md,
   * Magic for anyone who is no Princess): whether it dropped one a user who is no Game Master sent.
   */
  #guardExtra (submitData) {
    if (game.user.isGM || foundry.utils.getProperty(submitData, 'system.extraDice') === undefined) return false
    foundry.utils.deleteProperty(submitData, 'system.extraDice')
    return true
  }

  /**
   * The guard above: whether it dropped a change the user made (a number not a GM's, or past 4). It
   * compares what was typed in the box, not the submit's number: core's clean has already held that
   * to 0 to 4 (a 9 arrives as 4), so at 4 a typed 9 would otherwise look unchanged and stay drawn.
   * The rule is the one both sheets share (dice-track.mjs countPlan); the number never unticks the
   * extra box, which stands apart from it.
   */
  #guardGiven (form, submitData) {
    const sent = foundry.utils.getProperty(submitData, 'system.giftDiceGiven')
    const plan = countPlan({
      sent,
      typed: form?.elements?.['system.giftDiceGiven']?.value ?? sent,
      stored: givenGiftOf(this.actor._source.system),
      max: MAX_GIVEN_GIFT,
      allowed: game.user.isGM,
      keys: GIFT_DICE.slice(0, MAX_GIVEN_GIFT)
    })
    if (!plan) return false
    if (plan.drop) foundry.utils.deleteProperty(submitData, 'system.giftDiceGiven')
    else {
      foundry.utils.setProperty(submitData, 'system.giftDiceGiven', plan.write)
      for (const k of plan.untick) foundry.utils.setProperty(submitData, `system.giftDice.${k}`, false)
    }
    return plan.refused
  }

  async _prepareContext (options) {
    const context = await super._prepareContext(options)
    const actor = this.actor
    const source = actor.system._source
    // Their Gift Dice (dice-track.mjs giftKeys: the GM's number, and the extra one Robes & Hats give).
    const keys = giftKeys(actor)
    const facts = { herDice: ownerDiceMarks(actor.system, keys), sapped: Boolean(actor.system.sapped), grimoire: grimoiresOf(actor).length > 0, word: L }
    const row = i => {
      const magic = magicRow(i, facts)
      return {
        ...magic,
        id: i.id,
        name: i.name,
        img: i.img,
        quantity: Number(i.system.quantity) || 0,
        counted: i.type === ITEM_TYPES.gear,
        formula: rollFormula(i.system.roll),
        die: dieGlyph(i.system.roll),
        spent: magic.scrollSpent
      }
    }
    const rows = (...types) => actor.items.filter(i => types.includes(i.type)).sort(bySortThenName(game.i18n.lang)).map(row)
    const things = rows(ITEM_TYPES.gear, ITEM_TYPES.spell)
    return {
      ...context,
      actor,
      source,
      editable: this.isEditable,
      limited: !actor.testUserPermission(game.user, 'OBSERVER'),
      // Show to all under their picture: a Game Master, or their owner (portraits/show.mjs).
      canShowPortrait: mayShowPortrait(actor),
      ailments: AILMENTS.map(key => ({ key, label: L(`PUMPKINCOACH.Sheet.Ailment.${key}`), checked: Boolean(source.ailments[key]) })),
      curses: cursesView(actor, { editable: this.isEditable, npc: true }),
      magic: this.#magicView(source, keys),
      lists: [
        // Things and spells together, as her Purse lists them; its controls column is wider while any row casts.
        { type: ITEM_TYPES.gear, label: 'PUMPKINCOACH.Npc.Things', add: 'PUMPKINCOACH.Npc.AddThing', rows: things, magic: things.some(r => r.cast || r.recharge || r.into || r.scrollSpent) },
        { type: ITEM_TYPES.feature, label: 'PUMPKINCOACH.Npc.Features', add: 'PUMPKINCOACH.Sheet.Special.Add', rows: rows(ITEM_TYPES.feature), magic: false }
      ],
      notes: await proseView(actor, source.notes)
    }
  }

  /**
   * The Gift Dice block: shown while they have Gift Dice or are Sapped, and always to a Game Master,
   * who sets how many (docs/design.md, Magic for anyone who is no Princess); null when hidden. Each
   * box is ticked and unticked by hand: they have no Rest, so the GM gives a die back by unticking it.
   *
   * The extra die, as her sheet draws hers (the maintainer's ruling, 2026-12-04: a GM-only "+" on their
   * row, for a fifth die by the GM's word): a Game Master who may edit them gets the "+" after the last
   * die while they have no extra (at 0 given too: the extra stands apart from the number, as hers does
   * from her level, and Robes & Hats already give a lone extra at 0), and the "−" on the granted box.
   * Robes & Hats with no grant lock it, with no toggle; a grant over them shows the "−", as on her sheet.
   * Anyone else sees the box only while they have it, and no toggle.
   */
  #magicView (source, keys) {
    const gm = game.user.isGM
    const sapped = Boolean(source.sapped)
    if (!gm && !keys.length && !sapped) return null
    const grants = gm && this.isEditable
    const granted = Boolean(source.extraDice?.gift)
    const fromItem = !granted && Boolean(this.actor.system.extraDice?.fromItem)
    const extraKey = GIFT_DICE[MAX_GIVEN_GIFT]
    const dice = keys.map((key, i) => {
      const extra = key === extraKey
      const checked = Boolean(source.giftDice?.[key])
      // What a click does, from the box's state (the user's words, 2026-12-10), then where an extra die is
      // from: tips by id, so the sheet-tooltips preference governs them (applyTooltips; Foundry review #12).
      const tip = checked ? 'dieSpent' : 'dieAvailable'
      return {
        key,
        extra,
        label: extra ? L('PUMPKINCOACH.Sheet.Extra') : ROMAN[i],
        checked,
        locked: extra && fromItem,
        take: extra && granted && grants,
        tip,
        tipText: extra ? `${L(tipKey(tip))} ${L(fromItem ? 'PUMPKINCOACH.Npc.ExtraFromItem' : 'PUMPKINCOACH.Npc.ExtraGiven')}` : ''
      }
    })
    return {
      gm,
      given: givenGiftOf(source),
      max: MAX_GIVEN_GIFT,
      dice,
      // How many are free and spent, beside the heading, as on her sheet (the user's ask, 2026-12-10).
      count: diceCount(dice, F),
      give: grants && !hasExtra(this.actor.system, 'gift'),
      sapped
    }
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    // The curses' tips (the GM's words) and ticks, as on the Princess sheet.
    applyTooltips(this.element)
    bindCurseTicks(this)
  }

  /**
   * A dropped Item, in core's order: only an owner's drop counts, and one of the actor's own Items is
   * sorted by core. A spell dropped onto a grimoire's or a magic thing's row is written into its
   * pages first, as on her Purse (magic.mjs writeIn, which holds where it may come from). Any other is
   * taken as one of the system's types (NPC_TYPES), as core takes it.
   */
  async _onDropItem (event, item) {
    if (!this.actor.isOwner) return null
    const onto = rowItem(this.actor, event?.target)
    if (item.type === ITEM_TYPES.spell && takesPages(onto)) return writeIn(onto, item)
    if (this.actor.uuid === item.parent?.uuid) return super._onDropItem(event, item)
    if (!NPC_TYPES.includes(item.type)) return null
    return super._onDropItem(event, item)
  }

  static #onRollSave () {
    return saveTest(this.actor, { from: this })
  }

  /** Show to all: their portrait on every other user's screen (portraits/show.mjs). */
  static #onShowPortrait (event) {
    event.preventDefault()
    return showPortrait(this.actor)
  }

  /**
   * The picture opens the Princess's portrait picker (the user's ask, 2026-12-15; portraits/picker.mjs): Lydia
   * Comer's gallery, the GM's folder, the game-icons, an address and Browse. A pick sets their token's picture
   * too, as hers does (set-portrait.mjs). No party shares their pictures, so nothing is taken.
   */
  static #onEditPortrait (event) {
    event.preventDefault()
    return pickPortrait({ current: this.actor.img, from: this, onPick: src => setPortrait(this.actor, src) })
  }

  /**
   * The GM's grant of their extra Gift Die (the maintainer's ruling, 2026-12-04; docs/design.md, Magic
   * for anyone who is no Princess), her sheet's extraToggle ported: a Game Master's alone, so a forged
   * button pressed by anyone else does nothing. Given unspent; taken away, its tick goes with it, as
   * the ticks past a lowered number do, so a die given again later comes unspent. While Robes & Hats
   * still give the box, it stays through the change, and so does its tick (dice-track.mjs
   * extraTogglePatch, her toggle's too).
   */
  static #onExtraToggle () {
    if (!game.user.isGM) return undefined
    return this.actor.update(extraTogglePatch(this.actor.system.extraDice, 'gift'))
  }
}
