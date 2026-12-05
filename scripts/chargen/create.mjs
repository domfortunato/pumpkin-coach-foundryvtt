/* global CONFIG, CONST, Roll, document, game, ui */
/**
 * The generator on Foundry: the GM's world tables and Foundry's dice as the procedure's services
 * (princess.mjs), the record as a Princess actor with its items (fields.mjs), a chat card of every
 * roll whispered to the GM and the owners, and the sheet opened. Everything is written through the
 * Document API, never through a sheet (docs/design.md, Design decisions). A blank Princess
 * is the same actor with nothing rolled, opened in the sheet's creation mode.
 */
import { orderItems } from './order.mjs'
import { SYSTEM_ID, SETTINGS } from '../constants.mjs'
import { worldTable } from '../rulebook/world-tables.mjs'
import { actorData, blankRecord, itemData } from './fields.mjs'
import { rollPrincess } from './princess.mjs'
import { ALL_TABLES } from './rules.mjs'
import { i18nHere, noteLine, whisperCard } from '../sheet/roll-cards.mjs'
import { randomPortraitData } from '../portraits/set-portrait.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const version = () => game.system?.version ?? null

/** The feature's own switch. */
export const chargenEnabled = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.chargen))
/** Whether the GM lets players create, and use the sheet's creation mode on their own Princesses. */
export const playersMayCreate = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.playerChargen))
/** Who may create: the GM always; a player when the GM allows it and core lets them create actors. */
export const canGenerate = () => chargenEnabled() && (game.user.isGM || (playersMayCreate() && game.user.can('ACTOR_CREATE')))

/** The language file's texts the record's patches need (fields.mjs), so that file stays pure. */
export const strings = () => ({
  unnamed: L('PUMPKINCOACH.Chargen.Unnamed'),
  nameForm: d => F('PUMPKINCOACH.Chargen.NameForm', d),
  dressedLike: d => F('PUMPKINCOACH.Chargen.DressedLike', d),
  armorItem: d => F('PUMPKINCOACH.Chargen.ArmorItem', d),
  list: items => game.i18n.getListFormatter({ type: 'unit' }).format(items),
  times: d => F('PUMPKINCOACH.Chargen.Times', d)
})

/** HTML to plain text, whitespace squeezed; one paragraph's end and the next one's start read as a space. */
export const plainText = html => {
  const div = document.createElement('div')
  div.innerHTML = String(html ?? '').replace(/<\/(?:p|div|li|h[1-6])>|<br\s*\/?>/gi, '$& ')
  return div.textContent.replace(/\s+/g, ' ').trim()
}

/** A TableResult's name: a GM's row with a description but no name reads its description as its name. */
export const resultName = r => r.name?.trim() || plainText(r.description)
/** Whether a TableResult is a row at all: one with a name or a description. */
export const isRealResult = r => Boolean(resultName(r))
/** A TableResult as the procedure's row. A GM's row with a description but no name reads as its name. */
export const rowOf = r => {
  const name = r.name?.trim()
  return name
    ? { name, description: plainText(r.description), range: r.range }
    : { name: plainText(r.description), description: '', range: r.range }
}
const realResults = name => {
  const table = worldTable(name)
  return table ? [table, table.results.filter(isRealResult)] : [null, []]
}

/** The tables the generator looks up that this world does not have yet. */
export const missingTables = () => ALL_TABLES.filter(n => !realResults(n)[1].length)

/**
 * The generator's dice are its own, never the user's manual dice entry (Configure Dice), which
 * would ask for every die of every step.
 */
export const foundryRoll = async formula => {
  const r = await new Roll(formula).evaluate({ allowInteractive: false })
  return { total: r.total, dice: r.dice.flatMap(d => d.results.map(x => x.result)) }
}

const warnedFormulas = new Set()

/** The table's formula, or one die over its rows when the GM's formula is one the dice cannot read (said once). */
const formulaOf = (table, real) => {
  const own = String(table.formula ?? '').trim()
  if (own && Roll.validate(own)) return own
  const fallback = `1d${Math.max(...real.map(r => r.range[1]))}`
  if (own && !warnedFormulas.has(table.id)) {
    warnedFormulas.add(table.id)
    ui.notifications.warn('PUMPKINCOACH.Chargen.BadFormula', { format: { table: table.name, formula: own, fallback } })
  }
  return fallback
}

/** The procedure's services over this world's tables. */
export const worldServices = () => ({
  roll: foundryRoll,
  random: n => Math.floor(CONFIG.Dice.randomUniform() * n),
  rows: name => {
    const [, real] = realResults(name)
    return real.length ? real.map(rowOf) : null
  },
  // Our own roll on the table's formula rather than RollTable#draw, which posts to chat and marks
  // results drawn. A roll that lands in a gap of a GM's table takes a row at random.
  draw: async (name, { value } = {}) => {
    const [table, real] = realResults(name)
    if (!real.length) return null
    const given = Number.isInteger(value)
    const total = given ? value : (await new Roll(formulaOf(table, real)).evaluate({ allowInteractive: false })).total
    // By range alone: a row the GM's own Draw marked drawn is still a row of the table.
    const hit = real.find(r => total >= r.range[0] && total <= r.range[1]) ?? (given ? null : real[Math.floor(CONFIG.Dice.randomUniform() * real.length)])
    return hit ? { ...rowOf(hit), total } : null
  }
})

