/* global CONFIG, Hooks, document, foundry, fromUuid, fromUuidSync, game, ui */
/**
 * A GM's Undo on a Princess's own cards (the maintainer's ask, 2026-12-04; docs/design.md, Undo on a
 * card): what the card's action changed is put back and its cards are deleted, as though it never
 * happened. Core has no such thing: a deleted card leaves its effects, and Ctrl+Z is the canvas's.
 *
 * An action runs inside `withUndo`: while it is open, this client's writes to actors, items and chat
 * messages are recorded (their changed paths' values before and after, the things made, what was
 * deleted), and so are the messages it posts. When it ends, the record goes on the first message it
 * posted (`flags.pumpkin-coach.undo`). The record is plain data (undo-rules.mjs builds and judges it).
 * One action at a time is recorded on a client; an action inside another joins it.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { helpedOutcome } from '../sheet/heart-help.mjs'
import { rollCard } from '../sheet/roll-cards.mjs'
import { absentTop, conflictsOf, inverseOf, UNDO_FLAG, withoutOwnCards } from './undo-rules.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** The recording open on this client, or null. */
let open = null

/** Paths a write carries that are the document's bookkeeping, not what the action changed. */
const BOOKKEEPING = /^(_id|_stats|sort|ownership)(\.|$)/

/**
 * The changed paths of an update and their values before (from the source) and after. Core's
 * operators are leaves here: a deletion writes nothing (after null), a replacement its inner value.
 * A path with no value before is recorded at its highest part that had none (a new flag's whole
 * object, not its leaves) and listed in `absent`, so undoing deletes it whole again.
 */
const pathsOf = (doc, changed) => {
  const { DataFieldOperator } = foundry.data.operators
  const flat = foundry.utils.flattenObject(changed ?? {})
  const nested = foundry.utils.expandObject(flat)
  const has = path => foundry.utils.getProperty(doc._source, path) !== undefined
  const before = {}
  const after = {}
  const absent = []
  for (const leaf of Object.keys(flat)) {
    if (BOOKKEEPING.test(leaf)) continue
    const path = absentTop(leaf, has) ?? leaf
    if (path in before) continue
    const old = foundry.utils.getProperty(doc._source, path)
    if (old === undefined) absent.push(path)
    before[path] = old === undefined ? null : foundry.utils.deepClone(old)
    const now = DataFieldOperator.get(foundry.utils.getProperty(nested, path))
    after[path] = now === undefined ? null : foundry.utils.deepClone(now)
  }
  return { before, after, absent }
}

const recordUpdate = (doc, changed, options) => {
  if (!open || options?.pcUndo) return
  const { before, after, absent } = pathsOf(doc, changed)
  if (Object.keys(before).length) open.ops.push({ type: 'update', uuid: doc.uuid, before, after, absent })
}

/**
 * The hooks that record, set once at init. Pre-update and pre-delete hooks run only on the client that
 * writes; a creation is seen in its after-hook, here only for this user's own.
 */
export const registerUndoHooks = () => {
  for (const name of ['Actor', 'Item', 'ChatMessage']) {
    Hooks.on(`preUpdate${name}`, (doc, changed, options) => recordUpdate(doc, changed, options))
  }
  Hooks.on('createItem', (item, options, userId) => {
    if (open && userId === game.user.id && !options?.pcUndo) open.ops.push({ type: 'create', uuid: item.uuid })
  })
  Hooks.on('preDeleteItem', (item, options) => {
    if (open && !options?.pcUndo && item.parent) open.ops.push({ type: 'delete', parent: item.parent.uuid, data: item.toObject() })
  })
  Hooks.on('createChatMessage', (message, options, userId) => {
    if (open && userId === game.user.id && !options?.pcUndo) open.messages.push(message.id)
  })
}

/**
 * Run an action with a recording open; when it ends, its record goes on the first message it posted.
 * Inside another recording it joins it. A record with no message posted is dropped.
 * `fn` is given the recording, so it may add an op of its own (a Heart Die's help, `{ type: 'help' }`).
 */
export const withUndo = async fn => {
  if (open) return fn(open)
  const rec = { ops: [], messages: [] }
  open = rec
  let result
  try {
    result = await fn(rec)
  } finally {
    open = null
  }
  const first = game.messages.get(rec.messages[0] ?? '')
  if (first) {
    // The writes to its own cards are their making, not the action's: they are left out. A card that
    // changed nothing (a roll with dice not kept track of) still keeps one: its Undo takes the card away.
    const record = { ops: withoutOwnCards(rec.ops, rec.messages), messages: rec.messages, by: game.user.id }
    await first.update({ [`flags.${FLAG_SCOPE}.${UNDO_FLAG}`]: record }, { pcUndo: true })
      .catch(err => console.error('Pumpkin Coach | the undo record was not kept', err))
  }
  return result
}

