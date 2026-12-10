/* global canvas, document, game, ui, window */
/**
 * Two of the dashboard's Party page's helpers for the table (the user's asks, 2026-12-09; docs/design.md,
 * The party at the table): a player's Actors tab opened, the Party folder unfolded, when the Game Master
 * lets players create Princesses or shop; and the Place button's token for everyone in the Party folder
 * on the scene viewed.
 */
import { SETTINGS, SYSTEM_ID } from '../constants.mjs'
import { plural } from '../i18n.mjs'
import { cornerAnchor, cornerOffset, freeCells, insideRect, overlapsToken, toPlace } from './cluster.mjs'
import { marchingOrder, partyFolder } from './party.mjs'

const F = (k, d) => game.i18n.format(k, d)

/**
 * A player's Foundry when the Game Master lets players create Princesses (the user's ask, 2026-12-09:
 * the player-chargen setting turned on, from the CharGen page's switch, opens every player's Actors tab
 * with the Party folder unfolded, so Create a Princess and the party are in sight) or shop (the user's
 * ask, 2026-12-10: the player-market setting turned on, from the Party page's switch, does the same, so
 * the Marketplace button is in sight). `feature` is the setting of the feature the button belongs to:
 * Create a Princess (`chargen`, the default) or the Marketplace (`market`).
 * A world setting's change reaches every connected client, so each player's Foundry does it for itself:
 * no message passes between clients. The Actors tab is opened with core's own SidebarTab#activate: on
 * the sidebar's directory it turns the sidebar to the tab, a collapsed sidebar expanded; on a popped-out
 * directory (`ui.actors.popout`) it brings that window forward, and only there, so a player whose Actors
 * directory is popped out has that window raised and the sidebar left as it was (Foundry review #10:
 * `ui.actors` is the sidebar's own, whose activate never raises the popout). Core has no call to unfold
 * a folder: its own toggle records the folder in `game.folders._expanded`, which the directory draws
 * from, so the Party folder and any folder above it are recorded there and the directory drawn again
 * (core's render of the sidebar's directory draws its popout too). A Game Master's Foundry is left
 * alone, and so is everyone's while the feature is off.
 */
export const openActorsForPlayer = (on, feature = SETTINGS.chargen) => {
  if (!on || game.user.isGM || !game.settings.get(SYSTEM_ID, feature) || !ui.actors) return false
  const folder = partyFolder()
  if (folder) {
    for (const f of [...(folder.ancestors ?? []), folder]) game.folders._expanded[f.uuid] = true
    ui.actors.render()
  }
  const popout = ui.actors.popout
  if (popout?.rendered) popout.activate()
  else ui.actors.activate()
  return true
}

/** Everyone in the Party folder, in the order placed: the Princesses in marching order, then the others by name. */
export const partyToPlace = () => {
  const folder = partyFolder()
  if (!folder) return []
  const others = folder.contents.filter(a => a.type !== 'character')
    .sort((a, b) => String(a.name).localeCompare(String(b.name), game.i18n.lang))
  return [...marchingOrder(), ...others]
}

/** How far in from the view's top and right edges, in the window's pixels, the party's corner stands. */
const CORNER_MARGIN = 24

/**
 * The top right of what this Game Master sees, in the window's pixels: the board's top-right corner,
 * left of the sidebar (collapsed, its strip of tabs is still there), a margin in from both edges.
 */
const viewCorner = () => {
  const board = document.getElementById('board')?.getBoundingClientRect() ?? { top: 0, right: window.innerWidth }
  const side = ui.sidebar?.element?.getBoundingClientRect?.()
  const right = side?.width ? Math.min(board.right, side.left) : board.right
  return { x: right - CORNER_MARGIN, y: board.top + CORNER_MARGIN }
}

