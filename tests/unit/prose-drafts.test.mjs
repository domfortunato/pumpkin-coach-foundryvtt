// Typing in an open editor kept across a redraw the form did not cause (scripts/sheet/prose-drafts.mjs;
// Foundry review #8): the rule, and the watch and the write over stand-in editors. Invented text only.
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { movesWindow, proseDraft, saveProseDrafts, watchProse } from '../../scripts/sheet/prose-drafts.mjs'

describe('proseDraft', () => {
  const base = { opened: '<p>Jam</p>', value: '<p>Jam and toast</p>', drawn: '<p>Jam</p>', stored: '<p>Jam</p>' }

  test('typed since it opened, its field as drawn: a draft', () => {
    expect(proseDraft(base)).toBe(true)
  })

  test('an editor not open holds none', () => {
    expect(proseDraft({ ...base, opened: undefined })).toBe(false)
  })

  test('opened and not typed in, or typed back to how it opened: none, even where the stored text reads otherwise', () => {
    expect(proseDraft({ ...base, value: '<p>Jam</p>' })).toBe(false)
    expect(proseDraft({ opened: '<p></p>', value: '<p></p>', drawn: '', stored: '' })).toBe(false)
  })

  test('its field written since it was drawn: that write stands', () => {
    expect(proseDraft({ ...base, stored: '<p>Marmalade</p>' })).toBe(false)
  })

  test('what is stored already is not written again', () => {
    expect(proseDraft({ ...base, drawn: '<p>Jam and toast</p>', stored: '<p>Jam and toast</p>' })).toBe(false)
  })
})

// A pop-out or an Attach moves the window with no render, so the drafts are written as core configures it (Foundry review #10).
describe('movesWindow', () => {
  test('a pop-out, a move into a parent\'s window, or an Attach of a drawn sheet: a move', () => {
    expect(movesWindow({ isFirstRender: false, window: { detached: true, detach: true } })).toBe(true)
    expect(movesWindow({ isFirstRender: false, window: { windowId: 'w1', detach: 'w1' } })).toBe(true)
    expect(movesWindow({ isFirstRender: false, window: { detached: false, detach: false, attach: 'w1' } })).toBe(true)
  })

  test('a first render, an ordinary redraw, or a pop-out of a sheet already out: no move', () => {
    expect(movesWindow({ isFirstRender: true, window: { detached: true, detach: true } })).toBe(false)
    expect(movesWindow({ isFirstRender: false })).toBe(false)
    expect(movesWindow({ isFirstRender: false, window: { detached: true, detach: false, attach: false } })).toBe(false)
  })
})

/** A stand-in for core's toggled editor: its name, its text now, and its own open and close events. */
class Editor extends EventTarget {
  constructor (name, text) {
    super()
    this.name = name
    this.text = text
  }

  get value () { return this.text }
}

const sheetOf = (notes, editors) => ({
  rendered: true,
  isEditable: true,
  element: { querySelectorAll: () => editors },
  document: { _source: { system: { notes } }, update: vi.fn(async () => ({})) }
})

describe('watchProse and saveProseDrafts', () => {
  beforeAll(() => {
    globalThis.foundry = { utils: { getProperty: (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj) } }
  })
  afterAll(() => { delete globalThis.foundry })

  test('the text typed in an open editor is written to its field alone, kept out of an Undo record', async () => {
    const editor = new Editor('system.notes', '<p>Spoons</p>')
    const sheet = sheetOf('<p>Spoons</p>', [editor])
    watchProse(sheet)
    editor.dispatchEvent(new Event('open'))
    editor.text = '<p>Spoons and forks</p>'
    await saveProseDrafts(sheet)
    expect(sheet.document.update).toHaveBeenCalledWith({ 'system.notes': '<p>Spoons and forks</p>' }, { pcUndo: true })
  })

  test('nothing is written for an editor never opened, opened and not typed in, or closed again', () => {
    const never = new Editor('system.notes', '<p>Ladle</p>')
    const sheet = sheetOf('<p>Ladle</p>', [never])
    watchProse(sheet)
    never.text = '<p>Ladle, changed by a save</p>'
    expect(saveProseDrafts(sheet)).toBeNull()

    const idle = new Editor('system.notes', '<p>Ladle</p>')
    const idleSheet = sheetOf('', [idle])
    watchProse(idleSheet)
    idle.dispatchEvent(new Event('open'))
    expect(saveProseDrafts(idleSheet)).toBeNull()

    const closed = new Editor('system.notes', '<p>Ladle</p>')
    const closedSheet = sheetOf('<p>Ladle</p>', [closed])
    watchProse(closedSheet)
    closed.dispatchEvent(new Event('open'))
    closed.text = '<p>Ladle and whisk</p>'
    closed.dispatchEvent(new Event('close'))
    expect(saveProseDrafts(closedSheet)).toBeNull()
    for (const s of [sheet, idleSheet, closedSheet]) expect(s.document.update).not.toHaveBeenCalled()
  })

  test('a field written since the editor was drawn keeps that write', () => {
    const editor = new Editor('system.notes', '<p>Kettle</p>')
    const sheet = sheetOf('<p>Kettle</p>', [editor])
    watchProse(sheet)
    editor.dispatchEvent(new Event('open'))
    editor.text = '<p>Kettle on</p>'
    sheet.document._source.system.notes = '<p>Teapot</p>'
    expect(saveProseDrafts(sheet)).toBeNull()
    expect(sheet.document.update).not.toHaveBeenCalled()
  })

  test('a sheet not rendered, or one its user may not edit, writes nothing', () => {
    const editor = new Editor('system.notes', '<p>Toast</p>')
    const sheet = sheetOf('<p>Toast</p>', [editor])
    watchProse(sheet)
    editor.dispatchEvent(new Event('open'))
    editor.text = '<p>Toast and butter</p>'
    expect(saveProseDrafts({ ...sheet, rendered: false })).toBeNull()
    expect(saveProseDrafts({ ...sheet, isEditable: false })).toBeNull()
    expect(sheet.document.update).not.toHaveBeenCalled()
  })

  test('an editor watched again on a later render keeps the field as it was first drawn', () => {
    const editor = new Editor('system.notes', '<p>Pan</p>')
    const sheet = sheetOf('<p>Pan</p>', [editor])
    watchProse(sheet)
    sheet.document._source.system.notes = '<p>Pot</p>'
    watchProse(sheet)
    editor.dispatchEvent(new Event('open'))
    editor.text = '<p>Pan, scrubbed</p>'
    expect(saveProseDrafts(sheet)).toBeNull()
  })
})
