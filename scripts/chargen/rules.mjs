/**
 * The generator's mechanics, and how it reads the rows of the Game Master's tables: pure functions
 * with no Foundry dependency, so they are tested in Node. The dice and the order of steps are the
 * rulebook's character-creation procedure; every word a Princess ends up with comes from the GM's
 * own tables at run time, never from here (CLAUDE.md, Content policy).
 */
import { choices } from '../rulebook/row-shapes.mjs'

/** The system's Virtues, in the order the book rolls them. */
export const VIRTUES = ['resolve', 'grace', 'wits']

/** The book's dice for the steps that are not a table. */
export const DICE = { virtue: '4d4', hp: '1d4 + 4' }

/**
 * The formulas a Game Master may roll new Princesses' Virtues with, by the virtue-dice setting's
 * stored key (the user's ask, 2026-12-08): the book's first and the default. A dropdown over this
 * fixed list, as Air Bladder's ability dice, so nothing typed can fail at roll time. The other was
 * 3d4 + 4 (`plus4`) until the user's ask of 2026-12-10 (RETIRED_VIRTUE_DICE).
 */
export const VIRTUE_DICE = { book: DICE.virtue, plus3: '3d4 + 3' }

/** The keys a world may still hold from an earlier version, each with the key that replaced it (gift-switch.mjs upgradeVirtueDice). */
export const RETIRED_VIRTUE_DICE = { plus4: 'plus3' }

/** The formula for a stored key; anything else is the book's. */
export const virtueFormula = key => (Object.hasOwn(VIRTUE_DICE, key) ? VIRTUE_DICE[key] : DICE.virtue)

/**
 * The virtue-reroll setting's rule (the user's ask, 2026-12-08): when a Princess's three Virtues are
 * rolled and none is above `above`, all three are rolled again, at most `tries` times.
 */
export const VIRTUE_REROLL = { above: 10, tries: 200 }

/** Whether all three Virtues are set and none is above the line: the case the re-roll answers. */
export const virtuesLow = virtues => VIRTUES.every(v => Number.isFinite(virtues?.[v])) && VIRTUES.every(v => virtues[v] <= VIRTUE_REROLL.above)

/** The tables the generator draws from, by catalogue name (scripts/rulebook/catalogue.mjs). */
export const TABLES = {
  first: 'First Names',
  adjective: 'Realm Adjectives',
  place: 'Realm Places',
  godmother: 'Fairy Godmothers',
  gift: 'Gifts',
  giftItems: 'Gift Items',
  giftTalents: 'Gift Talents',
  appearance: 'Appearance',
  reputation: 'Reputations',
  secret: 'Secrets',
  motivation: 'Motivations',
  talent: 'Talents',
  kit: 'Starting Kit',
  clothing: 'Clothing',
  armor: 'Armor',
  purse: ['Purse Column One', 'Purse Column Two', 'Purse Column Three'],
  bonus: 'Bonus Item',
  weapon: 'Weapons'
}

/** Every table name the generator may look up. */
export const ALL_TABLES = Object.values(TABLES).flat()

/**
 * The system's `giftChoice` values, which are its code (CLAUDE.md, Content policy). Each is the
 * start of each word of its Gift's name run together, which is how giftKeyFor matches a name to it.
 */
export const GIFT_KEYS = ['bogwis', 'elementcon', 'enchantvoice', 'glimaura', 'healtouch', 'kitchmag', 'powfriend', 'regpres', 'sageint', 'spriteag', 'wildheart']

/** Whether `key` is made of a prefix (two letters or more) of each of `words`, in order, using them all. */
const consumes = (key, words) => {
  if (!key) return words.length === 0
  if (!words.length) return false
  const [word, ...rest] = words
  for (let n = Math.min(word.length, key.length); n >= 2; n--) {
    if (key.startsWith(word.slice(0, n)) && consumes(key.slice(n), rest)) return true
  }
  return false
}

/** The system's gift key for a Gift's name as the GM's table has it, or null when none fits. */
export const giftKeyFor = (name, keys = GIFT_KEYS) => {
  const words = String(name ?? '').toLowerCase().split(/[^a-z]+/).filter(Boolean)
  if (!words.length) return null
  return keys.find(k => consumes(k, words)) ?? null
}

/** A text with every run of whitespace made one space, and trimmed. */
export const tidySpaces = s => String(s ?? '').replace(/\s+/g, ' ').trim()
const capitalise = s => (s ? s[0].toUpperCase() + s.slice(1) : s)

/**
 * The inventory slots an entry marks, "(1)" or "(2)", taken out of its text: "Button tin (1)" ->
 * { text: "Button tin", slots: 1 }. The first marker counts; an unmarked entry takes no slot.
 */
