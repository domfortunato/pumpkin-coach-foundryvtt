/* global foundry */
/**
 * The frame the three plain sheets share (an NPC's, a thing's, a pile's): one themed page, submitted
 * on change, with the more-below cue over it (docs/design.md, A page with more below says so), its
 * emptied number boxes left out of the update and drawn back (docs/design.md, An emptied number box
 * keeps what it held), its editors' typing kept across a redraw (prose-drafts.mjs), and a row's
 * Edit left live for a viewer who cannot edit. The Princess sheet runs the same helpers itself,
 * around its rails, foot and pages; both read a prose field through `proseView`.
 */
import { formNumbers, submitRestoring } from './form-numbers.mjs'
import { watchMore } from './more-below.mjs'
import { movesWindow, saveProseDrafts, watchProse } from './prose-drafts.mjs'

const { HandlebarsApplicationMixin } = foundry.applications.api

/**
 * A plain sheet over one of core's document sheets (ActorSheetV2, ItemSheetV2). The class is
 * anonymous on purpose: core calls a render and a close hook for every named class in a sheet's
 * chain and skips a class with no name, so the sheets fire the hooks they fired before. Core merges
 * each class's DEFAULT_OPTIONS along the chain (the classes joined without repeats, window and form
 * merged), so a sheet names only its own class, theme, position and actions.
 */
export const PlainSheetMixin = Base => class extends HandlebarsApplicationMixin(Base) {
  static DEFAULT_OPTIONS = {
    classes: ['pumpkin-coach', 'pc-themed', 'themed', 'theme-light'],
    window: { resizable: true },
    form: { submitOnChange: true }
  }

  /** The more-below cue's watch (more-below.mjs). */
  #more = null

  /** An emptied number box keeps what it held (form-numbers.mjs). */
  _processFormData (event, form, formData) {
    return formNumbers(this, super._processFormData(event, form, formData))
  }

  /**
   * A change dropped in _processFormData, or by the sheet's own rules (`_refusedSubmit`, asked before
   * the update), is drawn back when no update redraws the sheet (form-numbers.mjs submitRestoring). A
   * sheet reports a refusal only through `_refusedSubmit`: one that ran submitRestoring itself as well
   * would draw twice.
   */
  _processSubmitData (event, form, submitData, options) {
    return submitRestoring(this, () => super._processSubmitData(event, form, submitData, options), this._refusedSubmit(form, submitData))
  }

  /** Whether the sheet's own rules dropped a change the user made from `submitData`: none here. */
  _refusedSubmit (form, submitData) {
    return false
  }

  /** Typing in an open editor is written before a redraw takes the editor away (prose-drafts.mjs; Foundry review #8). */
  async _preRender (context, options) {
    await super._preRender(context, options)
    saveProseDrafts(this)
  }

  /** And before a pop-out or an Attach moves the window, which is no render (prose-drafts.mjs; Foundry review #10). */
  _configureRenderOptions (options) {
    super._configureRenderOptions(options)
    if (movesWindow(options)) saveProseDrafts(this)
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    // A viewer who cannot edit still opens a row's item, read-only, and the buttons that change nothing
    // (Show to all) stay live, as the Princess sheet's do; core disabled every button.
    if (!this.isEditable) for (const b of this.element.querySelectorAll('[data-action="itemEdit"], [data-always-live]')) b.disabled = false
    watchProse(this)
    // The more-below cue over its one page (more-below.mjs), as the Princess sheet's.
    this.#more?.disconnect()
    this.#more = watchMore(this, { page: ':scope > .pc-doc', foot: null })
  }

  _onClose (options) {
    super._onClose(options)
    this.#more?.disconnect()
    this.#more = null
  }
}

/** A prose field of `doc` as its stored HTML and its enriched view, secret blocks for an owner only. */
export const proseView = async (doc, value) => {
  const html = String(value ?? '')
  const enriched = await foundry.applications.ux.TextEditor.implementation.enrichHTML(html, {
    secrets: doc.isOwner, relativeTo: doc, rollData: doc.getRollData()
  })
  return { value: html, enriched }
}
