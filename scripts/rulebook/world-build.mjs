/* global CONFIG, foundry, game */
/**
 * What the books' builders (world-tables.mjs, world-actors.mjs, world-items.mjs, world-journal.mjs)
 * share on Foundry: core's whole-field operator and the folders found by a flag. Foundry is read only
 * when a function runs, so the builders' pure parts still load in tests. The never-overwrite rule
 * itself is pure, in digest.mjs.
 */
import { FLAG_SCOPE } from '../constants.mjs'

/** Core's operator that sets a field whole, without merging into what it held. */
export const replaceWhole = value => new foundry.data.operators.ForcedReplacement(value)

/**
 * The world folder of a document type (`type`: 'RollTable', 'Actor', 'Item') found by its flag, the
 * first of `flags` holding that value; else one made now, named `name`, under `parent` (null: at
 * the top), with `flags`. Found again by its flag, so a folder the GM renamed keeps its name.
 */
export const flaggedFolder = async (type, flags, name, parent = null) => {
  const [flag, value] = Object.entries(flags)[0]
  const existing = game.folders.find(f => f.type === type && f.getFlag(FLAG_SCOPE, flag) === value)
  if (existing) return existing
  return CONFIG.Folder.documentClass.create({ name, type, folder: parent?.id ?? null, flags: { [FLAG_SCOPE]: flags } })
}
