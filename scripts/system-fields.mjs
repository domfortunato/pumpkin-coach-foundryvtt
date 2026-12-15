/**
 * The Perils & Princesses system's `character` and `item` data as the system writes and shows it:
 * the field paths of its template.json, which are its code and may be named here (CLAUDE.md,
 * Content policy), kept in one place so a change upstream is a change here. Pure, no Foundry.
 */
import { VIRTUES } from './chargen/rules.mjs'

export { VIRTUES }

/**
 * The sheet's colour themes, as `princessTheme.value` stores them; an empty value means the first. Goth,
 * the one dark theme, is last (the user's ask, 2026-12-08).
 */
export const THEMES = ['default', 'candy', 'dragon', 'market', 'goth']

/**
 * The Heart Dice are one pool from two sources (the maintainer's ruling, 2026-12-04; docs/design.md,
 * Heart Dice from two sources): her Level dice, one a level, with the extra one her Gift grants
 * (`extraHeart`, a Level die: it comes back at a Rest as the book has it); and the GM's Bonus Die
 * (`bonusHeart`, granted by `extraDice.heart`). Only the Level dice come back at a Rest.
 */
export const LEVEL_HEART = ['heart1', 'heart2', 'heart3', 'heart4', 'extraHeart']
export const BONUS_HEART = 'bonusHeart'
export const HEART_DICE = [...LEVEL_HEART, BONUS_HEART]
export const GIFT_DICE = ['gift1', 'gift2', 'gift3', 'gift4', 'extraGift']
/**
 * The most Gift Dice a Game Master gives a character who is no Princess (NpcData.giftDiceGiven; the
 * maintainer's ruling, 2026-12-04; docs/design.md, Magic for anyone who is no Princess): the four
 * numbered boxes, as a Princess has at level 4. Their extra box comes from Robes & Hats, or from the
 * GM's grant on their sheet (NpcData.extraDice.gift; the maintainer's ruling, 2026-12-04).
 */
export const MAX_GIVEN_GIFT = 4
/** How many Gift Dice the GM gave a character who is no Princess: `giftDiceGiven`, 0 to 4. */
export const givenGiftOf = system => Math.max(0, Math.min(MAX_GIVEN_GIFT, Math.round(Number(system?.giftDiceGiven) || 0)))
export const AILMENTS = ['weary', 'woozy', 'befuddled']

/**
 * The extra die (the fifth box of each row) is hers only when something grants it (the maintainer's
 * ruling, 2026-12-02): the core book gives an extra Heart Die by one Gift's Innate Ability, and an
 * extra Gift Die by a magic item. `extraDice.<row>` is the grant ticked on her sheet; the Gifts whose
 * own ability grants the heart one are named here by their system keys.
 */
export const EXTRA_HEART_GIFTS = ['healtouch']
/** The Gifts with a Special Ability that bakes goodies (sheet/goodie-rules.mjs), and which of the four it is. */
export const GIFT_GOODIES = { kitchmag: { ability: 1 } }

/** Whether her Gift itself grants the extra die of a row ('heart' or 'gift'). */
export const extraFromGift = (system, row) => row === 'heart' && EXTRA_HEART_GIFTS.includes(system?.giftChoice?.value ?? '')

/**
 * Whether she has the extra die of a row. The Gift Die's: granted on her sheet, or she wears Robes &
 * Hats and no armor (`extraDice.fromItem`, worked out from her things in
 * CharacterData.prepareDerivedData, so only the prepared system carries it: giftDieFromItems). The
 * Heart Die's: only her Gift's (a Level die); the grant on her sheet is the Bonus Die (hasBonus).
 */
export const hasExtra = (system, row) => row === 'heart'
  ? extraFromGift(system, row)
  : Boolean(system?.extraDice?.[row]) || Boolean(system?.extraDice?.fromItem)

/** Whether the GM gave her the Bonus Heart Die (`extraDice.heart`). */
export const hasBonus = system => Boolean(system?.extraDice?.heart)

