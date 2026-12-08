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
 *
 * More kinds, for the book's other tables (BOOK_TABLES): 'item' (a magic thing, "Name (1): (2 GD)
 * text", its slots and Gift Dice optional), 'magic-weapon' ("NAME (n) : (dN damage, n GD) text") and
 * 'spell' (a first line "Name Range: …, Save: …" over the spell's text), 'titled' (entries each under a
name set larger than their text) and 'run' (unnumbered paragraphs kept apart by gaps, each naming
its subject in its first words), both read as "Name: text", the first `skip` dropped and at most
`count` kept. `columns: 1` reads a list
 * set on a slant as one column; `nested` keeps a short numbered list inside an entry; `fence` lets
 * another table's numbers end an entry; `gaps` lists numbers the book's own table skips. Every
 * table has a `section` (sectionOf), which is its group in the import, its subfolder in the world
 * and its heading on the dashboard; SECTIONS gives their order.
 */
import { CORE_GIFTS, GIFT_COUNT, giftHeads, giftSpecs } from './gifts.mjs'
import { keyOf } from './row-shapes.mjs'

/** The books, by id. `lang` names each one's settings in the language file. */
export const SOURCES = {
  core: { name: 'Core Rulebook v1.2, "Digital Pages" PDF', pdfPages: 115, offset: 2, lang: 'Rulebook', settings: { pdf: 'rulebook-pdf', offset: 'rulebook-page-offset' } },
  dragon: { name: 'The Princess and the Dragon v1.0, "Digital Pages" PDF', pdfPages: 68, offset: 2, lang: 'Dragon', settings: { pdf: 'dragon-pdf', offset: 'dragon-page-offset' } },
  bog: { name: 'Bog Wisdom v1.0, one page', pdfPages: 1, offset: 0, lang: 'Bog', settings: { pdf: 'bog-pdf', offset: 'bog-page-offset' } }
}
export const SOURCE_IDS = Object.keys(SOURCES)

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
  // amount and a line of what sells at it. The marketplace shows them as its legend. It stands on the
  // treasure page, so it is filed with the treasure.
  { name: 'Gear Prices', pages: [82], region: 'full', below: 'Gear Prices', kind: 'amounts', count: 6, formula: null, section: 'treasure' },
  // Not a roll: the three steps of Trauma, each a paragraph that opens with its step's word set
  // large. The sheet shows each step as its Trauma box's tooltip (sheet/trauma-view.mjs).
  { name: 'Trauma', pages: [['one', 'two'], ['two', 'three'], ['three', null]].map(([label, until]) => ({ source: 'core', page: 53, region: 'full', label, until })), kind: 'paragraphs', first: 1, last: 3, formula: null, group: 'sheet' }
]

/**
 * The sections, in the order the import, the world's folders and the dashboard show them. A
 * section with a `parent` is a subfolder of its parent's. 'creation' and 'sheet' stay in the root
 * folder, as the Gifts' shared tables do; every other section is a subfolder of its own. An
 * adventure's section is 'adventure:<key>', the key of its MONSTER_SPECS entry, so its folder is
 * named from the same title read.
 */
export const SECTIONS = [
  { key: 'creation', root: true },
  { key: 'sheet', root: true },
  { key: 'wrinkles' },
  { key: 'wounds' },
  { key: 'magic' },
  { key: 'monsters' },
  { key: 'monster-maker', parent: 'monsters' },
  { key: 'curses' },
  { key: 'strangers' },
  { key: 'treasure' }
]
export const SECTION_KEYS = SECTIONS.map(s => s.key)

const d4 = (name, extra) => ({ name, first: 1, last: 4, formula: '1d4', ...extra })
const d8 = (name, extra) => ({ name, first: 1, last: 8, formula: '1d8', ...extra })
const d12 = (name, extra) => ({ name, first: 1, last: 12, formula: '1d12', ...extra })
const twoD6 = (name, extra) => ({ name, first: 2, last: 12, formula: '2d6', ...extra })
const span = (from, to) => ({ x: [from, to] })
const ref = (source, page, region = 'full') => ({ source, page, region })
const CORE_ADVENTURE = 'adventure:core-adventure-1'
const DRAGON_ADVENTURE = 'adventure:dragon-adventure'

