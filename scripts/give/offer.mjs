/* global CONFIG, HTMLElement, document, foundry, game, ui */
/**
 * Giving an item from one Princess to another, between two players with no Game Master needed:
 * the giver's user posts a public offer card; the receiving Princess's owner accepts or declines
 * on it; the giver's client releases one of the item, the receiver creates it, and only then does
 * the giver's client take its own away (offer-state.mjs has the states; relay.mjs carries the
 * questions between the two clients). The GM may answer or settle any offer; a user who owns both
 * Princesses, or the GM, hands the item over on the spot. Dropping an item onto a Princess sheet
 * or token the user does not own offers it instead (docs/design.md, Design decisions).
 */
import { FLAG_SCOPE, SYSTEM_ID, SYSTEM_PATH, SETTINGS } from '../constants.mjs'
import { ITEM_TYPES } from '../system-fields.mjs'
import { dialogBesideOf } from '../sheet/host-window.mjs'
import { pickRow } from '../sheet/pick-dialog.mjs'
import { accepted, arrivalData as arrivalOf, cancelled, declined, giftData, judgeAnswer, judgeDone, lapsed, newOffer, offerButtons, orderTargets, reopened, settled, stackOnto } from './offer-state.mjs'
import { QUERIES, queryUser, registerQueries } from './relay.mjs'
import { dialogClasses } from '../sheet/theme.mjs'
import { listOf } from '../i18n.mjs'
import { redrawDrawn } from '../chat/redraw.mjs'
import { serial } from '../serial.mjs'
import { inTurn } from '../turn.mjs'

const FLAG = 'offer'
/**
 * A hand-over is on its own card, so the change log stays out of its writes (changelog/), and so does
 * an Undo this client may be recording in that moment (`pcUndo`, chat/undo.mjs: it records every write
 * this client makes while one is open): the giver's half is written for the receiver who asked
 * (`offerDone`), and an Undo putting it back would double the thing (Foundry review #10).
 */
const SILENT = () => ({ pcSilent: true, pcUndo: true })
const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const docOf = uuid => (uuid ? foundry.utils.fromUuidSync(uuid, { strict: false }) : null)

export const giveEnabled = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.give))

/** An item a user may give: one of this user's Princess's things, never her coins. */
export const canGive = item => giveEnabled() && item?.type === ITEM_TYPES.gear && Boolean(item.actor?.isOwner) && !item.getFlag(FLAG_SCOPE, 'coins') &&
  (Number(item.system?.quantity) || 0) >= 1

/** Draw the offer cards the log shows again, so their buttons follow the giving switch (chat/redraw.mjs). */
export const redrawOfferCards = () => redrawDrawn(message => Boolean(message.getFlag(FLAG_SCOPE, FLAG)))

/**
 * What can be given to: a Princess in the world, not the giver herself; or an Item Pile, whose owner
 * (the GM) is offered a thing dropped on it by one who does not own it (piles/pile.mjs). A Princess
 * is her world actor (her token is linked), so an unlinked token's copy of one never receives. A
 * hand-made pile's token is unlinked (core's default; docs/design.md, Item piles and Drop), so the
 * heap standing in the scene is its token's own actor: that one receives, and a thing offered on it
 * lands in that heap. Nothing in a compendium does (a token's actor takes its scene's pack).
 */
export const canReceive = (actor, giver = null) => Boolean(actor) && (actor.type === 'character' || actor.type === 'pile') &&
  (actor.type === 'pile' || !actor.isToken) && !actor.pack && actor.uuid !== giver?.uuid

const offerOf = message => message?.getFlag(FLAG_SCOPE, FLAG) ?? null
/** The offer as it stands once a turn has come: none when its card was deleted meanwhile. */
const offerNow = message => offerOf(game.messages.get(message.id))
/** The card's state, written as core's setFlag writes it, and never into an Undo's record (SILENT says why). */
const setOffer = (message, offer) => message.update({ flags: { [FLAG_SCOPE]: { [FLAG]: offer } } }, { pcUndo: true })
const ownersOf = actor => game.users.filter(u => !u.isGM && actor.testUserPermission(u, 'OWNER'))

