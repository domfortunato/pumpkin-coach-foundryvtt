/* global foundry, game, ui */
/**
 * A character's curses at work, on the Princess sheet's Special page and the NPC sheet alike (the
 * user's ask, 2026-12-03): a tick by hand (told by the change log), and a random curse rolled on the
 * GM's own Curses table, which ticks the curse it lands on and posts a card of its own in each
 * reader's language, so its write is silent, as a Mishap's named curse is (mishap-card.mjs). The
 * words are the GM's table's (curse-view.mjs). Also the list of partials the actor sheets draw, the
 * curses fold among them, loaded at init.
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { rollOnTable } from '../rulebook/world-rows.mjs'
import { serial } from '../serial.mjs'
import { CURSE_TABLE, curseList, curseNames, tickedRows, withCurse } from './curse-view.mjs'
import { CURSE_EFFECTS as EFFECTS, CURSE_ICON, cursesOn, curseRows, unnamedCurse } from './cursed.mjs'
import { postCardMessage, postRollCard } from './roll-cards.mjs'
import { withUndoFor } from '../chat/undo.mjs'

/** The fold both actor sheets draw, a partial named by its path. */
export const CURSES_PARTIAL = `${SYSTEM_PATH}/templates/sheet/curses.hbs`

/**
 * The partials the actor sheets draw, each named by its path: the curses fold, and the pieces of a
 * thing's row the Purse, the Special page, the NPC sheet and the pile share (docs/design.md, Magic for
 * anyone who is no Princess): its magic controls, its Edit and Delete, its own dice chip and its pages;
 * and Show to all, under the picture of every sheet, an item's too (portraits/show.mjs).
 */
export const SHEET_PARTIALS = [
  CURSES_PARTIAL,
  `${SYSTEM_PATH}/templates/parts/row-magic.hbs`,
  `${SYSTEM_PATH}/templates/parts/row-edit.hbs`,
  `${SYSTEM_PATH}/templates/parts/own-dice-chip.hbs`,
  `${SYSTEM_PATH}/templates/parts/item-pages.hbs`,
  `${SYSTEM_PATH}/templates/parts/show-portrait.hbs`
]

/** Loaded at init, so the sheets' templates find the partials. */
export const loadSheetPartials = () => foundry.applications.handlebars.loadTemplates(SHEET_PARTIALS)

export { curseRows }

/** A curse's name in this world: the GM's row's, else "Curse N". */
export const curseName = (row, rows = curseRows()) => {
  const hit = (rows ?? []).find(r => Number(r.range?.[0]) === row)
  return hit?.name?.trim() || game.i18n.format('PUMPKINCOACH.Sheet.CurseN', { n: row })
}

/**
 * The fold's context for a sheet: the ticks (each with its text and what it does), the summary
 * ("Curses", with how many are on them),
 * whether the table is built, who may tick and roll, the chip's tooltip, and the curse's glyph (CURSE_ICON).
 */
export const cursesView = (actor, { editable, npc = false } = {}) => {
  const rows = curseRows()
  const list = curseList(rows, actor._source.system.curses, unnamedCurse, EFFECTS)
  const names = curseNames(list)
  const joined = game.i18n.getListFormatter({ type: 'conjunction' }).format(names)
  return {
    list,
    built: Boolean(rows),
    editable: Boolean(editable),
    isGM: game.user.isGM,
    cursed: names.length > 0,
    icon: CURSE_ICON,
    summary: names.length ? game.i18n.format('PUMPKINCOACH.Sheet.CursesCount', { n: names.length }) : game.i18n.localize('PUMPKINCOACH.Sheet.Curses'),
    chipTip: names.length ? game.i18n.format(npc ? 'PUMPKINCOACH.Sheet.CursedTipNpc' : 'PUMPKINCOACH.Sheet.CursedTip', { names: joined }) : ''
  }
}

/**
 * Her curses as the dashboard's chips (the maintainer's ask, 2026-12-04): each ticked curse's name and
 * what it does (its tooltip), in row order. `rows` the GM's table's, looked up once for the whole party.
 */
export const curseChips = cursesOn

/** A sheet's ticks write through here, not the form (they have no name): the box's row, ticked or not. */
export const bindCurseTicks = (sheet) => {
  for (const box of sheet.element.querySelectorAll('input.pc-curse-tick')) {
    box.addEventListener('change', event => {
      event.stopPropagation()
      if (!sheet.isEditable) return
      toggleCurse(sheet.actor, Number(box.dataset.row), box.checked)
    })
  }
}

/**
 * Tick or untick one curse, by its row. A tick by hand is told by the change log; a caller that posts a
 * card of its own saying it (a Mishap's follow-up, mishap-card.mjs) passes `{ pcSilent: true }`.
 */
export const toggleCurse = (actor, row, on, options = {}) => {
  if (!actor?.isOwner || !Number.isInteger(row) || row < 1) return null
  return serial(`curses:${actor.uuid}`, () => actor.update({ 'system.curses': withCurse(actor._source.system.curses, row, on) }, options))
}

/**
 * Roll a random curse on the GM's table: the curse it lands on is ticked (already on her, nothing
 * is written) and the card tells it, the roll with it.
 */
export const rollCurse = async actor => {
  if (!actor?.isOwner) return null
  if (!curseRows()) {
    ui.notifications.warn('PUMPKINCOACH.Sheet.CursesUnbuiltWarn', { localize: true })
    return null
  }
  return serial(`curses:${actor.uuid}`, () => withUndoFor(actor, async () => {
    // Silent on an unreadable formula: the notice is worded for the GM, and this may be a player's roll.
    const got = await rollOnTable(CURSE_TABLE, { warn: false })
    if (!got) return null
    const { roll, hit, row } = got
    const had = Number.isInteger(row) && tickedRows(actor._source.system.curses).includes(row)
    if (Number.isInteger(row) && !had) await actor.update({ 'system.curses': withCurse(actor._source.system.curses, row, true) }, { pcSilent: true })
    const data = { name: actor.name, total: roll.total, row: Number.isInteger(row) ? row : null, curse: hit?.name ?? '', text: hit?.description ?? '', had }
    await postRollCard(actor, roll, 'curse', data, { roll: { kind: 'curse' } })
    return data
  }))
}

/**
 * Share one of her curses to the chat (the user's ask, 2026-12-05): its name and whole text, the GM's
 * table's, on a card spoken as her, at the poster's message mode. From the curse fold of her sheet (her
 * owner or a GM) and from the dashboard's chips (the GM). Only a curse ticked on her, and only while
 * the table has its row.
 */
export const postCurse = async (actor, row) => {
  if (!actor || !(actor.isOwner || game.user.isGM)) return null
  if (!tickedRows(actor._source.system.curses).includes(row)) return null
  const hit = (curseRows() ?? []).find(r => Number(r.range?.[0]) === row)
  if (!hit) return null
  return postCardMessage(actor, 'curse-shared', { name: actor.name, row, curse: hit.name ?? '', text: hit.description ?? '' })
}
