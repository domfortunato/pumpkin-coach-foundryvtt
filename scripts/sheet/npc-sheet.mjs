/* global foundry, game */
/**
 * The sheet of anyone who is not a Princess (`npc`): one page of the SAVE (tested as a Princess's
 * Virtues are; the core book gives monsters this one stat and no Virtues), Heart Points, armor,
 * level, the Ailments and the curses (curses.mjs), the Gift Dice the GM gives them, what they carry
 * and can do, and notes. Its rolls and cards are the Princess sheet's (rolls.mjs). Their magic works
 * as hers (the maintainer's ruling, 2026-12-04; docs/design.md, Magic for anyone who is no Princess):
 * their things list holds things and spells together, each row as her Purse draws it (item-rows.mjs),
 * cast, recharged and written into a grimoire by the same code (magic.mjs).
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { bySortThenName } from '../chargen/order.mjs'
import { AILMENTS, GIFT_DICE, ITEM_TYPES, MAX_GIVEN_GIFT, givenGiftOf, hasExtra, rollFormula } from '../system-fields.mjs'
import { formNumbers, submitRestoring } from './form-numbers.mjs'
import { countPlan, extraTogglePatch } from './dice-track.mjs'
import { dialogBesideOf, renderSheetFrom } from './host-window.mjs'
import { giftKeys, postItem, rollD20, rollItem, saveTest } from './rolls.mjs'
import { dialogClasses } from './theme.mjs'
import { bindCurseTicks, cursesView, rollCurse } from './curses.mjs'
import { applyTooltips } from './tooltips.mjs'
import { watchMore } from './more-below.mjs'
import { castFrom, grimoiresOf, intoGrimoire, recharge, writeIn } from './magic.mjs'
import { castSource } from './magic-rules.mjs'
import { magicRow, ownerDiceMarks } from './item-rows.mjs'
import { ImportApp } from '../rulebook/import-app.mjs'

const { HandlebarsApplicationMixin } = foundry.applications.api
const { ActorSheetV2 } = foundry.applications.sheets
const L = k => game.i18n.localize(k)

/**
 * The Item types the sheet takes: every one of the system's (a thing, a feature, a spell; the
 * maintainer's ruling, 2026-12-04: monsters and NPCs hold spells, relics and magic things). Review #6
 * had refused a spell, which then had no row; its things list shows spells now. Named one by one, so
 * a type added later is not taken unseen.
 */
const NPC_TYPES = [ITEM_TYPES.gear, ITEM_TYPES.feature, ITEM_TYPES.spell]

/** The Gift Dice boxes' labels, as on her sheet. */
const ROMAN = ['I', 'II', 'III', 'IV']

const editable = fn => function (event, target) {
  if (!this.isEditable) return undefined
  return fn.call(this, event, target)
}