/**
 * A token for everyone in the Party folder on the scene this GM is viewing, as Air Bladder's encounter
 * roller places its monsters (encounters.js spawnTokens): each actor's own token
 * (`Actor#getTokenDocument`, so a linked Princess's token stays linked), on the level viewed. The party
 * stands near the top right of the GM's screen (the user's ask, 2026-12-10; it was round the middle of
 * the view), left of the sidebar, the marching leader in the corner and the rest growing left and down
 * from it (cluster.mjs cornerOffset), held inside the scene. Core's `canvasCoordinatesFromClient` turns
 * the screen's corner into the scene's pixels at the view's pan and zoom. Anyone with a token on the
 * scene already is left where they are, and no token lands on a cell another stands on (on a gridless
 * scene, on a square another overlaps) or off the scene, while it has room. One create for them all.
 * @returns {Promise<{placed: number, there: number}|null>}
 */
export const placeParty = async () => {
  if (!game.user.isGM) return null
  const scene = canvas?.ready ? canvas.scene : null
  if (!scene) {
    ui.notifications.warn('PUMPKINCOACH.Dashboard.Party.PlaceNoScene', { localize: true })
    return null
  }
  const everyone = partyToPlace()
  if (!everyone.length) {
    ui.notifications.warn('PUMPKINCOACH.Dashboard.Party.PlaceNoParty', { localize: true })
    return null
  }
  const placing = toPlace(everyone, scene.tokens.map(t => t.actorId))
  const there = everyone.length - placing.length
  if (!placing.length) {
    ui.notifications.info(F('PUMPKINCOACH.Dashboard.Party.PlaceAllThere', { scene: scene.navName || scene.name }))
    return { placed: 0, there }
  }
  const size = scene.grid.size
  const rect = canvas.dimensions.sceneRect
  const anchor = cornerAnchor({ corner: canvas.canvasCoordinatesFromClient(viewCorner()), size, rect, gridless: canvas.grid.isGridless, count: placing.length })
  const cellOf = point => {
    const { i, j } = canvas.grid.getOffset(point)
    return `${i},${j}`
  }
  const pointOf = ([dx, dy]) => canvas.grid.getTopLeftPoint({ x: anchor.x + dx * size, y: anchor.y + dy * size })
  // On a square or hex grid a cell is taken when a token's top-left cell is it. A gridless grid has no
  // cells (its offset is the pixel itself), so there the square a token would stand on is taken when it
  // overlaps a token already there (Foundry review #10: tokens had been stacked).
  let taken
  if (canvas.grid.isGridless) {
    const tokens = scene.tokens.map(t => ({ x: t.x, y: t.y, width: t.width, height: t.height }))
    taken = cell => overlapsToken(pointOf(cell), size, tokens)
  } else {
    const occupied = new Set(scene.tokens.map(t => cellOf({ x: t.x + 1, y: t.y + 1 })))
    taken = cell => occupied.has(cellOf(pointOf(cell)))
  }
  // A cell off the scene is passed over too (Foundry review #12: the party grew past its edge); a scene
  // too small for them all puts the rest on free cells past its edge rather than on one another.
  const cells = freeCells(placing.length, cell => taken(cell) || !insideRect(pointOf(cell), size, rect), undefined, cornerOffset)
  if (cells.length < placing.length) {
    const chosen = new Set(cells.map(String))
    cells.push(...freeCells(placing.length - cells.length, cell => taken(cell) || chosen.has(String(cell)), undefined, cornerOffset))
  }
  // Core's own drop sets the level viewed and its floor (Air Bladder's review #34): without them a token
  // on a scene of several levels goes to the first.
  const level = canvas.level ?? null
  const docs = []
  for (const [n, actor] of placing.entries()) {
    const at = pointOf(cells[n] ?? cells.at(-1) ?? [0, 0])
    const token = await actor.getTokenDocument({
      x: at.x,
      y: at.y,
      ...(level?.id ? { level: level.id } : {}),
      ...(Number.isFinite(level?.elevation?.base) ? { elevation: level.elevation.base } : {})
    }, { parent: scene })
    docs.push(token.toObject())
  }
  await scene.createEmbeddedDocuments('Token', docs)
  const name = scene.navName || scene.name
  ui.notifications.info([
    plural('PUMPKINCOACH.Dashboard.Party.Placed', docs.length, { scene: name }),
    there ? plural('PUMPKINCOACH.Dashboard.Party.PlacedThere', there) : ''
  ].filter(Boolean).join(' '))
  return { placed: docs.length, there }
}
