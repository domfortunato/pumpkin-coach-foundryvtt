/* global CONFIG, Hooks, document, foundry, game, ui */
/**
 * A GM's Undo on a Princess's own cards (the maintainer's ask, 2026-12-04; docs/design.md, Undo on a
 * card): what the card's action changed is put back and its cards are deleted, as though it never
 * happened. Core has no such thing: a deleted card leaves its effects, and Ctrl+Z is the canvas's.
 *
 * An action runs inside `withUndo`: while it is open, this client's writes to actors, items and chat
 * messages are recorded (their changed paths' values before and after, the things made, what was
 * deleted), and so are the messages it posts. When it ends, the record goes on the first message it
 * posted (`flags.pumpkin-coach.undo`). The record is plain data (undo-rules.mjs builds and judges it).
 * One action at a time is recorded on a client; an action inside another joins it, and one that is
 * never part of another (`withOwnUndo`: a card's button, a write served for another user) waits. The record is
 * the acting client's word, a player's as much as a GM's, so the GM's client judges it against the
 * card's author before running any of it (`judge`).
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { plural } from '../i18n.mjs'
import { ITEM_TYPES } from '../system-fields.mjs'
import { helpedAttack, helpedOutcome } from '../sheet/heart-help.mjs'
import { rollCard } from '../sheet/roll-cards.mjs'
import { dashboardTheme, themedDialogClasses } from '../sheet/theme.mjs'
import { absentTop, conflictsOf, inverseOf, judgeRecord, remakeData, touchedBy, UNDO_FLAG, withoutOwnCards } from './undo-rules.mjs'

const L = k => game.i18n.localize(k)

/** The recording open on this client, or null; `ended` settles once it closes (withOwnUndo waits on it). */
let open = null
let ended = Promise.resolve()
/** The recording open now (read through a call, as a wait loop's test must see it change). */
const recording = () => open

/** Paths a write carries that are the document's bookkeeping, not what the action changed. */
const BOOKKEEPING = /^(_id|_stats|sort|ownership)(\.|$)/

/**
 * The changed paths of an update, each with its value before (from the source) and after. Core's
 * operators are leaves here: a deletion writes nothing (after null), a replacement its inner value.
 * A path with no value before is recorded at its highest part that had none (a new flag's whole
 * object, not its leaves) and marked `absent`, so undoing deletes it whole again; one under a null is
 * recorded at the null, so undoing puts the null back rather than an emptied object.
 */
const pathsOf = (doc, changed) => {
  const { DataFieldOperator } = foundry.data.operators
  const flat = foundry.utils.flattenObject(changed ?? {})
  const nested = foundry.utils.expandObject(flat)
  const has = path => (foundry.utils.getProperty(doc._source, path) ?? null) !== null
  const changes = []
  const seen = new Set()
  for (const leaf of Object.keys(flat)) {
    if (BOOKKEEPING.test(leaf)) continue
    const path = absentTop(leaf, has) ?? leaf
    if (seen.has(path)) continue
    seen.add(path)
    const old = foundry.utils.getProperty(doc._source, path)
    const now = DataFieldOperator.get(foundry.utils.getProperty(nested, path))
    changes.push({
      path,
      before: old === undefined ? null : foundry.utils.deepClone(old),
      after: now === undefined ? null : foundry.utils.deepClone(now),
      absent: old === undefined
    })
  }
  return changes
}

