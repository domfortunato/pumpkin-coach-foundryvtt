/* global CONFIG, CONST, foundry, game, ui */
/**
 * The sheet's creation mode: a Princess whose `flags.pumpkin-coach.chargen.mode` is on shows a
 * Creation page with every step of the rulebook's character creation (chargen/fields.mjs), to roll
 * again, pick a row of its table by hand (pick-dialog.mjs) or take away. The record under the same
 * flag is the source of truth while the mode is on: a step is rolled into it, its patch is written
 * on the actor, and the items of the step's source are replaced (docs/design.md, Design decisions).
 * Outside the mode nothing here touches the actor.
 */
import { orderItems } from '../chargen/order.mjs'
import { FLAG_SCOPE } from '../constants.mjs'
import { chargenEnabled, noteText, playersMayCreate, postCard, strings, worldServices } from '../chargen/create.mjs'
import { FIELDS, ORDER, blankRecord, context, isDefaultName, itemData, itemsOf, merge } from '../chargen/fields.mjs'
import { giftRows } from './gift-view.mjs'
import { pickRow } from './pick-dialog.mjs'
import { RANDOM, parseChoice, pickEntries } from './pick-list.mjs'
import { serial } from '../serial.mjs'
import { portraitIfDefault } from '../portraits/set-portrait.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** Who may use the mode on a Princess: the GM; a player who owns her, when the GM lets players create. */
export const canUseMode = actor => chargenEnabled() && Boolean(actor?.isOwner) && (game.user.isGM || playersMayCreate())

/** Whether the Princess is in creation mode. */
export const inMode = actor => Boolean(actor?.getFlag(FLAG_SCOPE, 'chargen')?.mode)

/** Turn the mode on or off. The record stays with her either way. */
export const setMode = (actor, on) => actor.setFlag(FLAG_SCOPE, 'chargen.mode', Boolean(on))

/** The names core and the system give a Princess who has none, in this reader's language. */
export const defaultNames = () => {
  const type = game.i18n.localize(CONFIG.Actor.typeLabels?.character ?? 'TYPES.Actor.character')
  return [type, game.i18n.format('DOCUMENT.New', { type }), game.i18n.localize('PUMPKINCOACH.Chargen.Unnamed'), game.i18n.localize('PUMPKINCOACH.Chargen.Honorific')]
}

/**
 * The record the Princess carries, whole: the stored one filled out to the blank record's shape,
 * or, for a Princess made before the mode or by hand, a blank one that keeps her name as it is. A
 * default name (core's "Princess" from Create Actor) is no name: she is a Princess with a name to roll.
 */
export const recordOf = actor => {
  const stored = actor.getFlag(FLAG_SCOPE, 'chargen')?.record
  if (!stored) {
    const name = actor.name?.trim() ?? ''
    return isDefaultName(name, defaultNames())
      ? blankRecord({ honorific: game.i18n.localize('PUMPKINCOACH.Chargen.Honorific') })
      : blankRecord({ first: name || null })
  }
  const record = merge(blankRecord(), foundry.utils.deepClone(stored))
  if (!Array.isArray(record.items)) record.items = []
  if (!Array.isArray(record.notes)) record.notes = []
  return record
}

/** The mode's own writes post their own card, so the change log stays out of them (changelog/). A fresh
 *  object each time: Foundry writes into the options it is given (an embedded create sets `parent`). */
const SILENT = () => ({ pcSilent: true })

const writeRecord = (actor, record, patch = {}) =>
  actor.update(merge(patch, { flags: { [FLAG_SCOPE]: { chargen: { record } } } }), SILENT())

/**
 * Her things in Air Bladder's order again (order.mjs), as Air Bladder re-orders after a re-roll:
 * weapons, then armor and shields, then the rest in their present order. Her features keep theirs.
 */
export const reorderInventory = async actor => {
  const gear = actor.items.filter(i => i.type === 'item').sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
  const updates = orderItems(gear, CONST.SORT_INTEGER_DENSITY)
    .filter(({ item, sort }) => item.sort !== sort)
    .map(({ item, sort }) => ({ _id: item.id, sort }))
  if (updates.length) await actor.updateEmbeddedDocuments('Item', updates, SILENT())
}

/**
 * The actor's items of these sources replaced by these, in one create and one delete: the new ones
 * first, so a failure loses nothing; then her things banded again.
 */
const replaceActorItems = async (actor, sources, items) => {
  const old = actor.items.filter(i => sources.includes(i.getFlag(FLAG_SCOPE, 'source'))).map(i => i.id)
  if (items.length) await actor.createEmbeddedDocuments('Item', items, SILENT())
  if (old.length) await actor.deleteEmbeddedDocuments('Item', old, SILENT())
  await reorderInventory(actor)
}

const stepLabel = key => L(`PUMPKINCOACH.Chargen.Step.${key}`)

/** What a roll gave: the card, whispered, and a warning for the steps a missing table skipped. */
const report = async (actor, steps, notes) => {
  if (notes.length) ui.notifications.warn('PUMPKINCOACH.Chargen.Skipped', { format: { list: notes.map(noteText).join(' ') } })
  // The step is written by now: a card the server refuses must not read as the step failing.
  if (steps.length) await postCard(actor, { notes }, steps, { mode: true }).catch(err => console.warn('Pumpkin Coach | the creation card could not be posted', err))
}

