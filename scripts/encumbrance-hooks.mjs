/* global Hooks, foundry, game, ui */
/**
 * Encumbrance kept up on the client that changed her load (encumbrance.mjs holds the rules): a thing
 * of hers created, deleted or changed in weight, quantity or type, or her RESOLVE changed, and her
 * Weary follows her load; a Princess created with her things follows at once. Only the very client that made the change acts, and only on a Princess
 * while the setting is on. An Ailment changed by itself is never answered, so a hand unticking Weary
 * is not fought: the next change that makes her heavier applies the rule again. Giving is a deletion on one
 * Princess and a creation on the other, so both follow. Nothing is done when the setting is first
 * turned on: each Princess follows at the next change of her load.
 */
import { FLAG_SCOPE, SETTINGS, SYSTEM_ID } from './constants.mjs'
import { WEARY_FLAG, heavier, loadOf, loadState, newlyOverloaded, wearyChange } from './encumbrance.mjs'
import { serial } from './serial.mjs'
import { fromThisTab } from './tab-mark.mjs'

/** Whether the GM's encumbrance setting is on (on unless turned off). */
export const encumbranceOn = () => game.settings.get(SYSTEM_ID, SETTINGS.encumbrance) !== false

/** Her load now, worked out afresh from her things (the prepared one may lag a hook). */
export const loadNow = actor => loadState(loadOf(actor.items), actor.system?.virtues?.resolve?.value)

const princessOf = doc => {
  const actor = doc?.documentName === 'Actor' ? doc : doc?.parent
  return actor?.documentName === 'Actor' && actor.type === 'character' && !actor.pack ? actor : null
}

/** The update a Weary change writes, or null. */
const wearyUpdate = change => {
  if (!change) return null
  const update = {}
  if (change.weary !== undefined) update['system.ailments.weary'] = change.weary
  update[`flags.${FLAG_SCOPE}.${WEARY_FLAG}`] = change.fromLoad ? true : new foundry.data.operators.ForcedDeletion()
  return update
}

/**
 * Her Weary follows her load (`before`, her load before the change, says whether it made her heavier);
 * a client warns when the change left her overloaded. Queued per
 * Princess and read inside the job, so the changes of one batch settle one at a time.
 */
export const syncLoad = (actor, before = null) => serial(`load:${actor.uuid}`, async () => {
  if (!game.actors.get(actor.id) || !actor.isOwner) return
  const load = loadNow(actor)
  const update = wearyUpdate(wearyChange({
    over: load.over,
    weary: Boolean(actor.system.ailments?.weary),
    fromLoad: Boolean(actor.getFlag(FLAG_SCOPE, WEARY_FLAG)),
    heavier: heavier(before, load)
  }))
  if (update) await actor.update(update)
  return load
})

/** The load before a change, kept in the operation's options (shared by a batch: the first is kept). */
const keepBefore = (doc, options) => {
  const actor = princessOf(doc)
  if (!actor || !encumbranceOn()) return
  options.pcLoadBefore ??= {}
  options.pcLoadBefore[actor.id] ??= loadNow(actor)
}

const afterChange = (doc, options, userId) => {
  const actor = princessOf(doc)
  // Only the very tab that made the change (tab-mark.mjs): another tab of the same user gets the same options.
  if (!actor || !fromThisTab(options, userId) || !encumbranceOn()) return
  const before = options?.pcLoadBefore?.[actor.id] ?? null
  syncLoad(actor, before).then(load => {
    if (!load || !newlyOverloaded(before, load)) return
    // One warning for a batch: its documents share the options.
    options.pcLoadWarned ??= {}
    if (options.pcLoadWarned[actor.id]) return
    options.pcLoadWarned[actor.id] = true
    ui.notifications.warn('PUMPKINCOACH.Load.Overloaded', { format: { name: actor.name, load: load.load, max: load.max } })
  }).catch(err => console.error('Pumpkin Coach | keeping her load failed', err))
}

const LOAD_PATHS = ['system.weight', 'system.quantity', 'type']
const changesLoad = changed => LOAD_PATHS.some(path => foundry.utils.hasProperty(changed, path))
const changesResolve = changed => foundry.utils.hasProperty(changed, 'system.virtues.resolve')

/** The hooks, registered at init. */
export const registerEncumbrance = () => {
  Hooks.on('preCreateItem', (item, _data, options) => keepBefore(item, options))
  Hooks.on('preDeleteItem', (item, options) => keepBefore(item, options))
  Hooks.on('preUpdateItem', (item, changed, options) => { if (changesLoad(changed)) keepBefore(item, options) })
  Hooks.on('preUpdateActor', (actor, changed, options) => { if (changesResolve(changed)) keepBefore(actor, options) })
  Hooks.on('createActor', (actor, options, userId) => afterChange(actor, options, userId))
  Hooks.on('createItem', (item, options, userId) => afterChange(item, options, userId))
  Hooks.on('deleteItem', (item, options, userId) => afterChange(item, options, userId))
  Hooks.on('updateItem', (item, changed, options, userId) => { if (changesLoad(changed)) afterChange(item, options, userId) })
  Hooks.on('updateActor', (actor, changed, options, userId) => { if (changesResolve(changed)) afterChange(actor, options, userId) })
}
