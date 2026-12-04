/* global CONFIG, Roll, foundry, game, ui */
/**
 * A character's curses at work, on the Princess sheet's Special page and the NPC sheet alike (the
 * user's ask, 2026-12-03): a tick by hand (told by the change log), and a random curse rolled on the
 * GM's own Curses table, which ticks the curse it lands on and posts a card of its own in each
 * reader's language, so its write is silent, as a Mishap's named curse is (mishap-card.mjs). The
 * words are the GM's table's (curse-view.mjs).
 */
import { FLAG_SCOPE, SYSTEM_PATH } from '../constants.mjs'
import { worldServices } from '../chargen/create.mjs'
import { BOOK_TABLES } from '../rulebook/catalogue.mjs'
import { worldTable } from '../rulebook/world-tables.mjs'
import { serial } from '../serial.mjs'
import { CURSE_TABLE, curseList, curseNames, tickedRows, withCurse } from './curse-view.mjs'
import { rollCard } from './roll-cards.mjs'
import { withUndoFor } from '../chat/undo.mjs'

const speakerOf = actor => CONFIG.ChatMessage.documentClass.getSpeaker({ actor })

/** The fold both actor sheets draw, a partial named by its path. */
export const CURSES_PARTIAL = `${SYSTEM_PATH}/templates/sheet/curses.hbs`

/** Loaded at init, so the sheets' templates find the partial. */
export const loadCursePartial = () => foundry.applications.handlebars.loadTemplates([CURSES_PARTIAL])

/** The catalogue's reading of which sentences of each book row say what the curse does. */
const EFFECTS = BOOK_TABLES.find(s => s.name === CURSE_TABLE)?.effects ?? {}

/** The GM's Curses rows, or null while the table is not built. */
export const curseRows = () => worldServices().rows(CURSE_TABLE)

/** A curse's name in this world: the GM's row's, else "Curse N". */
export const curseName = (row, rows = curseRows()) => {
  const hit = (rows ?? []).find(r => Number(r.range?.[0]) === row)
  return hit?.name?.trim() || game.i18n.format('PUMPKINCOACH.Sheet.CurseN', { n: row })
}

/**
 * The fold's context for a sheet: the ticks (each with its text and what it does), the summary
 * ("Curses", with how many are on them),
 * whether the table is built, who may tick and roll, and the chip's tooltip.
 */
export const cursesView = (actor, { editable, npc = false } = {}) => {
  const rows = curseRows()
  const list = curseList(rows, actor._source.system.curses, n => game.i18n.format('PUMPKINCOACH.Sheet.CurseN', { n }), EFFECTS)
  const names = curseNames(list)
  const joined = game.i18n.getListFormatter({ type: 'conjunction' }).format(names)
  return {
    list,
    built: Boolean(rows),
    editable: Boolean(editable),
    isGM: game.user.isGM,
    cursed: names.length > 0,
    summary: names.length ? game.i18n.format('PUMPKINCOACH.Sheet.CursesCount', { n: names.length }) : game.i18n.localize('PUMPKINCOACH.Sheet.Curses'),
    chipTip: names.length ? game.i18n.format(npc ? 'PUMPKINCOACH.Sheet.CursedTipNpc' : 'PUMPKINCOACH.Sheet.CursedTip', { names: joined }) : ''
  }
}

/**
 * Her curses as the dashboard's chips (the maintainer's ask, 2026-12-04): each ticked curse's name and
 * what it does (its tooltip), in row order. `rows` the GM's table's, looked up once for the whole party.
 */
export const curseChips = (actor, rows = curseRows()) =>
  curseList(rows, actor._source?.system?.curses ?? actor.system?.curses, n => game.i18n.format('PUMPKINCOACH.Sheet.CurseN', { n }), EFFECTS)
    .filter(c => c.checked).map(({ row, name, tip }) => ({ row, name, tip }))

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

/** The table's formula, or one die over its rows when the GM's cannot be rolled. */
const formulaOf = (table, rows) => {
  const own = String(table?.formula ?? '').trim()
  return own && Roll.validate(own) ? own : `1d${Math.max(...rows.map(r => Number(r.range?.[1]) || 1))}`
}

/**
 * Roll a random curse on the GM's table: the curse it lands on is ticked (already on her, nothing
 * is written) and the card tells it, the roll with it.
 */
export const rollCurse = async actor => {
  if (!actor?.isOwner) return null
  const rows = curseRows()
  if (!rows) {
    ui.notifications.warn('PUMPKINCOACH.Sheet.CursesUnbuiltWarn', { localize: true })
    return null
  }
  return serial(`curses:${actor.uuid}`, () => withUndoFor(actor, async () => {
    const roll = await new Roll(formulaOf(worldTable(CURSE_TABLE), rows)).evaluate({ allowInteractive: false })
    const hit = await worldServices().draw(CURSE_TABLE, { value: roll.total })
    const row = Number(hit?.range?.[0])
    const had = Number.isInteger(row) && tickedRows(actor._source.system.curses).includes(row)
    if (Number.isInteger(row) && !had) await actor.update({ 'system.curses': withCurse(actor._source.system.curses, row, true) }, { pcSilent: true })
    const data = { name: actor.name, total: roll.total, row: Number.isInteger(row) ? row : null, curse: hit?.name ?? '', text: hit?.description ?? '', had }
    const { flavor, flag } = await rollCard('curse', data)
    await roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'curse' } } } })
    return data
  }))
}
