/* global foundry */
/**
 * The sheet of a Rulebook page (world-journal.mjs): core's PDF page sheet, opening the viewer at the
 * page. Core passes the viewer only the file (`_getViewerParams`), and pdf.js reopens a PDF at the
 * page that browser last read; pdf.js takes a start page from the address's `#page=N`, so this sheet
 * adds it: the page left by a show (`takeStart`), else its section's printed page plus the book's
 * offset as the world has it now (so a changed offset needs no rebuild); the whole book at 1. In
 * view mode it loads at once, a page shown to a player being meant to be read. Only Rulebook pages
 * name it (`flags.core.sheetClass`); it is no default, so the GM's other PDF pages stay core's.
 */
import { FLAG_SCOPE, SYSTEM_ID } from '../constants.mjs'
import { SOURCES } from './catalogue.mjs'
import { pdfPageOf, withHash } from './book-pages.mjs'
import { sourceOffset } from './reader.mjs'
import { takeStart } from './world-journal.mjs'

export class RulebookPageSheet extends foundry.applications.sheets.journal.JournalEntryPagePDFSheet {
  /** Where this sheet opens the viewer, once a show has said. */
  #start = null

  async _prepareContentContext (context, options) {
    const start = takeStart(this.page.uuid)
    if (start) this.#start = start
    return super._prepareContentContext(context, options)
  }

  _getViewerParams () {
    const params = super._getViewerParams()
    const flag = this.page.getFlag(FLAG_SCOPE, 'rulebook') ?? {}
    const offset = SOURCES[flag.source] ? sourceOffset(flag.source) : 0
    return withHash(params, `page=${this.#start ?? pdfPageOf(flag.page ?? null, offset)}`)
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    const button = this.isView ? this.element.querySelector('[data-action="loadPDF"]') : null
    if (button && !button.disabled) this._onLoadPDF({ currentTarget: button })
  }
}

/** Offered for PDF pages, never their default. */
export const registerRulebookSheet = () => {
  foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.JournalEntryPage, SYSTEM_ID, RulebookPageSheet, {
    types: ['pdf'], makeDefault: false, label: 'PUMPKINCOACH.Rulebook.SheetLabel'
  })
}
