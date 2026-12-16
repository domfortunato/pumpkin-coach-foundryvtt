/* global document, foundry, game */
/**
 * The thumb-tab rails: the Princess sheet's pages as a column of icon buttons hung off the window's
 * edge (the user's ask, 2026-11-30, corrected the same day to the way Air Bladder and Base Knavery
 * do it: the rail is outside the frame, not a strip inside the page), and beneath them a second rail
 * of her dice (d20, d6s, d4s; the user's ask, 2026-12-01, with no sibling to port: the same
 * mechanism, a second box). The mechanism is Air Bladder's, ported with the system's class names.
 *
 * The rails are one render PART (templates/sheet/tab-rail.hbs): a wrapper straight inside
 * `.window-content`, where core's changeTab looks for the tabs, holding the two rails. That element
 * is not positioned, so the wrapper is placed against the window frame and hangs outside it; the
 * stylesheet stops the frame clipping it. Everything here measures and places the wrapper, so both
 * rails hang together on the same side.
 *
 * Which side it hangs on is decided here: the side the user chose (SETTINGS.sheetRail, the left by
 * default), unless the rail does not fit between the frame and that edge of the frame's own browser
 * window and the other side has more room. On the left the frame wears `pc-rail-left` and the
 * stylesheet mirrors it. Only the frame is measured, so the answer never flips because the rail
 * changed side. A popped-out sheet fills its own window, less the rail.
 */
import { SYSTEM_ID, SETTINGS } from '../constants.mjs'

export const RAIL = { left: 'left', right: 'right' }

/** The side a user who never chose hangs it on: the setting's default and every fallback here. */
export const DEFAULT_RAIL_SIDE = RAIL.left

/** The class the frame wears while it draws a rail; the stylesheet un-clips the frame by it. */
export const RAILED = 'pc-railed'

/** The side this user asked for; the default before the setting is registered. */
export const preferredRailSide = () => {
  try {
    const side = game.settings.get(SYSTEM_ID, SETTINGS.sheetRail)
    return side === RAIL.left || side === RAIL.right ? side : DEFAULT_RAIL_SIDE
  } catch {
    return DEFAULT_RAIL_SIDE
  }
}

/** Each frame's rail width, measured once: _onPosition runs on every drag frame. */
const railWidths = new WeakMap()

/** Animation frames to wait for a freshly drawn rail to be laid out before giving up. */
const MEASURE_RETRIES = 4

export const RAIL_SELECTOR = ':scope > .window-content > .pc-rails'

/** The rails' wrapper on a sheet's frame, if it draws one. */
const railOf = frame => frame?.querySelector(RAIL_SELECTOR) ?? null

/** How far the rail reaches past the frame: its width and the frame's border, which it stands outside. */
const railReach = (frame, rail) => {
  const width = rail?.getBoundingClientRect().width ?? 0
  if (!width) return 0
  const border = parseFloat(frame.ownerDocument.defaultView.getComputedStyle(frame).borderLeftWidth) || 0
  return width + border
}

/**
 * Whether the rail should hang off the left edge: on the side asked for, unless it does not fit
 * there and the other side has more room. Pure.
 * @param {{left: number, right: number}} frameBox  The frame's box in its browser window's pixels
 * @param {number} railWidth
 * @param {number} viewWidth  The width of the frame's own browser window
 * @param {'left'|'right'} [prefer]  The side asked for
 * @returns {boolean}
 */
export const railHangsLeft = (frameBox, railWidth, viewWidth, prefer = DEFAULT_RAIL_SIDE) => {
  const spaceRight = viewWidth - frameBox.right
  const spaceLeft = frameBox.left
  if (prefer === RAIL.left) return !(railWidth > spaceLeft && spaceRight > spaceLeft)
  return railWidth > spaceRight && spaceLeft > spaceRight
}

/**
 * Is this app the one a popped-out (detached) browser window was opened for? Core hides such a
 * frame's resize handle: the browser window is its resize control.
 */
export const isPrimaryDetached = app => !!app?.element && app.element.ownerDocument !== document &&
  app.window?.windowId === app.id

