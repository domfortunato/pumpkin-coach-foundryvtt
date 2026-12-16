/* global foundry, game, ui */
/**
 * The system's data: one TypeDataModel per Actor and Item type. A schema is strict, so a field not
 * declared here is dropped on write, and every HTML field must also be listed in system.json's
 * `documentTypes.<Document>.<type>.htmlFields`: the server never loads these classes and cleans only
 * what the manifest names (tests/unit/models.test.mjs holds the two together).
 *
 * The field names are those of helloshyann's Perils & Princesses system, which this system's data
 * descends from (LICENSE.txt).
 * `scripts/system-fields.mjs` is the map the sheets and the generator write through. Nothing derived
 * is stored.
 */
import { AILMENTS, GIFT_DICE, HEART_DICE, MAX_GIVEN_GIFT, MAX_OWN_DICE, PROSE_FIELDS, RELIC_DICE, TRAUMA, VIRTUES, armorFrom, giftDieFromItems } from '../system-fields.mjs'
import { FLAG_SCOPE, SETTINGS, SYSTEM_ID } from '../constants.mjs'
import { loadOf, loadState } from '../encumbrance.mjs'
import { levelChange, startLevelData } from '../chargen/level-fields.mjs'
import { markTab } from '../tab-mark.mjs'
import { fellToZero } from '../sheet/damage-rules.mjs'
import { MAX_PLUCK, pluckOf, pluckOpen, pluckPlan } from '../sheet/pluck.mjs'

/**
 * A change's value as sent: a data operator (core's `_replace`, a ForcedReplacement made with `new`)
 * keeps it under a symbol that a property read cannot see, so a guard reading `system.level` through
 * one saw nothing (Foundry review #12). Anything else is given back as it is.
 */
const sentValue = v => {
  const Op = foundry.data.operators?.DataFieldOperator
  return Op && v instanceof Op ? Op.get(v) : v
}

const fields = foundry.data.fields

const str = (initial = '') => new fields.StringField({ required: true, blank: true, initial })
const html = () => new fields.HTMLField({ required: true, blank: true, initial: '' })
const int = (initial = 0, min = 0) => new fields.NumberField({ required: true, nullable: false, integer: true, min, initial })
const bool = () => new fields.BooleanField({ required: true, initial: false })
/** A `{ value }` box, the shape the first system gave most of its fields. */
const boxed = field => new fields.SchemaField({ value: field })
const ticks = keys => new fields.SchemaField(Object.fromEntries(keys.map(k => [k, bool()])))

/**
 * What a Princess and anyone she meets share: Heart Points, armor, level, Ailments, Trauma, Curses. The
 * Virtues are a Princess's alone: the core book gives a monster one SAVE in their place.
 */
const vitals = () => ({
  hp: new fields.SchemaField({ value: int(5), max: int(5) }),
  armor: boxed(int(0)),
  level: boxed(int(1, 1)),
  ailments: ticks(AILMENTS),
  trauma: ticks(TRAUMA),
  // The curses on them, by the row of the GM's Curses table (its range's first number): structure,
  // never the book's words, which the sheets read from the table (sheet/curse-view.mjs).
  curses: new fields.SetField(new fields.NumberField({ required: true, nullable: false, integer: true, min: 1 }))
})

/** An item's die: how many, its size with its "d" ("d6", or none), and what is added. */
const roll = () => new fields.SchemaField({
  diceNum: int(1),
  diceSize: str(''),
  diceBonus: str('')
})

