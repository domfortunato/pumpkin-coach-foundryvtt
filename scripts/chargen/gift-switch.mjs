/* global game, ui */
/**
 * The Gifts the GM has switched off (Air Bladder's Warden eye on its background picker, ported; the
 * user's ruling, 2026-12-08). Kept in a world setting, never on the tables, so a rebuild keeps them:
 * each id a Gift's system key, or "#n" by its number in the Gifts table (chargen/gift-pick.mjs). A Gift
 * switched off is left off every list a Gift is chosen from, and the rolls roll again when they land
 * on it (fields.mjs, the Gift step); a Princess who has it keeps it.
 */
import { SETTINGS, SYSTEM_ID, mayWriteWorld } from '../constants.mjs'
import { worldServices } from '../rulebook/world-rows.mjs'
import { giftRows } from '../sheet/gift-view.mjs'
import { isGiftOff, toggledOff } from './gift-pick.mjs'
import { RETIRED_VIRTUE_DICE, TABLES, virtueFormula } from './rules.mjs'

/** The ids of the Gifts switched off. */
export const switchedOff = () => new Set(game.settings.get(SYSTEM_ID, SETTINGS.disabledGifts) ?? [])

/** Whether a Gift ({ key, n }) is switched off. */
export const giftIsOff = gift => isGiftOff(switchedOff(), gift)

/** Whether this user may switch Gifts off and on: a GM who may write the world's settings. */
export const maySwitchGifts = () => mayWriteWorld()

/**
 * Switch a Gift ({ key, n }) off, or on again. One at a time (Air Bladder's review #34): each toggle
 * reads the setting only once the one before has written it, so two eyes pressed together cannot each
 * write a stale list. Switching off the last Gift on is refused with a warning.
 * @returns {Promise<Set<string>|null>} the ids now off, or null when refused
 */
export const toggleGift = gift => {
  const run = chain.then(() => toggleNow(gift))
  chain = run.catch(() => {})
  return run
}
let chain = Promise.resolve()

const toggleNow = async gift => {
  if (!maySwitchGifts()) return null
  const next = toggledOff(switchedOff(), gift, giftRows().map(r => ({ key: r.key, n: r.n })))
  if (!next) {
    ui.notifications.warn('PUMPKINCOACH.GiftPick.LastGift', { localize: true })
    return null
  }
  await game.settings.set(SYSTEM_ID, SETTINGS.disabledGifts, [...next])
  return next
}

/** The formula the world rolls new Princesses' Virtues with (the virtue-dice setting; the book's 4d4 by default). */
export const virtueDice = () => virtueFormula(game.settings.get(SYSTEM_ID, SETTINGS.virtueDice))

/**
 * A world that picked 3d4 + 4 before the alternative became 3d4 + 3 (the user's ask, 2026-12-10) is
 * moved to it by the active GM, once (rules.mjs RETIRED_VIRTUE_DICE): a key no longer among the
 * choices would roll the book's 4d4 without a word.
 */
export const upgradeVirtueDice = async () => {
  if (!game.user.isGM || game.users.activeGM !== game.user || !mayWriteWorld()) return
  const now = game.settings.get(SYSTEM_ID, SETTINGS.virtueDice)
  if (Object.hasOwn(RETIRED_VIRTUE_DICE, now)) await game.settings.set(SYSTEM_ID, SETTINGS.virtueDice, RETIRED_VIRTUE_DICE[now])
}

/** Whether three Virtues all 9 or less are rolled again (the virtue-reroll setting; off by default). */
export const virtueReroll = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.virtueReroll))

/**
 * The Fairy Godmother every new Princess gets (the one-godmother setting, set on the dashboard's CharGen
 * page; the user's ask, 2026-12-14): the row of the world's Fairy Godmothers table at the number the GM
 * chose, or null. Null too for a number the table has no row for (not built, or built again from another
 * book), so creation is the book's roll or pick again rather than a step that finds nothing.
 */
export const chosenGodmother = () => {
  const n = Number(game.settings.get(SYSTEM_ID, SETTINGS.oneGodmother)) || 0
  if (!n) return null
  return (worldServices().rows(TABLES.godmother) ?? []).find(r => r.range[0] <= n && n <= r.range[1]) ?? null
}

/**
 * What the GM chooses her from, by number (the setting's choices, and the CharGen page's select): 0 for
 * the book's roll or pick, then each row of the world's Fairy Godmothers table, its first number and its
 * words. Asked each time it is drawn, so a table built since is listed.
 */
export const godmotherChoices = () => ({
  0: game.i18n.localize('PUMPKINCOACH.Settings.GodmotherAny'),
  ...Object.fromEntries((worldServices().rows(TABLES.godmother) ?? []).map(r => [r.range[0], game.i18n.format('PUMPKINCOACH.Settings.GodmotherRow', { n: r.range[0], name: r.name })]))
})

/**
 * The creation procedure's services (fields.mjs context): the world's tables and dice, the Gifts
 * switched off, the Fairy Godmother the GM chose, and the Character Creation settings for the Virtues. Every way of making a Princess
 * comes through here: the generator, a player's Princess made by the GM's client, creation mode's
 * Roll and Roll the rest, and Randomly Generate after core's Create Actor. `taken`: what the party's
 * other Princesses have, which the rolls steer clear of (party-taken.mjs partyTaken), or null.
 */
export const creationServices = ({ taken = null } = {}) => ({ ...worldServices(), giftOff: giftIsOff, godmother: chosenGodmother()?.range[0] ?? null, virtueDice: virtueDice(), virtueReroll: virtueReroll(), taken })
