/* global CONFIG, CONST, game, ui */
/**
 * The sheet's creation mode: a Princess whose `flags.pumpkin-coach.chargen.mode` is on shows a
 * Creation page with every step of the rulebook's character creation (chargen/fields.mjs), to roll
 * again, pick a row of its table by hand (pick-dialog.mjs) or take away. The record under the same
 * flag is the source of truth while the mode is on: a step is rolled into it, its patch is written
 * on the actor, and the items of the step's source are replaced (docs/design.md, Design decisions).
 * Outside the mode nothing here touches the actor.
 *
 * While she is in the Party folder, her rolls steer clear of what its other Princesses have, and a
 * Gift or a fairy godmother one of them has is never taken by hand, for the GM too (the user's answers,
 * 2026-12-09; party-taken.mjs): the pickers show it greyed, with who has it (the user's ask, 2026-12-10).
 * Neither is ever repeated by a roll: with every one held, the step gives none and its note says why
 * (fields.mjs ctx.take's `hard`). A first name or a realm picked by hand is free. Her steps are rolled in
 * the one queue this user's new Princesses are made in (create.mjs MAKING).
 */
import { orderItems } from '../chargen/order.mjs'
import { FLAG_SCOPE } from '../constants.mjs'
import { MAKING, chargenEnabled, playersMayCreate, reportSteps, strings } from '../chargen/create.mjs'
import { worldServices } from '../rulebook/world-rows.mjs'
import { FIELDS, ORDER, actorPatch, context, itemData, itemsOf, merge, nameHolder, normName, recordFrom, takenGift, takenName } from '../chargen/fields.mjs'
import { inParty, partyTaken } from '../chargen/party-taken.mjs'
import { giftRows } from './gift-view.mjs'
import { pickRow } from './pick-dialog.mjs'
import { promptGift } from './gift-picker.mjs'
import { takenBadge } from './taken-badge.mjs'
import { RANDOM, parseChoice, pickEntries } from './pick-list.mjs'
import { serial } from '../serial.mjs'
import { inTurn } from '../turn.mjs'
import { chosenGodmother, creationServices, virtueDice } from '../chargen/gift-switch.mjs'
import { VIRTUES, giftKeyFor } from '../chargen/rules.mjs'
import { portraitIfDefault } from '../portraits/set-portrait.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** Who may use the mode on a Princess: the GM; a player who owns her, when the GM lets players create. */
export const canUseMode = actor => chargenEnabled() && Boolean(actor?.isOwner) && (game.user.isGM || playersMayCreate())

/** Whether the Princess is in creation mode. */
export const inMode = actor => Boolean(actor?.getFlag(FLAG_SCOPE, 'chargen')?.mode)

/**
 * What the party's other Princesses have, which her rolls and picks steer clear of; null while she is
 * not in the Party folder, where nothing is compared (party-taken.mjs).
 */
export const takenFor = actor => (inParty(actor) ? partyTaken({ except: actor.id }) : null)

/** The table row at a number, as a pick names it. */
const rowAt = (key, value) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  return (worldServices().rows(FIELDS[key].tables[0]) ?? []).find(r => r.range[0] <= n && n <= r.range[1]) ?? null
}

/** Whether a Gift or a godmother picked by its number (`value`) is one another Princess of the party has. */
const pickedTaken = (key, value, taken) => {
  if (!taken || value == null || (key !== 'gift' && key !== 'godmother')) return false
  const row = rowAt(key, value)
  if (!row) return false
  return key === 'gift' ? takenGift(taken.gift, { key: giftKeyFor(row.name), n: row.range[0] }) : takenName(taken.godmother, row.name)
}

/** The warnings for a pick another Princess of the party has. */
const TAKEN_WARNING = { gift: 'PUMPKINCOACH.Chargen.GiftTakenPick', godmother: 'PUMPKINCOACH.Chargen.GodmotherTaken' }

/** Turn the mode on or off. The record stays with her either way. */
export const setMode = (actor, on) => actor.setFlag(FLAG_SCOPE, 'chargen.mode', Boolean(on))

/** The names core and the system give a Princess who has none, in this reader's language. */
export const defaultNames = () => {
  const type = game.i18n.localize(CONFIG.Actor.typeLabels?.character ?? 'TYPES.Actor.character')
  return [type, game.i18n.format('DOCUMENT.New', { type }), game.i18n.localize('PUMPKINCOACH.Chargen.Unnamed'), game.i18n.localize('PUMPKINCOACH.Chargen.Honorific')]
}