export class CharacterData extends foundry.abstract.TypeDataModel {
  static defineSchema () {
    return {
      virtues: new fields.SchemaField(Object.fromEntries(VIRTUES.map(v => [v, boxed(int(8))]))),
      ...vitals(),
      // Her Armor is worked out from what she wears (prepareDerivedData); `override` is a
      // value typed over it, null for none (Air Bladder's way). The stored `value` is not read.
      armor: new fields.SchemaField({
        value: int(0),
        override: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null })
      }),
      pronouns: boxed(str()),
      princessTheme: boxed(str()),
      giftChoice: boxed(str()),
      // Her Heart Dice from two sources (system-fields.mjs LEVEL_HEART, BONUS_HEART).
      heartDice: ticks(HEART_DICE),
      // Her Pluck and her ceiling, 0 to 5 (sheet/pluck.mjs; docs/design.md, Pluck Points). The Self-Care
      // count and dice it replaced are no longer read: every Princess starts at 0.
      pluck: new fields.SchemaField({
        value: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, max: MAX_PLUCK, initial: 0 }),
        max: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, max: MAX_PLUCK, initial: 0 })
      }),
      giftDice: ticks(GIFT_DICE),
      // The GM's grants: the Bonus Heart Die (heart) and the extra Gift Die (gift: a magic item, a GM's word).
      extraDice: new fields.SchemaField({ heart: bool(), gift: bool() }),
      // Sapped (core page 54; the user's ask, 2026-12-03): while ticked, a Gift Die showing 3 is used
      // up too, hers and her magic things' own alike. A Mishap that saps her ticks it; only a hand unticks it.
      sapped: bool(),
      // Her wounds, by the row of the GM's Wounded table (its range's first number), in the order rolled,
      // a row twice when rolled twice: reminders, never the book's words (sheet/damage.mjs; the user's
      // ruling, 2026-12-07). A Rest or Picnic takes off the rows it ends; her owner or a GM, any other.
      wounds: new fields.ArrayField(new fields.NumberField({ required: true, nullable: false, integer: true, min: 1 })),
      ...Object.fromEntries(PROSE_FIELDS.map(k => [k, html()]))
    }
  }

  /**
   * A Princess made before her Armor was worked out from her things carried it as a typed number:
   * kept as the value typed over it, so she shows the same Armor and the sheet offers the way back.
   * Whole sources only: core migrates every update's changes too (`partial`), where no `override`
   * means "not changed", not "never had one" (docs/design.md, A Princess's Armor).
   */
  static migrateData (source, options) {
    const armor = source?.armor
    if (!options?.partial && armor && typeof armor === 'object' && !('override' in armor) && Number(armor.value) > 0) {
      armor.override = Math.trunc(Number(armor.value))
    }
    return super.migrateData(source, options)
  }

  /**
   * Her level as she is made, on the creating client (chargen/level-fields.mjs startLevelData;
   * docs/design.md, Levelling up): the Game Master's starting level (the `start-level` setting), the
   * levels above 1 pending; a player's always takes it, a Game Master's keeps a level above 1 that her
   * data names, and any level of a copy or an import (core stamps their source; an Adventure keeps her id). No raise card: her creation card tells her. Her Pluck as a change
   * from none is held (#holdPluck): a player's, from 0, by the lock as any change is; a Game Master's
   * keeps what her data names, as her level does (Foundry review #12: a creation was not held at all).
   */
  async _preCreate (data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false
    const state = foundry.utils.getProperty(data, `flags.${FLAG_SCOPE}.levelUp`) ?? {}
    const { value, pending } = startLevelData({
      start: game.settings.get(SYSTEM_ID, SETTINGS.startLevel),
      sent: foundry.utils.getProperty(data, 'system.level.value'),
      isGM: Boolean(user?.isGM),
      copy: Boolean(options?.keepId || this.parent._stats?.duplicateSource || this.parent._stats?.compendiumSource),
      pending: state.pending,
      done: state.done
    })
    const changes = {}
    if (value !== this.level?.value) changes['system.level.value'] = value
    if (pending.length || state.pending?.length) changes[`flags.${FLAG_SCOPE}.levelUp.pending`] = pending
    const sent = foundry.utils.getProperty(data, 'system.pluck')
    if (!user?.isGM && sent && typeof sent === 'object') {
      const plan = pluckPlan({ stored: { value: 0, max: 0 }, sent, open: pluckOpen() }) ?? { value: 0, max: 0 }
      if (plan.value !== this.pluck?.value) changes['system.pluck.value'] = plan.value
      if (plan.max !== this.pluck?.max) changes['system.pluck.max'] = plan.max
    }
    if (Object.keys(changes).length) this.parent.updateSource(changes)
    return undefined
  }

  /**
   * A change of her level, on the writing client (core page 45; chargen/level-fields.mjs): only a
   * Game Master's is written, a raise goes no higher than level 4, and her pending level-ups follow
   * (a raise adds the levels gained she has not worked through, a lowering drops those above it).
   */
  async _preUpdate (changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false
    // The system data as sent, read through an operator around it or around its parts (sentValue). Sent
    // whole (an operator around it all), a part taken out would be reset, not kept: the stored one is
    // put back instead.
    const sys = sentValue(changes.system)
    if (!sys || typeof sys !== 'object') return undefined
    const whole = sys !== changes.system
    this.#markFall(changes, sys, options)
    this.#holdPluck(sys, options, user, whole)
    const level = sentValue(sys.level)
    const to = level && typeof level === 'object' ? level.value : undefined
    if (to === undefined) return undefined
    const isGM = Boolean(user?.isGM ?? game.users?.get(user)?.isGM)
    const state = this.parent?.getFlag?.(FLAG_SCOPE, 'levelUp') ?? {}
    const change = levelChange({ from: this.level?.value, to, isGM, pending: state.pending, done: state.done })
    if (!change.allowed) {
      if (whole) sys.level = foundry.utils.deepClone(this._source.level)
      else delete sys.level
      if (user?.id === game.user?.id) ui.notifications?.warn('PUMPKINCOACH.Level.GMOnly', { localize: true })
      return undefined
    }
    sys.level = { ...level, value: change.value }
    foundry.utils.setProperty(changes, `flags.${FLAG_SCOPE}.levelUp.pending`, change.pending)
    // The raise's card is posted once the update lands, by this very tab alone (main.mjs, updateActor),
    // and only when it opened a level. Options are shared by every document of a batch: keyed by actor.
    // The tab's mark is put here too (tab-mark.mjs): an update sent with noHook runs no preUpdateActor
    // hook, but its updateActor still runs, so the raise keeps its card.
    const from = Math.max(1, Math.floor(Number(this.level?.value) || 1))
    if (change.value > from && change.gained.length && this.parent?.id) {
      options.pcLevelRaise ??= {}
      options.pcLevelRaise[this.parent.id] = { from, to: change.value }
      markTab(options)
    }
    return undefined
  }

  /**
   * Her Pluck, however it is written (the sheet's steps, a macro, a crafted update): unlocked, what is
   * set is her ceiling too; locked, it moves only between 0 and that ceiling, the GM's too (sheet/pluck.mjs
   * pluckPlan; the user's pick, 2026-12-10). `pcPluckReset`, sent by a GM's unlock alone
   * (dashboard/party.mjs togglePluck), writes both numbers as sent.
   */
  #holdPluck (sys, options, user, whole = false) {
    const sent = sentValue(sys.pluck)
    if (!sent || typeof sent !== 'object') return
    const isGM = Boolean(user?.isGM ?? game.users?.get(user)?.isGM)
    const plan = pluckPlan({ stored: pluckOf(this), sent, open: pluckOpen(), reset: Boolean(options?.pcPluckReset) && isGM })
    if (plan) sys.pluck = plan
    else if (whole) sys.pluck = pluckOf(this)
    else delete sys.pluck
  }

  /**
   * A fall to 0 Heart Points, however it is written (a hit, the sheet's bar, a typed value, the token's
   * bar): a Wounded roll is owed (the user's ruling, 2026-12-07; sheet/damage.mjs). The
   * mark goes in the same write, so an Undo of the fall takes it away too, and the prompt's card is
   * posted once the write lands, by this very tab (main.mjs, updateActor; tab-mark.mjs), keyed by actor
   * since a batch shares its options. Nothing while Damage and Wounds is off. `pcNoWound`: a hit of
   * double her most or more, which marks a Trauma in place of the roll. `pcWoundQuiet`: the caller
   * posts the prompt itself, inside its own Undo (damage.mjs applyDamage). `pcUndo`: an Undo setting
   * her back (chat/undo.mjs) is no fall, even to 0 (an Undo of a heal, first aid or a Rest that raised
   * her from 0): the flag is put back from the record as any other value is (Foundry review #8: such
   * an Undo owed a new roll and posted a new prompt for a fall that never happened).
   */
  #markFall (changes, sys, options) {
    const id = this.parent?.id
    if (!id || options?.pcNoWound || options?.pcUndo) return
    if (!fellToZero(this.hp?.value, sentValue(sys.hp)?.value)) return
    if (!game.settings.get(SYSTEM_ID, SETTINGS.damage)) return
    foundry.utils.setProperty(changes, `flags.${FLAG_SCOPE}.wound.pending`, true)
    if (options.pcWoundQuiet) return
    options.pcWoundOwed ??= {}
    options.pcWoundOwed[id] = true
    markTab(options)
  }

  /**
   * Her Armor: her best body armor and best shield, of what she wears, or the value typed over it (system-fields.mjs
   * armorFrom); the extra Gift Die her Robes & Hats give while she wears no armor but theirs (giftDieFromItems);
   * and her load against her RESOLVE (encumbrance.mjs), `load`, derived only.
   */
  prepareDerivedData () {
    super.prepareDerivedData()
    const items = this.parent?.items?.contents ?? []
    this.extraDice.fromItem = giftDieFromItems(items)
    const armor = armorFrom(items, this.armor.override, { gift: this.giftChoice?.value ?? '', level: this.level?.value })
    this.armor.value = armor.value
    this.armor.worn = armor.worn
    this.armor.overridden = armor.overridden
    this.armor.fromGift = armor.fromGift
    this.load = loadState(loadOf(items), this.virtues?.resolve?.value)
  }
}