/** The boxes of a thing's own Gift Dice (a relic's, an enchanted weapon's), at most four. */
export const RELIC_DICE = ['relic1', 'relic2', 'relic3', 'relic4', 'extraRelic']
export const MAX_OWN_DICE = 4

/**
 * Whether the equip toggle is offered: the hand on a Purse row, the item sheet's Equipped tick and
 * "bold means equipped" (docs/design.md, Armor). Off since the maintainer's ruling of 2026-12-04:
 * everything she carries counts as worn, "until such time we revisit the discussion". The stored
 * `equipped` field, its writes and equip.mjs stay, unread while this is false, so turning it back on
 * is this one switch, but for one thing: since the ruling that all items are always equipped, a
 * thing given, moved or bought keeps the tick it had (give/offer-state.mjs landingData), so how an
 * arriving thing lands is to be decided again then.
 */
export const EQUIP_TOGGLE = false

/** Whether a thing counts as worn: everything carried while the toggle is off, else what is equipped. */
export const worn = i => !EQUIP_TOGGLE || Boolean(i?.system?.equipped)

/**
 * Whether her things give her the extra Gift Die: a worn thing marked as giving one (Robes & Hats,
 * core page 55) while she wears no body armor but that thing itself: its own Armor never takes its own
 * Gift Die away (the maintainer's ruling, 2026-12-15, of a crown of Armor 1), any other body armor does,
 * a second such thing with Armor too. A shield is no armor worn. One die, however many things give it.
 * Pure: `items` are item data or Item documents.
 */
export const giftDieFromItems = items => {
  const on = (items ?? []).filter(i => i?.type === ITEM_TYPES.gear && worn(i))
  const armor = on.filter(isBodyArmor)
  return on.some(g => g.system?.giftDie && armor.every(a => a === g))
}
export const TRAUMA = ['box1', 'box2', 'box3']

/**
 * The Story page's six prose fields, in the sheet's order, each with the label the system shows
 * over it. The system's own sheet (v1.3) swaps the headings of the first two; the system shows each
 * field under what the template names it, and the generator writes the same way.
 */
export const STORY = [
  { key: 'fairyGodmother', label: 'godmother' },
  { key: 'cursesWounds', label: 'curses' },
  { key: 'personalityQuestion1', label: 'appearance' },
  { key: 'personalityQuestion2', label: 'reputation' },
  { key: 'personalityQuestion3', label: 'secret' },
  { key: 'personalityQuestion4', label: 'motivation' }
]

/** Every prose (HTML) field of a Princess. */
export const PROSE_FIELDS = [...STORY.map(s => s.key), 'otherTalents', 'appearance']

/** The paths the sheet's inputs write, under `system`. */
export const PATHS = {
  level: 'level.value',
  pronouns: 'pronouns.value',
  theme: 'princessTheme.value',
  gift: 'giftChoice.value',
  hp: 'hp.value',
  hpMax: 'hp.max',
  armor: 'armor.value',
  // A Princess's Armor is worked out from what she wears (armorFrom); this is a value typed over it, or null.
  armorOverride: 'armor.override',
  virtue: v => `virtues.${v}.value`,
  heartDie: d => `heartDice.${d}`,
  giftDie: d => `giftDice.${d}`,
  ailment: a => `ailments.${a}`,
  trauma: t => `trauma.${t}`,
  sapped: 'sapped',
  prose: k => k
}

/** Every path the sheet writes, flattened, for the shape test. */
export const ALL_PATHS = [
  PATHS.level, PATHS.pronouns, PATHS.theme, PATHS.gift, PATHS.hp, PATHS.hpMax, PATHS.armor, PATHS.armorOverride,
  ...VIRTUES.map(PATHS.virtue), ...HEART_DICE.map(PATHS.heartDie), ...GIFT_DICE.map(PATHS.giftDie),
  ...AILMENTS.map(PATHS.ailment), ...TRAUMA.map(PATHS.trauma), PATHS.sapped, ...PROSE_FIELDS.map(PATHS.prose)
]

