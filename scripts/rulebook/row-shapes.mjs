/**
 * How a table's rows are shaped. Pure functions over a row's text, importing nothing, so they run in
 * the browser and in Node alike. The parser (tables.mjs) reads the rows off the pages; these give a
 * row the name and description a world roll table stores (shapeRow), and read a row's parts for the
 * generator, the market and the things the import builds (weaponParts, itemParts,
 * magicWeaponParts, spellParts). The parser leans on a few of them too (colonParts, opensWithName,
 * titleCase, HEAD_SEPARATOR). keyOf is the key a table's name is known by.
 */

/** The key of a table's name: lower case, accents dropped, runs of anything else one "-". */
export const keyOf = name => String(name ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')

/** What keeps a spell's first line (name, range, save) apart from its text in a row. */
export const HEAD_SEPARATOR = ' — '

const GLUE = new Set(['and', 'a', 'an', 'of', 'the', 'or'])
/** Small words a paragraph's name may hold inside it ("Song of the Sea", "Light in the Dark"). */
const NAME_GLUE = new Set([...GLUE, '&', 'is', 'in', 'on', 'to', 'for', 'with', 'at', 'by', 'from', 'up'])
const CAPS_WORD = /^[A-Z][A-Z'’-]*[,.]?$/
const SLOTS = /^\(\d\)$/
/** "Name: text", the name at most this many words. */
const NAME_WORDS = 6
const COLON_ENTRY = /^([^:]{1,60}):\s+(\S.*)$/

/** "A TAILOR" -> "A Tailor"; "(2)" and "&" stay; glue words stay lower unless first. */
export const titleCase = s => s.split(/\s+/).map((w, i) => {
  if (SLOTS.test(w) || w === '&') return w
  const lower = w.toLowerCase()
  if (GLUE.has(lower) && i > 0) return lower
  return lower[0].toUpperCase() + lower.slice(1)
}).join(' ')

/** "X or Y": the two choices a row offers; a row without "or" is one choice. */
export const choices = text => text.split(/\s+or\s+/i).map(s => s.trim()).filter(Boolean)

/**
 * The name a gift paragraph sets in capitals ("… a WILD HEART. Because …" -> "Wild Heart"): the first
 * run of two or more capitalised words, else the first capitalised word, else null.
 */
export const giftName = text => {
  const m = text.match(/\b([A-Z]{2,}(?:\s+[A-Z]{2,})+)\b/) ?? text.match(/\b([A-Z]{2,})\b/)
  return m ? titleCase(m[1]) : null
}

/**
 * A row that opens with a name in capitals, then its description: "A TAILOR Thimble hat" ->
 * { name: "A Tailor", rest: "Thimble hat" }. "(2)", "&" and glue words may sit inside the name
 * ("HELM (1) and a CLOAK (1)"), but the name never ends on a glue word.
 */
export const namedParts = text => {
  const words = text.split(/\s+/)
  let end = 0
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (CAPS_WORD.test(w) || SLOTS.test(w) || w === '&') end = i + 1
    else if (!GLUE.has(w.toLowerCase())) break
  }
  if (!end) return { name: '', rest: text }
  return { name: titleCase(words.slice(0, end).join(' ').replace(/[,.]$/, '')), rest: words.slice(end).join(' ') }
}

/** Whether a run of words reads as a paragraph's name: short, each word capitalised or a small word. */
const isEntryName = name => {
  const words = name.trim().split(/\s+/).filter(Boolean)
  // A thing's slots may follow its name: "Kettle (1)".
  if (words.length > 1 && SLOTS.test(words.at(-1))) words.pop()
  if (!words.length || words.length > NAME_WORDS || !/^[A-Z]/.test(words[0])) return false
  return words.every((w, i) => /^[A-Z]/.test(w) || (i > 0 && NAME_GLUE.has(w.toLowerCase())))
}

/** An amount as an entry's name: a number and a short unit, with a few words after ("5sp", "100sp or more"). */
const AMOUNT_NAME = /^\d+\s*[a-z]{1,4}(?:\s+[a-z]+){0,3}$/i

/**
 * The name before the first ": " and the rest, or no name when the text does not open with one.
 * `entry` is 'name' (a short capitalised name) or 'amount' (a number with its unit).
 */
export const colonParts = (text, entry = 'name') => {
  const m = String(text ?? '').match(COLON_ENTRY)
  const ok = m && (entry === 'amount' ? AMOUNT_NAME.test(m[1].trim()) : isEntryName(m[1]))
  if (!ok) return { name: '', rest: String(text ?? '') }
  return { name: m[1].trim(), rest: m[2].trim() }
}

/** Whether an entry's first line opens with its name: "Name: text", or a short name on its own. */
export const opensWithName = text => Boolean(colonParts(text).name) || isEntryName(text)

/**
 * A weapon row: "Ladle (1) d4 damage. Hot soup …" ->
 * { name: "Ladle", slots: 1, damage: "d4", description: "Hot soup …" }; null when the row
 * has no "dN damage".
 */
export const weaponParts = text => {
  const m = text.match(/^(.+?)\s*(?:\((\d)\))?\s+d(\d+)\s+damage\.?\s*(.*)$/s)
  if (!m) return null
  return { name: m[1].trim(), slots: m[2] ? Number(m[2]) : null, damage: `d${m[3]}`, description: m[4].trim() }
}

/** A Gift Die count in brackets: "(3 GD)", "(d12 damage, 3 GD)". */
const GD_COUNT = /(\d+)\s*GD\b/i

/**
 * A magic thing's row: "Name (1): (2 GD) text" or "Name: text" ->
 * { name: "Name", slots: 1, gd: 2, die: null, text: "text" }; the slots, Gift Dice and die null when
 * not given. Brackets right after the colon are read when every one of them is slots (a lone
 * number), a Gift Dice count, or a damage die with or without a Gift Dice count after a comma, a
 * colon after them dropped; otherwise the text keeps them all.
 */
export const itemParts = text => {
  const { name, rest } = colonParts(text)
  if (!name) return null
  const slot = name.match(/\s*\((\d)\)$/)
  const parts = { name: slot ? name.slice(0, slot.index).trim() : name, slots: slot ? Number(slot[1]) : null, gd: null, die: null, text: rest }
  const found = { slots: parts.slots, gd: null, die: null }
  let body = rest
  let read = false
  for (let lead = body.match(/^\(([^)]*)\)\s*:?\s*/); lead; lead = body.match(/^\(([^)]*)\)\s*:?\s*/)) {
    const inner = lead[1].trim()
    const gd = inner.match(GD_COUNT)
    const die = inner.match(/^(\d*d\d+)\s+damage\b/i)
    if (/^\d$/.test(inner) && found.slots === null) found.slots = Number(inner)
    else if (die) {
      found.die = die[1].toLowerCase().replace(/^1d/, 'd')
      if (gd) found.gd = Number(gd[1])
    } else if (gd && inner === gd[0].trim()) found.gd = Number(gd[1])
    else return parts
    body = body.slice(lead[0].length)
    read = true
  }
  return read ? { ...parts, ...found, text: body.trim() } : parts
}