/** Write what some fields now hold: their items first, then the record and their patches in one update, so the record never claims items she lacks. */
const commit = async (actor, record, keys) => {
  const sources = [...new Set(keys.map(k => FIELDS[k].itemSource).filter(Boolean))]
  if (sources.length) await replaceActorItems(actor, sources, itemData(sources.flatMap(s => itemsOf(record, s)), strings()))
  await writeRecord(actor, record, keys.reduce((p, k) => merge(p, FIELDS[k].patch(record, strings())), {}))
}

/**
 * Roll one field of a Princess in creation mode again, or take the row at `value` (and the offer
 * at `offer` of an "X or Y" row), or with `clear` take its value away. The record, the actor's
 * field and the items of the field's source follow.
 *
 * One step at a time per Princess (serial.mjs), here, in rollRest and in changeGift: a step reads her
 * record, rolls, then writes items and record in turn, so two at once (a double click, Roll the rest
 * beside a re-roll) would both read the same record and both add items.
 * @returns {Promise<object[]|null>} the steps taken, or null when not allowed
 */
export const applyField = (actor, key, options = {}) => serial(actor?.uuid, () => applyFieldNow(actor, key, options))

const applyFieldNow = async (actor, key, options) => {
  const field = FIELDS[key]
  if (!field || !canUseMode(actor)) return null
  const record = recordOf(actor)
  const notes = []
  const ctx = context(worldServices(), record, { notes })
  if (options.clear) field.clear(record)
  else await field.roll(ctx, options)
  await commit(actor, record, [key])
  await report(actor, ctx.steps, notes)
  return ctx.steps
}

/** Roll every step the record has nothing for yet, in the book's order. */
export const rollRest = actor => serial(actor?.uuid, async () => {
  if (!canUseMode(actor)) return null
  const record = recordOf(actor)
  const keys = ORDER.filter(k => !FIELDS[k].has(record))
  if (!keys.length) {
    ui.notifications.info('PUMPKINCOACH.Chargen.NothingLeft', { localize: true })
    return []
  }
  const notes = []
  const ctx = context(worldServices(), record, { notes })
  for (const key of keys) await FIELDS[key].roll(ctx, {})
  await commit(actor, record, keys)
  // Rolled at random, she gets a portrait too while hers is still the default (the maintainer's ask, 2026-12-04).
  await portraitIfDefault(actor).catch(err => console.warn('Pumpkin Coach | no portrait could be set', err))
  await report(actor, ctx.steps, notes)
  return ctx.steps
})

/** Pick a row of a field's table by hand, or leave it to the dice. */
export const pickField = async (actor, key, { from } = {}) => {
  const field = FIELDS[key]
  if (!field?.pick || !canUseMode(actor)) return null
  const table = field.tables[0]
  const rows = worldServices().rows(table)
  if (!rows) {
    ui.notifications.warn('PUMPKINCOACH.Chargen.Pick.NoTable', { format: { table } })
    return null
  }
  const choice = await pickRow({ title: F('PUMPKINCOACH.Chargen.Pick.Title', { step: stepLabel(key) }), entries: pickEntries(rows), from })
  if (!choice) return null
  return applyField(actor, key, choice === RANDOM ? {} : parseChoice(choice) ?? {})
}

/**
 * The Gift chosen in the head of the sheet while the mode is on: the Gifts row for that key is
 * taken, with its items and talents. A key the GM's Gifts table has no row for (none chosen, or a
 * name the table does not match) keeps the key as chosen and only takes the old Gift's items away.
 */
export const changeGift = (actor, key) => serial(actor?.uuid, async () => {
  if (!canUseMode(actor)) return null
  const row = key ? giftRows().find(r => r.key === key) : null
  if (row) return applyFieldNow(actor, 'gift', { value: row.n })
  const record = recordOf(actor)
  FIELDS.gift.clear(record)
  await replaceActorItems(actor, ['gift'], [])
  await writeRecord(actor, record, { flags: { [FLAG_SCOPE]: { chargen: { gift: null } } } })
  return []
})

/** The Creation page: every step in the book's order, with what it gave her and what can be done to it. */
export const chargenView = actor => {
  const record = recordOf(actor)
  const rows = ORDER.map(key => {
    const field = FIELDS[key]
    const has = field.has(record)
    const rollLabel = field.dice
      ? F('PUMPKINCOACH.Chargen.RollDice', { formula: field.dice })
      : field.list ? L('PUMPKINCOACH.Chargen.DealKit') : L('PUMPKINCOACH.Chargen.RollStep')
    return {
      key,
      label: stepLabel(key),
      value: has ? field.text(record, strings()) : '',
      has,
      pick: Boolean(field.pick),
      rollLabel,
      rollIcon: field.dice ? 'fa-dice' : field.list ? 'fa-box-open' : 'fa-dice-d20'
    }
  })
  const left = rows.filter(r => !r.has).length
  return { rows, left, done: left === 0 }
}
