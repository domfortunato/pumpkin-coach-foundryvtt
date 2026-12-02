/* global foundry */
/**
 * Foundry 14 can move an ApplicationV2 window into a browser window of its own (the title bar's
 * Detach). A dialog or sheet opened from a detached Princess sheet would otherwise open in the game
 * window, out of sight behind the sheet's. These helpers open it where the sheet is, as core does
 * for its own file picker: the render option window.windowId, which a DialogV2 helper (wait,
 * confirm, prompt, input, and Document#deleteDialog over confirm) takes as its renderOptions.
 */

/** The id of the detached browser window an application is in, or null for the game window. */
export const windowIdOf = app => (app?.rendered && app.window?.windowId) || null

/** Render options that open a window in the same browser window as `from`; {} for the game window. */
export const besideOf = from => {
  const windowId = windowIdOf(from)
  return windowId ? { window: { windowId } } : {}
}

/** The same for a DialogV2 helper's config, which forwards render options as `renderOptions`. */
export const dialogBesideOf = from => {
  const windowId = windowIdOf(from)
  return windowId ? { renderOptions: { window: { windowId } } } : {}
}

/** Open a document's sheet from `from`, beside it. */
export const renderSheetFrom = (doc, from) => doc?.sheet?.render({ force: true, ...besideOf(from) }) ?? null

/**
 * Open an application from `from` as its child (core's renderChild): in the same browser window,
 * moving with it when it is detached or re-attached. An application already open in another
 * browser window is moved there (back to the game window too, core's attach), and core moves
 * without drawing it again, so it is then drawn afresh (it may be opened for another Princess).
 * With no open `from`, a plain render. A file picker browses before its first render, as core's
 * own input does: until it has, its render ignores the options and the window would be lost.
 * @param {ApplicationV2} app
 * @param {ApplicationV2|null} from
 * @param {object} [options]  render options
 */
export const openFrom = async (app, from, options = {}) => {
  const parent = from instanceof foundry.applications.api.ApplicationV2 && from.rendered ? from : null
  const target = windowIdOf(parent)
  const current = (app.rendered && app.window?.windowId) || null
  const moves = Boolean(app.rendered && target !== current)
  if (app instanceof foundry.applications.apps.FilePicker && !app.rendered) await app.browse(undefined, { render: false })
  const home = !target && current ? { window: { ...(options.window ?? {}), detached: false } } : {}
  if (parent) await parent.renderChild(app, { ...options, ...home })
  else await app.render({ force: true, ...options, ...home })
  if (moves) await app.render()
  return app
}