/**
 * An enchanted weapon's row: "LADLE OF DOOM (2) : (d12 damage, 3 GD) text" ->
 * { name: "Ladle of Doom", slots: 2, die: "d12", gd: 3, text: "text" }; null without a damage die.
 */
export const magicWeaponParts = text => {
  const m = String(text ?? '').match(/^(.+?)\s*(?:\((\d)\))?\s*:\s*\(\s*(\d*d\d+)\s+damage\s*(?:,\s*([^)]*))?\)\s*(.*)$/is)
  if (!m) return null
  const gd = (m[4] ?? '').match(GD_COUNT)
  return { name: titleCase(m[1].trim()), slots: m[2] ? Number(m[2]) : null, die: m[3].toLowerCase().replace(/^1d/, 'd'), gd: gd ? Number(gd[1]) : null, text: m[5].trim() }
}

/**
 * A spell's row: its first line, then HEAD_SEPARATOR, then its text:
 * "Soup Storm Range: Nearby, Save: WITS — A cloud of soup …" ->
 * { name: "Soup Storm", range: "Nearby", save: "WITS", text: "A cloud of soup …" }; null when the
 * row has no "Range:". A row typed without the separator reads its range as the first word.
 */
export const spellParts = text => {
  const t = String(text ?? '')
  const cut = t.indexOf(HEAD_SEPARATOR.trim())
  const head = cut >= 0 ? t.slice(0, cut).trim() : t
  const body = cut >= 0 ? t.slice(cut + 1).trim() : ''
  const m = head.match(/^(.+?)\s+Range\s*:\s*(.+?)(?:\s*,\s*Save\s*:\s*([A-Za-z]+))?\s*$/)
  if (cut >= 0 && m) return { name: m[1].trim(), range: m[2].trim(), save: m[3] ? m[3].toUpperCase() : null, text: body }
  const loose = t.match(/^(.+?)\s+Range\s*:\s*(\S+)(?:\s*,\s*Save\s*:\s*([A-Za-z]+))?\s*(.*)$/)
  if (!loose) return null
  return { name: loose[1].trim(), range: loose[2].replace(/,$/, ''), save: loose[3] ? loose[3].toUpperCase() : null, text: loose[4].trim() }
}

/** A name and what follows it, from a { name, rest } reading; null when it found no name. */
const restOf = p => (p.name ? { name: p.name, description: p.rest } : null)
/** A reader's name and the whole row as the description; null when the reader cannot read the row. */
const wholeOf = read => text => {
  const p = read(text)
  return p ? { name: p.name, description: text } : null
}

/**
 * Each kind's row shape, as shapeRow's table below lists them: the text to { name, description }, or
 * null for the 'else' shape. It sits after the readers it names, which do not exist until their
 * lines have run, and has a null prototype, so no kind is ever read as an Object method.
 */
const SHAPES = Object.assign(Object.create(null), {
  gift: t => {
    const name = giftName(t)
    return name ? { name, description: t } : null
  },
  named: t => restOf(namedParts(t)),
  colon: t => restOf(colonParts(t)),
  headed: t => restOf(colonParts(t)),
  amounts: t => restOf(colonParts(t, 'amount')),
  weapon: wholeOf(weaponParts),
  item: wholeOf(itemParts),
  titled: wholeOf(itemParts),
  run: wholeOf(itemParts),
  'magic-weapon': wholeOf(magicWeaponParts),
  spell: wholeOf(spellParts)
})

/**
 * Shape a parsed row for its table's kind, into what the roll table stores: a short `name` (what a
 * roll shows) and, for the kinds that carry more, the full text as `description`.
 *   gift            the name set in capitals; the paragraph
 *   named           the name in capitals; what follows it
 *   colon, headed   the name before the colon; what follows it
 *   amounts         the amount before the colon ("5sp"); what follows it
 *   weapon          the weapon's name; the whole row, so its slots and damage stay readable
 *   item, titled, run  the thing's name without its slots; the whole row (slots, Gift Dice, text)
 *   magic-weapon    the weapon's name; the whole row
 *   spell           the spell's name; the whole row (range, save, text)
 *   else            the text as the name, no description
 * A row its kind's reader (SHAPES) cannot read takes the 'else' shape too.
 */
export const shapeRow = (kind, row) => ({ range: row.range, ...(SHAPES[kind]?.(row.text) ?? { name: row.text, description: '' }) })
