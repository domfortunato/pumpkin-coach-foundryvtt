/* global foundry */
/**
 * A number box left empty sends null, and a number field that may not be null then takes its
 * initial value: an emptied Heart Points box would set 5, a Virtue 8, a quantity 1 (review #3).
 * The sheets leave such a null out of the update instead. Core skips an update that changes
 * nothing, so no render follows and the box would stay empty: a submit that dropped a change the
 * user made draws the sheet again when its update did not (review #6), so the box goes back to
 * what it held. The Princess sheet's refused Heart Dice ticks go back the same way.
 */

/** The paths of `flat` whose value is null and whose field may not be null. */
export const clearedPaths = (flat, strictAt) => Object.entries(flat ?? {})
  .filter(([path, value]) => value === null && strictAt(path))
  .map(([path]) => path)

/** Whether the field at a form path of `doc` is a number field that may not be null. */
const strictNumberOf = doc => path => {
  const field = path.startsWith('system.')
    ? doc.system?.schema?.getField?.(path.slice('system.'.length))
    : doc.schema?.getField?.(path)
  return field instanceof foundry.data.fields.NumberField && !field.nullable
}

/** The processed form data of a sheet, without the emptied number boxes: `data` itself when none was emptied. */
export const keepClearedNumbers = (doc, data) => {
  const flat = foundry.utils.flattenObject(data ?? {})
  const cleared = clearedPaths(flat, strictNumberOf(doc))
  if (!cleared.length) return data
  for (const path of cleared) delete flat[path]
  return foundry.utils.expandObject(flat)
}

/**
 * The sheets whose submit under way left an emptied number box out. Every submit's _processFormData
 * sets or clears its sheet's mark, so a mark left by a submit that then failed validation never
 * carries over to the next one.
 */
const dropped = new WeakSet()

/** A sheet's processed form data without the emptied number boxes, the sheet marked when one was left out. */
export const formNumbers = (sheet, data) => {
  const kept = keepClearedNumbers(sheet.document, data)
  if (kept === data) dropped.delete(sheet)
  else dropped.add(sheet)
  return kept
}

/** Whether a submit's result drew the sheet again: core renders a document's sheets on its update or creation. */
export const redrawn = result => Boolean(result?.updated || result?.created)

/**
 * A sheet's update (`update` calls its super._processSubmitData), then a render when the submit
 * dropped a change (an emptied number box, or `refused`, a change the sheet's own rules dropped)
 * and its update drew nothing. When another field of the same submit did change, the update's own
 * render puts the control back, so there is no second render. The mark is taken (read and cleared)
 * before the update awaits, so a submit that starts meanwhile neither takes it nor loses its own.
 */
export const submitRestoring = async (sheet, update, refused = false) => {
  const cleared = dropped.delete(sheet)
  const result = await update()
  if ((cleared || refused) && !redrawn(result)) await sheet.render()
  return result
}