/** Does the card's author own the actor it says is giving? (offer-state.mjs explains why it matters.) */
const authorOwnsGiver = (message, offer) => {
  const giver = docOf(offer?.giverUuid)
  return Boolean(giver && message.author && giver.testUserPermission?.(message.author, 'OWNER'))
}

const names = offer => ({
  giver: docOf(offer?.giverUuid)?.name ?? '?',
  target: docOf(offer?.targetUuid)?.name ?? '?',
  item: offer?.item?.name ?? '?'
})
const refuse = (reason, offer) => ui.notifications.warn(`PUMPKINCOACH.Offer.Refused.${reason}`, { format: names(offer) })

/* -------------------------------------------- */
/*  Offering                                     */
/* -------------------------------------------- */

/** Where an item can go: the other Princesses, those with a player first, each with her players and whether one is online. */
export const offerTargets = giver => orderTargets(game.actors
  .filter(a => a.type === 'character' && canReceive(a, giver) && (a.visible || a.hasPlayerOwner))
  .map(a => {
    const owners = ownersOf(a)
    return { uuid: a.uuid, name: a.name, hasPlayerOwner: owners.length > 0, owners: owners.map(u => u.name), online: owners.some(u => u.active) }
  }))

/** Offer an item: choose a Princess, then post the card. One the user owns too is handed over at once. */
export const offerItem = async (item, { from = null } = {}) => {
  if (!canGive(item)) {
    ui.notifications.warn('PUMPKINCOACH.Offer.CannotGive', { localize: true })
    return null
  }
  const giver = item.actor
  const targets = offerTargets(giver)
  if (!targets.length) {
    ui.notifications.warn('PUMPKINCOACH.Offer.NoTargets', { localize: true })
    return null
  }
  const entries = targets.map(t => ({
    id: t.uuid,
    label: t.name,
    hint: t.hasPlayerOwner ? (t.online ? listOf(t.owners) : F('PUMPKINCOACH.Offer.Offline', { owners: listOf(t.owners) })) : L('PUMPKINCOACH.Offer.NoPlayer')
  }))
  const choice = await pickRow({ title: F('PUMPKINCOACH.Offer.PickTitle', { item: item.name }), entries, from })
  const target = docOf(choice)
  if (!target || !canReceive(target, giver)) return null
  const message = await createOffer(giver, item, target)
  if (message && target.isOwner) await runLocal(message)
  return message
}

/** The offer card: public, the giver's user its author, the offer its flag. */
export const createOffer = async (giver, item, target) => {
  const offer = newOffer({ giverUuid: giver.uuid, targetUuid: target.uuid, itemId: item.id, item: { name: item.name, img: item.img, slots: Number(item.system.weight) || 0 } })
  const content = await foundry.applications.handlebars.renderTemplate(`${SYSTEM_PATH}/templates/chat/offer.hbs`, cardView(offer))
  const Message = CONFIG.ChatMessage.documentClass
  const message = await Message.create({ speaker: Message.getSpeaker({ actor: giver }), content, flags: { [FLAG_SCOPE]: { [FLAG]: offer } } })
  ui.notifications.info('PUMPKINCOACH.Offer.Posted', { format: { item: item.name, target: target.name } })
  return message
}

const cardView = offer => ({
  img: offer.item?.img ?? null,
  title: L('PUMPKINCOACH.Offer.CardTitle'),
  text: F('PUMPKINCOACH.Offer.CardBody', names(offer)),
  state: F(`PUMPKINCOACH.Offer.State.${offer.state}`, names(offer))
})

/** Dropping an item onto a Princess or a pile the user does not own offers it, once they have said so. */
export const offerFromDrop = async (target, item, { from = null } = {}) => {
  if (!canGive(item) || !canReceive(target, item.actor)) {
    ui.notifications.warn('PUMPKINCOACH.Offer.CannotGive', { localize: true })
    return null
  }
  const yes = await foundry.applications.api.DialogV2.confirm({
    classes: dialogClasses(item.actor),
    window: { title: F('PUMPKINCOACH.Offer.DropTitle', { item: item.name }) },
    content: `<p>${foundry.utils.escapeHTML(F('PUMPKINCOACH.Offer.DropBody', { item: item.name, target: target.name }))}</p>`,
    rejectClose: false,
    ...dialogBesideOf(from)
  })
  if (!yes) return null
  return createOffer(item.actor, item, target)
}

