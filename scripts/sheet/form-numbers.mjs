/* global foundry */
/**
 * A number box left empty sends null, and a number field that may not be null then takes its
 * initial value: an emptied Heart Points box would set 5, a Virtue 8, a quantity 1 (review #3).
 * The sheets leave such a null out of the update instead, so the box goes back to what it held.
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

/** The processed form data of a sheet, without the emptied number boxes. */
export const keepClearedNumbers = (doc, data) => {
  const flat = foundry.utils.flattenObject(data ?? {})
  const cleared = clearedPaths(flat, strictNumberOf(doc))
  if (!cleared.length) return data
  for (const path of cleared) delete flat[path]
  return foundry.utils.expandObject(flat)
}
