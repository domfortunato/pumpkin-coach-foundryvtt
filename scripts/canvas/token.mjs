/* global CONFIG, PIXI, game */
import { nameLines, realmJoiner } from './name-lines.mjs'

/**
 * The system's token on the canvas: core's, with a long name broken onto more lines under it (the
 * maintainer's asks, 2026-12-09; docs/design.md, the Documents entry). Core's text style gives a wrap
 * width, two and a half times the token's width, but leaves wrapping off, so a long name ran on in one
 * line. Every token, a Princess's or not. The lines are the system's own (canvas/name-lines.mjs), put
 * into the nameplate's text as line breaks at every refresh: "of" and her realm on a line of their own,
 * no line ending in "of", and no last word left alone. A word longer than the width stays whole. Core's style is left as it is, wrap
 * off: the elevation tooltip draws from it too (Foundry review #11: turned on there, a tiny token's
 * elevation broke onto two lines).
 */
export const registerTokenClass = () => {
  const Base = CONFIG.Token.objectClass
  CONFIG.Token.objectClass = class PumpkinToken extends Base {
    /** Core's nameplate, its name broken into the system's lines, measured in its own style. */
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
