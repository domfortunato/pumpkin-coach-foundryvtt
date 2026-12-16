/* global CONFIG, CONST, foundry, game, ui */
/**
 * The generator on Foundry: the GM's world tables and Foundry's dice as the procedure's services
 * (princess.mjs; the services are rulebook/world-rows.mjs), the record as a Princess actor with its
 * items (fields.mjs), a chat card of every roll whispered to the GM and the owners, and the sheet
 * opened. Everything is written through the Document API, never through a sheet (docs/design.md,
 * Design decisions). A blank Princess is the same actor with nothing rolled, opened in the sheet's
 * creation mode. Every player's Princess, and a Game Master's in a tab of a GM who is not the active
 * one, is made by the active GM's client (askGm, serveCreate), one at a time for the whole world
 * (MAKING), so each is rolled against the party as the one before left it (party-taken.mjs).
 */
import { orderItems } from './order.mjs'
import { SYSTEM_ID, SETTINGS } from '../constants.mjs'
import { realRows } from '../rulebook/world-rows.mjs'
import { actorData, blankRecord, itemData, takenGift, thrownRolls } from './fields.mjs'
import { rollPrincess } from './princess.mjs'
import { creationServices, giftIsOff } from './gift-switch.mjs'
import { partyFull, partyPrincessesOf, partyTaken, warnOneShotHave, warnPartyFull } from './party-taken.mjs'
import { ALL_TABLES, TABLES, giftKeyFor } from './rules.mjs'
import { fullRefusal, refusalKey, requestOf } from './request.mjs'
import { QUERIES, queryUser } from '../give/relay.mjs'
import { queued, serial } from '../serial.mjs'
import { inTurn } from '../turn.mjs'
import { diceGlimpse, i18nHere, noteLine, whisperCard } from '../sheet/roll-cards.mjs'
import { dialogClasses } from '../sheet/theme.mjs'
import { randomPortraitData } from '../portraits/set-portrait.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const version = () => game.system?.version ?? null

/** The feature's own switch. */
export const chargenEnabled = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.chargen))
/** Whether the GM lets players create, and use the sheet's creation mode on their own Princesses. */
export const playersMayCreate = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.playerChargen))
/** One-Shot Character Mode, the GM's switch on the dashboard's CharGen page (the user's ask, 2026-12-09). */
export const oneShotOn = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.oneShot))
/** Whether One-Shot Character Mode binds this user: a player, while it is on. A Game Master creates as ever. */
export const oneShotFor = (user = game.user) => oneShotOn() && !user?.isGM
/**
 * Who may create: the GM always; a player when the GM allows it. A player's Princess is made by the
 * active GM's client (askGm; Air Bladder's and Base Knavery's way, the user's pick, 2026-12-08), so no
 * role needs core's Create New Actors for it.
 */
export const canGenerate = () => chargenEnabled() && (game.user.isGM || playersMayCreate())

/**
 * Whether this user's Princess is made by the active GM's client: every player, and a Game Master who
 * is not the active one, so every Princess is rolled in the one queue there (MAKING; the user's ask,
 * 2026-12-09: two players creating at once never get the same Gift, name, godmother or realm). A player
 * whose role could create actors made hers on their own client until then, out of anyone's queue.
 */
const viaGm = () => !game.user.isGM || !game.users.activeGM?.isSelf

/**
 * The key of the one queue every Princess is rolled and written in by this user, over every tab they
 * have open (turn.mjs inTurn): the next starts only once the one before is written and filed in the Party
 * folder, so its rolls see her (party-taken.mjs). It was a queue of this tab's alone, and two players asking
 * in the same instant could be answered by two tabs of one Game Master, each rolling without the other's
 * Princess. The sheet's creation mode rolls in it too (sheet/chargen-mode.mjs).
 */
export const MAKING = 'create-princess'

