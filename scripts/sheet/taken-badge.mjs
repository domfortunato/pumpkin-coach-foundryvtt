/* global game */
/**
 * The "Taken" badge on a Gift or a fairy godmother another Princess of the party has, in the pickers
 * (gift-picker.mjs, chargen-mode.mjs pickField) and the generator's Gift list (the user's ask,
 * 2026-12-10): who has it, her players or else the Game Master (chargen/party-taken.mjs).
 */

/** The badge's words for a holder, the Game Master when none is named. */
export const takenBadge = holder => game.i18n.format('PUMPKINCOACH.Chargen.Taken', {
  name: holder || game.i18n.localize('PUMPKINCOACH.Chargen.TakenGm')
})
