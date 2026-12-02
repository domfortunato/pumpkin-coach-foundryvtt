/**
 * Where the character-creation tables are in the Perils & Princesses books: their names, printed
 * pages, the part of the page each stands in, their dice and how a row is shaped. Structure only,
 * read from the books' layout; none of their text. scripts/rulebook/tables.mjs reads the entries
 * out of the GM's own copies with these; the import writes them into the GM's world.
 *
 * The books are SOURCES, each a PDF the GM owns, with its own path and page offset in the settings
 * (PDF page = printed page + offset; 2 in the "Digital Pages" PDFs, where two unnumbered pages come
 * before printed page 1). A table's `pages` are printed pages of the core book when they are bare
 * numbers, or page refs { source, page, region? } for any book (refsOf normalises them).
 *
 * A region is 'full' or { x: [from, to] } as fractions of the page width, for tables that stand
 * side by side. `below` names a heading a table starts under and `above` one it ends before, both
 * looked for on the whole page. `kind` says how a row is shaped: 'either' (a row offers two
 * choices, "X or Y"), 'gift' (a paragraph whose name is set in capitals), 'named' (a name in
 * capitals, then a description), 'weapon' (a name, its slots and its damage die), 'list' (an
 * unnumbered list of `count` lines), 'paragraphs' (one labelled paragraph per page, each page one
 * row: from the segment that opens with `label` down its column to the one that opens with
 * `until`), 'headed' (`count` unnumbered paragraphs that each open "Name: …"), 'amounts' (the same,
 * each opening with an amount, "5sp: …"), 'blocks' (one row per page ref: all the text in its
 * region between `below` and `above`, for blocks of text side by side), 'colon' (numbered
 * entries that open "Name: …"; with `entry: 'doubles'` the numbers are "1s–" … "6s–"), else plain
 * text. A range table ("1-2:", "3-5:") covers first..last with fewer rows than numbers. `append`
 * adds rows read elsewhere, each off its own page (gifts.mjs). A `formula` of null follows the
 * rows built. `group: 'sheet'` marks a table the Princess sheet reads rather than creation (the
 * Virtue Examples, the Ailments): the import lists those in a group of their own.
 */
import { CORE_GIFTS, GIFT_COUNT, giftHeads, giftSpecs } from './gifts.mjs'
import { keyOf } from './tables.mjs'

/** The books, by id. `lang` names each one's settings in the language file. */
export const SOURCES = {
  core: { name: 'Core Rulebook v1.2, "Digital Pages" PDF', pdfPages: 115, offset: 2, lang: 'Rulebook', settings: { pdf: 'rulebook-pdf', offset: 'rulebook-page-offset' } },
  dragon: { name: 'The Princess and the Dragon v1.0, "Digital Pages" PDF', pdfPages: 68, offset: 2, lang: 'Dragon', settings: { pdf: 'dragon-pdf', offset: 'dragon-page-offset' } },
  bog: { name: 'Bog Wisdom v1.0, one page', pdfPages: 1, offset: 0, lang: 'Bog', settings: { pdf: 'bog-pdf', offset: 'bog-page-offset' } }
}
export const SOURCE_IDS = Object.keys(SOURCES)
/** The core book, which the first callers knew as the one rulebook. */
export const RULEBOOK = SOURCES.core

const d20 = (name, extra) => ({ name, first: 1, last: 20, formula: '1d20', ...extra })
const d6 = (name, extra) => ({ name, first: 1, last: 6, formula: '1d6', ...extra })
const third = i => ({ x: [[0, 0.45, 0.68][i], [0.45, 0.68, 1][i]] })
const purseThird = i => ({ x: [[0, 0.38, 0.66][i], [0.38, 0.66, 1][i]] })
const virtueThird = i => ({ x: [[0, 0.32, 0.59][i], [0.32, 0.59, 1][i]] })