/**
 * `withUndo` for a card that may be anyone's: kept only when it is a Princess's (the ruled scope:
 * a Princess's own cards; a monster's roll is the GM's own, and deleting it is enough).
 */
export const withUndoFor = (actor, fn) => actor?.type === 'character' ? withUndo(fn) : fn(null)

/** The value now at each recorded path of an update op's document, for the conflict check. */
const nowOf = op => {
  const doc = fromUuidSync(op.uuid)
  if (!doc) return null
  return Object.fromEntries(Object.keys(op.after).map(path => [path, foundry.utils.getProperty(doc._source, path) ?? null]))
}

/** A help's line taken off the test card it was written onto (heart-help-card.mjs applyHelp). */
const unhelp = async helpId => {
  const test = game.messages.contents.find(m => (m.getFlag(FLAG_SCOPE, 'card')?.data?.helps ?? []).some(h => h.messageId === helpId))
  if (!test) return
  const card = test.getFlag(FLAG_SCOPE, 'card')
  const helps = (card.data.helps ?? []).filter(h => h.messageId !== helpId)
  const outcome = helpedOutcome({ ...card.data, helps })
  const { flavor, flag } = await rollCard('virtue-test', { ...card.data, helps })
  await test.update({ flavor, [`flags.${FLAG_SCOPE}.card`]: flag, [`flags.${FLAG_SCOPE}.roll.success`]: outcome.success, [`flags.${FLAG_SCOPE}.roll.lowered`]: outcome.lowered }, { pcUndo: true })
}

/**
 * Apply a record's inverse: updates set back, things made deleted, things deleted made again, cards
 * gone, the one clicked among them (a test card a Heart Die helped is posted again under a new id,
 * keeping the record it had).
 */
const applyUndo = async (record, skip, message) => {
  const steps = inverseOf(record, skip)
  for (const step of steps) {
    if (step.type === 'update') {
      const doc = await fromUuid(step.uuid)
      const patch = { ...step.patch }
      for (const path of step.drop) patch[path] = new foundry.data.operators.ForcedDeletion()
      if (doc) await doc.update(patch, { pcSilent: true, pcUndo: true })
    } else if (step.type === 'delete') {
      const doc = await fromUuid(step.uuid)
      if (doc) await doc.delete({ pcSilent: true, pcUndo: true })
    } else if (step.type === 'create') {
      const parent = await fromUuid(step.parent)
      if (parent) await CONFIG.Item.documentClass.create(step.data, { parent, keepId: true, pcSilent: true, pcUndo: true })
    } else if (step.type === 'help') await unhelp(step.helpId)
  }
  const gone = [...new Set([...(record.messages ?? []), message.id])].filter(id => game.messages.has(id))
  if (gone.length) await CONFIG.ChatMessage.documentClass.deleteDocuments(gone, { pcUndo: true })
}

/** The GM's click: say what goes back and what is left because it changed since, then undo on a yes. */
const undoMessage = async message => {
  const record = message.getFlag(FLAG_SCOPE, UNDO_FLAG)
  if (!game.user.isGM || !record) return
  const conflicts = conflictsOf(record, nowOf)
  const esc = s => foundry.utils.escapeHTML(String(s ?? ''))
  const left = conflicts.length ? `<p>${esc(F('PUMPKINCOACH.Undo.Changed', { n: conflicts.length }))}</p>` : ''
  const yes = await foundry.applications.api.DialogV2.confirm({
    window: { title: L('PUMPKINCOACH.Undo.Title'), icon: 'fa-solid fa-rotate-left' },
    content: `<p>${esc(L('PUMPKINCOACH.Undo.Ask'))}</p>${left}`,
    rejectClose: false
  })
  if (yes !== true) return
  await applyUndo(record, new Set(conflicts.map(c => c.key)), message)
  ui.notifications.info('PUMPKINCOACH.Undo.Done', { localize: true })
}

/** The GM's Undo on a card that keeps a record (the `renderChatMessageHTML` hook, last in its chain). */
export const bindUndo = (message, html) => {
  if (!game.user.isGM || !message.getFlag(FLAG_SCOPE, UNDO_FLAG)) return
  const box = html?.querySelector?.('.pc-chat')
  if (!box || box.querySelector('.pc-undo')) return
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'pc-undo'
  button.dataset.tooltipText = L('PUMPKINCOACH.Undo.Tip')
  button.setAttribute('aria-label', L('PUMPKINCOACH.Undo.Tip'))
  const icon = document.createElement('i')
  icon.className = 'fa-solid fa-rotate-left'
  icon.inert = true
  button.append(icon)
  button.addEventListener('click', event => {
    event.preventDefault()
    button.disabled = true
    undoMessage(message).catch(err => console.error('Pumpkin Coach | the undo failed', err)).finally(() => { button.disabled = false })
  })
  box.append(button)
}