/** A note of a skipped step, as the card and the warning say it (sheet/roll-cards.mjs). */
const noteText = n => noteLine(n, i18nHere())

/** A step's facts as the card keeps them: keys, numbers and the GM's own words, never the system's. */
const stepFacts = s => ({ key: s.key, text: s.text ?? null, roll: s.roll ?? null, formula: s.formula ?? null, dice: s.dice ?? [], chosen: s.chosen ?? null, table: s.table ?? null })

/**
 * The card of some steps and notes, whispered to the GM and the actor's owners (whisper.mjs says when
 * to fewer); `mode` titles it as creation mode's. It keeps its facts and each reader draws it in
 * their own language (sheet/roll-cards.mjs).
 */
const postCard = async (actor, { notes = [] }, steps, { mode = false } = {}) => whisperCard(actor, 'chargen-card', {
  title: mode ? 'mode' : 'card',
  name: actor.name,
  steps: steps.map(stepFacts),
  notes: notes.map(n => ({ key: n.key, table: n.table ?? null }))
}, { chargen: { actorId: actor.id } })

/**
 * What a roll gave, for the generator and the sheet's creation mode alike: a warning for the steps a
 * missing table skipped, then the card of the steps, whispered (`mode` titles it as creation mode's).
 */
export const reportSteps = async (actor, notes, steps, { mode = false } = {}) => {
  if (notes.length) ui.notifications.warn('PUMPKINCOACH.Chargen.Skipped', { format: { list: notes.map(noteText).join(' ') } })
  // The step is written by now: a card the server refuses must not read as the step failing.
  if (steps.length) await postCard(actor, { notes }, steps, { mode }).catch(err => console.warn('Pumpkin Coach | the creation card could not be posted', err))
}

/** Whether this user may create at all, said in a notice when not. */
const allowed = () => {
  if (canGenerate()) return true
  ui.notifications.warn(chargenEnabled() ? 'PUMPKINCOACH.Chargen.NotAllowed' : 'PUMPKINCOACH.Chargen.Off', { localize: true })
  return false
}

/** A player's Princess is the player's own. */
const ownership = () => (game.user.isGM ? {} : { ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE, [game.user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } })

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
  if (missingTables().length === ALL_TABLES.length) {
    ui.notifications.warn('PUMPKINCOACH.Chargen.NoTables', { localize: true })
    return null
  }
  const honorific = options.honorific ?? L('PUMPKINCOACH.Chargen.Honorific')
  let actor = null
  try {
    const { record, steps } = await rollPrincess(worldServices(), { ...options, honorific })
    const data = { ...actorData(record, strings(), { version: version() }), ...ownership() }
    // The actor and her items in one write: a failure leaves no Princess without her things.
    // Her things in Air Bladder's order: weapons, then armor and shields, then the rest as rolled (order.mjs).
    const items = orderItems(itemData(record.items, strings())).map(({ item, sort }) => ({ ...item, sort }))
    // A portrait picked for her too (portraits/set-portrait.mjs; the maintainer's ask, 2026-12-04).
    actor = await CONFIG.Actor.documentClass.create({ ...foundry.utils.mergeObject(randomPortraitData(), data, { inplace: false }), items })
    // She is made: a card the server refuses is said in the console, not as a failure to create her.
    await reportSteps(actor, record.notes, steps)
  } catch (err) {
    console.error('Pumpkin Coach | creating a Princess failed', err)
    ui.notifications.error('PUMPKINCOACH.Chargen.Failed', { localize: true })
    return actor
  }
  if (options.sheet !== false) actor.sheet?.render({ force: true })
  return actor
}

/**
 * Create a Princess with nothing rolled, in the sheet's creation mode, where each step is rolled
 * or picked by hand (sheet/chargen-mode.mjs). Needs no tables.
 * @param {object} [options]  name, honorific, pronouns, sheet, as for createPrincess
 * @returns {Promise<Actor|null>}
 */
export const createBlankPrincess = async (options = {}) => {
  if (!allowed()) return null
  const record = blankRecord({
    honorific: options.honorific ?? L('PUMPKINCOACH.Chargen.Honorific'),
    pronouns: options.pronouns ?? '',
    first: String(options.name ?? '').trim() || null
  })
  let actor = null
  try {
    const data = { ...actorData(record, strings(), { version: version(), mode: true, handBuilt: true }), ...ownership() }
    actor = await CONFIG.Actor.documentClass.create(data)
  } catch (err) {
    console.error('Pumpkin Coach | creating a blank Princess failed', err)
    ui.notifications.error('PUMPKINCOACH.Chargen.Failed', { localize: true })
    return null
  }
  if (options.sheet !== false) actor.sheet?.render({ force: true })
  return actor
}
