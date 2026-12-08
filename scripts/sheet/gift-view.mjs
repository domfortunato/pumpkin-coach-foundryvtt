/* global Node, game */
/**
 * What the sheet shows for a Princess's Gift, read from the Game Master's tables (rulebook/
 * world-tables.mjs) and never from the system itself (docs/design.md, Design decisions):
 * the Gift's name and introduction from the Gifts table, its items and talents from the two shared
 * tables, and its Innate Abilities, Special Abilities and Mishaps from its own three tables, found
 * by flags. A table that is not built shows as not built, never as invented text.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { GIFT_FAMILIES, TABLES, giftKeyFor, giftTalents } from '../chargen/rules.mjs'
import { isRealResult, plainText, resultName } from '../rulebook/world-rows.mjs'
import { worldTable } from '../rulebook/world-tables.mjs'
import { GIFT_SPREADS } from '../rulebook/gifts.mjs'
import { levelOf } from '../system-fields.mjs'
import { sameGift } from '../chargen/level-fields.mjs'
import { fillTokens, giftTablesFor, introOf, textBlocks } from './gift-lookup.mjs'
import { BOLD, PARA } from '../rulebook/marks.mjs'

const flagsOf = t => t.flags?.[FLAG_SCOPE] ?? {}
const realRows = table => (table ? [...table.results].filter(isRealResult).sort((a, b) => a.range[0] - b.range[0]) : [])
const BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
/**
 * A row's stored words as marked text (rulebook/marks.mjs BOLD, PARA): each paragraph, list item
 * or line break starts a paragraph, and <strong> or <b> is a bold run. So the bold and the paragraphs
 * the import read out of the book are kept, and so are the ones a GM types into the table.
 */
export const markedOf = html => {
  const div = document.createElement('div')
  div.innerHTML = String(html ?? '')
  const paragraphs = []
  let line = ''
  const flush = () => {
    const text = line.replace(/\s+/g, ' ').trim()
    if (text) paragraphs.push(text)
    line = ''
  }
  const walk = (node, bold) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent
        const words = text.trim()
        line += bold && words ? `${/^\s/.test(text) ? ' ' : ''}${BOLD}${words}${BOLD}${/\s$/.test(text) ? ' ' : ''}` : text
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.tagName === 'BR') flush()
        else if (BLOCK_TAGS.has(child.tagName)) {
          flush()
          walk(child, bold)
          flush()
        } else walk(child, bold || child.tagName === 'STRONG' || child.tagName === 'B')
      }
    }
  }
  walk(div, false)
  flush()
  return paragraphs.join(PARA)
}

/**
 * A row of a per-Gift table as the sheet shows it: its number, its name, its words plain (`text`),
 * marked (`marked`, what a card carries) and as paragraphs of runs (`blocks`, what a page draws).
 */
const rowView = r => {
  const marked = markedOf(r.description)
  return { n: r.range[0], name: r.name?.trim() ?? '', text: plainText(r.description), marked, blocks: textBlocks(marked) }
}

/** The Gifts table's rows: [{ n, name, intro, key }], `key` the system's key for the name or null. */
export const giftRows = () => realRows(worldTable(TABLES.gift)).map(r => {
  const name = resultName(r)
  return { n: r.range[0], name, intro: r.name?.trim() ? introOf(plainText(r.description), name) : '', key: giftKeyFor(name) }
})

/** The Gifts row for a Princess: by her system key, else by the number her creation card recorded. */
export const giftRowFor = (rows, { key = null, n = null } = {}) =>
  (key ? rows.find(r => r.key === key) : null) ?? (n != null ? rows.find(r => r.n === n) : null) ?? null

/** The row of a shared table (Gift Items, Gift Talents) for Gift number `n`, as text. */
const sharedRow = (name, n) => {
  if (n == null) return ''
  const row = realRows(worldTable(name)).find(r => r.range[0] <= n && n <= r.range[1])
  return row ? resultName(row) : ''
}

/** The Gift a Princess has: her system key, and the Gifts row number her creation recorded. */
export const giftOf = actor => ({
  key: actor.system.giftChoice?.value || null,
  n: actor.getFlag(FLAG_SCOPE, 'chargen')?.gift?.n ?? null
})

/** The Gift's three own tables, by family, as { table, ...flags }. */
export const giftTables = ({ key, n }) => giftTablesFor((game.tables ?? []).map(t => ({ ...flagsOf(t), table: t })), { key, n })

/**
 * A Gift's Special Ability of number `n`, as { n, name, text }, or null when its table is not built
 * or has no such row. `gift` is { key, row }: its system key and its number in the Gifts table.
 */