/**
 * An item as it arrives whole on another Princess (moved, or copied by a drop): no id, at the bottom
 * of her list (documents.mjs, PumpkinItem), and no creation step's, so a re-roll there cannot take it
 * away. Null for coins, which are paid, not handed over: a second coin item would split her purse.
 */
export const arrivalData = item => (item ? arrivalOf(item.toObject(), { scope: FLAG_SCOPE }) : null)

/** The notice for coins that were dropped: they are paid, never handed over. */
export const refuseCoins = () => {
  ui.notifications.warn('PUMPKINCOACH.Offer.CannotGive', { localize: true })
  return null
}

/**
 * An item moved between two actors the user owns (two Princesses, or a pile and a Princess): created
 * on the one, then taken from the other. A thing, or a spell from a pile (piles/pile.mjs). It posts no
 * card of its own, so a Princess's side is told by her change log, as any thing added or taken away;
 * a pile's side stays silent, as moveOntoPile's does (Foundry review #10: both sides were silent, and
 * the move was told nowhere).
 */
export const moveItem = async (item, target) => {
  const movable = item?.type === ITEM_TYPES.gear || (item?.type === ITEM_TYPES.spell && item.actor?.type === 'pile')
  if (!item?.actor?.isOwner || !target?.isOwner || !movable) return null
  const data = arrivalData(item)
  if (!data) return refuseCoins()
  const told = actor => (actor.type === 'character' ? {} : SILENT())
  const [created] = await target.createEmbeddedDocuments('Item', [data], told(target))
  if (created) await item.delete(told(item.actor))
  return created ?? null
}

/* -------------------------------------------- */
/*  The card                                     */
/* -------------------------------------------- */

/** The card's state line and buttons, drawn afresh on every render of the message. */
export const bindOfferCard = (message, html) => {
  const root = html instanceof HTMLElement ? html : null
  const offer = offerOf(message)
  const card = root?.querySelector('.pc-offer')
  if (!offer || !card) return
  const view = cardView(offer)
  const title = card.querySelector('.pc-chat-title')
  if (title) title.textContent = view.title
  card.querySelector('.pc-chat-text').textContent = view.text
  card.querySelector('.pc-offer-state').textContent = view.state
  const actions = card.querySelector('.pc-offer-actions')
  actions.replaceChildren()
  const target = docOf(offer.targetUuid)
  const buttons = offerButtons(offer, {
    isGM: game.user.isGM,
    isAuthor: Boolean(message.isAuthor),
    ownsTarget: Boolean(target?.testUserPermission?.(game.user, 'OWNER')),
    authorOwnsGiver: authorOwnsGiver(message, offer),
    enabled: giveEnabled()
  })
  const button = (key, icon, fn) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'pc-chat-roll pc-offer-button'
    const i = document.createElement('i')
    i.className = `fa-solid ${icon}`
    i.inert = true
    b.append(i, document.createTextNode(` ${L(key)}`))
    b.addEventListener('click', () => fn(message))
    actions.append(b)
  }
  if (buttons.accept) button('PUMPKINCOACH.Offer.Accept', 'fa-check', onAccept)
  if (buttons.decline) button('PUMPKINCOACH.Offer.Decline', 'fa-xmark', onDecline)
  if (buttons.cancel) button('PUMPKINCOACH.Offer.Cancel', 'fa-rotate-left', onCancel)
}

/* -------------------------------------------- */
/*  Answering                                    */
/* -------------------------------------------- */

/**
 * The one turn every answer to this user's offers is dealt with in, over every tab they have open
 * (turn.mjs): the giver's tabs elect one for each question, not always the same one, and two friends
 * accepting in the same instant both got the thing. One turn for all the offers, not one each, since two
 * cards may offer the same thing. What an offer says, and what the giver has left, is read inside it.
 */
const OFFERS = 'offers'
/** The accepts this client has sent and is waiting on. */
const pending = new Set()

