/**
 * What a Mishap asks of her that the system can do for her, as pure functions tested in Node
 * (docs/design.md, Mishap follow-ups). The catalogue says it by Gift and doubled face, in numbers
 * and keys only (rulebook/gifts.mjs `mishaps`, and the Magic Mishaps spec's); the words stay the
 * GM's table's.
 *
 * A face's spec may hold: `damage` ('d4', or 'sum' for the roll's own total), with `nearby` when
 * those around her take it too and `test` when a Virtue test avoids it; `heal` (a die); `ailment`
 * (its key); `curse` ('random', or a row of the Curses table); `wounded`; `spell` (a random one).
 */

/** The kinds of follow-up, in the order a card shows them. */
export const FOLLOW_KINDS = ['damage', 'heal', 'ailment', 'curse', 'wounded', 'spell']

const dieFormula = die => (/^d\d+$/.test(String(die)) ? `1${die}` : null)

/**
 * The follow-ups of one doubled face: a list of { kind, … }, empty when its Mishap asks nothing the
 * system does.
 * @param {object|undefined} spec  the face's spec
 * @param {{sum?: number, dice?: number}} [roll]  the roll that doubled: its total and how many dice
 */
export const followUps = (spec, { sum = 0, dice = 0 } = {}) => {
  if (!spec || typeof spec !== 'object') return []
  const out = []
  if (spec.damage) {
    const formula = spec.damage === 'sum' ? String(Math.max(0, Math.round(Number(sum) || 0))) : dieFormula(spec.damage)
    if (formula) out.push({ kind: 'damage', formula, ...(spec.nearby ? { nearby: true } : {}), ...(spec.test ? { test: spec.test } : {}) })
  }
  if (spec.heal && dieFormula(spec.heal)) out.push({ kind: 'heal', formula: dieFormula(spec.heal) })
  if (spec.ailment) out.push({ kind: 'ailment', ailment: spec.ailment })
  if (spec.curse === 'random') out.push({ kind: 'curse' })
  else if (Number.isInteger(spec.curse) && spec.curse > 0) out.push({ kind: 'curse', row: spec.curse })
  if (spec.wounded) out.push({ kind: 'wounded' })
  if (spec.spell) out.push({ kind: 'spell', sum: Number(sum) || 0, dice: Number(dice) || 0 })
  return out
}

/**
 * Every follow-up of a roll's doubled faces, each with its face and its Mishap's name (the GM's
 * table's, '' when it is not built), as the message keeps them.
 * @param {Record<number, object>|null|undefined} mishaps  the Gift's (or magic's) spec by face
 * @param {Array<{face: number, mishap?: {name?: string}|null}>} doubled  the roll's Mishaps
 * @param {{sum?: number}} [roll]
 */
export const rollFollowUps = (mishaps, doubled, roll = {}) =>
  (doubled ?? []).flatMap(({ face, mishap }) => followUps(mishaps?.[face], roll).map(f => ({ face, name: String(mishap?.name ?? ''), ...f })))