export const splitSlots = text => {
  let n = null
  const clean = String(text ?? '').replace(/\s*\((\d)\)/g, (_, d) => {
    n ??= Number(d)
    return ' '
  })
  return { text: tidySpaces(clean), slots: n ?? 0 }
}

/** A damage die named in an entry, "(d6 damage)" or "d6 damage.", taken out of its text. */
export const damageOf = text => {
  // A die told in a clause goes with the words that lead to it, so no half clause is left in the name.
  const m = String(text ?? '').match(/(?:\s+(?:that|which)\s+deals?)?\s*\(?\bd(\d+)\s+damage\.?\)?/i)
  if (!m) return { text: tidySpaces(text), damage: null }
  return { text: tidySpaces(String(text).replace(m[0], ' ')), damage: `d${m[1]}` }
}

/** Where a long entry's name ends and its detail begins. */
const CLAUSE = /,| with | including | decorated | containing /i

/**
 * An entry of a purse column or a Gift's items as an item: its slot marker and damage die taken
 * out, named by its first clause when it runs on, with the whole entry kept as its description then.
 */
export const itemFromText = raw => {
  const { text: unslotted, slots } = splitSlots(raw)
  const { text, damage } = damageOf(unslotted)
  const full = text.replace(/[.;,]+$/, '').trim()
  const cut = full.search(CLAUSE)
  const name = capitalise(cut > 0 ? full.slice(0, cut).trim() : full)
  return { name, description: cut > 0 ? full : '', slots, damage }
}

/** Each word capitalised but the small ones after the first: "pot lid shield" -> "Pot Lid Shield". */
const SMALL_WORDS = new Set(['a', 'an', 'and', 'of', 'the', 'with', 'in', 'on', 'or', 'to'])
export const titleCase = s => String(s ?? '').replace(/\S+/g, (w, at) => (at > 0 && SMALL_WORDS.has(w.toLowerCase()) ? w : w[0].toUpperCase() + w.slice(1)))

/** A shield, by the plain word (system-fields.mjs SHIELD_RE, kept here so the rules stay standalone). */
const SHIELD_WORD = /\bshield\b/i

/** A sentence that goes on about the thing before it, not a thing of its own. */
const GOES_ON = /^(?:it|they|this|these|that|those)\b/i
/** "A ladle" -> "Ladle": a thing set as a sentence is named without its article. */
const unArticled = item => ({ ...item, name: capitalise(item.name.replace(/^an?\s+/i, '')) })

/**
 * A Gift's items paragraph as its entries, by how the paragraph is set (docs/design.md, A Gift's
 * items): by semicolons when it has any; else after each slot marker a comma follows ("Tin (1),
 * a kettle (2), spoons"), what is left after the last one being a plain list of things unless an
 * "and" makes it one thing; else by sentences, a sentence that goes on about the thing before it
 * (one that opens with a pronoun) kept as that thing's description.
 * @returns {{text: string, more: string}[]}  each entry, and what its description adds
 */
export const giftEntries = text => {
  const t = tidySpaces(text)
  if (!t) return []
  const entry = s => ({ text: s.trim(), more: '' })
  if (t.includes(';')) return t.split(/\s*;\s*/).filter(s => s.trim()).map(entry)
  if (/\(\d\)\s*,/.test(t)) {
    const parts = t.split(/(?<=\(\d\))\s*,\s*/)
    const tail = parts.pop()
    const rest = /\band\b/i.test(tail) ? [tail] : tail.split(/\s*,\s*/)
    return [...parts, ...rest].filter(s => s.trim()).map(entry)
  }
  const sentences = t.split(/(?<=\.)\s+(?=[A-Z])/)
  if (sentences.length < 2) return [entry(t)]
  const out = []
  for (const s of sentences) {
    if (out.length && GOES_ON.test(s)) out.at(-1).more = tidySpaces(`${out.at(-1).more} ${s}`)
    else out.push(entry(s))
  }
  return out
}

/**
 * A Gift's items paragraph as items (giftEntries). A shield's name is title-cased, so it reads as
 * the shield the market and creation's armor deal under the same name (shieldName).
 */
export const giftItems = text => {
  const semicolons = String(text ?? '').includes(';')
  return giftEntries(text).map(e => {
    const item = itemFromText(e.text)
    // The books' semicolon lists read as they always have; the other two shapes set each thing as a
    // phrase ("a kettle", "A ladle that …"), named without its article and its trailing words.
    const shaped = semicolons ? item : unArticled(item)
    return e.more ? { ...shaped, description: tidySpaces(`${shaped.description} ${e.more}`) } : shaped
  }).map(i => (SHIELD_WORD.test(i.name) ? { ...i, name: titleCase(i.name) } : i))
}

