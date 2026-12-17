/* global CONFIG, CONST, foundry, game, ui */
/**
 * Show to all (the user's ask, 2026-12-15: Base Knavery's "Show to all", module/art.js showPortrait, ported
 * whole; docs/design.md, Show to all): under a character's portrait, the Game Master on any sheet and an owner
 * on theirs show the portrait to every other user connected. Whoever clicked gets a note, not the picture. The
 * picture of a thing, a feature, a spell and an Item Pile has it too (the user's ask, 2026-12-16).
 *
 * It goes over a user query (`pumpkin-coach.showPortrait`), as the system's other shows do, where Base Knavery
 * has its system socket: the server says who asked, and core's own shareImage relay would drop a plain Player's
 * (the server takes it only from a Trusted Player or a Game Master). Each client checks the asker and shows the
 * document's own picture, never a path from the message; a Game Master's ask falls back to the path sent when the
 * document cannot be found here (one in a compendium, a scene this user cannot see). The name is the window's title
 * only for one who can see the sheet. Shown again, the window already open comes forward, no second one.
 */

import { dashboardTheme, themeOf, themedWindowClasses } from '../sheet/theme.mjs'

/** The query that opens a portrait on another user's screen (CONFIG.queries). */
export const SHOW_PORTRAIT_QUERY = 'pumpkin-coach.showPortrait'

/** The longest name taken from a message, for a picture shown by a Game Master of a document not found here. */
const NAME_MAX = 200

/** Foundry's blank picture for `doc`: the mystery man of an actor, the bag of an item. */
const blankOf = doc => doc?.constructor?.DEFAULT_ICON ?? globalThis.CONST?.DEFAULT_TOKEN

/**
 * Whether `user` may show the picture of `doc`, an actor or an item: a Game Master, or its owner (for an item
 * someone carries, theirs); never while it has no picture or Foundry's blank one (`blank`).
 */
export const mayShowPortrait = (doc, user = game.user, blank = blankOf(doc)) =>
  Boolean(doc?.img && user) && doc.img !== blank && Boolean(user.isGM || doc.testUserPermission?.(user, 'OWNER'))

/** The theme of a shown picture: the character's, or of whoever carries the item; this user's own when no one does. */
const shownTheme = doc => {
  const actor = doc instanceof foundry.documents.Item ? doc.actor : doc
  return actor ? themeOf(actor) : dashboardTheme()
}

/** Show the picture of an actor or an item to every other user connected; the asker is told it was shown. */
export const showPortrait = doc => {
  if (!mayShowPortrait(doc)) return false
  if (!game.user.hasPermission('QUERY_USER')) {
    ui.notifications.warn('PUMPKINCOACH.Portrait.NoQuery', { format: { permission: game.i18n.localize('PERMISSION.QueryUser') } })
    return false
  }
  const data = { uuid: doc.uuid, img: doc.img, name: doc.name }
  for (const user of game.users.filter(u => u.active && u.id !== game.user.id)) {
    user.query(SHOW_PORTRAIT_QUERY, data, { timeout: 10000 }).catch(err => console.warn(`Pumpkin Coach | ${user.name} was not shown the portrait`, err))
  }
  ui.notifications.info('PUMPKINCOACH.Portrait.Shown', { format: { name: doc.name } })
  return true
}

/** The picture window this client opened for each picture shown, by its address, while it loads and after. */
const shownPortraits = new Map()

/**
 * Open a picture shown by `sender` on this client, as Base Knavery's receiver does: a player's ask counts only
 * for an actor or an item they own and shows its own picture; a Game Master's may fall back to the path sent. Whether
 * a window was opened or brought forward.
 */
export const openShownPortrait = (data, sender) => {
  if (!sender || sender.id === game.user.id) return false
  const { Actor, Item } = foundry.documents
  let doc = null
  try { doc = foundry.utils.fromUuidSync(String(data?.uuid ?? ''), { strict: false }) } catch { doc = null }
  if (!(doc instanceof Actor || doc instanceof Item)) doc = null
  if (doc ? !mayShowPortrait(doc, sender) : !sender.isGM) return false
  const src = doc ? doc.img : String(data?.img ?? '')
  if (!src || src === CONST.DEFAULT_TOKEN) return false
  // Shown again: the window already open (or still loading its picture) comes forward, no second one.
  const { ImagePopout } = foundry.applications.apps
  const mine = shownPortraits.get(src)
  const open = (mine && mine.state >= foundry.applications.api.ApplicationV2.RENDER_STATES.NONE ? mine : null) ??
    [...foundry.applications.instances.values()].find(a => a instanceof ImagePopout && a.rendered && a.options.src === src)
  if (open) {
    if (open.rendered) open.bringToFront()
    return true
  }
  const title = doc ? doc.name : String(data?.name ?? '').slice(0, NAME_MAX)
  const showTitle = doc ? doc.testUserPermission(game.user, 'LIMITED') : game.user.isGM
  // In the shown character's theme; a picture with no character here, in this user's own (docs/design.md, "Every window in a theme").
  const classes = themedWindowClasses(shownTheme(doc), 'pc-shown-portrait')
  const app = new ImagePopout({ src, uuid: doc?.uuid ?? null, showTitle, window: { title }, classes })
  shownPortraits.set(src, app)
  app.render({ force: true })
  return true
}

/** The query, answered for whoever the server says asked (the query context's user), never from a payload. */
export const registerPortraitShow = () => {
  CONFIG.queries[SHOW_PORTRAIT_QUERY] = async (data = {}, { user } = {}) => openShownPortrait(data, user)
}
