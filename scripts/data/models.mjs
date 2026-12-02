/* global foundry */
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
import { AILMENTS, GIFT_DICE, HEART_DICE, STORY, TRAUMA, VIRTUES, armorFrom } from '../system-fields.mjs'

const fields = foundry.data.fields
const RELIC_DICE = ['relic1', 'relic2', 'relic3', 'relic4', 'extraRelic']

const str = (initial = '') => new fields.StringField({ required: true, blank: true, initial })
const html = () => new fields.HTMLField({ required: true, blank: true, initial: '' })
const int = (initial = 0, min = 0) => new fields.NumberField({ required: true, nullable: false, integer: true, min, initial })
const bool = () => new fields.BooleanField({ required: true, initial: false })
/** A `{ value }` box, the shape the first system gave most of its fields. */
const boxed = field => new fields.SchemaField({ value: field })
const ticks = keys => new fields.SchemaField(Object.fromEntries(keys.map(k => [k, bool()])))

/**
 * What a Princess and anyone she meets share: Heart Points, armor, level, Ailments, Trauma. The
 * Virtues are a Princess's alone: the core book gives a monster one SAVE in their place.
 */
const vitals = () => ({
  hp: new fields.SchemaField({ value: int(5), max: int(5) }),
  armor: boxed(int(0)),
  level: boxed(int(1, 1)),
  ailments: ticks(AILMENTS),
  trauma: ticks(TRAUMA)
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
      // Her Armor is worked out from what she has equipped (prepareDerivedData); `override` is a
      // value typed over it, null for none (Air Bladder's way). The stored `value` is not read.
      armor: new fields.SchemaField({
        value: int(0),
        override: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null })
      }),
      pronouns: boxed(str()),
      princessTheme: boxed(str()),
      giftChoice: boxed(str()),
      heartDice: ticks(HEART_DICE),
      giftDice: ticks(GIFT_DICE),
      // The extra die of each row, granted (system-fields.mjs hasExtra): a magic item, a GM's word.
      extraDice: new fields.SchemaField({ heart: bool(), gift: bool() }),
      ...Object.fromEntries(STORY.map(s => [s.key, html()])),
      otherTalents: html(),
      appearance: html()
    }
  }

  /**
   * A Princess made before her Armor was worked out from her things carried it as a typed number:
   * kept as the value typed over it, so she shows the same Armor and the sheet offers the way back.
   */
  static migrateData (source) {
    const armor = source?.armor
    if (armor && typeof armor === 'object' && !('override' in armor) && Number(armor.value) > 0) armor.override = Math.trunc(Number(armor.value))
    return super.migrateData(source)
  }

  /** Her Armor: the sum of what she has equipped, or the value typed over it (system-fields.mjs armorFrom). */
  prepareDerivedData () {
    super.prepareDerivedData()
    const armor = armorFrom(this.parent?.items?.contents ?? [], this.armor.override, { gift: this.giftChoice?.value ?? '', level: this.level?.value })
    this.armor.value = armor.value
    this.armor.worn = armor.worn
    this.armor.overridden = armor.overridden
    this.armor.fromGift = armor.fromGift
  }
}

export class NpcData extends foundry.abstract.TypeDataModel {
  static defineSchema () {
    return {
      ...vitals(),
      save: boxed(int(1)),
      notes: html()
    }
  }
}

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
      // Kept from the first system's data, so an item of its worlds imports whole; no sheet shows them yet.
      relicDice: ticks(RELIC_DICE),
      roll: roll()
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

export const ACTOR_DATA_MODELS = { character: CharacterData, npc: NpcData }
export const ITEM_DATA_MODELS = { item: GearData, feature: FeatureData }

/** Every HTML field of a type, as system.json must list it. */
export const htmlFieldsOf = model => Object.entries(model.defineSchema()).filter(([, f]) => f instanceof fields.HTMLField).map(([k]) => k)
