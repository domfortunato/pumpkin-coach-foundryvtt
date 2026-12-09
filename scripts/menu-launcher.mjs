/* global foundry */
/**
 * A settings menu entry that opens a window through its own `open()`. Core's settings window builds
 * `new type()` and renders it, which for a window with a fixed id replaces the open one with a blank
 * one (an import with its tables read but not built would lose them, review #3; a settings group's
 * window the rows changed in it, Foundry review #10). This stands in as the menu's type: it is never
 * drawn, it only asks the window to open or come forward.
 */
export const launcher = App => class extends foundry.applications.api.ApplicationV2 {
  async render () {
    await App.open()
    return this
  }
}
