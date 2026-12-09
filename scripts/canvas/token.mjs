/* global CONFIG, PIXI, game */
import { nameLines, realmJoiner } from './name-lines.mjs'

/**
 * The system's token on the canvas: core's, with a long name wrapped onto more lines under it (the
 * maintainer's asks, 2026-12-09; docs/design.md, the Documents entry). Core's nameplate style already
 * gives a wrap width, two and a half times the token's width, but core's text style leaves wrapping
 * off, so a long name ran on in one line. Core draws the nameplate from `_getTextStyle` and draws it
 * again from there at every refresh. Every token, a Princess's or not. The lines are the system's own
 * (canvas/name-lines.mjs): her realm on a line of its own, and no last word left alone, where core's
 * wrapping filled each line as full as it could. A word longer than the width stays whole.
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

    /** Core's nameplate, its name broken into the system's lines, measured unwrapped in its own style. */
    _refreshNameplate () {
      super._refreshNameplate()
      const style = this.nameplate?.style
      if (!style) return
      const flat = style.clone()
      flat.wordWrap = false
      const measure = text => PIXI.TextMetrics.measureText(text, flat).width
      const joiner = realmJoiner(game.i18n.localize('PUMPKINCOACH.Chargen.NameForm'))
      this.nameplate.text = nameLines(this.document.name, measure, style.wordWrapWidth, joiner)
    }
  }
}