/**
 * Hang the sheet's rail on the side with room for it, and point its tooltips away from the sheet.
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {{left?: number, width?: number, scale?: number}} [position]  What _onPosition was handed:
 *        read rather than measured while the window is in the game window, cheap enough per drag frame
 * @param {number} [retries]
 */
export const placeRail = (app, position, retries = MEASURE_RETRIES) => {
  const frame = app?.element
  const rail = railOf(frame)
  if (!rail || !frame.isConnected) return
  const view = frame.ownerDocument.defaultView
  let width = railWidths.get(frame)
  if (!width) {
    width = railReach(frame, rail)
    if (!width) {
      if (retries > 0) view.requestAnimationFrame(() => placeRail(app, undefined, retries - 1))
      return
    }
    railWidths.set(frame, width)
  }
  // A popped-out frame is placed inside its window by core, so it is always measured there.
  const inMain = frame.ownerDocument === document
  const box = inMain && Number.isFinite(position?.left) && Number.isFinite(position?.width)
    ? { left: position.left, right: position.left + (position.width * (position.scale ?? 1)) }
    : frame.getBoundingClientRect()
  const left = railHangsLeft(box, width, view.innerWidth, preferredRailSide())
  frame.classList.toggle('pc-rail-left', left)
  for (const button of rail.querySelectorAll('button')) button.dataset.tooltipDirection = left ? 'LEFT' : 'RIGHT'
  if (!inMain) fitDetachedSoon(app)
}

/** Browser windows already listening for their own resize. */
const fittedWindows = new WeakSet()

/** What `fitDetached` last asked of each app, and what core gave it back. */
const lastFit = new WeakMap()

/** Two positions with the same box. */
const sameBox = (a, b) => !!a && !!b && a.left === b.left && a.top === b.top &&
  a.width === b.width && a.height === b.height

/**
 * A popped-out sheet fills its browser window less the rail's width, the rail on the side this user
 * chose, and follows the window's own resize (Air Bladder's fix: the rail hangs OUTSIDE the frame,
 * and without this a resized popup clamps the frame to its edge and loses the rail). A no-op when
 * it already fits, and when core already answered the same ask (a popup smaller than the frame's
 * minimum cannot be fitted; asking again every frame would never end).
 * @param {foundry.applications.api.ApplicationV2} app
 */
export const fitDetached = app => {
  if (!app?.rendered || !isPrimaryDetached(app) || app.minimized) return
  const frame = app.element
  const width = railWidths.get(frame) ?? railReach(frame, railOf(frame))
  if (!width) return
  const view = frame.ownerDocument.defaultView
  if (!fittedWindows.has(view)) {
    fittedWindows.add(view)
    view.addEventListener('resize', () => {
      for (const other of foundry.applications.instances.values()) {
        if (other.element?.ownerDocument?.defaultView === view && other.element.classList.contains(RAILED)) fitDetached(other)
      }
    })
  }
  const scale = app.position.scale || 1
  const onLeft = preferredRailSide() === RAIL.left
  const want = {
    left: onLeft ? Math.round(width) : 0,
    top: 0,
    width: Math.max(0, Math.floor((view.innerWidth - width) / scale)),
    height: Math.max(0, Math.floor(view.innerHeight / scale))
  }
  const p = app.position
  if (sameBox(p, want)) return
  const last = lastFit.get(app)
  if (last && sameBox(last.want, want) && sameBox(last.got, p)) return
  app.setPosition(want)
  lastFit.set(app, { want, got: { ...app.position } })
}

/** `fitDetached` on the popup's next frame, after whatever moved the frame has settled. */
const fitDetachedSoon = app => {
  app?.element?.ownerDocument?.defaultView?.requestAnimationFrame(() => fitDetached(app))
}

/** Hang every open rail again: the side setting changed. Nothing re-renders; a class moves. */
export const placeEveryRail = () => {
  for (const app of foundry.applications.instances.values()) {
    if (app.rendered && app.element?.classList.contains(RAILED)) placeRail(app)
  }
}

/**
 * Place the rail once the browser window the frame is in has laid it out: after a render, and after
 * a move between browser windows (pop-out), which finishes in the new window's own queue.
 */
export const placeRailSoon = app => {
  app?.element?.ownerDocument?.defaultView?.requestAnimationFrame(() => placeRail(app))
}