export const specialAbility = (gift, n) => {
  const table = giftTables({ key: gift?.key ?? null, n: gift?.row ?? null })[GIFT_FAMILIES.special]?.table
  const row = realRows(table).find(r => r.range[0] <= n && n <= r.range[1])
  return row ? rowView(row) : null
}

/** The Gifts of the GM's Gifts table, as level-fields.mjs takes them: [{ key, row, name }]. */
export const giftList = () => giftRows().map(r => ({ key: r.key, row: r.n, name: r.name }))

/** A Gift's name in the GM's Gifts table, by key or row (`gift` is { key, row }); '' when it has none. */
export const giftNameOf = (gift, rows = giftRows()) => rows.find(g => sameGift({ key: g.key, row: g.n }, gift))?.name ?? ''

/**
 * Everything the Gifts page shows, or null when the Princess has no Gift yet.
 * @returns {{key, n, name, intro, items, talents, innate, special, mishaps, built, missing}|null}
 */
export const giftView = actor => {
  const { key, n: recorded } = giftOf(actor)
  if (!key && recorded == null) return null
  const rows = giftRows()
  const row = giftRowFor(rows, { key, n: recorded })
  const n = row?.n ?? recorded
  const tables = giftTables({ key, n })
  const family = f => realRows(tables[GIFT_FAMILIES[f]]?.table).map(rowView)
  const level = levelOf(actor.system)
  const missing = Object.values(GIFT_FAMILIES).filter(f => !tables[f])
  // Each level's ability: the one she took at that level (sheet/level-up.mjs), else her own Gift's of
  // that number. One of another Gift (Abundant Gifts) carries that Gift's name.
  const taken = actor.getFlag(FLAG_SCOPE, 'abilities') ?? {}
  const ownRows = family('special')
  const special = ownRows.map(s => {
    const at = { level: s.n, unlocked: s.n <= level, from: '' }
    const t = taken[s.n]
    if (!t) return { ...s, ...at }
    if (sameGift(t, { key, row: n })) return { ...(ownRows.find(r => r.n === t.n) ?? s), ...at }
    const other = specialAbility(t, t.n)
    return { n: t.n, name: other?.name ?? '', text: other?.text ?? '', marked: other?.marked ?? '', blocks: other?.blocks ?? [], ...at, from: giftNameOf(t, rows) }
  })
  return {
    key,
    n,
    name: row?.name ?? null,
    intro: row?.intro ?? '',
    items: sharedRow(TABLES.giftItems, n),
    talents: giftTalents(sharedRow(TABLES.giftTalents, n)),
    innate: family('innate'),
    special,
    /** The Special Abilities above the Princess's level, which the sheet folds away (the print page leaves them out). */
    specialLocked: special.filter(s => !s.unlocked),
    mishaps: family('mishaps'),
    built: Boolean(row) || missing.length < Object.keys(GIFT_FAMILIES).length,
    missing
  }
}

/**
 * Her Gift as level-fields.mjs and specialAbility take it: { key, row }, `row` its number (its
 * spread's, rulebook/gifts.mjs) from the GM's Gifts table or as recorded. Both are null when she has
 * no Gift, and then the table is not read.
 */
export const ownGift = actor => {
  const { key, n } = giftOf(actor)
  if (!key && n == null) return { key: null, row: null }
  return { key, row: giftRowFor(giftRows(), { key, n })?.n ?? n }
}

/** Her Gift's Mishap that saps her (rulebook/gifts.mjs `saps`), or null. */
export const giftSaps = actor => {
  const n = ownGift(actor).row
  return n == null ? null : GIFT_SPREADS.find(s => s.n === Number(n))?.saps ?? null
}

/** What her Gift's Mishaps ask that the system can do, by doubled face (rulebook/gifts.mjs `mishaps`), or null. */
export const giftMishaps = actor => {
  const n = ownGift(actor).row
  return n == null ? null : GIFT_SPREADS.find(s => s.n === Number(n))?.mishaps ?? null
}

/**
 * The Mishap for a doubled face of the Gift Dice, its placeholders filled in, or null when the
 * Gift's Mishaps table is not built or has no such row.
 */
export const mishapFor = (actor, face, { sum, dice }) => {
  const { key, row: n } = ownGift(actor)
  if (n == null) return null
  const table = giftTables({ key, n })[GIFT_FAMILIES.mishaps]?.table
  const row = realRows(table).find(r => r.range[0] <= face && face <= r.range[1])
  if (!row) return null
  const view = rowView(row)
  return { ...view, text: fillTokens(view.text, { sum, dice }) }
}
