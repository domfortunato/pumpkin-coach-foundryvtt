/* global CONFIG */
/**
 * The system's token on the canvas: core's, with a long name wrapped onto more lines under it (the
 * maintainer's ask, 2026-12-09; docs/design.md, the Documents entry). Core's nameplate style already
 * gives a wrap width, two and a half times the token's width, but core's text style leaves wrapping
 * off, so a long name ran on in one line. Core draws the nameplate from `_getTextStyle` and draws it
 * again from there at every refresh. Every token, a Princess's or not. A word longer than the width
 * stays whole.
 */
export const registerTokenClass = () => {
  const Base = CONFIG.Token.objectClass
  CONFIG.Token.objectClass = class PumpkinToken extends Base {
    /** Core's style, wrapped. */
    _getTextStyle () {
      const style = super._getTextStyle()
      style.wordWrap = true
      return style
    }
  }
}