/**
 * The one name every shield the system makes takes (the maintainer's ask, 2026-12-04: the market's
 * armor said one word, a Gift's shield another): the first shield among the Gift Items rows'
 * things (`giftTexts`, each row's text), title-cased; else `fallback`, the Armor table's own word.
 * Chosen from the GM's tables as the game runs, never written in code.
 */
export const shieldName = (giftTexts, fallback) => {
  for (const text of giftTexts ?? []) {
    const shield = giftItems(text).find(i => SHIELD_WORD.test(i.name))
    if (shield) return shield.name
  }
  return fallback
}

/**
 * A line of the starting kit as an item. A line that opens with dice ("3d6 coins") is a quantity to
 * roll, of an item named by the rest; any other line is one item named as written ("4 sticks (1)" is
 * one bundle), taking the slots it marks.
 */
export const kitLine = text => {
  const dice = String(text ?? '').match(/^(\d+d\d+(?:\s*[+-]\s*\d+)?)\s+(.+)$/i)
  if (dice) {
    const { text: name } = splitSlots(dice[2])
    return { name: capitalise(name), formula: dice[1].replace(/\s+/g, ''), quantity: null, slots: 0 }
  }
  const { text: name, slots } = splitSlots(text)
  return { name: capitalise(name), formula: null, quantity: 1, slots }
}

/** The slot marker right after a word: "HEAVY (2) with a SHIELD (2)", "shield" -> 2; none -> null. */
const slotsAfter = (lower, word) => {
  const m = lower.match(new RegExp(`\\b${word}\\s*\\((\\d)\\)`))
  return m ? Number(m[1]) : null
}

/**
 * What an armor row gives, from its name: the book's two classes of armor stop 2 (heavy) or 1
 * (light) point of damage and take that many slots unless the row marks otherwise; a shield is an
 * item of its own, since it only counts while wielded. The words are the row's, title-cased, so
 * the items can be named as the book names them.
 *   "Heavy (2) with a Shield (2)" -> { armor: 'heavy', word: 'Heavy', value: 2, slots: 2, shield: 2, shieldWord: 'Shield' }
 *   "No Armor"                   -> { armor: null, word: null, value: 0, slots: 0, shield: null, shieldWord: null }
 */
export const armorParts = name => {
  const text = String(name ?? '')
  const lower = text.toLowerCase()
  const armor = /\bheavy\b/.test(lower) ? 'heavy' : /\blight\b/.test(lower) ? 'light' : null
  const shield = /\bshield\b/.test(lower)
  const wordOf = w => capitalise(text.match(new RegExp(`\\b${w}\\b`, 'i'))[0].toLowerCase())
  return {
    armor,
    word: armor ? wordOf(armor) : null,
    value: armor === 'heavy' ? 2 : armor === 'light' ? 1 : 0,
    slots: armor ? (slotsAfter(lower, armor) ?? (armor === 'heavy' ? 2 : 1)) : 0,
    shield: shield ? (slotsAfter(lower, 'shield') ?? 2) : null,
    shieldWord: shield ? wordOf('shield') : null
  }
}

/**
 * What a class of armor is, in the words of the rows: the text of the first row that gives that
 * class with text of its own. A row of armor and a shield may carry none (the user's ask, 2026-12-03:
 * the armor's description shows on the Purse). Rows are { name, description }.
 */
export const armorText = (rows, armor) => (armor && (rows ?? []).find(r => armorParts(r.name).armor === armor && String(r.description ?? '').trim())?.description) || ''

/** Which purse column a Bonus Item row sends the roll to: 1, 2, 3, 'any', or null when it names none. */
export const bonusColumn = text => {
  const lower = String(text ?? '').toLowerCase()
  const m = lower.match(/\bcolumn\s+(one|two|three|1|2|3)\b/)
  if (m) return { one: 1, two: 2, three: 3 }[m[1]] ?? Number(m[1])
  return /\bany\b/.test(lower) ? 'any' : null
}

/** The two offers of an "X or Y" row, or the one of a plain row. */
export const offersOf = text => choices(String(text ?? ''))

/** The families of a Gift's own per-Gift tables (rulebook/gifts.mjs), by what the sheet calls them. */
export const GIFT_FAMILIES = { innate: 'Innate Abilities', special: 'Special Abilities', mishaps: 'Mishaps' }

/** A Gift's talents paragraph as a list: entries set apart by commas or semicolons. */
export const giftTalents = text => String(text ?? '').split(/[,;]/).map(s => s.trim().replace(/[.]+$/, '')).filter(Boolean)
