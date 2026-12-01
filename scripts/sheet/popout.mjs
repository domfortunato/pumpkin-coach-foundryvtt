/* global game, ui */
/**
 * The sheet in a browser window of its own, to drag onto a second screen: core's own detach
 * (ApplicationV2#detachWindow), from a button in the sheet's title bar, undone by the title bar
 * menu's Attach. A client preference (SETTINGS.sheetPopout) pops every sheet out as it opens. The
 * browser may refuse the window when the sheet was not opened by a click: core says so, the sheet
 * stays in the game window, and the system adds once a session where the preference is.
 */
import { SYSTEM_ID, SETTINGS } from '../constants.mjs'

export const POPOUT = { never: 'never', always: 'always' }

/** Whether this user wants every sheet to open in a window of its own. */
export const popoutWanted = () => game.settings.get(SYSTEM_ID, SETTINGS.sheetPopout) === POPOUT.always

/** How long to wait for the browser window before taking it as refused, and how often to look. */
const WAIT_MS = 5000
const STEP_MS = 100
let warned = false

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Pop a rendered application out into a window of its own and wait for the move. True once it is
 * there (or was already); false when the browser would not open the window.
 */
export const popOut = async (app, { wait = WAIT_MS } = {}) => {
  if (!app?.rendered) return false
  if (app.window.windowId) return true
  if (!app._canDetach()) return false
  try {
    await app.detachWindow()
  } catch (err) {
    console.debug(`${SYSTEM_ID} | pop-out`, err)
  }
  for (let waited = 0; waited < wait; waited += STEP_MS) {
    if (app.window.windowId) return true
    if (!app.rendered) return false
    await sleep(STEP_MS)
  }
  return Boolean(app.window.windowId)
}

/**
 * A sheet's first render: pop it out when the preference asks. Not awaited by the render (the move
 * is a render of its own, queued behind the one in progress). Says once where the preference is
 * when the browser refused the window; core's own notice says that it did.
 */
export const popOutOnOpen = app => {
  if (!popoutWanted()) return
  popOut(app).then(detached => {
    if (detached || warned) return
    warned = true
    ui.notifications.warn('PUMPKINCOACH.Sheet.PopOutBlocked', { localize: true })
  })
}