export class NpcData extends foundry.abstract.TypeDataModel {
  static defineSchema () {
    return {
      ...vitals(),
      save: boxed(int(1)),
      // Magic, as a Princess's (the maintainer's ruling, 2026-12-04; docs/design.md, Magic for anyone
      // who is no Princess): the Gift Dice the GM gives them, 0 to 4, never by level; their spent
      // ticks, the same boxes as hers, so the dice code serves both (sheet/dice-track.mjs giftKeysOf);
      // and Sapped, her rule. Every field added to this model joins the legacy seals
      // (rulebook/world-actors.mjs ACTOR_ADDED_SINCE_FIRST), or tests/unit/models.test.mjs fails.
      giftDiceGiven: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, max: MAX_GIVEN_GIFT, initial: 0 }),
      giftDice: ticks(GIFT_DICE),
      // The extra Gift Die by the GM's word, her sheet's grant (the maintainer's ruling, 2026-12-04:
      // a GM-only "+" on their Gift Dice row; docs/design.md, Magic for anyone who is no Princess).
      // Hers also holds the Bonus Heart Die; they have no Heart Dice, so only `gift` is here.
      extraDice: new fields.SchemaField({ gift: bool() }),
      sapped: bool(),
      notes: html()
    }
  }

  /**
   * The extra Gift Die their Robes & Hats give while they wear no body armor but theirs, her rule
   * (giftDieFromItems): `extraDice.fromItem`, derived only, added beside the GM's stored grant as
   * CharacterData adds hers, so hasExtra reads both in one place.
   */
  prepareDerivedData () {
    super.prepareDerivedData()
    this.extraDice.fromItem = giftDieFromItems(this.parent?.items?.contents ?? [])
  }
}

