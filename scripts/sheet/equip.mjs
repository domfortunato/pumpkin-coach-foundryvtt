/* global game, ui */
/**
 * Equipping a thing, with the armor rules (the maintainer's ruling, 2026-12-04; system-fields.mjs
 * equipSwaps): light and heavy armor are never worn together, so putting on body armor takes off
 * the other, and a second shield takes off the first. One write does both, and a notice names what
 * came off. Used by the Purse row's hand and the item sheet's Equipped tick.
 */
import { equipSwaps } from '../system-fields.mjs'

/** Tell the user what came off, by name. */
const tellTakenOff = (actor, item, ids) => {
  const names = ids.map(id => actor.items.get(id)?.name).filter(Boolean)
  if (!names.length) return
  ui.notifications.info('PUMPKINCOACH.Sheet.Purse.TookOff', {
    format: { name: actor.name, item: item.name, things: game.i18n.getListFormatter({ type: 'conjunction' }).format(names) }
  })
}

/** Put a thing on or take it off (the row's hand); putting on takes off what it replaces. */
export const toggleEquip = async item => {
  if (!item) return null
  const on = !item.system.equipped
  const actor = item.parent
  if (!actor) return item.update({ 'system.equipped': on })
  const ids = on ? equipSwaps(actor.items.contents, item) : []
  const result = await actor.updateEmbeddedDocuments('Item', [
    { _id: item.id, 'system.equipped': on },
    ...ids.map(_id => ({ _id, 'system.equipped': false }))
  ])
  if (ids.length) tellTakenOff(actor, item, ids)
  return result
}

/** After a thing was put on another way (its sheet's tick): take off what it replaces. */
export const takeOffReplaced = async item => {
  const actor = item?.parent
  if (!actor || !item.system.equipped) return null
  const ids = equipSwaps(actor.items.contents, item)
  if (!ids.length) return null
  await actor.updateEmbeddedDocuments('Item', ids.map(_id => ({ _id, 'system.equipped': false })))
  tellTakenOff(actor, item, ids)
  return ids
}
