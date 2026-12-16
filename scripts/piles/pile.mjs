/* global CONFIG, CONST, document, foundry, game, ui */
/**
 * Item Piles and Drop, Air Bladder's (module/party-pile.js), ported at the maintainer's ask,
 * 2026-12-04 (docs/design.md, Item piles and Drop):
 *   - an Item Pile is a `pile` actor, a heap of things the GM places in a scene; the party empties it
 *     once the GM gives them Owner;
 *   - Drop, beside Give on a Purse row, sends a thing to the party's Dropped Item Pile, through the
 *     active GM's client (a player cannot write an actor they do not own), for the GM to hand back.
 * The pure rules are pile-rules.mjs. Air Bladder's Fatigue route (drop something or take a critical)
 * is not ported: this system has no Fatigue.
 */
import { FLAG_SCOPE, SETTINGS, SYSTEM_ID, SYSTEM_PATH } from '../constants.mjs'
import { ITEM_TYPES } from '../system-fields.mjs'
import { QUERIES, queryUser } from '../give/relay.mjs'
import { arrivalData as arrivalOf, stackOnto } from '../give/offer-state.mjs'
import { inTurn } from '../turn.mjs'
import { ensurePartyFolder, partyFolder } from '../dashboard/party.mjs'
import { dialogBesideOf } from '../sheet/host-window.mjs'
import { canGive, offerFromDrop, quantityQueue, takerAt, takerTypes } from '../give/offer.mjs'
import { dialogClasses } from '../sheet/theme.mjs'
import { DROP_NOTE_FLAG, DROP_NOTE_MAX, PILE_FLAG, PILE_TYPES, claimIdOf, cleanDropNote, dropAllowed, isDroppedPileShape } from './pile-rules.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
/**
 * The system's own moves post no change-log lines of their own beyond the one asked for (changelog/).
 * A fresh object each time: Foundry writes into the options it is given (an update or an embedded
 * create sets `parent`, the request `parentUuid`), and one shared object carried them to the next write.
 */
const SILENT = () => ({ pcSilent: true })

/** An Item Pile's picture unless one is given: game-icons.net's stack (art/game-icons/CREDITS.md). */
export const PILE_ICON = `${SYSTEM_PATH}/art/game-icons/stack.svg`

/** The feature's one switch (docs/design.md: one setting per feature), on by default. */
export const pilesEnabled = () => {
  try { return game.settings.get(SYSTEM_ID, SETTINGS.piles) !== false } catch { return false }
}

/** Whether this user may ask the GM's client to do the drop (core's Query Users permission). */
export const mayQueryGM = () => Boolean(game.user?.hasPermission('QUERY_USER'))

/* -------------------------------------------- */
/*  The Dropped Item Pile                        */
/* -------------------------------------------- */

/** Last written by a Game Master: a user who wrote it is one, or, with that user gone, no player owns it. */
const gmWrote = actor => {
  const user = game.users.get(actor?._stats?.lastModifiedBy)
  return user ? user.isGM : !actor?.hasPlayerOwner
}

/** Whether an actor is the party's Dropped Item Pile (pile-rules.mjs isDroppedPileShape). */
export const isDroppedPile = actor => isDroppedPileShape({
  type: actor?.type,
  flagged: Boolean(actor?.getFlag?.(FLAG_SCOPE, PILE_FLAG)),
  playerOwned: Boolean(actor?.hasPlayerOwner),
  gmWrote: Boolean(actor) && gmWrote(actor)
})

/** The Dropped Item Pile: the lowest id among those that are one, or null. */
export const findDroppedPile = () => (game.actors?.filter(a => isDroppedPile(a)) ?? [])
  .sort((a, b) => a.id.localeCompare(b.id))[0] ?? null

/** The Dropped Item Pile's name as it stands (the GM may rename it), else the name it is made with. */
export const pileName = () => findDroppedPile()?.name || L('PUMPKINCOACH.Pile.Name')

/**
 * Two GMs' clients may each make a pile in the same moment: the lowest id is the pile, and each extra
 * is merged into it (its things copied across under their ids) and deleted once every thing of it is
 * in. GM only.
 */
