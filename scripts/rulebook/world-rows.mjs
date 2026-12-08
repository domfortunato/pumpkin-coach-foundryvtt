/* global CONFIG, Roll, document, ui */
/**
 * A world table's rows and draws on Foundry's dice: the generator's services (chargen/princess.mjs
 * takes them), which the sheet, the market and the monsters read too. A draw is the system's own
 * roll on the table's formula, never RollTable#draw; its row is found by range alone; a formula the
 * dice cannot read is rolled as one die over the rows, the GM told once (docs/design.md, The
 * generator). Apart from world-tables.mjs, which is the build.
 */
import { worldTable } from './world-tables.mjs'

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

/** A world table's rows that are rows at all (isRealResult); none while the table is not built. */
export const realRows = name => realResults(name)[1]

/**
 * The generator's dice are its own, never the user's manual dice entry (Configure Dice), which
 * would ask for every die of every step. `roll` is the Roll itself, for a card that throws it
 * (chargen/fields.mjs thrownRolls): kept off every flag, since a step's facts are copied by name.
 */
export const foundryRoll = async formula => {
  const r = await new Roll(formula).evaluate({ allowInteractive: false })
  return { total: r.total, dice: r.dice.flatMap(d => d.results.map(x => x.result)), roll: r }
}

const warnedFormulas = new Set()

/**
 * The table's formula, or one die over its rows when the GM's formula is one the dice cannot read
 * (said once, unless `warn` is false: the notice is worded for the GM).
 */
const formulaOf = (table, real, { warn = true } = {}) => {
  const own = String(table.formula ?? '').trim()
  if (own && Roll.validate(own)) return own
  const fallback = `1d${Math.max(1, ...real.map(r => Number(r.range?.[1]) || 1))}`
  if (warn && own && !warnedFormulas.has(table.id)) {
    warnedFormulas.add(table.id)
    ui.notifications.warn('PUMPKINCOACH.Chargen.BadFormula', { format: { table: table.name, formula: own, fallback } })
  }
  return fallback
}

/** The row a total lands on, by range alone: a row the GM's own Draw marked drawn is still a row of the table. */
const byRange = (real, total) => real.find(r => total >= r.range[0] && total <= r.range[1])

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
    const hit = byRange(real, total) ?? (given ? null : real[Math.floor(CONFIG.Dice.randomUniform() * real.length)])
    return hit ? { ...rowOf(hit), total } : null
  }
})

/**
 * A roll on a world table that keeps its Roll, for a caller that posts it (the random curse, the
 * Wounded roll): the generator's own roll on the table's formula, never RollTable#draw, the row
 * found by its range alone (docs/design.md, The generator); unlike the generator's draw, a roll in a
 * gap finds no row (docs/design.md, Roll a random curse). `row` is the row's first number. Null
 * while the table is not built; `warn: false` keeps an unreadable formula's fallback silent.
 */
export const rollOnTable = async (name, { warn = true } = {}) => {
  const [table, real] = realResults(name)
  if (!real.length) return null
  const roll = await new Roll(formulaOf(table, real, { warn })).evaluate({ allowInteractive: false })
  const hit = byRange(real, roll.total)
  return { roll, hit: hit ? { ...rowOf(hit), total: roll.total } : null, row: hit ? Number(hit.range[0]) : null }
}