const recordUpdate = (doc, changed, options) => {
  if (!open || options?.pcUndo) return
  const changes = pathsOf(doc, changed)
  if (changes.length) open.ops.push({ type: 'update', uuid: doc.uuid, changes })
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

/** A recording's record onto the first message it posted; with none posted, it is dropped. Never throws. */
const keepRecord = async rec => {
  try {
    const first = game.messages.get(rec.messages[0] ?? '')
    if (!first) return
    // The writes to its own cards are their making, not the action's: they are left out. A card that
    // changed nothing (a roll with dice not kept track of) still keeps one: its Undo takes the card away.
    const record = { ops: withoutOwnCards(rec.ops, rec.messages), messages: rec.messages, by: game.user.id }
    await first.update({ [`flags.${FLAG_SCOPE}.${UNDO_FLAG}`]: record }, { pcUndo: true })
  } catch (err) {
    console.error('Pumpkin Coach | the undo record was not kept', err)
  }
}

/**
 * Run an action with a recording open; when it ends, its record goes on the first message it posted.
 * Inside another recording it joins it. A record with no message posted is dropped.
 * `fn` is given the recording, so it may add an op of its own (a Heart Die's help, `{ type: 'help' }`).
 * An action that fails part way still keeps the record of what it did and posted before it failed,
 * then the error goes on to the caller (Foundry review #9: its cards were left with no Undo).
 */
export const withUndo = async fn => {
  if (open) return fn(open)
  const rec = { ops: [], messages: [] }
  let close
  ended = new Promise(resolve => { close = resolve })
  open = rec
  try {
    return await fn(rec)
  } finally {
    open = null
    close()
    await keepRecord(rec)
  }
}

/**
 * `withUndo` for an action that is never part of another: a card's button (an Apply, a Heal, a Mishap's
 * follow-up), or one this client runs for another user over a query (a GM's Apply sent to the card's one
 * writer). A recording open on this client meanwhile is another action's, so it is waited out, never
 * joined: joined, its Undo would have taken this one with it, or a GM's served Apply would have gone into
 * whatever this client was doing (Foundry review #10). Then it records alone. An action started here while
 * this one records still joins it: the risk the recorder accepts (docs/design.md, Undo on a card).
 */
export const withOwnUndo = async fn => {
  if (!open) return withUndo(fn)
  await ended
  return withOwnUndo(fn)
}

/**
 * Wait out `wait` (a die's landing: roll-cards.mjs diceGlimpse) with this client's recording set aside, so
 * what else this client writes or posts meanwhile, a chat line or a tick on a sheet, is not taken into it
 * and undone with it (Foundry review #11: a Mishap follow-up held its recording open for the Dice So Nice
 * throw). An action started meanwhile records alone, as with no recording open; the one set aside waits
 * for it to close before it records again. Outside a recording, `wait` alone.
 */
export const outsideRecording = async wait => {
  const rec = open
  if (!rec) return wait()
  const recEnded = ended
  open = null
  try {
    return await wait()
  } finally {
    // An action started meanwhile: waited out, as its own end sets the slot free again.
    while (recording()) await ended
    open = rec
    ended = recEnded
  }
}

/**
 * `withUndo` for a card that may be anyone's: kept only when it is a Princess's (the ruled scope:
 * a Princess's own cards; a monster's roll is the GM's own, and deleting it is enough).
 */
export const withUndoFor = (actor, fn) => actor?.type === 'character' ? withUndo(fn) : fn(null)

/** A Princess: a character Actor, not a compendium's (an unlinked token's own actor is one too). */
const isPrincess = actor => actor?.documentName === 'Actor' && actor.type === 'character' && !actor.pack && !actor.inCompendium

/**
 * What a document is to an Undo (undo-rules.mjs judgeRecord's kinds), tested on the document itself,
 * never its uuid's shape. Another character's actor, a world one or an unlinked token's own, is
 * 'npc': a GM's hit on them (the Damage page, a card's Apply) is undone at their Heart Points.
 */
const kindOfDoc = doc => {
  if (!(doc instanceof foundry.abstract.Document) || doc.pack || doc.inCompendium) return 'other'
  if (isPrincess(doc)) return 'princess'
  if (doc.documentName === 'Item' && isPrincess(doc.parent)) return 'thing'
  if (doc.documentName === 'ChatMessage') return 'card'
  if (doc.documentName === 'Actor' && doc.type === 'npc') return 'npc'
  return 'other'
}

/**
 * The document a record names, and its kind. A uuid read from a record is a player's word: a
 * compendium's is 'other' (fromUuidSync would give its index entry), and one that cannot be read is
 * 'other' too, a refusal rather than an error that leaves the button dead.
 */
const resolve = uuid => {
  try {
    const parsed = foundry.utils.parseUuid(uuid)
    if (!parsed?.id || !parsed.collection || parsed.collection instanceof foundry.documents.collections.CompendiumCollection) return { kind: 'other', doc: null }
    const doc = foundry.utils.fromUuidSync(uuid, { strict: false })
    return doc ? { kind: kindOfDoc(doc), doc } : { kind: 'gone', doc: null }
  } catch {
    return { kind: 'other', doc: null }
  }
}

/** The test card a help's line is on, and the line (heart-help-card.mjs applyHelp writes `messageId` and who asked, `userId`); or null. */
const helpLine = helpId => {
  for (const test of game.messages) {
    const helps = test.getFlag(FLAG_SCOPE, 'card')?.data?.helps
    const help = Array.isArray(helps) ? helps.find(h => h?.messageId === helpId) : null
    if (help) return { test, help }
  }
  return null
}

/**
 * The facts `judgeRecord` asks, answered for the card's author: `message.author`, which the server
 * sets and no player may change, never the record's own `by`. A GM author may do all of it; the
 * shape rules still hold.
 */
const factsFor = author => {
  const gm = Boolean(author.isGM)
  const docOf = uuid => resolve(uuid).doc
  return {
    gm,
    kindOf: uuid => resolve(uuid).kind,
    mayUpdate: (uuid, patch) => gm || Boolean(docOf(uuid)?.canUserModify(author, 'update', foundry.utils.expandObject(patch))),
    mayDelete: uuid => gm || Boolean(docOf(uuid)?.canUserModify(author, 'delete')),
    ownsActor: uuid => gm || Boolean(docOf(uuid)?.testUserPermission(author, 'OWNER')),
    cardByAuthor: id => {
      const card = game.messages.get(id)
      return card ? card.author?.id === author.id : null
    },
    helpByAuthor: helpId => {
      const found = helpLine(helpId)
      return found ? gm || found.help.userId === author.id : null
    },
    itemTypes: Object.values(ITEM_TYPES)
  }
}

/**
 * The record judged for its card's author (undo-rules.mjs judgeRecord); refused whole, with a notice
 * to the GM, when any of it fails. The verdict, or null. `quiet` leaves the notice out: spent Pluck
 * (pluck-undo.mjs) judges on the GM's client for a player, who is told instead.
 */
export const judge = (message, record, { quiet = false } = {}) => {
  const author = message.author
  const verdict = author ? judgeRecord(record, factsFor(author)) : { ok: false, reason: 'a card with no author' }
  if (verdict.ok) return verdict
  console.warn(`Pumpkin Coach | an undo was refused: ${verdict.reason}`, message.id)
  if (!quiet) ui.notifications.warn('PUMPKINCOACH.Undo.Refused', { localize: true })
  return null
}

/** The value now at each recorded path of an update op's document (that op's paths only), for the conflict check. */
export const nowOf = op => {
  const { doc } = resolve(op.uuid)
  if (!doc) return null
  return Object.fromEntries((op.changes ?? []).map(({ path }) => [path, foundry.utils.getProperty(doc._source, path) ?? null]))
}

/**
 * The names of the Princesses an Undo changes (undo-rules.mjs touchedBy gives the documents), each
 * once: a thing's Princess for a thing. Two Princesses of one name are both named: they are two.
 */
const princessNames = uuids => {
  const names = new Map()
  for (const uuid of uuids) {
    const { doc } = resolve(uuid)
    const actor = doc?.documentName === 'Item' ? doc.parent : doc
    if (isPrincess(actor) && !names.has(actor.uuid)) names.set(actor.uuid, actor.name)
  }
  return [...names.values()]
}

/** Names as one list in the game's language (core's Intl.ListFormat for game.i18n.lang), or by commas if it has none. */
const listOf = names => {
  try {
    return game.i18n.getListFormatter({ type: 'conjunction' }).format(names)
  } catch {
    return names.join(', ')
  }
}

/**
 * A help's line taken off the test or attack card it was written onto (heart-help-card.mjs applyHelp).
 * An attack it had made a hit is a miss again: its damage roll, the card's second, goes with it.
 */
const unhelp = async helpId => {
  const found = helpLine(helpId)
  if (!found) return
  const { test } = found
  const card = test.getFlag(FLAG_SCOPE, 'card')
  const helps = card.data.helps.filter(h => h?.messageId !== helpId)
  const outcome = helpedOutcome({ ...card.data, helps })
  const attack = card.name === 'attack'
  const { flavor, flag } = await rollCard(card.name, attack ? helpedAttack(card.data, helps) : { ...card.data, helps })
  const update = { flavor, [`flags.${FLAG_SCOPE}.card`]: flag, [`flags.${FLAG_SCOPE}.roll.success`]: outcome.success, [`flags.${FLAG_SCOPE}.roll.lowered`]: outcome.lowered }
  if (attack && card.data.success && !outcome.success) {
    update.rolls = (test._source.rolls ?? []).slice(0, 1)
    update[`flags.${FLAG_SCOPE}.roll.damage`] = null
  }
  await test.update(update, { pcUndo: true })
}

/**
 * Apply a record's inverse: updates set back, things made deleted, things deleted made again, cards
 * gone, the one clicked among them (a test card a Heart Die helped is posted again under a new id,
 * keeping the record it had). Each step stands alone: one that fails is logged and the rest still
 * run. The cards go only when none failed, since they hold the only record: a second Undo finishes
 * the rest (a value set back already now reads as changed since, a thing deleted or made again
 * already is left). `kinds` is the judge's: a document that has become another kind since is not touched.
 * With no `message`, a part of a record (undo-rules.mjs splitRecord), only the cards it names go.
 * @returns {Promise<number>}  how many steps failed
 */
export const applyUndo = async (record, skip, message, kinds) => {
  let failed = 0
  const judged = uuid => {
    const found = resolve(uuid)
    if (found.doc && found.kind !== kinds.get(uuid)) throw new Error(`${uuid} is no longer what was judged`)
    return found.doc
  }
  for (const step of inverseOf(record, skip)) {
    try {
      if (step.type === 'update') {
        const doc = judged(step.uuid)
        const patch = { ...step.patch }
        for (const path of step.drop) patch[path] = new foundry.data.operators.ForcedDeletion()
        if (doc) await doc.update(patch, { pcSilent: true, pcUndo: true })
      } else if (step.type === 'delete') {
        const doc = judged(step.uuid)
        if (doc) await doc.delete({ pcSilent: true, pcUndo: true })
      } else if (step.type === 'create') {
        const parent = judged(step.parent)
        // Made again already (a second GM's Undo of the same card): left as it stands, never replaced.
        if (parent && !parent.items.has(step.data?._id)) {
          await CONFIG.Item.documentClass.create(remakeData(step.data), { parent, keepId: true, pcSilent: true, pcUndo: true })
        }
      } else if (step.type === 'help') await unhelp(step.helpId)
    } catch (err) {
      failed++
      console.error('Pumpkin Coach | a step of the undo failed', step, err)
    }
  }
  if (failed) return failed
  const gone = [...new Set([...(record.messages ?? []), message?.id])].filter(id => game.messages.has(id))
  try {
    if (gone.length) await CONFIG.ChatMessage.documentClass.deleteDocuments(gone, { pcUndo: true })
  } catch (err) {
    console.error('Pumpkin Coach | the undone cards were not deleted', err)
    return 1
  }
  return 0
}

/**
 * The GM's click: the record judged, then say what goes back, whose it is (the Princesses it changes,
 * by name: the maintainer's ruling, 2026-12-04) and what is left because it changed since, and undo on
 * a yes. The dialog waits on the GM while others play on, so after it the card, its record and the
 * values are read again: a card gone meanwhile (undone by another GM, a test card posted again with a
 * help) stops it, and a value written over meanwhile is left as well, and told.
 */
const undoMessage = async message => {
  const record = message.getFlag(FLAG_SCOPE, UNDO_FLAG)
  if (!game.user.isGM || !record) return
  const judged = judge(message, record)
  if (!judged) return
  const conflicts = conflictsOf(record, nowOf)
  // The names are the GM's own world data, so the whole line is escaped, names and all.
  const esc = s => foundry.utils.escapeHTML(String(s ?? ''))
  const who = princessNames(touchedBy(record, judged.kinds, new Set(conflicts.map(c => c.key))))
  const named = who.length ? `<p>${esc(plural('PUMPKINCOACH.Undo.Names', who.length, { names: listOf(who) }))}</p>` : ''
  const left = conflicts.length ? `<p>${esc(plural('PUMPKINCOACH.Undo.Changed', conflicts.length))}</p>` : ''
  const yes = await foundry.applications.api.DialogV2.confirm({
    window: { title: L('PUMPKINCOACH.Undo.Title'), icon: 'fa-solid fa-rotate-left' },
    // The Game Master's own act, in the GM's own theme (docs/design.md, "Every window in a theme").
    classes: themedDialogClasses(dashboardTheme()),
    content: `<p>${esc(L('PUMPKINCOACH.Undo.Ask'))}</p>${named}${left}`,
    rejectClose: false
  })
  if (yes !== true) return
  const live = game.messages.get(message.id)
  const now = live?.getFlag(FLAG_SCOPE, UNDO_FLAG)
  if (!now) {
    ui.notifications.warn('PUMPKINCOACH.Undo.Gone', { localize: true })
    return
  }
  const verdict = judge(live, now)
  if (!verdict) return
  const after = conflictsOf(now, nowOf)
  const told = new Set(conflicts.map(c => c.key))
  const more = after.filter(c => !told.has(c.key)).length
  const failed = await applyUndo(now, new Set(after.map(c => c.key)), live, verdict.kinds)
  if (failed) ui.notifications.warn('PUMPKINCOACH.Undo.Partial', { localize: true })
  else if (more) ui.notifications.info(plural('PUMPKINCOACH.Undo.DoneChanged', more))
  else ui.notifications.info('PUMPKINCOACH.Undo.Done', { localize: true })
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