/** The language file's texts the record's patches need (fields.mjs), so that file stays pure. */
export const strings = () => ({
  unnamed: L('PUMPKINCOACH.Chargen.Unnamed'),
  nameForm: d => F('PUMPKINCOACH.Chargen.NameForm', d),
  dressedLike: d => F('PUMPKINCOACH.Chargen.DressedLike', d),
  armorItem: d => F('PUMPKINCOACH.Chargen.ArmorItem', d),
  list: items => game.i18n.getListFormatter({ type: 'unit' }).format(items),
  times: d => F('PUMPKINCOACH.Chargen.Times', d)
})

/** The tables the generator looks up that this world does not have yet. */
export const missingTables = () => ALL_TABLES.filter(n => !realRows(n).length)

/** A note of a skipped step, as the card and the warning say it (sheet/roll-cards.mjs). */
const noteText = n => noteLine(n, i18nHere())

/** The warning for the steps a missing table skipped, when any were. */
const warnSkipped = notes => {
  if (notes?.length) ui.notifications.warn('PUMPKINCOACH.Chargen.Skipped', { format: { list: notes.map(noteText).join(' ') } })
}

/** A step's facts as the card keeps them: keys, numbers and the GM's own words, never the system's. */
const stepFacts = s => ({ key: s.key, text: s.text ?? null, roll: s.roll ?? null, formula: s.formula ?? null, dice: s.dice ?? [], chosen: s.chosen ?? null, table: s.table ?? null })

/**
 * The card of some steps and notes, whispered to the GM and the actor's owners (whisper.mjs says when
 * to fewer); `mode` titles it as creation mode's. It keeps its facts and each reader draws it in
 * their own language (sheet/roll-cards.mjs). Her Virtues' and Heart Points' rolls ride on it, so
 * their dice are thrown and sound (fields.mjs thrownRolls). `operation`: options for its creation.
 */
const postCard = async (actor, { notes = [] }, steps, { mode = false, operation = {} } = {}) => whisperCard(actor, 'chargen-card', {
  title: mode ? 'mode' : 'card',
  name: actor.name,
  steps: steps.map(stepFacts),
  notes: notes.map(n => ({ key: n.key, table: n.table ?? null }))
}, { chargen: { actorId: actor.id } }, { rolls: thrownRolls(steps), ...operation })

/**
 * What a roll gave, for the generator and the sheet's creation mode alike: a warning for the steps a
 * missing table skipped, then the card of the steps, whispered (`mode` titles it as creation mode's;
 * `operation`, options for the card's creation).
 * @returns {Promise<ChatMessage|null>} the card, for a caller that waits on its dice
 */
export const reportSteps = async (actor, notes, steps, { mode = false, warn = true, operation = {} } = {}) => {
  if (warn) warnSkipped(notes)
  // The step is written by now: a card the server refuses must not read as the step failing.
  if (!steps.length) return null
  return postCard(actor, { notes }, steps, { mode, operation }).catch(err => {
    console.warn('Pumpkin Coach | the creation card could not be posted', err)
    return null
  })
}

/** Whether this user may create at all, said in a notice when not. */
const allowed = () => {
  if (canGenerate()) return true
  ui.notifications.warn(chargenEnabled() ? 'PUMPKINCOACH.Chargen.NotAllowed' : 'PUMPKINCOACH.Chargen.Off', { localize: true })
  return false
}

/**
 * A player's Princess is the player's own: `owner` is that player's id, or null for a GM's own. The
 * level every other player has is left to `PumpkinActor._preCreate` (Observer; documents.mjs).
 */
const ownershipFor = owner => (owner ? { ownership: { [owner]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } } : {})

/** Who owns a Princess this client makes for itself: none for a GM, else this player. */
const ownOwner = () => (game.user.isGM ? null : game.user.id)

