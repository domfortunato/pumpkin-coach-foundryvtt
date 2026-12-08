/**
 * How the sheet finds a Gift's own tables, reads Gift Dice and picks what a Gift ability's share
 * posts: pure functions, tested in Node. The tables are the GM's (rulebook/world-tables.mjs flags
 * them `family`, `gift` and `giftKey`); no Gift's text lives here (CLAUDE.md, Content policy).
 */
import { markedBlocks } from '../rulebook/marks.mjs'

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

/**
 * A placeholder filled in, its name kept with its value (the user's ask, 2026-12-08): "[SUM: 7]",
 * a no-break space after the colon so a card never wraps the name away from the number.
 */
export const filledToken = (label, value) => `[${label}:\u00a0${value}]`

/** The book's placeholders filled in: [SUM] is the total shown on the dice, [DICE] how many were rolled. */
export const fillTokens = (text, { sum, dice }) => String(text ?? '')
  .replace(/\[\s*SUM\s*\]/gi, () => filledToken('SUM', sum))
  .replace(/\[\s*DICE\s*\]/gi, () => filledToken('DICE', dice))

/**
 * The same text as segments, so a card can show each filled placeholder bold, its name kept with
 * its value: `{ text }` for the words as stored, `{ token: true, value }` for a [SUM] or a [DICE],
 * `value` as filledToken writes it. Empty words between two placeholders are left out.
 */
export const tokenSegments = (text, { sum, dice }) => {
  const out = []
  const re = /\[\s*(SUM|DICE)\s*\]/gi
  const s = String(text ?? '')
  let at = 0
  for (const m of s.matchAll(re)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) })
    const label = m[1].toUpperCase()
    out.push({ token: true, value: filledToken(label, label === 'SUM' ? sum : dice) })
    at = m.index + m[0].length
  }
  if (at < s.length) out.push({ text: s.slice(at) })
  return out
}

/**
 * The rules' own terms a Gift's words are drawn bold for (docs/design.md, Rules terms in bold): the
 * two placeholders, a SAVE, the ranges, Armor as the books capitalise it (the number, not the thing
 * worn), a curse, an Ailment and each of the three by name, Wounded and Sapped, Trauma, the Virtues' names in the books'
 * capitals, Spend Time (Spending Time too) and a Gift Die or Gift Dice with their capitals, and advantage or disadvantage on a roll (followed by "on", so the plain word is left alone). Terms of the rules, matched in whatever the GM's table holds.
 */
const TERMS = /\[\s*(?:SUM|DICE)\s*\]|\bSAVEs?\b|\bNearby\b|\bStone['’]s Throw\b|\bOver Yonder\b|\bArmor\b|\b[Cc]urses?\b|\bAilments?\b|\bWeary\b|\bWoozy\b|\bBefuddled\b|\bWounded\b|\bSapped\b|\bTrauma\b|\bWITS\b|\bGRACE\b|\bRESOLVE\b|\bSpend(?:ing)? Time\b|\bGift Di(?:e|ce)\b|\b(?:[Dd]is)?[Aa]dvantage\b(?=\s+on\b)/g

/** A plain run cut at each rules term, the terms bold; a run already bold, or a token, is left whole. */
export const boldTerms = run => {
  if (run.token || run.bold) return [run]
  const out = []
  const s = String(run.text ?? '')
  let at = 0
  for (const m of s.matchAll(TERMS)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index), bold: false })
    out.push({ text: m[0], bold: true })
    at = m.index + m[0].length
  }
  if (at < s.length) out.push({ text: s.slice(at), bold: false })
  return out
}

/**
 * Marked words (rulebook/marks.mjs BOLD, PARA) as what a page or a card draws: paragraphs of runs,
 * each `{ text, bold }`; with `tokens` ({ sum, dice }), each [SUM] and [DICE] a `{ token, value }`
 * run of its own, as tokenSegments gives them. Words without marks are one paragraph. The rules'
 * terms in the plain words are bold runs too (boldTerms).
 * @param {string} marked
 * @param {{sum: number|string, dice: number|string}} [tokens]
 */
export const textBlocks = (marked, tokens = null) => markedBlocks(marked).map(runs => runs.flatMap(run => {
  if (!tokens) return boldTerms(run)
  return tokenSegments(run.text, tokens).flatMap(s => (s.token ? [s] : boldTerms({ text: s.text, bold: run.bold })))
}))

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

/**
 * What a share icon on the Gifts page posts (rolls.mjs postAbility), from the Gift's view
 * (gift-view.mjs) as it stands: `ref` is the icon's `data-ability`, 'intro' for the Gift's own
 * words, 'innate:N' or 'special:N' for the Nth row of its abilities, a Special Ability only once
 * unlocked. A row with no name posts its words as the name. `{ name, text, kindKey }`, the kind a
 * language key; null for no view, a locked or missing row, or a ref of no kind.
 */
export const abilityToShare = (view, ref) => {
  if (!view) return null
  const [group, at] = String(ref ?? '').split(':')
  if (group === 'intro') return { name: view.name ?? '', text: view.intro, kindKey: 'PUMPKINCOACH.Sheet.Gift' }
  const row = (group === 'innate' ? view.innate : group === 'special' ? view.special : [])[Number(at)]
  if (!row || (group === 'special' && !row.unlocked)) return null
  const kindKey = group === 'innate' ? 'PUMPKINCOACH.Sheet.Innate' : 'PUMPKINCOACH.Sheet.SpecialAbilities'
  return { name: row.name || row.text, text: row.name ? (row.marked ?? row.text) : '', kindKey }
}
