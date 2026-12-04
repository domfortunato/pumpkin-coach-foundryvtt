/* global CONFIG, Hooks, Roll, game, ui */
/**
 * Create Actor's "Random Monster" (the maintainer's ask, 2026-12-03). A monster is another character
 * who is no Princess, so the type `randomMonster` is never stored (the maintainer's ruling): its
 * creation is stopped in `preCreateActor`, on the creating client, and an ordinary character (`npc`,
 * as the books' built monsters are) is made in its place from the Monster Maker's rows
 * (monster-maker.mjs), with the system's own dice for its numbers, the picture matched by plain words
 * (rulebook/monster-icons.mjs), and its sheet opened. The folder chosen in core's dialog is kept, and
 * a name typed there; core's default name gives way to the rolled one.
 *
 * Core's Create Actor dialog renders the sheet of whatever its `create` returns, so `PumpkinActor.create`
 * returns the character made here (documents.mjs), and the dialog offers the type only while every
 * Monster Maker table is built and the actor is bound for the world: a creation that made nothing left
 * the dialog stuck with a TypeError (review #5). The hook below still catches every other way in.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { worldServices } from '../chargen/create.mjs'
import { isDefaultName } from '../chargen/fields.mjs'
import { ICON_DIR, characterData, loadIcons } from '../rulebook/world-actors.mjs'
import { iconFor } from '../rulebook/monster-icons.mjs'
import { MAKER_TABLES, MONSTER_DICE, monsterRow } from './monster-maker.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** The type Create Actor offers; never stored. */
export const RANDOM_MONSTER = 'randomMonster'

const total = async formula => (await new Roll(formula).evaluate({ allowInteractive: false })).total

/** Core's names for a new one of the type, in the reader's language. */
const defaultNames = () => {
  const type = L(CONFIG.Actor.typeLabels?.[RANDOM_MONSTER] ?? `TYPES.Actor.${RANDOM_MONSTER}`)
  return [type, F('DOCUMENT.New', { type })]
}

/** Whether every Monster Maker table is built, so a Random Monster can be made. */
export const monsterTablesReady = () => {
  const services = worldServices()
  return MAKER_TABLES.every(table => services.rows(table))
}

/** A folder given as an id or a Folder, as an id. */
export const folderIdOf = folder => typeof folder === 'string' ? folder : (folder?.id ?? null)

/**
 * Roll a monster and make it: the character, or null when a table is missing (the GM is told which).
 * `render: false` leaves its sheet to the caller (core's Create Actor dialog renders it).
 * @param {{name?:string, folder?:string|null, render?:boolean}} [options]
 */
export const makeRandomMonster = async ({ name = '', folder = null, render = true } = {}) => {
  const services = worldServices()
  const drawn = []
  const missing = []
  for (const table of MAKER_TABLES) {
    const row = await services.draw(table)
    if (!row) missing.push(table)
    drawn.push(row ? [row.name, row.description].filter(Boolean).join(' ') : null)
  }
  if (missing.length) {
    ui.notifications.warn('PUMPKINCOACH.Monster.Missing', { format: { tables: game.i18n.getListFormatter({ type: 'conjunction' }).format(missing) } })
    return null
  }
  const stats = {
    hp: await total(MONSTER_DICE.hp),
    save: await total(MONSTER_DICE.save),
    armor: await total(MONSTER_DICE.armor),
    damage: await total(MONSTER_DICE.damage.formula)
  }
  const words = {
    lair: text => F('PUMPKINCOACH.Monster.Lair', { text }),
    wants: text => F('PUMPKINCOACH.Monster.Wants', { text }),
    lore: text => F('PUMPKINCOACH.Monster.Lore', { text })
  }
  const row = monsterRow(drawn, stats, words)
  if (name && !isDefaultName(name, defaultNames())) row.name = name.trim()
  row.name ||= L(`TYPES.Actor.${RANDOM_MONSTER}`)
  const icons = await loadIcons().catch(err => {
    console.warn('Pumpkin Coach | the icon list could not be read; the monster gets the fallback', err)
    return { fallback: 'monster-grasp.svg', icons: [] }
  })
  const data = characterData(row, {
    img: `${ICON_DIR}/${iconFor(row, icons)}`,
    words: { attack: L('PUMPKINCOACH.Import.Attack'), unnamed: L('PUMPKINCOACH.Import.Attack'), damage: n => F('PUMPKINCOACH.Import.Damage', { n }) }
  })
  const actor = await CONFIG.Actor.documentClass.create({ ...data, folder: folder || null, flags: { [FLAG_SCOPE]: { randomMonster: true } } })
  if (render) actor?.sheet?.render({ force: true })
  return actor
}

/** The hook, registered at init: a Random Monster is never stored; a character is made instead. */
export const registerRandomMonster = () => {
  Hooks.on('preCreateActor', (actor, data) => {
    if (actor?.type !== RANDOM_MONSTER) return
    // Only a world actor is made; one bound for a compendium is just refused.
    if (!actor.pack) {
      makeRandomMonster({ name: data?.name ?? '', folder: folderIdOf(data?.folder) }).catch(err => console.error('Pumpkin Coach | making a random monster failed', err))
    }
    return false
  })
}