/**
 * Roll a Princess and write her: the actor and her things in one write, then her card. The work of
 * createPrincess and of the GM's client making a player's (serveCreate). Throws when she cannot be
 * written. `warn: false` leaves the skipped steps' warning to the asking player's client; `operation`
 * goes with her card's creation (serveCreate's SERVED). She goes into the Party folder (fileNewPrincess),
 * so her rolls steer clear of what its other Princesses have, and a Gift asked for that one of them has
 * is rolled for instead (party-taken.mjs; the user's ask, 2026-12-09). With every Gift or every
 * godmother held there, she is not made: no repeat, ever (the user's pick, 2026-12-10), and `{ full }`
 * says which. Run in the MAKING queue, so the party is read as the Princess before left it.
 * @returns {Promise<{actor: Actor, card: ChatMessage|null, notes: object[], giftTaken: boolean}|{full: string}>}
 */
const makePrincess = async (options, owner, { warn = true, operation = {} } = {}) => {
  const taken = partyTaken()
  const full = partyFull(taken)
  if (full) return { full }
  const giftTaken = Boolean(options.gift && giftTakenAt(taken, options.gift))
  if (giftTaken) {
    if (warn) ui.notifications.warn('PUMPKINCOACH.Chargen.GiftTaken', { localize: true })
    options = { ...options, gift: undefined }
  }
  const { record, steps } = await rollPrincess(creationServices({ taken }), options)
  const data = { ...actorData(record, strings(), { version: version() }), ...ownershipFor(owner) }
  // The actor and her items in one write: a failure leaves no Princess without her things.
  // Her things in Air Bladder's order: weapons, then armor and shields, then the rest as rolled (order.mjs).
  const items = orderItems(itemData(record.items, strings())).map(({ item, sort }) => ({ ...item, sort }))
  // A portrait picked for her too (portraits/set-portrait.mjs; the maintainer's ask, 2026-12-04), none the
  // party's others have in One-Shot Character Mode: read in this queue, two made at once never share one.
  const actor = await CONFIG.Actor.documentClass.create({ ...foundry.utils.mergeObject(randomPortraitData(taken?.portrait), data, { inplace: false }), items })
  // A creation a hook refused (fileNewPrincess, the party filled meanwhile) makes nothing.
  if (!actor) throw new Error('the Princess was not created')
  // She is made: a card the server refuses is said in the console, not as a failure to create her.
  const card = await reportSteps(actor, record.notes, steps, { warn, operation })
  return { actor, card, notes: record.notes, giftTaken }
}

/**
 * Above level 1 (the GM's starting level), every level rolled at once and her Heart Points filled,
 * after her creation card (sheet/level-up.mjs rollStartLevels; the user's ruling, 2026-12-07). Imported
 * when needed: level-up.mjs imports this file. She is made either way, so a failure here is said in the
 * console. `operation` goes with its writes (serveCreate's SERVED).
 */
const startLevels = (actor, operation = {}) => import('../sheet/level-up.mjs').then(m => m.rollStartLevels(actor, operation))
  .catch(err => console.error('Pumpkin Coach | her starting levels could not be rolled', err))

/** A blank Princess written, nothing rolled, in creation mode. Throws when she cannot be written. */
const makeBlank = (options, owner) => {
  const record = blankRecord({
    honorific: options.honorific,
    pronouns: options.pronouns ?? '',
    first: String(options.name ?? '').trim() || null
  })
  return CONFIG.Actor.documentClass.create({ ...actorData(record, strings(), { version: version(), mode: true, handBuilt: true }), ...ownershipFor(owner) })
}

/** Whether no table the generator reads is built, said in a notice when so. */
const noTables = () => {
  if (missingTables().length !== ALL_TABLES.length) return false
  ui.notifications.warn('PUMPKINCOACH.Chargen.NoTables', { localize: true })
  return true
}

/**
 * Roll and create a Princess.
 * @param {object} [options]
 * @param {string} [options.name]       typed; blank rolls one from the name tables
 * @param {string} [options.honorific]  before the name; the language file's default when omitted
 * @param {string} [options.pronouns]
 * @param {number} [options.gift]       the Gifts table's number to take instead of rolling
 * @param {boolean} [options.sheet]     false leaves the sheet closed
 * @returns {Promise<Actor|null>}
 */