/**
 * The Armor each class gives, by the core book: 1 for light, 2 for heavy, and 1 more from a shield,
 * counted only while she holds it ready (the Armor & Shields page). Code, not text: the numbers are
 * the rule.
 */
export const ARMOR_VALUES = { light: 1, heavy: 2, shield: 1 }

/**
 * The most Armor she can wear: heavy armor and a shield (the core book's Armor & Shields: 2, and 1
 * while the shield is wielded; the maintainer's ruling, 2026-12-04). Only what she wears is held to
 * it: a value set by hand (the − and + steps) may go higher.
 */
export const ARMOR_MAX = 3

/**
 * The line an armor's or a shield's description ends with: the Armor it gives (the user's ask,
 * 2026-12-10; docs/design.md, The Armor line). Read from the thing's own `armor` each time it is shown,
 * never stored, so it always says what the thing gives; nothing for 0. `format` is the language's.
 */
export const armorLine = (armor, format) => {
  const n = Math.trunc(Number(armor) || 0)
  return n > 0 ? format('PUMPKINCOACH.Sheet.ArmorLine', { n }) : ''
}

/**
 * A Princess's Armor (the maintainer's asks, 2026-12-02 and 2026-12-04): her best body armor plus her
 * best shield, of the things she wears (`worn`: everything she carries while the equip toggle is
 * off, so spare armor in her bag never stacks: light and heavy are never worn together, and she
 * wields one shield), at most ARMOR_MAX, unless a value was typed over it (`override`, a number),
 * which wins and is not capped. A Gift's own Armor applies while she wears no body armor. Pure:
 * `items` are item data or Item documents.
 */
export const armorFrom = (items, override = null, { gift = '', level = 1 } = {}) => {
  const set = override !== null && override !== undefined && override !== '' && Number.isFinite(Number(override))
  const armorOf = i => Math.max(0, Math.trunc(Number(i.system.armor)) || 0)
  const on = (items ?? []).filter(i => i?.type === ITEM_TYPES.gear && worn(i) && armorOf(i) > 0)
  const best = list => list.reduce((n, i) => Math.max(n, armorOf(i)), 0)
  const shields = on.filter(isShield)
  const body = on.filter(i => !isShield(i))
  const total = best(body) + best(shields)
  // A Gift's own Armor while she wears no body armor (her shield counts toward it): GIFT_ARMOR.
  const fromGift = body.length ? 0 : giftArmor(gift, level)
  const value = Math.min(ARMOR_MAX, Math.max(total, fromGift))
  return { value: set ? Math.max(0, Math.trunc(Number(override))) : value, worn: value, overridden: set, fromGift: fromGift > total }
}

/**
 * The `armor.override` to write when her Armor is set to a number by the shield's − and + steps, the
 * number typed in the shield's box (armorOverrideTyped) or a token (docs/design.md, A Princess's
 * Armor): the number, never below 0, or null when it lands
 * on what she wears (`worn`, armorFrom's), so she goes back to automatic rather than keeping a value
 * typed over that equals it. Undefined when the write would change nothing (`override`, the stored
 * one). Pure.
 * @param {number|string} next
 * @param {{worn?: number, override?: number|null}} armor
 * @returns {number|null|undefined}
 */
export const armorOverrideFor = (next, { worn = 0, override = null } = {}) => {
  const n = Math.max(0, Math.trunc(Number(next)) || 0)
  const write = n === (Number(worn) || 0) ? null : n
  const stored = override === null || override === undefined || override === '' ? null : Number(override)
  return write === stored ? undefined : write
}

/**
 * The `armor.override` to write for the text typed in the shield's box (the maintainer's ruling,
 * 2026-12-04; docs/design.md, A Princess's Armor): an emptied box counts as what she wears, so it
 * clears an override (even one equal to it) and writes nothing when there is none; any number goes
 * by armorOverrideFor. Pure.
 * @param {string} text
 * @param {{worn?: number, override?: number|null}} armor
 * @returns {number|null|undefined}
 */
