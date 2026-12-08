/* global game */
/**
 * A character's ticked curses as they stand, in the GM's own words (curse-view.mjs): the dashboard's
 * chips, and the roll cards' badges (the user's asks, 2026-12-05 and 2026-12-06: a roll by a cursed
 * character says so, each curse with what it does, rather than any curse changing the roll;
 * roll-cards.mjs).
 * Its own module so that the cards and the sheets' curse code (curses.mjs, which posts cards) can both
 * read it.
 */
import { worldServices } from '../rulebook/world-rows.mjs'
import { BOOK_TABLES } from '../rulebook/catalogue.mjs'
import { CURSE_TABLE, curseList } from './curse-view.mjs'

/**
 * The one glyph of a curse, wherever one is shown (the user's pick, 2026-12-06: Font Awesome's evil eye,
 * shipped with Foundry): the sheets' Cursed chip and curse fold, the dashboard's Party chips, the curse
 * and curse-shared cards, the roll cards' curse badges and a Mishap follow-up's curse.
 */
export const CURSE_ICON = 'fa-solid fa-eye-evil'

/** The catalogue's reading of which sentences of each book row say what the curse does. */
export const CURSE_EFFECTS = BOOK_TABLES.find(s => s.name === CURSE_TABLE)?.effects ?? {}

/** The rows whose curse puts her first in a fight, with no initiative roll (catalogue.mjs `actsFirst`). */
export const CURSE_ACTS_FIRST = Object.freeze([...(BOOK_TABLES.find(s => s.name === CURSE_TABLE)?.actsFirst ?? [])])

/** The GM's Curses rows, or null while the table is not built. */
export const curseRows = () => worldServices().rows(CURSE_TABLE)

/** A ticked row the table no longer has, by its number: "Curse N". */
export const unnamedCurse = n => game.i18n.format('PUMPKINCOACH.Sheet.CurseN', { n })

/**
 * The actor's ticked curses, each { row, name, tip }: its name and what it does, in row order. `rows`
 * the GM's table's, looked up once when a caller has many actors; `unnamed` the name of a row the table
 * lacks ("Curse N" in this user's language; a card keeps '' instead, to be named in each reader's).
 */
export const cursesOn = (actor, rows = curseRows(), unnamed = unnamedCurse) =>
  curseList(rows, actor?._source?.system?.curses ?? actor?.system?.curses, unnamed, CURSE_EFFECTS)
    .filter(c => c.checked).map(({ row, name, tip }) => ({ row, name, tip }))

/**
 * The ticked curse that puts her first in a fight (CURSE_ACTS_FIRST), as { row, name }, or null. The
 * name is the GM's row's, or '' for a row the table lacks, to be named in each reader's language.
 */
export const actsFirstCurse = (actor, rows = curseRows()) => cursesOn(actor, rows, () => '').find(c => CURSE_ACTS_FIRST.includes(c.row)) ?? null