const reconcilePiles = async canonical => {
  if (!canonical || !game.user.isGM) return canonical
  const extras = (game.actors?.filter(a => isDroppedPile(a)) ?? []).filter(p => p.id !== canonical.id)
  for (const extra of extras) {
    const missing = extra.items.filter(i => !canonical.items.has(i.id)).map(i => i.toObject())
    if (missing.length) {
      try { await canonical.createEmbeddedDocuments('Item', missing, { keepId: true, ...SILENT() }) } catch { /* another client merged them */ }
    }
    if (!extra.items.every(i => canonical.items.has(i.id))) continue
    try { await extra.delete() } catch { /* another client tidied it */ }
  }
  return canonical
}

/**
 * The Dropped Item Pile, made on the first drop by a GM's client only (nothing on load): seen by
 * everyone (Observer), its token linked, filed in the Party folder.
 */
const ensureDroppedPile = async () => {
  const existing = findDroppedPile()
  if (existing) return reconcilePiles(existing)
  if (!game.user.isGM) return null
  const folder = partyFolder() ?? await ensurePartyFolder()
  const made = await CONFIG.Actor.documentClass.create({
    name: L('PUMPKINCOACH.Pile.Name'),
    type: 'pile',
    img: PILE_ICON,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    flags: { [FLAG_SCOPE]: { [PILE_FLAG]: true } },
    prototypeToken: { actorLink: true },
    ...(folder ? { folder: folder.id } : {})
  })
  if (!made) return null
  return reconcilePiles(findDroppedPile() ?? made)
}

/**
 * The flag of a Dropped Item Pile planted by a player on an actor of their own (the identity test
 * refuses it already) is taken off by the active GM, on createActor, updateActor and ready (Air
 * Bladder's sweep). With no user given, every actor is looked at, and an owner's own flag is left.
 */
export const stripPlantedPileFlags = (actor = null, userId = null) => {
  if (!game.user.isGM || game.users.activeGM !== game.user) return
  const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER
  for (const a of actor ? [actor] : (game.actors?.contents ?? [])) {
    if (!a.getFlag(FLAG_SCOPE, PILE_FLAG)) continue
    const writer = game.users.get(userId ?? a._stats?.lastModifiedBy)
    if (!writer || writer.isGM) continue
    if (!userId && (a.ownership?.[writer.id] ?? 0) >= OWNER) continue
    a.unsetFlag(FLAG_SCOPE, PILE_FLAG).catch(err => console.error('Pumpkin Coach | could not take off a planted pile flag', err))
  }
}

/* -------------------------------------------- */
/*  Drop                                        */
/* -------------------------------------------- */

/** Whether a thing may be dropped (pile-rules.mjs dropAllowed): the Purse row's Drop. */
export const canDrop = item => dropAllowed({
  enabled: pilesEnabled(),
  type: item?.type,
  owner: Boolean(item?.actor?.isOwner),
  coins: Boolean(item?.getFlag?.(FLAG_SCOPE, 'coins')),
  quantity: item?.system?.quantity,
  inPack: Boolean(item?.actor?.pack),
  onPile: item?.actor?.type === 'pile'
})

/** The "Where?" box of the Drop confirm: built as elements, its values set by setAttribute. */
export const buildWhereField = () => {
  const wrap = document.createElement('div')
  wrap.className = 'pc-drop-where'
  const label = document.createElement('label')
  const text = document.createElement('span')
  text.textContent = L('PUMPKINCOACH.Pile.Where')
  const input = document.createElement('input')
  input.setAttribute('type', 'text')
  input.setAttribute('name', 'place')
  input.setAttribute('maxlength', String(DROP_NOTE_MAX))
  input.setAttribute('placeholder', L('PUMPKINCOACH.Pile.WherePlaceholder'))
  label.append(text, input)
  wrap.append(label)
  return wrap
}

/**
 * The one turn every drop into the Dropped Item Pile is made in, over all of this Game Master's tabs
 * (turn.mjs): asked of two tabs at once, a world's first two drops each made a pile, and the merge of the
 * two could delete one just as a thing landed in it, the thing gone with it.
 */
const DROPS = 'pile-drop'

/** Items being moved to the pile now, by uuid: a second gesture on one in flight does nothing. */
const inFlight = new Set()

/**
 * Move a thing into the Dropped Item Pile, on a GM's client: the copy is created under `claimId`
 * (the create is the claim), and the thing is taken from its actor only once the copy has landed.
 * `by` is the user who asked (the server's word), so her change log names them, not the GM.
 * The GM's own drop and an asked one pass the same gate here, inside the queue (the thing as it is
 * now): the switch, before any pile is made, then the Purse's Drop rule (dropAllowed), since the
 * asker's client is not trusted. `owner` is given: the asker was tested as the actor's owner
 * (handlePileDrop), and on a GM's client the item's own isOwner would say nothing of them.
 * A drop asked for by a player is no part of an Undo the GM's client may be recording in that moment
 * (`pcUndo`, chat/undo.mjs: it records every write this client makes while one is open; Foundry review
 * #10), so the GM's Undo of their own card cannot put the thing back on her beside its copy in the pile.
 */