export const armorOverrideTyped = (text, armor = {}) => {
  const raw = String(text ?? '').trim()
  return armorOverrideFor(raw === '' ? (armor?.worn ?? 0) : raw, armor ?? {})
}

/** A shield, by the plain word in its name: carried, it is no armor worn. */
export const SHIELD_RE = /\bshield\b/i

/** Whether a thing is a shield (a gear item named as one). */
export const isShield = item => item?.type === ITEM_TYPES.gear && SHIELD_RE.test(String(item.name ?? ''))

/**
 * Whether a thing named as a shield lacks its Armor: no Armor and no damage die (the maintainer's
 * report, 2026-12-04: a shield from her Gift had Armor 0, so it was no armor and had no hand to
 * equip it). Such a thing gets ARMOR_VALUES.shield when made (documents.mjs, PumpkinItem) and once in
 * old worlds (data/armor-upgrade.mjs upgradeShields).
 */
export const shieldLacksArmor = item => isShield(item) && !(Number(item.system?.armor) > 0) && !rollFormula(item.system?.roll)

/** Whether a thing is body armor: a gear item with Armor that is no shield. */
export const isBodyArmor = item => item?.type === ITEM_TYPES.gear && (Number(item.system?.armor) || 0) > 0 && !isShield(item)

/**
 * The things to take off when `item` is equipped (the maintainer's ruling, 2026-12-04: light and
 * heavy armor are never worn together, and she wields one shield): other equipped body armor for
 * body armor, other equipped shields for a shield; [] for anything else. Ids, in the items' order.
 */
export const equipSwaps = (items, item) => {
  const same = isShield(item) ? isShield : isBodyArmor(item) ? isBodyArmor : null
  if (!same) return []
  return (items ?? []).filter(i => i && i.id !== item.id && i.system?.equipped && same(i)).map(i => i.id)
}

/**
 * The Armor a Gift's own ability gives while she wears no armor, by the Gift's system key and her
 * level (the core book: the agile Gift's Innate Ability, Armor 1, and 2 from level 4; the maintainer's
 * report, 2026-12-02, of a Princess whose Armor showed 0). Her shield counts toward it, not on top.
 */
export const GIFT_ARMOR = { spriteag: level => (level >= 4 ? 2 : 1) }
export const giftArmor = (gift, level) => GIFT_ARMOR[gift]?.(Math.max(1, Math.round(Number(level) || 1))) ?? 0

/** The system's item types: the purse holds `item`s and `spell`s (a spell, or a scroll), the Special page `feature`s. */
export const ITEM_TYPES = { gear: 'item', feature: 'feature', spell: 'spell' }

/** The level as a number: the template stores it as text ("1"), and a sheet may have left it blank. */
export const levelOf = system => Math.max(1, Math.floor(Number(system?.level?.value) || 1))

/**
 * An item's `roll` as a formula ("1d6", "2d4 + 1"), or null when it names no die or no dice. The
 * size is stored with its "d" ("d6"); a missing count means one.
 */
export const rollFormula = roll => {
  const size = String(roll?.diceSize ?? '').trim()
  if (!/^d\d+$/i.test(size)) return null
  const n = roll.diceNum == null || roll.diceNum === '' ? 1 : Number(roll.diceNum)
  if (!Number.isFinite(n) || n < 1) return null
  const bonus = String(roll.diceBonus ?? '').trim()
  return `${n}${size.toLowerCase()}${bonus ? ` + ${bonus}` : ''}`
}

/** The Font Awesome dice Foundry ships, by size; any other die is the plain pair of dice. */
const DIE_GLYPHS = { d4: 'fa-dice-d4', d6: 'fa-dice-d6', d8: 'fa-dice-d8', d10: 'fa-dice-d10', d12: 'fa-dice-d12', d20: 'fa-dice-d20' }