/**
 * The book's other tables: the GM's rollers and the magic things (the maintainer's asks,
 * 2026-12-02). Named in the system's words; the headings they are read under are the book's.
 */
export const BOOK_TABLES = [
  // Four d6 stacked in the right of the page, each under its "d6 …" heading.
  d6('Dungeon Wrinkles', { pages: [47], region: span(0.45, 1), below: 'd6 DUNGEON', above: 'd6 TRAVEL', section: 'wrinkles' }),
  d6('Travel Wrinkles', { pages: [47], region: span(0.45, 1), below: 'd6 TRAVEL', above: 'd6 OVERNIGHT', section: 'wrinkles' }),
  d6('Overnight Wrinkles', { pages: [47], region: span(0.45, 1), below: 'd6 OVERNIGHT', above: 'd6 TOWN', section: 'wrinkles' }),
  d6('Town Wrinkles', { pages: [47], region: span(0.45, 1), below: 'd6 TOWN', section: 'wrinkles' }),
  // `effects`: what a row marks on her that the sheet keeps (sheet/damage-rules.mjs woundEffects), by
  // the row's number, the maintainer's reading (2026-12-04): Ailments, or a Trauma. The rest is the row's words.
  // `ends`: what ends a row's Ailments and takes the wound off her list (damage-rules.mjs restEnds; the
  // maintainer's ruling, 2026-12-07): a Rest, a Picnic, or 'homely', a Rest in a homely place. A row
  // with none is ended by hand.
  d8('Wounded', {
    pages: [52],
    region: 'full',
    below: 'wounded table',
    kind: 'colon',
    section: 'wounds',
    effects: { 2: { ailments: ['weary'] }, 3: { ailments: ['woozy'], ends: ['rest', 'picnic'] }, 5: { ailments: ['befuddled'], ends: ['rest'] }, 6: { ailments: ['weary', 'woozy'], ends: ['homely'] }, 8: { trauma: true } }
  }),
  // Magic: the Mishaps by the doubled face, the spells, then the magic things.
  // `saps`: the doubled face whose Mishap saps her, this cast included (sheet/dice-track.mjs sapsFrom).
  // `mishaps`: what the other faces ask that the system can do for her (sheet/mishap-rules.mjs).
  d6('Magic Mishaps', { pages: [54], region: 'full', below: 'MAGIC MISHAPS', kind: 'colon', entry: 'doubles', section: 'magic', saps: { face: 3, now: true }, mishaps: { 2: { damage: 'd4' }, 4: { spell: true }, 5: { ailment: 'woozy' }, 6: { curse: 'random' } } }),
  // Not a roll: the first two of the page's four paragraphs, each under a name set large, the
  // spellbook and the garments; world-items.mjs builds them as things (a grimoire, a Gift Die given).
  { name: 'Magic Gear', pages: [55], region: 'full', kind: 'titled', count: 2, formula: null, section: 'magic' },
  d20('Spells', { pages: [56, 57], region: 'full', kind: 'spell', section: 'magic' }),
  // Two columns; the eighth entry holds a short d6 of its own, read as the next table.
  { name: 'Wondrous Items', pages: [58], region: 'full', first: 1, last: 10, formula: '1d10', kind: 'item', nested: true, section: 'magic' },
  d6('Wondrous Item 8', { pages: [58], region: span(0.45, 1), fence: true, section: 'magic' }),
  // Four example relics in a grid, then what a relic looks like (d20) beside how it recharges (d6).
  d4('Relics', { pages: [59], region: 'full', above: 'You can devise', kind: 'item', section: 'magic' }),
  d20('Relic Looks', { pages: [59], region: span(0, 0.55), below: 'This relic is', section: 'magic' }),
  d6('Relic Recharges', { pages: [59], region: span(0.55, 1), below: 'and recharges', section: 'magic' }),
  d6('Herbs & Mushrooms', { pages: [60], region: 'full', kind: 'item', section: 'magic' }),
  // Set on a slant: one column however far the numbers drift.
  d6('Potions', { pages: [61], region: 'full', kind: 'item', columns: 1, section: 'magic' }),
  // Not a roll: the two paragraphs after the page's introduction, above its list, each naming the
  // potion in its first words; their dice are read into the built thing's roll, so it heals.
  { name: 'Potions of Healing', pages: [61], region: 'full', below: 'Potions', above: '1.', kind: 'run', skip: 1, count: 2, formula: null, section: 'magic' },
  d6('Enchanted Weapons', { pages: [62], region: 'full', kind: 'magic-weapon', section: 'magic' }),
  d8('Random Monsters', { pages: [64], region: 'full', below: 'd8 Random Monsters', section: 'monsters' }),
  // Seven small lists that make a monster: two pairs side by side under their headings, then three.
  d12('Monster Maker 1', { pages: [78], region: span(0, 0.25), below: 'beware of the', above: 'Look out for their', section: 'monster-maker' }),
  d12('Monster Maker 2', { pages: [78], region: span(0.25, 0.45), below: 'beware of the', above: 'Look out for their', section: 'monster-maker' }),
  d6('Monster Maker 3', { pages: [78], region: span(0.45, 0.66), below: 'who haunts the', above: 'They are', section: 'monster-maker' }),
  d6('Monster Maker 4', { pages: [78], region: span(0.66, 1), below: 'who haunts the', above: 'They are', section: 'monster-maker' }),
  d6('Monster Maker 5', { pages: [78], region: span(0.5, 1), below: 'They are', above: 'hp:', section: 'monster-maker' }),
  d6('Monster Maker 6', { pages: [78], region: span(0, 0.5), below: 'Look out for their', above: 'Legend has it', section: 'monster-maker' }),
  d6('Monster Maker 7', { pages: [78], region: span(0, 0.6), below: 'Legend has it', section: 'monster-maker' }),
  // `effects`: which sentences of each row say what the curse does to her, the maintainer's reading
  // (2026-12-03), numbers only: row -> { of: sentences in the row, keep: 1-based }. The sheet's tooltip
  // shows only those (sheet/curse-view.mjs curseEffect); `of` tells an edited row, which falls back.
  d12('Curses', {
    pages: [79],
    region: 'full',
    kind: 'colon',
    section: 'curses',
    effects: {
      1: { of: 4, keep: [3] },
      2: { of: 3, keep: [2] },
      3: { of: 4, keep: [2] },
      4: { of: 3, keep: [2] },
      5: { of: 3, keep: [2] },
      6: { of: 2, keep: [1] },
      7: { of: 3, keep: [1] },
      8: { of: 3, keep: [2] },
      9: { of: 2, keep: [1] },
      10: { of: 2, keep: [1] },
      11: { of: 3, keep: [1, 2] },
      12: { of: 3, keep: [1, 2] }
    },
    // `actsFirst`: the row whose curse puts her first in a fight with no roll, by its number (the
    // user's pick, 2026-12-07; combat/combat.mjs, docs/design.md, The combat tracker).
    actsFirst: [11]
  }),
  // Strangers: a name (d20) or a nickname (d12) side by side, and how they react (2d6, ranges).
  d20('Stranger Names', { pages: [80], region: span(0, 0.31), section: 'strangers' }),
  d12('Stranger Nicknames', { pages: [80], region: span(0.31, 0.55), section: 'strangers' }),
  twoD6('Reactions', { pages: [80], region: span(0.55, 1), below: 'Reactions', section: 'strangers' }),
  // The fairy folk (d8) and their names (d20, two columns on a slant), supper (d12) and the weather (2d6).
  d8('Fairy Folk', { pages: [81], region: span(0.3, 0.52), above: "What's for Supper", section: 'strangers' }),
  d20('Fairy Folk Names', { pages: [81], region: span(0.52, 1), above: "What's for Supper", section: 'strangers' }),
  d12('Supper', { pages: [81], region: 'full', below: "What's for Supper", above: "How's the", section: 'strangers' }),
  // The book's weather table has no 11: the gap is the book's, and no row is made up for it.
  twoD6('Weather', { pages: [81], region: 'full', below: "How's the", gaps: [11], section: 'strangers' }),
  d20('Treasure', { pages: [82], region: 'full', below: 'Look what I found', above: 'Gear Prices', section: 'treasure' }),
  d20('Junk', { pages: [83], region: 'full', section: 'treasure' }),
  // The adventure printed in the core book. Its treasure is five things, each under a name set large,
  // in two columns: not a roll, but things built (world-items.mjs).
  { name: 'Adventure Treasure', pages: [101], region: 'full', kind: 'titled', count: 5, formula: null, section: CORE_ADVENTURE },
  d4('River Crossing', { pages: [103], region: 'full', below: 'Crossing the River', above: 'Location Landmarks', section: CORE_ADVENTURE }),
  { name: 'Landmarks', pages: [103], region: 'full', below: 'Location Landmarks', first: 1, last: 14, formula: '1d14', section: CORE_ADVENTURE },
  d6('Rumors', { pages: [105], region: 'full', below: 'Rumors', above: 'Random Encounters', section: CORE_ADVENTURE }),
  d6('Random Encounters', { pages: [105], region: 'full', below: 'Random Encounters', section: CORE_ADVENTURE }),
  // The Princess and the Dragon, one adventure. Its second Scorchwoods table repeats the first: read once.
  d6('Scorchwoods Wrinkles', { pages: [ref('dragon', 25)], below: 'Scorchwoods Wrinkles', section: DRAGON_ADVENTURE }),
  d6('Hoard', { pages: [ref('dragon', 27)], below: 'Magic Items in the Hoard', kind: 'item', section: DRAGON_ADVENTURE }),
  d6('Gnome Names', { pages: [ref('dragon', 33)], below: 'Gnome Names', above: 'A Note on Gnomes', section: DRAGON_ADVENTURE }),
  d6('Faire Wrinkles', { pages: [ref('dragon', 49)], below: 'Faire Wrinkles', section: DRAGON_ADVENTURE }),
  d20('Faire Names', { pages: [ref('dragon', 50)], below: 'Drakenfall Name Bank', above: 'This faire goer', section: DRAGON_ADVENTURE }),
  d6('Faire-goers', { pages: [ref('dragon', 50)], below: 'This faire goer', above: 'This booth operator', section: DRAGON_ADVENTURE }),
  d6('Booth Operators', { pages: [ref('dragon', 50)], below: 'This booth operator', section: DRAGON_ADVENTURE }),
  d4('Knight Hunting Parties', { pages: [ref('dragon', 64)], below: 'Knight Hunting Parties', above: 'Scorchwoods Wrinkles', section: DRAGON_ADVENTURE })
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

/** Every table the import reads: the core's creation and sheet tables, the book's others, then the Gifts' own (gifts.mjs). */
export const ALL_SPECS = [...TABLES, ...BOOK_TABLES, ...giftSpecs()]

/**
 * A table's section: its own, else 'sheet' for a table the sheet reads, 'gift' for a per-Gift
 * table, 'gifts' for the Gifts' shared tables, and 'creation' for the rest.
 */
export const sectionOf = spec => spec?.section ?? (spec?.group === 'sheet' ? 'sheet' : spec?.gift ? 'gift' : spec?.family || spec?.key ? 'gifts' : 'creation')

/** A section's place in SECTIONS, adventures after them in MONSTER_SPECS' order; the Gifts last. */
export const sectionOrder = section => {
  const i = SECTION_KEYS.indexOf(section)
  if (i >= 0) return i
  if (String(section).startsWith('adventure:')) {
    const a = MONSTER_SPECS.findIndex(m => m.key === section.slice('adventure:'.length))
    return SECTION_KEYS.length + (a < 0 ? MONSTER_SPECS.length : a)
  }
  return SECTION_KEYS.length + MONSTER_SPECS.length + 1
}

/** A section's parent section, or null (Monster Maker sits in Monsters). */
export const sectionParent = section => SECTIONS.find(s => s.key === section)?.parent ?? null

/** Whether a section's tables stay in the root folder rather than a subfolder of their own. */
export const sectionInRoot = section => section === 'gifts' || section === 'gift' || Boolean(SECTIONS.find(s => s.key === section)?.root)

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