/** The character-creation tables of the core book. The Gifts' own tables come from gifts.mjs. */
export const TABLES = [
  // A Princess's name: one roll on each of three columns, read together.
  d20('First Names', { pages: [10], region: third(0), below: 'Roll d20 for each column', kind: 'either' }),
  d20('Realm Adjectives', { pages: [10], region: third(1), below: 'Roll d20 for each column' }),
  d20('Realm Places', { pages: [10], region: third(2), below: 'Roll d20 for each column' }),
  { name: 'Fairy Godmothers', pages: [11], region: 'full', below: 'My Fairy Godmother is', first: 1, last: 8, formula: '1d8' },
  // Eight paragraphs in two columns, the Gift's name set in capitals in each; then the supplements'
  // Gifts, each read off the first page of its spread. The formula follows the rows built.
  { name: 'Gifts', pages: [13], region: 'full', below: 'Roll d8 or choose your Gift', first: 1, last: GIFT_COUNT, core: CORE_GIFTS, formula: null, kind: 'gift', append: giftHeads() },
  // Four tables on one page: three d6 stacked in the left column, one d20 in the right.
  d6('Appearance', { pages: [31], region: { x: [0, 0.5] }, below: 'At first glance', above: 'Those close to me' }),
  d20('Motivations', { pages: [31], region: { x: [0.5, 1] }, below: 'What really motivates me' }),
  d6('Reputations', { pages: [31], region: { x: [0, 0.5] }, below: 'Those close to me', above: 'Secretly' }),
  d6('Secrets', { pages: [31], region: { x: [0, 0.5] }, below: 'Secretly' }),
  // Not a roll: what each Virtue is tested for, a block of text under each Virtue's heading, the
  // three side by side above the Heart Points box, in the system's order (resolve, grace, wits).
  // The sheet shows them on its Virtues page.
  { name: 'Virtue Examples', pages: [0, 1, 2].map(i => ({ source: 'core', page: 30, region: virtueThird(i) })), below: 'Resolve', above: 'Heart Points', kind: 'blocks', first: 1, last: 3, formula: null, group: 'sheet' },
  // Not a roll: the page on the Ailments, one block under its heading to the foot of the page (what
  // each does, then how they end). The sheet shows each Ailment's part as its tooltip (sheet/ailment-view.mjs).
  { name: 'Ailments', pages: [{ source: 'core', page: 44, region: 'full' }], below: 'Ailments', kind: 'blocks', first: 1, last: 1, formula: null, group: 'sheet' },
  // Not a roll: the passage under its heading on the Virtues' page, to the foot of the page (what Heart
  // Points are). The sheet shows it as the Heart Points bar's tooltip (sheet/hp-view.mjs).
  { name: 'Heart Points', pages: [{ source: 'core', page: 30, region: 'full' }], below: 'Heart Points', kind: 'blocks', first: 1, last: 1, formula: null, group: 'sheet' },
  d20('Talents', { pages: [33], region: 'full', kind: 'either' }),
  // Not a roll: the items every Princess packs, as an unnumbered list.
  { name: 'Starting Kit', pages: [34], region: 'full', below: 'adventure:', above: 'Roll on the following', kind: 'list', count: 6 },
  // Six blocks in a grid, a name in capitals over two lines of clothes.
  d6('Clothing', { pages: [35], region: 'full', above: 'Armor & Shields', kind: 'named' }),
  // Four range blocks side by side: 1-2, 3-5, 6-15, 16-20.
  d20('Armor', { pages: [35], region: 'full', below: 'Roll d20 for your armor', kind: 'named' }),
  // Three d20 columns, one roll on each; the bonus table below them names a column to roll again.
  d20('Purse Column One', { pages: [37], region: purseThird(0), below: 'I always carry', above: 'Bonus Item' }),
  d20('Purse Column Two', { pages: [37], region: purseThird(1), below: 'Glad I remembered', above: 'Bonus Item' }),
  d20('Purse Column Three', { pages: [37], region: purseThird(2), below: "How'd this get", above: 'Bonus Item' }),
  d20('Bonus Item', { pages: [37], region: 'full', below: 'Bonus Item' }),
  // Twelve entries scattered over two pages, each a name with its slots, then "dN damage." and notes.
  { name: 'Weapons', pages: [38, 39], region: 'full', first: 1, last: 12, formula: '1d12', kind: 'weapon' },
  // Not a roll: the book's six price tiers for gear, in two columns under the heading, each an
  // amount and a line of what sells at it. The marketplace shows them as its legend.
  { name: 'Gear Prices', pages: [82], region: 'full', below: 'Gear Prices', kind: 'amounts', count: 6, formula: null }
]