export const createPrincess = async (options = {}) => {
  if (!allowed()) return null
  const honorific = options.honorific ?? L('PUMPKINCOACH.Chargen.Honorific')
  if (viaGm()) return askGm('rolled', { ...options, honorific })
  if (noTables()) return null
  let made
  try {
    made = await inTurn(MAKING, () => makePrincess({ ...options, honorific }, ownOwner()))
  } catch (err) {
    console.error('Pumpkin Coach | creating a Princess failed', err)
    ui.notifications.error('PUMPKINCOACH.Chargen.Failed', { localize: true })
    return null
  }
  if (made.full) {
    warnPartyFull(made.full)
    return null
  }
  await startLevels(made.actor)
  if (options.sheet !== false) {
    // Her dice get their moment before the sheet covers them (sheet/roll-cards.mjs diceGlimpse).
    await diceGlimpse(made.card?.id)
    made.actor.sheet?.render({ force: true })
  }
  return made.actor
}

/**
 * One-Shot Character Mode, a player's Create a Princess (generator-app.mjs open; the user's ask, 2026-12-09):
 * one Princess each in the Party folder, asked once (Air Bladder's lesson: a create in one click made
 * characters by accident), then rolled whole on the GM's client, nothing typed or picked, at the GM's
 * starting level, and her sheet opened. The GM's client holds a player to the same (makeAsked).
 * @returns {Promise<Actor|null>}
 */
export const createOneShot = async () => {
  if (!allowed()) return null
  const mine = partyPrincessesOf(game.user)
  if (mine.length) {
    warnOneShotHave(mine.map(a => a.name))
    return null
  }
  // A full party is said before the question (the GM's client reads it again in its queue).
  const full = partyFull()
  if (full) {
    warnPartyFull(full)
    return null
  }
  // Only a plain yes rolls: a closed window answers null (rejectClose false).
  const yes = await foundry.applications.api.DialogV2.confirm({
    window: { title: L('PUMPKINCOACH.Chargen.OneShotTitle'), icon: 'fa-solid fa-wand-magic-sparkles' },
    classes: dialogClasses(null),
    content: `<p>${foundry.utils.escapeHTML(L('PUMPKINCOACH.Chargen.OneShotAsk'))}</p>`,
    rejectClose: false
  })
  if (yes !== true) return null
  return createPrincess({})
}

/**
 * Create a Princess with nothing rolled, in the sheet's creation mode, where each step is rolled
 * or picked by hand (sheet/chargen-mode.mjs). Needs no tables.
 * @param {object} [options]  name, honorific, pronouns, sheet, as for createPrincess
 * @returns {Promise<Actor|null>}
 */
export const createBlankPrincess = async (options = {}) => {
  if (!allowed()) return null
  // One-Shot Character Mode: a player's Princess is rolled whole (createOneShot); the GM's client refuses a blank one too.
  if (oneShotFor()) {
    ui.notifications.warn('PUMPKINCOACH.Chargen.OneShotNoBlank', { localize: true })
    return null
  }
  const honorific = options.honorific ?? L('PUMPKINCOACH.Chargen.Honorific')
  if (viaGm()) return askGm('blank', { ...options, honorific })
  // She would join a full party that has no Gift or godmother left for her (the user's pick, 2026-12-10).
  const full = partyFull()
  if (full) {
    warnPartyFull(full)
    return null
  }
  let actor = null
  try {
    actor = await makeBlank({ ...options, honorific }, ownOwner())
  } catch (err) {
    console.error('Pumpkin Coach | creating a blank Princess failed', err)
    ui.notifications.error('PUMPKINCOACH.Chargen.Failed', { localize: true })
    return null
  }
  if (options.sheet !== false) actor.sheet?.render({ force: true })
  return actor
}

/**
 * How long a player waits for the GM's client: the Princesses asked for before hers (MAKING), then her
 * rolls, her things, her card and her starting levels.
 */
