/* global foundry */
/**
 * Typing in an open editor kept across a redraw the sheet's form did not cause (Foundry review #8;
 * docs/design.md, Typing kept across a redraw), on all four sheets. Core draws a part afresh on
 * every render, its `<prose-mirror toggled>` editors closed on the stored text. The editor it takes
 * out saves itself as it goes, but its change event fires on a node already out of the form, and
 * core submits a form only while the sheet is rendered, so what had been typed was lost to any
 * write the form did not make: the GM's change of her Heart Points from another client, an item's
 * update, a sheet control's own write (a step, a roll, Rest, a curse's tick).
 *
 * So before the parts are replaced (each sheet's _preRender, while the sheet is still rendered),
 * each editor the user has typed in since it opened is written to its own field alone: never the
 * whole form, whose other fields are older than the change being drawn and would write it back.
 * Not when its field was written since the editor was drawn (a creation roll of that very field,
 * another user's edit): that write stands. The write is kept out of an open Undo recording
 * (`pcUndo`, chat/undo.mjs: nothing is recorded), since it is the user's typing, not the action that
 * redrew the sheet; the change log never tells prose (changelog/audit.mjs). This render draws the
 * old text, closed; the write's own render draws what was typed.
 *
 * A pop-out or an Attach is no redraw (Foundry review #10): core moves the drawn window into the
 * other browser window with no _preRender, taking it out of the page while the sheet is not
 * rendered, so each open editor's save on the way out fires a change the form ignores, and its close
 * drops the draft. So the same write runs as core configures that move (movesWindow), while the sheet
 * is still rendered: core's own buttons, a parent's move carrying the sheet, and the pop-out
 * preference all pass there.
 */

/**
 * Whether an open editor holds a draft to keep: `opened` its text as it opened (undefined while
 * it is not open), `value` its text now, `drawn` its field's stored text when the editor was drawn,
 * `stored` the field's stored text now. Typed since it opened, its field not written since it was
 * drawn, and not what is stored already (a submit of the form carries an open editor's text).
 */
export const proseDraft = ({ opened, value, drawn, stored }) =>
  typeof opened === 'string' && value !== opened && stored === drawn && value !== stored

/**
 * Whether a render request moves a drawn window between browser windows (a pop-out, an Attach, a
 * parent's move): `options` as core's _configureRenderOptions leaves them, which then moves the
 * element without a render.
 */
export const movesWindow = options => !options.isFirstRender && Boolean(options.window?.detach || options.window?.attach)

/** Each editor's field as stored when it was drawn, and its text as it opened; dropped with the editor. */
const drawnAt = new WeakMap()
const openedAt = new WeakMap()

const storedAt = (doc, name) => String(foundry.utils.getProperty(doc._source, name) ?? '')

/**
 * After each render, every editor new to the sheet: its field as drawn, and its text each time it
 * opens. Core fires `open` on the editor alone (it does not bubble) once its ProseMirror is made,
 * and `close` as a toggled editor saves and closes.
 */
export const watchProse = sheet => {
  for (const editor of sheet.element?.querySelectorAll('prose-mirror[name]') ?? []) {
    if (drawnAt.has(editor)) continue
    drawnAt.set(editor, storedAt(sheet.document, editor.name))
    editor.addEventListener('open', () => openedAt.set(editor, editor.value))
    editor.addEventListener('close', () => openedAt.delete(editor))
  }
}

/**
 * Before a redraw replaces the parts: each open editor's draft (proseDraft) written to its own
 * field, in one update, not awaited (the render draws the context it has already prepared, and the
 * update's own render follows). The update's promise, or null when there is nothing to keep.
 */
export const saveProseDrafts = sheet => {
  if (!sheet.rendered || !sheet.isEditable) return null
  const patch = {}
  for (const editor of sheet.element?.querySelectorAll('prose-mirror[name]') ?? []) {
    const opened = openedAt.get(editor)
    if (opened === undefined) continue
    const value = editor.value
    if (proseDraft({ opened, value, drawn: drawnAt.get(editor), stored: storedAt(sheet.document, editor.name) })) patch[editor.name] = value
  }
  if (!Object.keys(patch).length) return null
  return sheet.document.update(patch, { pcUndo: true })
    .catch(err => console.error('Pumpkin Coach | the text typed in an editor could not be kept', err))
}