const moveToDropped = async (actor, itemId, { place = '', claimId = null, by = null } = {}) => {
  if (!pilesEnabled()) return false
  const item = actor?.items.get(itemId)
  if (!item || !dropAllowed({
    enabled: true,
    type: item.type,
    owner: true,
    coins: Boolean(item.getFlag(FLAG_SCOPE, 'coins')),
    quantity: item.system?.quantity,
    inPack: Boolean(actor.pack),
    onPile: actor.type === 'pile'
  })) return false
  if (inFlight.has(item.uuid)) return false
  inFlight.add(item.uuid)
  try {
    const pile = await ensureDroppedPile()
    if (!pile || pile.id === actor.id) return false
    const data = arrivalOf(item.toObject(), { scope: FLAG_SCOPE })
    if (!data) return false
    data._id = claimId ?? foundry.utils.randomID()
    const note = cleanDropNote(place)
    if (note) foundry.utils.setProperty(data, `flags.${FLAG_SCOPE}.${DROP_NOTE_FLAG}`, note)
    const served = by ? { pcUndo: true } : {}
    let landed = false
    try {
      const created = await pile.createEmbeddedDocuments('Item', [data], { keepId: true, ...SILENT(), ...served })
      landed = (created ?? []).some(d => d.id === data._id)
    } catch { /* the claim was lost: below */ }
    if (!landed) return false
    await item.delete(by ? { pcBy: by, pcUndo: true } : {})
    return true
  } finally {
    inFlight.delete(item.uuid)
  }
}

/**
 * Drop a thing into the Dropped Item Pile: on a GM's client at once, else asked of the active GM's
 * (QUERIES.pileDrop). The thing standing in the pile under its claim is the last word, so an answer
 * lost on the way still counts. Says why when no GM is there or the role may not ask.
 */
export const dropItemToPile = async (actor, itemId, { place = '' } = {}) => {
  if (!actor?.items?.get(itemId)) return false
  const claimId = foundry.utils.randomID()
  if (game.user.isGM) return inTurn(DROPS, () => moveToDropped(actor, itemId, { place, claimId }))
  const gm = game.users.activeGM
  if (!gm) {
    ui.notifications.warn('PUMPKINCOACH.Pile.NoGM', { localize: true })
    return false
  }
  if (!mayQueryGM()) {
    ui.notifications.warn('PUMPKINCOACH.Pile.NoQuery', { format: { permission: game.i18n.localize('PERMISSION.QueryUser') } })
    return false
  }
  let landed = false
  try {
    landed = (await queryUser(gm, QUERIES.pileDrop, { actorUuid: actor.uuid, itemId, place: cleanDropNote(place), claimId }))?.ok === true
  } catch (err) {
    console.warn('Pumpkin Coach | the Game Master\'s client did not answer the drop', err)
  }
  return landed || Boolean(findDroppedPile()?.items.has(claimId))
}

/**
 * The GM's side of a drop (relay.mjs serves it in the elected tab): the asker, as the server says,
 * must own the actor the thing is on; the claim is checked for shape, else a fresh one; the note is
 * clamped. One drop at a time (DROPS), judged by moveToDropped's gate (the switch and the Drop rule).
 */
export const handlePileDrop = async (data = {}, { user } = {}) => {
  if (!game.user.isGM || !user) return { ok: false }
  let actor = null
  try { actor = await foundry.utils.fromUuid(String(data.actorUuid ?? '')) } catch { return { ok: false } }
  if (actor?.documentName !== 'Actor' || actor.pack || !actor.testUserPermission(user, 'OWNER')) return { ok: false }
  const claimId = claimIdOf(data.claimId, foundry.utils.randomID())
  const ok = await inTurn(DROPS, () => moveToDropped(actor, String(data.itemId ?? ''), { place: cleanDropNote(data.place), claimId, by: user.id }))
  return { ok }
}