const onAccept = async message => {
  const offer = offerOf(message)
  if (!giveEnabled()) return refuse('off', offer)
  if (!offer || offer.state !== 'open') return refuse('answered', offer)
  const target = docOf(offer.targetUuid)
  if (!target) return refuse('targetGone', offer)
  if (!(game.user.isGM || target.testUserPermission(game.user, 'OWNER'))) return refuse('notYours', offer)
  if (!authorOwnsGiver(message, offer)) return refuse('notYours', offer)
  if (game.user.isGM || (message.isAuthor && target.isOwner)) return runLocal(message)
  if (!game.user.hasPermission('QUERY_USER')) return ui.notifications.warn('PUMPKINCOACH.Offer.NoQuery', { format: { permission: game.i18n.localize('PERMISSION.QueryUser') } })
  const author = message.author
  if (!author?.active) return ui.notifications.warn('PUMPKINCOACH.Offer.GiverOffline', { format: names(offer) })
  if (pending.has(message.id)) return
  pending.add(message.id)
  try {
    const answer = await queryUser(author, QUERIES.accept, { messageId: message.id })
    if (answer?.refusal) return refuse(answer.refusal, offer)
    let delivered = null
    try {
      delivered = await deliver(target, answer?.item)
    } catch (err) {
      console.error('Pumpkin Coach | the gift could not be created', err)
    }
    let done = null
    try {
      done = await queryUser(author, QUERIES.done, { messageId: message.id, ok: Boolean(delivered), createdId: delivered?.item.id ?? null })
    } catch (err) {
      console.error('Pumpkin Coach | the giver did not confirm the hand-over', err)
    }
    // Unless the giver's client settled it with this user's acceptance, the receiver's one goes again:
    // a GM's Accept racing this one settles it too, but without this user, and the item is never doubled.
    const settledForMe = offerOf(message)?.state === 'settled' && offerOf(message)?.acceptorId === game.user.id
    if (!done?.ok && !settledForMe) {
      if (delivered) await undoDelivery(delivered)
      if (done?.refusal === 'lapsed') refuse('lapsed', offer)
      else ui.notifications.warn('PUMPKINCOACH.Offer.Failed', { localize: true })
    }
  } catch (err) {
    console.error('Pumpkin Coach | the giver did not answer', err)
    ui.notifications.warn('PUMPKINCOACH.Offer.NoAnswer', { format: names(offer) })
  } finally {
    pending.delete(message.id)
  }
}

const onDecline = async message => {
  const offer = offerOf(message)
  if (!giveEnabled()) return refuse('off', offer)
  if (!offer || offer.state !== 'open') return refuse('answered', offer)
  if (game.user.isGM || message.isAuthor) {
    await inTurn(OFFERS, async () => {
      const now = offerNow(message)
      if (now?.state === 'open') await setOffer(message, declined(now))
    })
    return
  }
  if (!game.user.hasPermission('QUERY_USER')) return ui.notifications.warn('PUMPKINCOACH.Offer.NoQuery', { format: { permission: game.i18n.localize('PERMISSION.QueryUser') } })
  if (!message.author?.active) return ui.notifications.warn('PUMPKINCOACH.Offer.GiverOffline', { format: names(offer) })
  try {
    const answer = await queryUser(message.author, QUERIES.decline, { messageId: message.id })
    if (answer?.refusal) refuse(answer.refusal, offer)
  } catch (err) {
    console.error('Pumpkin Coach | the giver did not answer', err)
    ui.notifications.warn('PUMPKINCOACH.Offer.NoAnswer', { format: names(offer) })
  }
}

const onCancel = async message => {
  if (!(game.user.isGM || message.isAuthor)) return
  await inTurn(OFFERS, async () => {
    const offer = offerNow(message)
    if (['open', 'accepted'].includes(offer?.state)) await setOffer(message, cancelled(offer))
  })
}

/* -------------------------------------------- */
/*  The hand-over                                */
/* -------------------------------------------- */

/**
 * An actor's stacks read and written one job at a time (serial.mjs, keyed `qty:` and her uuid; review
 * #2's per-actor queues): a quantity is read, then written one more or one fewer, so two hand-overs at
 * once read the same count and one was lost (Foundry review #10). Each job reads inside the queue.
 * Giving's hand-over and the piles' moves share it (piles/pile.mjs moveOntoPile).
 */
export const quantityQueue = (actor, job) => serial(`qty:${actor.uuid}`, job)

/**
 * One of the item for the receiver: one more of the same thing when she has it already (bought,
 * given or her own, never a creation step's; offer-state.mjs stackOnto), else a new item.
 * @returns {Promise<{item: Item, stacked: boolean}|null>}
 */