const GM_WAIT = 120000

/** How long a player waits for the Princess made for them to reach their client after the answer. */
const ARRIVAL_WAIT = 5000

/** Resolves with the world actor of this id once this client has it, or null after ARRIVAL_WAIT. */
const arrived = id => new Promise(resolve => {
  const end = Date.now() + ARRIVAL_WAIT
  const look = () => {
    const actor = game.actors.get(id)
    if (actor || Date.now() > end) resolve(actor ?? null)
    else setTimeout(look, 100)
  }
  look()
})

/**
 * A Princess made by the active GM's client (serveCreate), then shown on this client as one made here
 * is: the skipped steps' warning, her dice's moment and her sheet. Null, with a notice, when
 * this user may not ask, no GM is here, the GM's client does not answer, or it refuses.
 */
const askGm = async (kind, options) => {
  // Core's User#query throws at once for a role without Query Users, which read as no answer, "she may
  // have been made" (Foundry review #10): the permission is named first, as giving and Drop name it.
  if (!game.user.hasPermission('QUERY_USER')) {
    ui.notifications.warn('PUMPKINCOACH.Chargen.NoQuery', { format: { permission: game.i18n.localize('PERMISSION.QueryUser') } })
    return null
  }
  const gm = game.users.activeGM
  if (!gm) {
    ui.notifications.warn('PUMPKINCOACH.Chargen.NoGm', { localize: true })
    return null
  }
  let answer = null
  try {
    answer = await queryUser(gm, QUERIES.createPrincess, requestOf({ ...options, kind }), { timeout: GM_WAIT })
  } catch (err) {
    console.warn('Pumpkin Coach | the Game Master did not answer the request for a Princess', err)
    ui.notifications.error('PUMPKINCOACH.Chargen.NoAnswer', { localize: true })
    return null
  }
  if (typeof answer?.id !== 'string') {
    // One-Shot Character Mode's refusal names her: as this client sees her, else as the GM's client did.
    if (answer?.refused === 'oneShotHave') {
      const mine = partyPrincessesOf(game.user).map(a => a.name)
      warnOneShotHave(mine.length ? mine : answer.names)
    } else ui.notifications.warn(refusalKey(answer?.refused), { localize: true })
    return null
  }
  const actor = await arrived(answer.id)
  if (!actor) {
    ui.notifications.error('PUMPKINCOACH.Chargen.NoAnswer', { localize: true })
    return null
  }
  if (kind === 'rolled') {
    if (answer.giftTaken === true) ui.notifications.warn('PUMPKINCOACH.Chargen.GiftTaken', { localize: true })
    warnSkipped(Array.isArray(answer.notes) ? answer.notes : [])
  }
  if (options.sheet !== false) {
    if (kind === 'rolled') await diceGlimpse(typeof answer.card === 'string' ? answer.card : null)
    actor.sheet?.render({ force: true })
  }
  return actor
}

/** The Gifts table's row of this number, as its Gift (a key and the row's first number), or null. */
const giftAt = n => {
  const row = realRows(TABLES.gift).find(r => r.range[0] <= n && n <= r.range[1])
  return row ? { key: giftKeyFor(row.name), n: row.range[0] } : null
}

/** Whether the Gifts table's row of this number is one the GM switched off, or no row at all. */
const giftUnoffered = n => {
  const gift = giftAt(n)
  return !gift || giftIsOff(gift)
}

/** Whether the Gifts table's row of this number is one another Princess of the party has (party-taken.mjs). */
const giftTakenAt = (taken, n) => {
  const gift = giftAt(n)
  return Boolean(gift && takenGift(taken?.gift, gift))
}