/**
 * An Item Pile (Air Bladder's, ported at the maintainer's ask, 2026-12-04; docs/design.md, Item piles
 * and Drop): a heap of things in a scene, with notes and nothing else. A type of its own, not an
 * `npc` with a role as Air Bladder's is: this system's NPCs have no roles, and a field added to
 * NpcData would have to join the legacy seals (world-actors.mjs). It has no capacity (the
 * maintainer's ruling) and no Heart Points.
 */
export class PileData extends foundry.abstract.TypeDataModel {
  static defineSchema () {
    return {
      notes: html()
    }
  }
}

/**
 * A spell written in a thing's pages: plain strings, escaped where they are shown, so there is no
 * nested HTML field the server would not clean (system.json names only top-level HTML fields).
 */
const page = () => new fields.SchemaField({
  key: str(),
  name: str(),
  range: str(),
  save: str(),
  text: str()
})

/** A thing carried: `weight` is its slots, `cost` free text (the market writes a price there). */
export class GearData extends foundry.abstract.TypeDataModel {
  static defineSchema () {
    return {
      description: html(),
      quantity: int(1),
      weight: new fields.NumberField({ required: true, nullable: false, min: 0, initial: 0 }),
      cost: str(),
      // The Armor it gives while equipped (worn, or a shield properly wielded), and whether it is.
      armor: int(0),
      equipped: bool(),
      // Magic (core pages 54-59). A grimoire casts its pages with her own Gift Dice; a thing with
      // Gift Dice of its own (a relic, an enchanted weapon) casts with those, ticked in `relicDice`
      // (the first system's field) and given back by its recharge, not by a Rest; Robes & Hats give
      // her an extra Gift Die while she wears no armor but their own. Pages are a list in the thing, not items of
      // their own: a thing in the Items sidebar cannot hold items, and a list travels whole.
      grimoire: bool(),
      giftDie: bool(),
      magic: new fields.SchemaField({
        dice: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, max: MAX_OWN_DICE, initial: 0 }),
        recharge: str()
      }),
      spells: new fields.ArrayField(page()),
      // A goodie (sheet/goodie-rules.mjs): the [SUM] and [DICE] of the roll that baked it; no dice, no goodie.
      goodie: new fields.SchemaField({ sum: int(0), dice: int(0) }),
      relicDice: ticks(RELIC_DICE),
      roll: roll()
    }
  }
}