export class NpcSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ['pumpkin-coach', 'pc-npc-sheet', 'pc-themed', 'pc-theme-default', 'themed', 'theme-light'],
    position: { width: 560, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      rollSave: editable(NpcSheet.#onRollSave),
      rollD20: editable(NpcSheet.#onRollD20),
      itemCreate: editable(NpcSheet.#onItemCreate),
      itemEdit: NpcSheet.#onItemEdit,
      itemDelete: editable(NpcSheet.#onItemDelete),
      itemPost: editable(NpcSheet.#onItemPost),
      itemRoll: editable(NpcSheet.#onItemRoll),
      itemCast: editable(NpcSheet.#onItemCast),
      itemRecharge: editable(NpcSheet.#onItemRecharge),
      itemInto: editable(NpcSheet.#onItemInto),
      curseRoll: editable(NpcSheet.#onCurseRoll),
      extraToggle: editable(NpcSheet.#onExtraToggle),
      openImport: NpcSheet.#onOpenImport
    }
  }

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/npc-sheet.hbs`, scrollable: [''] }
  }

  /** The more-below cue's watch (more-below.mjs). */
  #more = null

  /** An emptied number box keeps what it held (form-numbers.mjs). */
  _processFormData (event, form, formData) {
    return formNumbers(this, super._processFormData(event, form, formData))
  }

  /**
   * The GM's number of Gift Dice is held to 0 to 4 and written only by a Game Master (a crafted form
   * from anyone else is dropped); lowered, the ticks of the boxes past it go with it, as her Self-Care
   * dice's do. The GM's grant of the extra die is a Game Master's alone too: no field of the form
   * carries it (the toggle is an action), so one a crafted form from anyone else carries is dropped.
   * A change dropped here or in _processFormData is drawn back when no update redraws the sheet
   * (form-numbers.mjs submitRestoring).
   */
  _processSubmitData (event, form, submitData, options) {
    const given = this.#guardGiven(form, submitData)
    const extra = this.#guardExtra(submitData)
    return submitRestoring(this, () => super._processSubmitData(event, form, submitData, options), given || extra)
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
    const notes = String(source.notes ?? '')
    // Their Gift Dice (rolls.mjs giftKeys: the GM's number, and the extra one Robes & Hats give).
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
      ailments: AILMENTS.map(key => ({ key, label: L(`PUMPKINCOACH.Sheet.Ailment.${key}`), checked: Boolean(source.ailments[key]) })),
      curses: cursesView(actor, { editable: this.isEditable, npc: true }),
      magic: this.#magicView(source, keys),
      lists: [
        // Things and spells together, as her Purse lists them; its controls column is wider while any row casts.
        { type: ITEM_TYPES.gear, label: 'PUMPKINCOACH.Npc.Things', add: 'PUMPKINCOACH.Npc.AddThing', rows: things, magic: things.some(r => r.cast || r.recharge || r.into || r.scrollSpent) },
        { type: ITEM_TYPES.feature, label: 'PUMPKINCOACH.Npc.Features', add: 'PUMPKINCOACH.Sheet.Special.Add', rows: rows(ITEM_TYPES.feature), magic: false }
      ],
      notes: {
        value: notes,
        enriched: await foundry.applications.ux.TextEditor.implementation.enrichHTML(notes, {
          secrets: actor.isOwner, relativeTo: actor, rollData: actor.getRollData()
        })
      }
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
    return {
      gm,
      given: givenGiftOf(source),
      max: MAX_GIVEN_GIFT,
      dice: keys.map((key, i) => {
        const extra = key === extraKey
        return {
          key,
          extra,
          label: extra ? L('PUMPKINCOACH.Sheet.Extra') : ROMAN[i],
          checked: Boolean(source.giftDice?.[key]),
          locked: extra && fromItem,
          take: extra && granted && grants,
          tip: extra ? L(fromItem ? 'PUMPKINCOACH.Npc.ExtraFromItem' : 'PUMPKINCOACH.Npc.ExtraGiven') : ''
        }
      }),
      give: grants && !hasExtra(this.actor.system, 'gift'),
      sapped
    }
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    // A viewer who cannot edit still opens an item's sheet, read-only; core disabled every button.
    if (!this.isEditable) for (const b of this.element.querySelectorAll('[data-action="itemEdit"]')) b.disabled = false
    // The curses' tips (the GM's words) and ticks, as on the Princess sheet.
    applyTooltips(this.element)
    bindCurseTicks(this)
    // The more-below cue over its one page (more-below.mjs), as the Princess sheet's.
    this.#more?.disconnect()
    this.#more = watchMore(this, { page: ':scope > .pc-doc', foot: null })
  }

  _onClose (options) {
    super._onClose(options)
    this.#more?.disconnect()
    this.#more = null
  }

  /**
   * A dropped Item, in core's order: only an owner's drop counts, and one of the actor's own Items is
   * sorted by core. A spell dropped onto a grimoire's or a magic thing's row is written into its
   * pages first, as on her Purse (magic.mjs writeIn, which holds where it may come from). Any other is
   * taken as one of the system's types (NPC_TYPES), as core takes it.
   */
  async _onDropItem (event, item) {
    if (!this.actor.isOwner) return null
    const onto = this.#itemOf(event?.target)
    if (item.type === ITEM_TYPES.spell && onto && onto.type === ITEM_TYPES.gear && ['grimoire', 'own'].includes(castSource(onto))) return writeIn(onto, item)
    if (this.actor.uuid === item.parent?.uuid) return super._onDropItem(event, item)
    if (!NPC_TYPES.includes(item.type)) return null
    return super._onDropItem(event, item)
  }

  /**
   * The item of a row, or of one of its pages (a page fold names its thing by `data-page-of`, not
   * `data-item-id`, so core's sorting counts each thing once), as on her Purse.
   */
  #itemOf (target) {
    const el = target?.closest?.('[data-item-id], [data-page-of]')
    const id = el?.dataset.itemId ?? el?.dataset.pageOf
    return id ? this.actor.items.get(id) ?? null : null
  }

  static #onRollSave () {
    return saveTest(this.actor, { from: this })
  }

  static #onRollD20 () {
    return rollD20(this.actor, { from: this })
  }

  static async #onItemCreate (_event, target) {
    const type = NPC_TYPES.includes(target.dataset.type) ? target.dataset.type : ITEM_TYPES.gear
    const name = game.i18n.format('DOCUMENT.New', { type: L(`TYPES.Item.${type}`) })
    const [item] = await this.actor.createEmbeddedDocuments('Item', [{ name, type }])
    if (item) renderSheetFrom(item, this)
  }

  static #onItemEdit (_event, target) {
    const item = this.#itemOf(target)
    if (item) renderSheetFrom(item, this)
  }

  static #onItemDelete (_event, target) {
    return this.#itemOf(target)?.deleteDialog({ classes: dialogClasses(this.actor), ...dialogBesideOf(this) })
  }

  static #onItemPost (_event, target) {
    const item = this.#itemOf(target)
    if (item) return postItem(this.actor, item)
  }

  /** Cast from a thing: a grimoire's page, a scroll, a spell they know, a thing's own power (magic.mjs). */
  static #onItemCast (_event, target) {
    const item = this.#itemOf(target)
    if (item) return castFrom(this.actor, item, { from: this })
  }

  /** A thing's own Gift Dice back, by its own recharge (core page 59). */
  static #onItemRecharge (_event, target) {
    const item = this.#itemOf(target)
    if (item) return recharge(item)
  }

  /** A spell of theirs written into their grimoire (Air Bladder's Transmute; asks which when they carry more). */
  static #onItemInto (_event, target) {
    const item = this.#itemOf(target)
    if (item) return intoGrimoire(this.actor, item, { from: this })
  }

  /** A random curse on the GM's Curses table, ticked and told (curses.mjs). */
  static #onCurseRoll () {
    return rollCurse(this.actor)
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

  static #onOpenImport () {
    ImportApp.open({ from: this })
  }

  static #onItemRoll (_event, target) {
    const item = this.#itemOf(target)
    if (item) return rollItem(item)
  }
}
