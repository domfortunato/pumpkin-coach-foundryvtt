/* global game */
/**
 * The dashboard's CharGen page (the user's ask, 2026-12-09: "one shot princesses" in the dashboard, not
 * hidden in the settings, the starting level moved there with "Players may create Princesses", on a page
 * named CharGen): three controls, each writing its world setting at once.
 *
 * - **Players may create Princesses** (`player-chargen`), moved here from the Party page's row.
 * - **One-Shot Character Mode** (`one-shot`, chargen/create.mjs oneShotFor): a player's Create a Princess asks
 *   once, then rolls her whole and opens her sheet, one Princess each in the Party folder.
 * - **Princesses start at level** (`start-level`), moved here from the settings' Character creation menu.
 * - **Fairy Godmother** (`one-godmother`, chargen/gift-switch.mjs chosenGodmother; the user's ask and pick
 *   of mock-ups, 2026-12-14): the book's roll or pick, or one row of the world's table for every new
 *   Princess, whom the party then shares, so the One-Shot description and the party's line leave her out.
 *
 * And a line on the party's uniqueness (chargen/party-taken.mjs), which needs no switch. With the
 * Character creation feature off, the controls are drawn off and the page says why. Game Master only, as
 * the dashboard is; a GM whose role may not write world settings sees them off too.
 */
import { SYSTEM_ID, SETTINGS, mayWriteWorld } from '../constants.mjs'
import { levelChoices } from '../chargen/level-fields.mjs'
import { chosenGodmother, godmotherChoices } from '../chargen/gift-switch.mjs'

const get = key => game.settings.get(SYSTEM_ID, key)

/** The Character creation feature's own switch (as chargen/create.mjs reads it). */
const chargenOn = () => Boolean(get(SETTINGS.chargen))

/** Whether this user may change the page's settings now. */
const mayChange = () => game.user.isGM && mayWriteWorld() && chargenOn()

/** The level choices the select offers, 1 to the highest, with the world's picked. */
const levelOptions = level => Object.entries(levelChoices(1)).map(([value, label]) => ({ value, label, selected: Number(value) === level }))

/**
 * The Fairy Godmother choices the select offers, the book's way first, with the one chosen picked: a
 * number the table has no row for picks the book's way, as creation reads it (chosenGodmother).
 */
const godmotherOptions = chosen => Object.entries(godmotherChoices()).map(([value, label]) => ({ value, label, selected: Number(value) === (chosen?.range[0] ?? 0) }))

/** The CharGen page's context. */
export const chargenPageContext = () => {
  const startLevel = Number(get(SETTINGS.startLevel)) || 1
  const chosen = chosenGodmother()
  return {
    chargen: {
      feature: chargenOn(),
      can: mayChange(),
      players: Boolean(get(SETTINGS.playerChargen)),
      oneShot: Boolean(get(SETTINGS.oneShot)),
      startLevel,
      levels: levelOptions(startLevel),
      godmothers: godmotherOptions(chosen),
      shared: Boolean(chosen)
    }
  }
}

/**
 * Switch a boolean setting of the page. A player whose role core lets create no actor has their
 * Princess made by the active GM's client (chargen/create.mjs askGm), so "Players may create
 * Princesses" is all a player needs. The new state, or null when this user may not switch it.
 */
const flip = async key => {
  if (!mayChange()) return null
  const on = !get(key)
  await game.settings.set(SYSTEM_ID, key, on)
  return on
}

/** Whether players create Princesses (the user's ask, 2026-12-08), the player-chargen setting. */
export const togglePlayerChargen = () => flip(SETTINGS.playerChargen)

/** One-Shot Character Mode on or off (the one-shot setting). */
export const toggleOneShot = () => flip(SETTINGS.oneShot)

/**
 * The level new Princesses start at, 1 to the highest (the start-level setting). The level kept, or
 * null when this user may not change it or the level is none the select offers.
 */
export const setStartLevel = async value => {
  const level = Number(value)
  if (!mayChange() || !Object.hasOwn(levelChoices(1), String(level))) return null
  if (level !== Number(get(SETTINGS.startLevel))) await game.settings.set(SYSTEM_ID, SETTINGS.startLevel, level)
  return level
}

/**
 * The Fairy Godmother every new Princess gets, by her number in the world's table, or 0 for the book's
 * roll or pick (the one-godmother setting). The number kept, or null when this user may not change it or
 * the number is none the select offers.
 */
export const setGodmother = async value => {
  const n = Number(value)
  if (!mayChange() || !Object.hasOwn(godmotherChoices(), String(n))) return null
  if (n !== Number(get(SETTINGS.oneGodmother))) await game.settings.set(SYSTEM_ID, SETTINGS.oneGodmother, n)
  return n
}