/**
 * Where the books' stat blocks are, for the characters the import builds (the Actors folder Other
 * Characters, one subfolder per adventure): one spec per adventure, its pages and how many blocks it
 * holds. The core book's monster pages are one; the adventure printed in the core book is another;
 * The Princess and the Dragon, an adventure as a whole book, a third. A folder's name is the
 * adventure's title read from `titleRef` (the largest text on that page) in the GM's own copy, else
 * the book's name (`titleBook`), else the system's own label (`label`, a language key) or the
 * book's name and the adventure's number. Structure only: no title or name of the books is here.
 */
const pagesOf = (source, list) => list.map(page => ({ source, page }))
export const MONSTER_SPECS = [
  { key: 'core-monsters', kind: 'monsters', group: 'characters', source: 'core', label: 'PUMPKINCOACH.Import.Bestiary', pages: pagesOf('core', [65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77]), count: 24 },
  { key: 'core-adventure-1', kind: 'monsters', group: 'characters', source: 'core', adventure: 1, titleRef: { source: 'core', page: 88 }, pages: pagesOf('core', [100]), count: 6 },
  { key: 'dragon-adventure', kind: 'monsters', group: 'characters', source: 'dragon', adventure: 1, titleBook: 'dragon', pages: pagesOf('dragon', [6, 12, 13, 15, 16, 17, 18, 20, 22, 29, 30, 37, 54, 56]), count: 17 }
]

/** Every table the import reads: the core's, then the Gifts' own (gifts.mjs). */
export const ALL_SPECS = [...TABLES, ...giftSpecs()]

/** A spec's pages as refs { source, page, region }. */
export const refsOf = spec => (spec.pages ?? []).map(p => (typeof p === 'number'
  ? { source: 'core', page: p, region: spec.region ?? 'full' }
  : { region: spec.region ?? 'full', ...p }))

/** The key a spec's world table carries: its own, or the slug of its name. */
export const specKey = spec => spec.key ?? keyOf(spec.name)

/**
 * A spec with its pages resolved to PDF indexes for the given offsets ({ core: 2, … }): `refs`
 * and `append[].ref` gain `pdfIndex`, which is what the parser's pages are keyed by.
 */
export const resolveSpec = (spec, offsets) => {
  const resolve = ref => ({ ...ref, pdfIndex: ref.page + (offsets[ref.source] ?? 0) })
  return {
    ...spec,
    refs: refsOf(spec).map(resolve),
    append: (spec.append ?? []).map(a => ({ ...a, ref: resolve(a.ref) })),
    ...(spec.titleRef ? { titleRef: resolve({ region: 'full', ...spec.titleRef }) } : {})
  }
}

/** A table's spec by name, or undefined. Per-Gift tables have no fixed name: find those by key. */
export const tableSpec = name => ALL_SPECS.find(t => t.name === name)
export const specByKey = key => ALL_SPECS.find(t => specKey(t) === key)

/** The printed page a catalogued table starts on, or null. */
export const cataloguePage = name => {
  const spec = tableSpec(name)
  return spec ? refsOf(spec)[0]?.page ?? null : null
}