/** The glyph of an item's die (its `roll`), for the NPC sheet's roll button: "fa-dice-d6", else "fa-dice". */
export const dieGlyph = roll => DIE_GLYPHS[String(roll?.diceSize ?? '').trim().toLowerCase()] ?? 'fa-dice'

/**
 * What an item weighs in slots: its quantity times its weight, as the system's sheet shows it. A spell
 * has no quantity: it is one thing (a scroll, a loose page), so it counts its weight once.
 */
export const slotsOf = system => {
  const quantity = system?.quantity == null ? 1 : (Number(system.quantity) || 0)
  return quantity * (Number(system?.weight) || 0)
}

/** The dice a thing may roll, as `roll.diceSize` stores them; none is the empty string. */
export const DIE_SIZES = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20']

/**
 * The item sheet's die options: none, the usual dice, and the stored die when it is another (a d3
 * from a GM's table): the form submits whole, so a die missing from the list would be wiped by any
 * edit (review #3).
 */
export const dieOptions = (stored, noneLabel) => {
  const current = String(stored ?? '').toLowerCase()
  const sizes = current && !DIE_SIZES.includes(current) ? [...DIE_SIZES, current] : DIE_SIZES
  return [{ value: '', label: noneLabel }, ...sizes.map(d => ({ value: d, label: d }))].map(d => ({ ...d, selected: d.value === current }))
}

/** A value at a dotted path of a plain object, or undefined. */
const at = (obj, path) => path.split('.').reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), obj)

/**
 * A new Princess's token, as `PumpkinActor._preCreate` sets it (documents.mjs; docs/design.md, the
 * Documents entry). `values` holds each default by its path in the prototype token: linked, so a change
 * on the canvas is a change to her; Friendly, where core's own default is Hostile; her name shown
 * always, to everyone; and sight on, since core's sight starts off while its range is 0 and she would
 * see nothing on a scene with Token Vision (the maintainer's asks, 2026-12-09; the sight is Air
 * Bladder's ruling). Only what the creation data leaves out: a duplicate, an import or a maker that
 * names one keeps its own. A value is left alone while the Game Master's Prototype Token Overrides set
 * one (core's setting, for her type or for every type), since core applies those to her token whenever
 * it is loaded. The changes, as updateSource takes them.
 */
export const princessTokenDefaults = (data, overrides, values) => {
  const token = data?.prototypeToken ?? {}
  const overridden = path => [overrides?.character, overrides?.base].some(o => {
    const v = at(o, path)
    return v !== undefined && v !== null
  })
  const changes = {}
  for (const [path, value] of Object.entries(values ?? {})) {
    if (at(token, path) === undefined && !overridden(path)) changes[`prototypeToken.${path}`] = value
  }
  return changes
}

/**
 * A new document's ownership with a default level for every player, or null when the creation data
 * names a default of its own (a duplicate, or a maker that says). A new object, never a change to the
 * one the document holds: Air Bladder measured core handing every document made without ownership the
 * same object, its field's initial, so a write into it changed every document made after it in the
 * session (14.368 to 14.370 still do, 14.371 not; docs/design.md, the Documents entry). `current` is the document's own.
 */
export const ownershipDefault = (data, current, level) =>
  data?.ownership?.default === undefined ? { ...(current ?? {}), default: level } : null

/**
 * The placed tokens that follow an actor's rename (Air Bladder's rule, its actor.js
 * #renameMatchingTokens; docs/design.md, the Documents entry): this actor's tokens still wearing the
 * former name that this user may change, each to its own actor's name (an unlinked token's actor is
 * its own, already renamed or not). A token someone named on purpose keeps its name. The updates, as
 * a scene's updateEmbeddedDocuments('Token') takes them.
 */
export const tokenRenames = (tokens, actorId, former, name) => {
  const updates = []
  for (const token of tokens ?? []) {
    if (token?.actorId !== actorId || token.name !== former || !token.isOwner) continue
    const target = token.actor?.name ?? name
    if (target && target !== token.name) updates.push({ _id: token.id, name: target })
  }
  return updates
}