/** The Purse row's Drop: confirm (with the optional "Where?"), then drop. */
export const confirmDrop = async (item, { from = null } = {}) => {
  if (!canDrop(item)) return null
  const content = document.createElement('div')
  const ask = document.createElement('p')
  ask.textContent = F('PUMPKINCOACH.Pile.ConfirmDrop', { name: item.name, pile: pileName() })
  content.append(ask, buildWhereField())
  const answer = await foundry.applications.api.DialogV2.wait({
    classes: dialogClasses(item.actor, 'pc-drop-dialog'),
    window: { title: F('PUMPKINCOACH.Pile.DropTitle', { name: item.name }) },
    position: { width: 400 },
    content,
    buttons: [
      { action: 'drop', label: 'PUMPKINCOACH.Pile.Drop', icon: 'fa-solid fa-down-to-line', default: true, callback: (_event, button) => ({ place: cleanDropNote(button.form?.elements?.place?.value) }) },
      { action: 'cancel', label: 'COMMON.Cancel', icon: 'fa-solid fa-xmark', type: 'button', callback: () => false }
    ],
    rejectClose: false,
    modal: true,
    ...dialogBesideOf(from)
  })
  // Told by its shape: a Cancel callback's null would resolve its action's name, so it gives false.
  if (!answer || typeof answer !== 'object') return null
  const actor = item.actor
  const dropped = await dropItemToPile(actor, item.id, { place: answer.place })
  if (!dropped && (game.user.isGM || (game.users.activeGM && mayQueryGM())) && actor.items.has(item.id)) {
    ui.notifications.warn('PUMPKINCOACH.Pile.DropFailed', { format: { name: item.name } })
  }
  return dropped
}

/* -------------------------------------------- */
/*  Moving things onto a pile                    */
/* -------------------------------------------- */

/** The notice for a thing taken from a sheet the user may not change. */
export const refuseNoSource = () => {
  ui.notifications.warn('PUMPKINCOACH.Pile.DropNoSource', { localize: true })
  return null
}

/**
 * A thing moved onto a pile the user owns, whole: onto a match by giving's rule (same kind, name and
 * picture, not a creation step's, no uses, no goodie), else as a thing of its own, then taken from
 * where it was (`copy`, or a thing of no actor: left where it is). Arrival strips its "where" note
 * and its creation step. The pile's stack is read and written in its queue (give/offer.mjs
 * quantityQueue, as giving's hand-over), so two things moved onto it at once both count (Foundry
 * review #10).
 */
export const moveOntoPile = async (item, pile, { copy = false } = {}) => {
  const source = copy ? null : item?.actor
  if (!pile?.isOwner || !PILE_TYPES.includes(item?.type)) return null
  if (source && !source.isOwner) return refuseNoSource()
  const data = arrivalOf(item.toObject(), { scope: FLAG_SCOPE })
  if (!data) {
    ui.notifications.warn('PUMPKINCOACH.Offer.CannotGive', { localize: true })
    return null
  }
  const count = data.type === ITEM_TYPES.gear ? Math.max(1, Number(data.system?.quantity) || 1) : 1
  const landed = await quantityQueue(pile, async () => {
    const stack = data.type === ITEM_TYPES.gear ? stackOnto(pile.items, data, { scope: FLAG_SCOPE }) : null
    if (stack) {
      await stack.update({ 'system.quantity': (Number(stack.system.quantity) || 0) + count }, SILENT())
      return stack
    }
    const [made] = await pile.createEmbeddedDocuments('Item', [data], SILENT())
    return made ?? null
  })
  // Taken from her as her own change (her change log tells it); the pile's side is silent.
  if (landed && source) await item.delete()
  return landed ?? null
}

/**
 * A thing dropped on an Item Pile's token (core's dropCanvasData, before giving's own handler): moved
 * onto a pile the user owns, offered to its owner (the GM) otherwise. Any other drop goes on.
 */
export const onCanvasDropPile = (canvas, data) => {
  if (!pilesEnabled() || data?.type !== 'Item' || !data.uuid) return true
  const item = foundry.utils.fromUuidSync(data.uuid, { strict: false })
  if (!item?.actor) return true
  const pile = takerAt(canvas, data, item, takerTypes())
  if (pile?.type !== 'pile') return true
  if (!item.actor.isOwner) {
    refuseNoSource()
    return false
  }
  if (pile.isOwner) moveOntoPile(item, pile)
  else if (canGive(item)) offerFromDrop(pile, item)
  else ui.notifications.warn('PUMPKINCOACH.Offer.CannotGive', { localize: true })
  return false
}