const deliver = async (target, raw) => {
  const data = giftData(raw, { scope: FLAG_SCOPE, type: ITEM_TYPES.gear })
  if (!data || !canReceive(target)) return null
  return quantityQueue(target, async () => {
    const stack = stackOnto(target.items, data, { scope: FLAG_SCOPE })
    if (stack) {
      await stack.update({ 'system.quantity': (Number(stack.system.quantity) || 0) + 1 }, SILENT())
      return { item: stack, stacked: true }
    }
    const [created] = await target.createEmbeddedDocuments('Item', [data], SILENT())
    return created ? { item: created, stacked: false } : null
  })
}

/** A delivery taken back: one fewer of the stack (a stack of none stays), or the new item gone. */
const undoDelivery = async ({ item, stacked }) => {
  if (!item?.parent) return
  return quantityQueue(item.parent, async () => {
    if (!item.parent.items.get(item.id)) return
    if (stacked) await item.update({ 'system.quantity': Math.max(0, (Number(item.system.quantity) || 0) - 1) }, SILENT())
    else await item.delete(SILENT())
  })
}

/**
 * The giver's one of it goes: one fewer, or the item when it was the last. Whether one went: none does when
 * she used, sold or lost it while the offer was being taken, or when another package stops the write.
 * @returns {Promise<boolean>}
 */
const removeGiverHalf = async (giver, itemId) => {
  if (!giver) return false
  return quantityQueue(giver, async () => {
    const item = giver.items.get(itemId)
    const had = Number(item?.system.quantity) || 0
    if (!item || had < 1) return false
    return Boolean(had > 1 ? await item.update({ 'system.quantity': had - 1 }, SILENT()) : await item.delete(SILENT()))
  })
}

/** The whole hand-over on this client: the GM's, or a user's who owns both Princesses. */
const runLocal = message => inTurn(OFFERS, async () => {
  const offer = offerNow(message)
  if (!giveEnabled()) return refuse('off', offer)
  if (offer?.state !== 'open' || !authorOwnsGiver(message, offer)) return
  const giver = docOf(offer.giverUuid)
  const target = docOf(offer.targetUuid)
  const item = giver?.items.get(offer.itemId)
  // None of it left (a quantity of 0) is as gone: one cannot be handed over.
  if (!item || (Number(item.system.quantity) || 0) < 1) return setOffer(message, lapsed(offer))
  await setOffer(message, accepted(offer, game.user.id))
  let delivered = null
  try {
    delivered = await deliver(target, item.toObject())
  } catch (err) {
    console.error('Pumpkin Coach | the gift could not be created', err)
  }
  if (!delivered) {
    await setOffer(message, reopened(offer))
    return ui.notifications.warn('PUMPKINCOACH.Offer.Failed', { localize: true })
  }
  let gone = false
  try {
    gone = await removeGiverHalf(giver, offer.itemId)
  } catch (err) {
    console.error('Pumpkin Coach | the giver\'s one could not be taken', err)
  }
  if (!gone) {
    // Nothing left the giver, so nothing stays with the receiver: one thing never becomes two (Foundry review #13).
    await undoDelivery(delivered)
    await setOffer(message, lapsed(offer))
    return refuse('lapsed', offer)
  }
  await setOffer(message, settled(offer))
})

/* -------------------------------------------- */
/*  The giver's client, asked by the receiver's  */
/* -------------------------------------------- */

/** An accept or a decline, judged on the giver's side; `user` is who the server says asked. */
const answer = ({ messageId }, { user }, kind) => inTurn(OFFERS, async () => {
  const message = game.messages.get(messageId ?? '')
  if (!message?.isAuthor || !user) return { refusal: 'notYours' }
  if (!giveEnabled()) return { refusal: 'off' }
  const offer = offerOf(message)
  const target = docOf(offer?.targetUuid)
  const giver = docOf(offer?.giverUuid)
  const item = giver?.items.get(offer?.itemId ?? '')
  const verdict = judgeAnswer(offer, {
    authorOwnsGiver: Boolean(offer) && authorOwnsGiver(message, offer),
    targetExists: Boolean(target),
    senderIsGM: user.isGM,
    senderOwnsTarget: Boolean(target?.testUserPermission(user, 'OWNER')),
    itemExists: Boolean(item) && (Number(item.system.quantity) || 0) >= 1
  })
  if (verdict.refusal === 'lapsed') await setOffer(message, lapsed(offer))
  if (verdict.refusal) return { refusal: verdict.refusal }
  if (kind === 'decline') {
    await setOffer(message, declined(offer))
    return { ok: true }
  }
  await setOffer(message, accepted(offer, user.id))
  setTimeout(() => reopenIfStuck(message.id, user.id), STUCK_MS)
  return { ok: true, item: giftData(item.toObject(), { scope: FLAG_SCOPE, type: ITEM_TYPES.gear }) }
})

