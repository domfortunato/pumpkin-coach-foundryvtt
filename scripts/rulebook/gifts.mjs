/**
 * Where each Gift's own spread is, in whichever book it comes from, and the tables every spread
 * carries. Structure only (CLAUDE.md, Content policy): page numbers, column spans, the labels and
 * headings the layout sets, and the dice. The Gifts' names, like everything else, are read out of
 * the GM's own PDFs.
 *
 * A Gift is a two-page spread. Its first page sets the Gift's name large, then an introduction,
 * "ITEMS:", "TALENTS:" and "Innate Abilities" (named paragraphs); its second page has "Special
 * Abilities" (numbered, one per level), the "MISHAPS" table (six rows, read by the doubled face of
 * the Gift Dice) and a footer that opens "[DICE] =". The core book has eight spreads in the d8's
 * order; The Princess and the Dragon adds two; Bog Wisdom is one landscape page with the two
 * halves side by side.
 */
import { keyOf } from './row-shapes.mjs'

/** The core Gifts, by number, whose sapping Mishap counts the roll that brings it. */
const SAPS_NOW = new Set([1, 2, 3, 4, 6, 7, 8])
const SAPS = { face: 3 }
const HURT = { damage: 'd4' }
/**
 * What each Gift's Mishaps ask that the system can do for her, by Gift number and doubled face
 * (sheet/mishap-rules.mjs; the maintainer's reading, 2026-12-04; numbers and keys only). Face 2 is
 * the same on every Gift; face 3 is `saps`; a face not listed is a matter for the table.
 */
const MISHAPS = {
  1: { 2: HURT, 4: { ailment: 'weary' } },
  2: { 2: HURT, 4: { ailment: 'woozy' }, 6: { ailment: 'befuddled' } },
  3: { 2: HURT, 4: { ailment: 'weary' }, 5: { ailment: 'woozy' }, 6: { wounded: true } },
  4: { 2: HURT, 5: { damage: 'sum', nearby: true, test: 'grace' }, 6: { wounded: true } },
  5: { 2: { ...HURT, nearby: true }, 4: { curse: 'random' }, 5: { spell: true }, 6: { wounded: true } },
  6: { 2: HURT, 4: { ailment: 'weary' }, 5: { heal: 'd6' }, 6: { wounded: true } },
  7: { 2: HURT, 4: { ailment: 'weary' }, 5: { ailment: 'woozy' } },
  8: { 2: HURT, 4: { ailment: 'befuddled' }, 5: { ailment: 'woozy' }, 6: { curse: 'random' } },
  9: { 2: HURT, 4: { ailment: 'woozy' }, 5: { curse: 9 } },
  10: { 2: HURT, 4: { ailment: 'weary' }, 5: { curse: 11 }, 6: { wounded: true } },
  11: { 2: HURT, 4: { ailment: 'weary' } }
}
/**
 * Printed pages of each Gift's first and second page, in the d8's order, then the supplements.
 * `saps`: the doubled face whose Mishap saps her as the Magic Mishap does (sheet/dice-track.mjs
 * sapsFrom): every Gift has one, on the same face. `now`: that Mishap says the roll that brings it
 * counts too; without it she is sapped from her next roll on (docs/design.md, Sapped).
 */
export const GIFT_SPREADS = [
  ...[14, 16, 18, 20, 22, 24, 26, 28].map((p, i) => ({ n: i + 1, source: 'core', first: { page: p }, second: { page: p + 1 }, saps: SAPS_NOW.has(i + 1) ? { ...SAPS, now: true } : { ...SAPS }, mishaps: MISHAPS[i + 1] })),
  { n: 9, source: 'dragon', first: { page: 60 }, second: { page: 61 }, saps: { ...SAPS }, mishaps: MISHAPS[9] },
  { n: 10, source: 'dragon', first: { page: 62 }, second: { page: 63 }, saps: { ...SAPS }, mishaps: MISHAPS[10] },
  { n: 11, source: 'bog', first: { page: 1, region: { x: [0, 0.5] } }, second: { page: 1, region: { x: [0.5, 1] } }, saps: { ...SAPS }, mishaps: MISHAPS[11] }
]
export const GIFT_COUNT = GIFT_SPREADS.length
/** How many Gifts the core book's own d8 covers. */
export const CORE_GIFTS = 8

/**
 * The tables on every spread. A part with a `name` is one table whose row N comes from Gift N's
 * spread; a part with a `family` is one table per Gift ("Mishaps: <the Gift's name>", named at
 * build time from the Gifts table). `side` is which page of the spread it stands on. `rich` keeps
 * the bold runs and paragraphs the book sets inside an entry (marks.mjs BOLD, PARA).
 */
export const GIFT_PARTS = [
  { name: 'Gift Items', side: 'first', kind: 'paragraphs', label: 'ITEMS:', until: 'TALENTS:' },
  { name: 'Gift Talents', side: 'first', kind: 'paragraphs', label: 'TALENTS:', until: 'Innate' },
  { family: 'Innate Abilities', side: 'first', kind: 'headed', count: 2, below: 'Innate', rich: true },
  { family: 'Special Abilities', side: 'second', kind: 'colon', first: 1, last: 4, formula: '1d4', below: 'Special', above: 'MISHAPS', rich: true },
  { family: 'Mishaps', side: 'second', kind: 'colon', entry: 'doubles', first: 1, last: 6, formula: '1d6', below: 'MISHAPS', above: '[DICE] =' }
]

const refOf = (spread, side) => ({ source: spread.source, page: spread[side].page, region: spread[side].region ?? 'full' })

/** The key of a per-Gift table: its family's slug and the Gift's number, "mishaps-3". */
export const giftTableKey = (family, n) => `${keyOf(family)}-${n}`

/**
 * Every concrete table the spreads give: the cross-Gift tables (one row per Gift, so the Gift's
 * number draws its row), then one table per Gift for each family.
 */
export const giftSpecs = (spreads = GIFT_SPREADS) => {
  const specs = []
  for (const part of GIFT_PARTS) {
    if (part.name) {
      // The formula follows the rows built: 1d8 from the core alone, 1d11 with the supplements.
      specs.push({ ...part, key: keyOf(part.name), pages: spreads.map(s => refOf(s, part.side)), first: 1, last: spreads.length, formula: null })
    } else {
      for (const s of spreads) specs.push({ ...part, key: giftTableKey(part.family, s.n), gift: s.n, pages: [refOf(s, part.side)] })
    }
  }
  return specs
}

/**
 * The Gifts table's rows beyond the core's list: each supplement Gift read off its first page,
 * where its name is set large above the introduction, which runs down to "ITEMS:".
 */
export const giftHeads = (spreads = GIFT_SPREADS) => spreads
  .filter(s => s.n > CORE_GIFTS)
  .map(s => ({ n: s.n, kind: 'giftHead', ref: refOf(s, 'first'), label: 'ITEMS:' }))
