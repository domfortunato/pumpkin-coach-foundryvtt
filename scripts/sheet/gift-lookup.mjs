/**
 * How the sheet finds a Gift's own tables and reads Gift Dice: pure functions, tested in Node. The
 * tables are the GM's (rulebook/world-tables.mjs flags them `family`, `gift` and `giftKey`); no
 * Gift's text lives here (CLAUDE.md, Content policy).
 */
import { markedBlocks } from '../rulebook/tables.mjs'

/**
 * The per-Gift tables that belong to a Gift, one per family: a table whose `giftKey` is the Gift's
 * system key first, else one whose `gift` number is the Gift's row number (an older build, or a Gift
 * whose name the system could not match to a key).
 * @param {{family?:string, gift?:number, giftKey?:string}[]} tables  the flags of each table (with whatever else the caller wants back)
 * @param {{key?:string|null, n?:number|null}} gift
 * @returns {Record<string, object>} by family
 */
export const giftTablesFor = (tables, { key = null, n = null } = {}) => {
  const out = {}
  const take = pred => {
    for (const t of tables ?? []) if (t.family && !out[t.family] && pred(t)) out[t.family] = t
  }
  if (key) take(t => t.giftKey === key)
  if (n != null) take(t => t.gift === n)
  return out
}

/** The faces that come up twice or more in a set of dice, lowest first; [] when none. */
export const doubles = faces => {
  const count = new Map()
  for (const f of faces ?? []) count.set(f, (count.get(f) ?? 0) + 1)
  return [...count].filter(([, c]) => c >= 2).map(([f]) => f).sort((a, b) => a - b)
}

/** The book's placeholders filled in: [SUM] is the total shown on the dice, [DICE] how many were rolled. */
export const fillTokens = (text, { sum, dice }) => String(text ?? '')
  .replace(/\[\s*SUM\s*\]/gi, String(sum))
  .replace(/\[\s*DICE\s*\]/gi, String(dice))

/**
 * The same text as segments, so a card can show each filled placeholder bold and kept in its
 * brackets: `{ text }` for the words as stored, `{ token: true, value }` for a [SUM] or a [DICE].
 * Empty words between two placeholders are left out.
 */
export const tokenSegments = (text, { sum, dice }) => {
  const out = []
  const re = /\[\s*(SUM|DICE)\s*\]/gi
  const s = String(text ?? '')
  let at = 0
  for (const m of s.matchAll(re)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) })
    out.push({ token: true, value: String(m[1].toUpperCase() === 'SUM' ? sum : dice) })
    at = m.index + m[0].length
  }
  if (at < s.length) out.push({ text: s.slice(at) })
  return out
}

/**
 * Marked words (rulebook/tables.mjs BOLD, PARA) as what a page or a card draws: paragraphs of runs,
 * each `{ text, bold }`; with `tokens` ({ sum, dice }), each [SUM] and [DICE] a `{ token, value }`
 * run of its own, as tokenSegments gives them. Words without marks are one paragraph.
 * @param {string} marked
 * @param {{sum: number|string, dice: number|string}} [tokens]
 */
export const textBlocks = (marked, tokens = null) => markedBlocks(marked).map(runs => runs.flatMap(run => {
  if (!tokens) return [run]
  return tokenSegments(run.text, tokens).map(s => (s.token ? s : { text: s.text, bold: run.bold }))
}))

/**
 * How many dice to offer by default: the Princess's level's worth of dice (one per level, at most
 * the four numbered boxes) less the ones ticked as spent, and never fewer than one. With `available`
 * (the GM's free Heart Dice option: the count her player set), the first that many of all the boxes,
 * the extra one included, less the spent ones. The extra die counts when she has it (`extra`).
 * @param {Record<string, boolean>} boxes  the dice checkboxes as stored
 * @param {number} level
 * @param {string[]} keys  the box keys in order, the numbered ones first
 * @param {number} [available]
 * @param {boolean} [extra]
 */
export const defaultDiceCount = (boxes, level, keys, available, extra = false) => {
  const counted = available === undefined
    ? [...keys.slice(0, 4).slice(0, Math.max(1, Math.min(4, level))), ...(extra ? keys.slice(4) : [])]
    : keys.slice(0, Math.max(1, Math.min(keys.length, available)))
  return Math.max(1, counted.filter(k => !boxes?.[k]).length)
}

/** The most Heart Dice a player may set under the GM's free Heart Dice option: the five boxes. */
export const MAX_FREE_DICE = 5

/**
 * How many Heart Dice she has under the GM's free option: the count her player set, 1 to 5; while
 * none is set, her level, held to the same range.
 * @param {unknown} flag  the stored count, if any
 * @param {number} level
 */
export const availableDice = (flag, level) => {
  const set = flag !== null && flag !== undefined && flag !== '' && Number.isFinite(Number(flag))
  const n = Math.round(set ? Number(flag) : Number(level) || 1)
  return Math.max(1, Math.min(MAX_FREE_DICE, n))
}

/**
 * A row's introduction without the name it opens with: the Gifts table stores "NAME. Intro" whole
 * as the description, with the name taken out as the row's name.
 */
export const introOf = (description, name) => {
  const text = String(description ?? '').trim()
  const head = String(name ?? '').trim()
  if (!head || !text.toLowerCase().startsWith(head.toLowerCase())) return text
  return text.slice(head.length).replace(/^[\s.:;,-]+/, '')
}
