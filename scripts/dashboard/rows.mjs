/**
 * The Game Master's dashboard, the pure part (no Foundry): the Party page's order and the warnings
 * its cells carry, and the Tables page's tabs and groups. Air Bladder's Warden's Dashboard and Party
 * sheet are the model (the user's ask, 2026-12-01); the rules are Perils & Princesses' own.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { ALL_SPECS, sectionOf, sectionOrder, specByKey } from '../rulebook/catalogue.mjs'
import { loadState } from '../encumbrance.mjs'

/* -------------------------------------------- */
/*  The Party page                              */
/* -------------------------------------------- */

/**
 * The members in the marching order: the stored ids still in the party, in their order, then
 * anyone the order has not seen, by name. A stale id is skipped, and the next drop writes it away.
 * @param {{id: string, name: string}[]} members
 * @param {string[]} stored
 * @param {string} [lang]
 */
export const inMarchingOrder = (members, stored, lang) => {
  const byId = new Map(members.map(m => [m.id, m]))
  const placed = []
  for (const id of Array.isArray(stored) ? stored : []) {
    const m = byId.get(id)
    if (m && !placed.includes(m)) placed.push(m)
  }
  const rest = members.filter(m => !placed.includes(m)).sort((a, b) => String(a.name).localeCompare(String(b.name), lang))
  return [...placed, ...rest]
}

/**
 * The order after a row is dropped on another: dropped on a later row it goes after it, on an
 * earlier row before it, as a list reads to anyone dragging down it. Null when nothing moves.
 */
export const movedInOrder = (ids, from, to) => {
  const fromAt = ids.indexOf(from)
  const toAt = ids.indexOf(to)
  if (fromAt < 0 || toAt < 0 || from === to) return null
  const next = ids.filter(id => id !== from)
  next.splice(next.indexOf(to) + (fromAt < toAt ? 1 : 0), 0, from)
  return next
}

/** Heart Points: red at none, amber below her most. */
export const hpTone = (value, max) => value <= 0 ? 'alert' : value < max ? 'warn' : ''

/** Whether she is hurt: below her most Heart Points, which the Party page marks with a red splotch. */
export const isHurt = (value, max) => Number(value) < Number(max)

/**
 * What she carries against what she may (encumbrance.mjs, as her sheet counts it): the most is double
 * her RESOLVE. Amber past her RESOLVE (Weary while she travels), red past double.
 */
export const carryOf = (slots, resolve) => {
  const load = loadState(slots, resolve)
  return { used: load.load, max: load.max, tone: load.tone }
}

/**
 * Dice left of those she has: the first `n` boxes (her level's, or the count she set under the GM's
 * free Heart Dice option), a ticked box being a spent die, as the sheet's roll counts them.
 */
export const diceLeft = (boxes, keys, n = keys.length) => {
  const counted = keys.slice(0, Math.max(0, Math.min(keys.length, n)))
  const left = counted.filter(k => !boxes?.[k]).length
  return { left, of: counted.length, tone: counted.length && !left ? 'alert' : '' }
}

/** Uses left across her things of one kind ({ value } from uses-rules.mjs usesOf, null when none). */
export const usesTotal = uses => uses.reduce((n, u) => n + (u ? u.value : 0), 0)

/* -------------------------------------------- */
/*  The Tables page                             */
/* -------------------------------------------- */

/** The Tables page's tabs, in order. */
export const TABLE_TABS = ['creation', 'gifts', 'book', 'market', 'yours']

/**
 * The world's tables on the Tables page's tabs: those built from the books on Creation (the
 * character-creation tables, then those the Princess sheet reads), Gifts (the shared tables, then
 * each Gift's own, under its name) and the Book tab (the book's other tables, the GM's rollers,
 * under each section's name in the catalogue's order: Wrinkles, Wounds, Magic, … each adventure),
 * the GM's "Market: …" tables on Market, and every other table on Yours. A book's table is known by
 * the import's flag, never by its name; within a group the catalogue's order, on Market and Yours
 * by name.
 * @param {{id: string, name: string, flags?: object}[]} tables
 * @param {{giftName?: (n: number) => string, sectionName?: (section: string) => string, prefix?: string, lang?: string}} [options]
 * @returns {Record<string, {head: string|null, gift?: number, tables: object[]}[]>}
 */
export const tableGroups = (tables, { giftName = n => `Gift ${n}`, sectionName = s => s, prefix = 'Market:', lang } = {}) => {
  const creation = []
  const sheet = []
  const shared = []
  const perGift = new Map()
  const bySection = new Map()
  const market = []
  const yours = []
  const at = t => {
    const spec = specByKey(t.flags?.[FLAG_SCOPE]?.key)
    const i = spec ? ALL_SPECS.indexOf(spec) : -1
    return i < 0 ? 9999 : i
  }
  for (const t of tables) {
    const f = t.flags?.[FLAG_SCOPE] ?? {}
    if (f.rulebook) {
      if (f.gift != null) {
        if (!perGift.has(f.gift)) perGift.set(f.gift, [])
        perGift.get(f.gift).push(t)
        continue
      }
      const spec = specByKey(f.key)
      // The catalogue's section wins; a table it no longer knows keeps the section it was built in.
      const section = spec ? sectionOf(spec) : f.rulebook.section ?? 'gifts'
      if (section === 'creation') creation.push(t)
      else if (section === 'sheet') sheet.push(t)
      else if (section === 'gifts' || section === 'gift') shared.push(t)
      else {
        if (!bySection.has(section)) bySection.set(section, [])
        bySection.get(section).push(t)
      }
    } else if (String(t.name).startsWith(prefix)) market.push(t)
    else yours.push(t)
  }
  const byCatalogue = list => [...list].sort((a, b) => at(a) - at(b) || String(a.name).localeCompare(String(b.name), lang))
  const byName = list => [...list].sort((a, b) => String(a.name).localeCompare(String(b.name), lang))
  const groups = list => list.filter(g => g.tables.length)
  return {
    creation: groups([{ head: 'creation', tables: byCatalogue(creation) }, { head: 'sheet', tables: byCatalogue(sheet) }]),
    gifts: groups([{ head: 'shared', tables: byName(shared) },
      ...[...perGift.keys()].sort((a, b) => a - b).map(n => ({ head: giftName(n), gift: n, tables: byName(perGift.get(n)) }))]),
    book: groups([...bySection.keys()].sort((a, b) => sectionOrder(a) - sectionOrder(b))
      .map(section => ({ head: sectionName(section), section, tables: byCatalogue(bySection.get(section)) }))),
    market: groups([{ head: null, tables: byName(market) }]),
    yours: groups([{ head: null, tables: byName(yours) }])
  }
}