/**
 * A Princess asked for by another user, made on the active GM's client (askGm asks; registered in
 * main.mjs): a player's, or a Game Master's from a tab that is not the active GM's. Who asked is the
 * server's word (the query's `user`), never the payload's, and the payload is rebuilt (request.mjs
 * requestOf): she is made only while creation is on, and for a player only while players' creation is
 * on, owned by the player who asked alone (a GM's own by none). A Gift the GM switched off is rolled for
 * instead, as the picker never offers one, and so is one another Princess of the party has
 * (makePrincess); a full party refuses her (partyFull). Answers `{ id, card, notes, giftTaken }`, or
 * `{ refused }` naming a REFUSALS key.
 *
 * One at a time for each user (Foundry review #10: each ask made a Princess at once, as many as were
 * sent): one whose last ask is still being made is refused as `busy` (one who gave up waiting and asked
 * again is told she is on her way). Their rolls then wait their turn in the one queue (MAKING), which
 * is over all of this Game Master's tabs, as `busy` is not: a second ask answered by another tab is
 * made after the first, and in One-Shot Character Mode is refused there.
 */
export const serveCreate = async (data, { user } = {}) => {
  if (!game.user.isGM || !user) return { refused: 'failed' }
  if (!chargenEnabled()) return { refused: 'off' }
  if (!user.isGM && !playersMayCreate()) return { refused: 'notAllowed' }
  const key = `create-princess:${user.id}`
  if (queued(key)) return { refused: 'busy' }
  return serial(key, () => makeAsked(data, user))
}

/**
 * The writes the GM's client makes for a player who asked: no part of an Undo this client may be
 * recording in that moment (chat/undo.mjs records every write it makes while one is open, unless the
 * write carries `pcUndo`), so the GM's Undo of their own card cannot take her card or her levels back
 * (Foundry review #10). Her actor and the things made with it are no Undo's: it records no actor's
 * creation, and core runs no createItem hook for things made inside an actor's creation. A fresh object
 * each time: Foundry writes into the options it is given.
 */
const SERVED = () => ({ pcUndo: true })

/**
 * serveCreate's work, once the asker is let through: the request rebuilt, then she is made. One-Shot Character Mode
 * Princesses (oneShotFor) holds a player to one in the Party folder, rolled whole: a typed name,
 * pronouns or Gift is left out, and a blank one is refused (the user's ask, 2026-12-09). Whether the
 * player has one already is read in the queue, after the Princesses asked for before.
 */
const makeAsked = async (data, user) => {
  const request = requestOf(data)
  const oneShot = oneShotFor(user)
  if (oneShot && request.kind === 'blank') return { refused: 'oneShot' }
  const owner = user.isGM ? null : user.id
  const honorific = request.honorific ?? L('PUMPKINCOACH.Chargen.Honorific')
  const options = oneShot
    ? { honorific }
    : {
        name: request.name || undefined,
        honorific,
        pronouns: request.pronouns || undefined,
        ...(request.gift && !giftUnoffered(request.gift) ? { gift: request.gift } : {})
      }
  try {
    if (request.kind === 'blank') {
      const full = partyFull()
      if (full) return { refused: fullRefusal(full) }
      return { id: (await makeBlank(options, owner)).id }
    }
    if (missingTables().length === ALL_TABLES.length) return { refused: 'noTables' }
    const made = await inTurn(MAKING, () => {
      const mine = oneShot ? partyPrincessesOf(user) : []
      return mine.length ? { have: mine.map(a => a.name) } : makePrincess(options, owner, { warn: false, operation: SERVED() })
    })
    if (made.have) return { refused: 'oneShotHave', names: made.have }
    if (made.full) return { refused: fullRefusal(made.full) }
    // Her levels wait for no one else: they change nothing the next Princess's rolls compare.
    await startLevels(made.actor, SERVED())
    return { id: made.actor.id, card: made.card?.id ?? null, notes: made.notes.map(n => ({ key: n.key, table: n.table ?? null })), giftTaken: made.giftTaken }
  } catch (err) {
    console.error(`Pumpkin Coach | the Princess ${user.name} asked for could not be made`, err)
    return { refused: 'failed' }
  }
}