/**
 * A spell on its own (core page 56): what it does (with the book's [DICE] and [SUM]), its range and
 * the Virtue a target tests against it. A scroll (a sigil, core page 55) holds one Gift Die of its
 * own and is used up when cast: one use, never more. A spell cast at will (`atWill`; the user's ask,
 * 2026-12-06) needs no Gift Dice left and always rolls two, never used up (magic-rules.mjs).
 */
export class SpellData extends foundry.abstract.TypeDataModel {
  static defineSchema () {
    return {
      description: html(),
      range: str(),
      save: str(),
      scroll: bool(),
      atWill: bool(),
      uses: new fields.SchemaField({ value: int(1), max: int(1, 1) }),
      weight: new fields.NumberField({ required: true, nullable: false, min: 0, initial: 0 }),
      cost: str()
    }
  }

  /** A scroll has one use: what is stored over it is read as one. */
  prepareDerivedData () {
    super.prepareDerivedData()
    if (this.scroll) {
      this.uses.max = 1
      this.uses.value = Math.min(1, this.uses.value)
    }
  }
}

export class FeatureData extends foundry.abstract.TypeDataModel {
  static defineSchema () {
    return {
      description: html(),
      roll: roll()
    }
  }
}

// `randomMonster` is Create Actor's Random Monster, never stored (monsters/random-monster.mjs): an
// `npc` is made in its place. Its model is the NPC's so core's dialog has data to validate.
export const ACTOR_DATA_MODELS = { character: CharacterData, npc: NpcData, pile: PileData, randomMonster: NpcData }
export const ITEM_DATA_MODELS = { item: GearData, feature: FeatureData, spell: SpellData }

/** Every HTML field of a type, as system.json must list it. */
export const htmlFieldsOf = model => Object.entries(model.defineSchema()).filter(([, f]) => f instanceof fields.HTMLField).map(([k]) => k)
