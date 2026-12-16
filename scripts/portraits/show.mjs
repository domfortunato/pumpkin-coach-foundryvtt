/* global CONFIG, CONST, foundry, game, ui */
/**
 * Show to all (the user's ask, 2026-12-15: Base Knavery's "Show to all", module/art.js showPortrait, ported
 * whole; docs/design.md, Show to all): under a character's portrait, the Game Master on any sheet and an owner
 * on theirs show the portrait to every other user connected. Whoever clicked gets a note, not the picture.
 *
 * It goes over a user query (`pumpkin-coach.showPortrait`), as the system's other shows do, where Base Knavery
 * has its system socket: the server says who asked, and core's own shareImage relay would drop a plain Player's
 * (the server takes it only from a Trusted Player or a Game Master). Each client checks the asker and shows the
 * actor's own picture, never a path from the message; a Game Master's ask falls back to the path sent when the
 * actor cannot be found here (one in a compendium, a scene this user cannot see). The name is the window's title
 * only for one who can see the sheet. Shown again, the window already open comes forward, no second one.
 */

import { dashboardTheme, themeOf, themedWindowClasses } from '../sheet/theme.mjs'

/** The query that opens a portrait on another user's screen (CONFIG.queries). */
export const SHOW_PORTRAIT_QUERY = 'pumpkin-coach.showPortrait'

/** The longest name taken from a message, for a portrait shown by a Game Master of an actor not found here. */
const NAME_MAX = 200

/**
 * Whether `user` may show an actor's portrait: a Game Master, or the actor's owner; never while it has no
 * picture or Foundry's blank one (`blank`, core's default token).
 */
export const mayShowPortrait = (actor, user = game.user, blank = globalThis.CONST?.DEFAULT_TOKEN) =>
  Boolean(actor?.img && user) && actor.img !== blank && Boolean(user.isGM || actor.testUserPermission?.(user, 'OWNER'))

/** Show an actor's portrait to every other user connected; the asker is told it was shown. */
export const showPortrait = actor => {
  if (!mayShowPortrait(actor)) return false
  if (!game.user.hasPermission('QUERY_USER')) {
    ui.notifications.warn('PUMPKINCOACH.Portrait.NoQuery', { format: { permission: game.i18n.localize('PERMISSION.QueryUser') } })
    return false
  }
  const data = { uuid: actor.uuid, img: actor.img, name: actor.name }
  for (const user of game.users.filter(u => u.active && u.id !== game.user.id)) {
    user.query(SHOW_PORTRAIT_QUERY, data, { timeout: 10000 }).catch(err => console.warn(`Pumpkin Coach | ${user.name} was not shown the portrait`, err))
  }
  ui.notifications.info('PUMPKINCOACH.Portrait.Shown', { format: { name: actor.name } })
  return true
}

/** The picture window this client opened for each picture shown, by its address, while it loads and after. */
const shownPortraits = new Map()

/**
 * Open a portrait shown by `sender` on this client, as Base Knavery's receiver does: a player's ask counts only
 * for an actor they own and shows that actor's own picture; a Game Master's may fall back to the path sent. Whether
 * a window was opened or brought forward.
 */
export const openShownPortrait = (data, sender) => {
  if (!sender || sender.id === game.user.id) return false
  let actor = null
  try { actor = foundry.utils.fromUuidSync(String(data?.uuid ?? ''), { strict: false }) } catch { actor = null }
  if (!(actor instanceof foundry.documents.Actor)) actor = null
  if (actor ? !mayShowPortrait(actor, sender) : !sender.isGM) return false
  const src = actor ? actor.img : String(data?.img ?? '')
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
  const title = actor ? actor.name : String(data?.name ?? '').slice(0, NAME_MAX)
  const showTitle = actor ? actor.testUserPermission(game.user, 'LIMITED') : game.user.isGM
  // In the shown character's theme; a picture with no character here, in this user's own (docs/design.md, "Every window in a theme").
  const classes = themedWindowClasses(actor ? themeOf(actor) : dashboardTheme(), 'pc-shown-portrait')
  const app = new ImagePopout({ src, uuid: actor?.uuid ?? null, showTitle, window: { title }, classes })
  shownPortraits.set(src, app)
  app.render({ force: true })
  return true
}

/** The query, answered for whoever the server says asked (the query context's user), never from a payload. */
export const registerPortraitShow = () => {
  CONFIG.queries[SHOW_PORTRAIT_QUERY] = async (data = {}, { user } = {}) => openShownPortrait(data, user)
}