/** How long an accepted offer waits for the receiver's "done" before it stands again. */
const STUCK_MS = 60000

/**
 * An offer still accepted by the same user when the wait is over never heard "done": it stands
 * again. A "done" arriving later is refused, and the receiver's client then takes its one away.
 */
const reopenIfStuck = (messageId, acceptorId) => inTurn(OFFERS, async () => {
  const message = game.messages.get(messageId)
  const offer = offerOf(message)
  if (!message?.isAuthor || offer?.state !== 'accepted' || offer.acceptorId !== acceptorId) return
  await setOffer(message, reopened(offer))
})

/**
 * The receiver says the item is created (or could not be): the giver's one goes, or the offer stands again.
 * With none left to go, the offer has lapsed, and the receiver's client takes its one away again (Foundry
 * review #13: the offer settled, and one thing had become two).
 */
const done = ({ messageId, ok, createdId }, { user }) => inTurn(OFFERS, async () => {
  const message = game.messages.get(messageId ?? '')
  if (!message?.isAuthor || !user) return { refusal: 'notYours' }
  const offer = offerOf(message)
  const verdict = judgeDone(offer, user.id)
  if (verdict.refusal) return verdict
  const target = docOf(offer.targetUuid)
  if (!ok || !createdId || !target?.items.get(createdId)) {
    await setOffer(message, reopened(offer))
    return { ok: false }
  }
  if (!(await removeGiverHalf(docOf(offer.giverUuid), offer.itemId))) {
    await setOffer(message, lapsed(offer))
    return { refusal: 'lapsed' }
  }
  await setOffer(message, settled(offer))
  return { ok: true }
})

/** The queries this client answers for the offers it authored (relay.mjs). Called once, at init. */
export const registerOfferQueries = () => registerQueries({
  [QUERIES.accept]: (data, context) => answer(data, context, 'accept'),
  [QUERIES.decline]: (data, context) => answer(data, context, 'decline'),
  [QUERIES.done]: done
})

/* -------------------------------------------- */
/*  Drops on the canvas                          */
/* -------------------------------------------- */

/**
 * Whose token a thing dropped on the canvas is for: of the tokens seen under the point, the one on top that
 * may take it (an actor of `types`), never the thing's own actor. A token on top that takes nothing, a
 * monster's or the dropped thing's own Princess's, hides none under it (Foundry review #13: only the
 * bottom one was looked at). Core keeps the layer's tokens in drawing order, the last on top.
 * @param {string[]} types  the actor types that may take a thing here
 * @returns {Actor|null}
 */
export const takerAt = (canvas, { x, y }, item, types) => (canvas.tokens?.placeables ?? [])
  .filter(t => t.visible && t.bounds?.contains(x, y)).reverse()
  .map(t => t.actor).find(a => a && types.includes(a.type) && a.uuid !== item.actor.uuid) ?? null

/** The actor types that take a thing dropped on their token, by the features that are on: a Princess, and an Item Pile. */
export const takerTypes = () => [...(giveEnabled() ? ['character'] : []), ...(game.settings.get(SYSTEM_ID, SETTINGS.piles) !== false ? ['pile'] : [])]

/** An item dropped on a token: moved to a Princess the user owns, offered to one they do not. */
export const onCanvasDrop = (canvas, data) => {
  if (!giveEnabled() || data?.type !== 'Item' || !data.uuid) return true
  const item = docOf(data.uuid)
  if (!item?.actor || !canGive(item)) return true
  const target = takerAt(canvas, data, item, takerTypes())
  if (target?.type !== 'character') return true
  if (target.isOwner) moveItem(item, target)
  else offerFromDrop(target, item)
  return false
}
