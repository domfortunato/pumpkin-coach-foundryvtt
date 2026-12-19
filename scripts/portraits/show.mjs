/* global CONFIG, CONST, foundry, game, ui */
/**
 * Show to all (the user's ask, 2026-12-15: Base Knavery's "Show to all", module/art.js showPortrait, ported
 * whole; docs/design.md, Show to all): under a character's portrait, the Game Master on any sheet and an owner
 * on theirs show the portrait to every other user connected. Whoever clicked gets a note, not the picture. The
 * picture of a thing, a feature, a spell and an Item Pile has it too (the user's ask, 2026-12-16). A click asks
 * first, its "Hide the name" ticked: the name is the window's title only when the one who showed it unticked
 * that (the user's ask, 2026-12-18), for everyone, whoever may see the sheet.
 *
 * It goes over a user query (`pumpkin-coach.showPortrait`), as the system's other shows do, where Base Knavery
 * has its system socket: the server says who asked, and core's own shareImage relay would drop a plain Player's
 * (the server takes it only from a Trusted Player or a Game Master). Each client checks the asker and shows the
 * document's own picture, never a path from the message; a Game Master's ask falls back to the path sent when the
 * document cannot be found here (one in a compendium, a scene this user cannot see). Shown again, the window
 * already open comes forward, no second one; shown again with the name hidden or revealed this time, it is
 * opened again so.
 */

import { DIALOG_WIDTH, dashboardTheme, themeOf, themedDialogClasses, themedWindowClasses } from '../sheet/theme.mjs'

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

/** Whether this user may ask other clients to show a picture; told so when not. */
const mayQuery = () => {
  if (game.user.hasPermission('QUERY_USER')) return true
  ui.notifications.warn('PUMPKINCOACH.Portrait.NoQuery', { format: { permission: game.i18n.localize('PERMISSION.QueryUser') } })
  return false
}

/**
 * Show the picture of an actor or an item to every other user connected, its name in the window's title bar
 * only when `reveal`; the asker is told it was shown.
 */
export const showPortrait = (doc, { reveal = false } = {}) => {
  if (!mayShowPortrait(doc) || !mayQuery()) return false
  const data = { uuid: doc.uuid, img: doc.img, name: doc.name, reveal: reveal === true }
  for (const user of game.users.filter(u => u.active && u.id !== game.user.id)) {
    user.query(SHOW_PORTRAIT_QUERY, data, { timeout: 10000 }).catch(err => console.warn(`Pumpkin Coach | ${user.name} was not shown the portrait`, err))
  }
  ui.notifications.info('PUMPKINCOACH.Portrait.Shown', { format: { name: doc.name } })
  return true
}

/** The confirm's body: the question, and "Hide the name", ticked. Its look is the user's pick of mock-ups. */
const askContent = doc => {
  const esc = foundry.utils.escapeHTML
  const ask = game.i18n.format('PUMPKINCOACH.Portrait.Ask', { name: doc.name })
  return `<p class="pc-callout"><i class="fa-solid fa-eye" inert></i><span>${esc(ask)}</span></p>` +
    `<label class="pc-show-hide"><input type="checkbox" name="hideName" checked> ${esc(game.i18n.localize('PUMPKINCOACH.Portrait.HideName'))}</label>`
}

/**
 * The sheets' Show to all (the user's ask, 2026-12-18): a confirm in the theme of the picture's character (an
 * item's, of who carries it), "Hide the name" ticked, Show to all its default; shown only on its yes, named only
 * when the box was unticked. Whether it was shown.
 */
export const askShowPortrait = async doc => {
  if (!mayShowPortrait(doc) || !mayQuery()) return false
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: 'PUMPKINCOACH.Portrait.ShowAll', icon: 'fa-solid fa-eye' },
    classes: themedDialogClasses(shownTheme(doc), 'pc-show-ask'),
    position: { width: DIALOG_WIDTH },
    content: askContent(doc),
    buttons: [
      { action: 'show', label: 'PUMPKINCOACH.Portrait.ShowAll', icon: 'fa-solid fa-eye', default: true, callback: (_event, button) => ({ reveal: button.form?.elements?.hideName?.checked === false }) },
      { action: 'cancel', label: 'COMMON.Cancel', icon: 'fa-solid fa-xmark', type: 'button', callback: () => false }
    ],
    rejectClose: false
  })
  // Told by its shape: Cancel's false resolves false, a closed window null (a null callback would resolve its action's name).
  if (!answer || typeof answer !== 'object') return false
  return showPortrait(doc, { reveal: answer.reveal })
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
  // Named only when the one who showed it chose so, for everyone (the user's ask, 2026-12-18).
  const showTitle = data?.reveal === true
  // Shown again: the window already open (or still loading its picture) comes forward, no second one; with the
  // name hidden or revealed this time, it is opened again so.
  const { ImagePopout } = foundry.applications.apps
  const mine = shownPortraits.get(src)
  const open = (mine && mine.state >= foundry.applications.api.ApplicationV2.RENDER_STATES.NONE ? mine : null) ??
    [...foundry.applications.instances.values()].find(a => a instanceof ImagePopout && a.rendered && a.options.src === src)
  if (open && open.options.showTitle === showTitle) {
    if (open.rendered) open.bringToFront()
    return true
  }
  if (open) open.close({ animate: false })
  const title = doc ? doc.name : String(data?.name ?? '').slice(0, NAME_MAX)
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