/**
 * The flag that keeps the name a Princess was made under, when it was a default one on the client that
 * made her (documents.mjs PumpkinActor#_preCreate; fields.mjs isUnnamed; Foundry review #10). Outside
 * `chargen`, whose presence says she has a creation record (core-create.mjs).
 */
export const MADE_AS_FLAG = 'madeAs'

/**
 * The record the Princess carries, whole (fields.mjs recordFrom), over her flag, her name, this
 * reader's default names and the default name she was made under in any language (MADE_AS_FLAG).
 */
export const recordOf = actor => recordFrom(actor.getFlag(FLAG_SCOPE, 'chargen')?.record, {
  name: actor.name?.trim() ?? '',
  defaults: defaultNames(),
  madeAs: actor.getFlag(FLAG_SCOPE, MADE_AS_FLAG) ?? null,
  honorific: L('PUMPKINCOACH.Chargen.Honorific')
})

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

/** Write what some fields now hold: their items first, then the record and their patches in one update, so the record never claims items she lacks. */
const commit = async (actor, record, keys) => {
  const s = strings()
  const sources = [...new Set(keys.map(k => FIELDS[k].itemSource).filter(Boolean))]
  if (sources.length) await replaceActorItems(actor, sources, itemData(sources.flatMap(source => itemsOf(record, source)), s))
  await writeRecord(actor, record, actorPatch(record, s, keys))
}

/** The fields to write: these, and all three Virtues when the roll rolled them again (fields.mjs rerollLowVirtues). */
const withRerolled = (ctx, keys) => (ctx.rerolls ? [...new Set([...keys, ...VIRTUES])] : keys)

/**
 * Roll one field of a Princess in creation mode again, or take the row at `value` (and the offer
 * at `offer` of an "X or Y" row), or with `clear` take its value away. The record, the actor's
 * field and the items of the field's source follow.
 *
 * One step at a time per Princess (serial.mjs), here, in rollRest and in changeGift: a step reads her
 * record, rolls, then writes items and record in turn, so two at once (a double click, Roll the rest
 * beside a re-roll) would both read the same record and both add items. A Gift or a godmother at
 * `value` that another Princess of the party has is refused, read again just before the write.
 * @returns {Promise<object[]|null>} the steps taken, or null when not allowed
 */
export const applyField = (actor, key, options = {}) => serial(actor?.uuid, () => applyFieldNow(actor, key, options))

const applyFieldNow = (actor, key, options) => inTurn(MAKING, async () => {
  const field = FIELDS[key]
  if (!field || !canUseMode(actor)) return null
  const taken = takenFor(actor)
  if (!options.clear && pickedTaken(key, options.value, taken)) {
    ui.notifications.warn(TAKEN_WARNING[key], { localize: true })
    return null
  }
  const record = recordOf(actor)
  const notes = []
  const ctx = context(creationServices({ taken }), record, { notes })
  if (options.clear) field.clear(record)
  else await field.roll(ctx, options)
  await commit(actor, record, withRerolled(ctx, [key]))
  await reportSteps(actor, notes, ctx.steps, { mode: true })
  return ctx.steps
})

/** Roll every step the record has nothing for yet, in the book's order. */
export const rollRest = actor => serial(actor?.uuid, () => inTurn(MAKING, async () => {
  if (!canUseMode(actor)) return null
  const record = recordOf(actor)
  const keys = ORDER.filter(k => !FIELDS[k].has(record))
  if (!keys.length) {
    ui.notifications.info('PUMPKINCOACH.Chargen.NothingLeft', { localize: true })
    return []
  }
  const notes = []
  const taken = takenFor(actor)
  const ctx = context(creationServices({ taken }), record, { notes })
  for (const key of keys) await FIELDS[key].roll(ctx, {})
  await commit(actor, record, withRerolled(ctx, keys))
  // Rolled at random, she gets a portrait too while hers is still the default (the maintainer's ask,
  // 2026-12-04), none the party's others have in One-Shot Character Mode.
  await portraitIfDefault(actor, taken?.portrait).catch(err => console.warn('Pumpkin Coach | no portrait could be set', err))
  await reportSteps(actor, notes, ctx.steps, { mode: true })
  return ctx.steps
}))

