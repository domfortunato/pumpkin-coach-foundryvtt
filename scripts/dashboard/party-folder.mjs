/* global game */
/**
 * The Party folder, found (party.mjs makes it and re-exports this). A module of its own, importing
 * nothing that imports the sheets, so the Damage page's targets (sheet/damage-targets.mjs) can put
 * the Party's fold first without a cycle through party.mjs's imports.
 */
import { FLAG_SCOPE } from '../constants.mjs'

const isFolderNamed = (f, name) => f.type === 'Actor' && f.name.trim().toLowerCase() === String(name).toLowerCase()

/** The Party folder: the system's own (flagged when it made it), else an Actors folder named Party. */
export const partyFolder = () => game.folders.find(f => f.type === 'Actor' && f.getFlag(FLAG_SCOPE, 'party')) ??
  game.folders.find(f => isFolderNamed(f, game.i18n.localize('PUMPKINCOACH.Dashboard.Party.FolderName'))) ??
  game.folders.find(f => isFolderNamed(f, 'Party')) ?? null