/**
 * Pick a row of a field's table by hand, or leave it to the dice. A godmother another Princess of the
 * party has is listed greyed, with who has it, and cannot be chosen (takenFor; the user's ask, 2026-12-10).
 * With a Fairy Godmother the GM chose for every new Princess there is no list: the step takes hers
 * (gift-switch.mjs chosenGodmother; the Creation page offers no pick then).
 */
export const pickField = async (actor, key, { from } = {}) => {
  const field = FIELDS[key]
  if (!field?.pick || !canUseMode(actor)) return null
  if (key === 'gift') return pickGift(actor, { from })
  if (key === 'godmother' && chosenGodmother()) return applyField(actor, key)
  const table = field.tables[0]
  const rows = worldServices().rows(table)
  if (!rows) {
    ui.notifications.warn('PUMPKINCOACH.Chargen.Pick.NoTable', { format: { table } })
    return null
  }
  const taken = key === 'godmother' ? takenFor(actor)?.godmother : null
  const holderAt = n => nameHolder(taken, rows.find(r => r.range[0] === n)?.name)
  const entries = pickEntries(rows).map(e => {
    const holder = e.random || !taken?.size ? null : holderAt(e.n)
    return holder === null ? e : { ...e, disabled: true, badge: takenBadge(holder) }
  })
  const choice = await pickRow({ title: F('PUMPKINCOACH.Chargen.Pick.Title', { step: stepLabel(key) }), entries, from })
  if (!choice) return null
  return applyField(actor, key, choice === RANDOM ? {} : parseChoice(choice) ?? {})
}

/**
 * Her Gift chosen in the Gift picker (gift-picker.mjs; Air Bladder's background picker, ported, the
 * user's ask, 2026-12-08), from the Gifts page's name box and list icon and the Creation page's pick:
 * the Gift chosen is taken with its items and talents, Random rolls the step, and the Gift she has
 * already changes nothing (as Air Bladder's changeBackground). Null when dismissed or not allowed.
 * One picker at a time for her (promptGift brings an open one to the front). The picker is not modal,
 * so the Gift she has is read again in her queue once it is answered (Foundry review #9). The Gifts
 * other Princesses of the party have are listed greyed with who has each, not to be chosen (takenFor).
 */
export const pickGift = async (actor, { from } = {}) => {
  if (!canUseMode(actor)) return null
  const current = recordOf(actor).gift?.n ?? null
  const choice = await promptGift({ current, from, actor, taken: takenFor(actor)?.gift })
  if (!choice) return null
  if (choice.random) return applyField(actor, 'gift')
  return serial(actor?.uuid, () => choice.n === (recordOf(actor).gift?.n ?? null) ? [] : applyFieldNow(actor, 'gift', { value: choice.n }))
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

/**
 * The Creation page: every step in the book's order, with what it gave her and what can be done to it.
 * With a Fairy Godmother the GM chose for every new Princess (chosenGodmother; the user's pick of
 * mock-ups, 2026-12-14), her step offers no pick: once she has her, a lock stands for Roll and Pick, its
 * tooltip saying who chose; while she has none or another, Roll takes her.
 */
export const chargenView = actor => {
  const record = recordOf(actor)
  // A Virtue's button names the formula the world rolls Virtues with (the virtue-dice setting).
  const virtues = virtueDice()
  const chosen = chosenGodmother()
  const rows = ORDER.map(key => {
    const field = FIELDS[key]
    const has = field.has(record)
    const formula = field.virtue ? virtues : field.dice
    const fixed = key === 'godmother' && Boolean(chosen)
    const rollLabel = fixed
      ? L('PUMPKINCOACH.Chargen.GodmotherTake')
      : formula
        ? F('PUMPKINCOACH.Chargen.RollDice', { formula })
        : field.list ? L('PUMPKINCOACH.Chargen.DealKit') : L('PUMPKINCOACH.Chargen.RollStep')
    return {
      key,
      label: stepLabel(key),
      value: has ? field.text(record, strings()) : '',
      has,
      pick: Boolean(field.pick) && !fixed,
      locked: fixed && has && normName(record.godmother) === normName(chosen.name),
      rollLabel,
      rollIcon: field.dice ? 'fa-dice' : field.list ? 'fa-box-open' : 'fa-dice-d20'
    }
  })
  const left = rows.filter(r => !r.has).length
  return { rows, left, done: left === 0 }
}
