/**
 * Damage, Wounds and first aid as the core book has them (its Fighting and Wounds pages), as pure
 * functions tested in Node (docs/design.md, Damage and Wounds). No words of the book here: the
 * Wounded table's rows are the GM's, and what a row does to her is told by its number.
 */

const whole = n => Math.max(0, Math.round(Number(n) || 0))

/**
 * What a hit takes off her Heart Points: her Armor comes off damage from a physical source, unless
 * the hit ignores it (a natural 20 on her defence).
 * @param {{amount: number, armor?: number, physical?: boolean, ignoreArmor?: boolean}} hit
 * @returns {{raw: number, armor: number, taken: number}}  the damage dealt, the Armor that counted, the damage taken
 */
export const damageTaken = ({ amount, armor = 0, physical = true, ignoreArmor = false }) => {
  const raw = whole(amount)
  const armored = physical && !ignoreArmor ? Math.min(raw, whole(armor)) : 0
  return { raw, armor: armored, taken: raw - armored }
}

/**
 * Her Heart Points after damage taken, and what follows: `wounded`, she fell to 0 from above it;
 * `trauma`, the damage taken was at least double her maximum, which marks a Trauma in place of the
 * Wounded roll (docs/design.md, Damage and Wounds: the maintainer's ruling on a hit of exactly double).
 * @param {{hp: number, max: number, taken: number}} state
 * @returns {{hp: number, wounded: boolean, trauma: boolean}}
 */
export const afterDamage = ({ hp, max, taken }) => {
  const before = whole(hp)
  const lost = whole(taken)
  const now = Math.max(0, before - lost)
  const top = whole(max)
  return { hp: now, wounded: lost > 0 && before > 0 && now === 0, trauma: lost > 0 && top > 0 && lost >= top * 2 }
}

/** The Ailment that weighs on each Virtue's tests. */
export const AILMENT_OF = { resolve: 'weary', grace: 'woozy', wits: 'befuddled' }

/** The first Trauma box not yet marked, or null when all are. */
export const nextTrauma = (trauma, keys) => keys.find(k => !trauma?.[k]) ?? null

/** The Wounded table, by the catalogue's name. */
export const WOUNDED_TABLE = 'Wounded'

/**
 * What a row of the Wounded table does that the sheet can mark (rulebook/catalogue.mjs gives the
 * rows' numbers): the Ailments it brings and whether it marks a Trauma. A row not listed changes
 * nothing the sheet keeps; its words say the rest.
 * @param {Record<number, {ailments?: string[], trauma?: boolean}>} effects
 * @param {number} row
 */
export const woundEffects = (effects, row) => {
  const e = effects?.[row] ?? {}
  return { ailments: [...(e.ailments ?? [])], trauma: Boolean(e.trauma) }
}

/**
 * Whether a write takes her Heart Points from above 0 to 0, however it is made (a hit, the sheet's
 * bar, a typed value, the token's bar): she falls, and a Wounded roll is owed (the user's
 * ruling, 2026-12-07). `after` undefined: the write leaves her Heart Points alone.
 */
export const fellToZero = (before, after) => after !== undefined && after !== null && whole(before) > 0 && whole(after) === 0

/**
 * Her wounds as her sheet lists them, reminders only (the user's ruling, 2026-12-07: a wound's later
 * changes are made by hand): each stored row in order, a row twice listed twice, with the GM's table
 * row's name and words (`rows`, worldServices().rows: { name, description, range }), or `unnamed(n)`
 * when the table has no such row. `index` is its place in the stored list, for its removal.
 */
export const woundList = (rows, stored, unnamed = n => String(n)) => [...(stored ?? [])].map((value, index) => {
  const row = Number(value)
  const hit = (rows ?? []).find(r => Number(r.range?.[0]) === row)
  return { index, row, name: hit?.name || unnamed(row), text: hit?.description ?? '' }
})

/**
 * Which of her wounds a cross takes off, read from her list as it is now (Foundry review #8): the one
 * at `index` while it is still the row the cross was drawn for, else the first wound of that row, else
 * none (-1). Her list may have changed since her sheet was drawn: a double click, a second cross
 * pressed fast, a Rest or a Wounded roll landing.
 * @param {number[]} list  her wounds, as stored
 * @param {number|string} index  the wound's place when the cross was drawn
 * @param {number|string} row  its row then
 * @returns {number}
 */
export const woundToRemove = (list, index, row) => {
  const wounds = [...(list ?? [])].map(Number)
  const want = Number(row)
  if (!Number.isInteger(want)) return -1
  const i = Math.trunc(Number(index))
  return i >= 0 && i < wounds.length && wounds[i] === want ? i : wounds.indexOf(want)
}

/** Whether any of her wounds ends only at a Rest in a homely place, so the Rest asks whether it is one. */
export const needsHomely = (effects, wounds) => [...(wounds ?? [])].some(r => (effects?.[Number(r)]?.ends ?? []).includes('homely'))

/**
 * What her Rest or her Picnic ends of her wounds (the user's ruling, 2026-12-07; rulebook/catalogue.mjs,
 * the Wounded spec's `effects[row].ends`: 'rest', 'picnic', or 'homely', a Rest the dialog's box says
 * is in a homely place). `kind` 'rest' or 'picnic'. Returns the wounds kept (in order), the rows
 * ended, and the Ailments to end: those of the wounds ended that no wound kept still brings.
 * @returns {{kept: number[], ended: number[], ailments: string[]}}
 */
export const restEnds = ({ effects, wounds, kind, homely = false }) => {
  const ends = row => {
    const e = effects?.[row]?.ends ?? []
    return e.includes(kind) || (kind === 'rest' && homely && e.includes('homely'))
  }
  const kept = []
  const ended = []
  for (const value of wounds ?? []) (ends(Number(value)) ? ended : kept).push(Number(value))
  const still = new Set(kept.flatMap(r => effects?.[r]?.ailments ?? []))
  const ailments = [...new Set(ended.flatMap(r => effects?.[r]?.ailments ?? []))].filter(a => !still.has(a))
  return { kept, ended, ailments }
}

/** Whether first aid may be tried on her: she is at 0 Heart Points and has a maximum to come back to. */
export const canFirstAid = ({ hp, max }) => whole(max) > 0 && whole(hp) === 0

/**
 * The damage a chat card hands out for the Game Master's Apply, or null (docs/design.md, Damage and
 * Wounds): a damage card's roll; an item's die rolled by anyone who is not a Princess (a monster's
 * attack); an attack that hit, its damage roll after the d20 (a Princess's too: the user's ask,
 * 2026-12-06). A Princess's own item roll hands out nothing: her thing's die is hers to use.
 * @param {{name?: string, princess?: boolean, hit?: boolean, totals?: number[]}} card  the card's name,
 *   whether it speaks as a Princess, whether its attack hit, its rolls' totals in order
 * @returns {number|null}
 */
export const cardDamage = ({ name, princess = false, hit = false, totals = [] } = {}) => {
  const at = i => Number.isFinite(Number(totals[i])) && totals[i] !== null ? Number(totals[i]) : null
  if (name === 'damage' || (name === 'item-roll' && !princess)) return at(0)
  if (name === 'attack' && hit) return at(1)
  return null
}

/**
 * The Ailment that gives a Virtue's tests disadvantage, if she has it: each Ailment weighs on one Virtue.
 * @param {Record<string, string>} byVirtue  the Ailment of each Virtue
 * @param {Record<string, boolean>} ailments  hers, as stored
 * @param {string} virtue
 * @returns {string|null}
 */
export const ailmentFor = (byVirtue, ailments, virtue) => {
  const key = byVirtue?.[virtue]
  return key && ailments?.[key] ? key : null
}

/* -------------------------------------------- */
/*  Who a hit may land on                       */
/* -------------------------------------------- */

/** The key of the fold for actors in no folder. */
export const NO_FOLDER = 'none'

/** The key of the fold for those in the combat the Game Master is viewing. */
export const IN_COMBAT = 'combat'

/**
 * What a token's row stands for, the value its tick carries: a Princess's token is her (her actor's
 * id); another character's linked token is its actor (the actor's id); an unlinked token is itself
 * (its uuid), since its changes are its own. Null for anyone else (a pile).
 * @param {{uuid: string, actorId: string, linked: boolean, type: string|null}} token  its actor's type
 * @returns {string|null}
 */
export const targetValueOfToken = token => {
  if (token?.type === 'character') return token.actorId ?? null
  if (token?.type !== 'npc') return null
  return (token.linked ? token.actorId : token.uuid) ?? null
}

/**
 * Who a hit may land on, as the dashboard's Damage page and a damage card's Apply list them (docs/
 * design.md, Damage and Wounds): each Princess, and each token on the scene the Game Master views whose
 * actor is another character, in folds by their actor's Actors folder. Pure: the caller reads the
 * world (sheet/damage-targets.mjs).
 *
 * - A row's `value` is what is hit (targetValueOfToken): a Princess's or a linked token's actor id, an
 *   unlinked token's uuid. A linked token's actor is listed once, at its first token. `token` is the
 *   uuid of the token the row lights on the map, null for a Princess.
 * - Tokens of one name are numbered in their order on the scene (`numbered`); a token the GM renamed
 *   goes by its own name.
 * - A fold is a folder with a row in it, its `path` the folder's names from the top (null for no
 *   folder). The Party folder first, then by path, the actors in no folder last; names within.
 * - Before them all, the In combat fold (`combat: true`, the user's ask, 2026-12-07): the rows of
 *   those in the combat viewed, in the tracker's order, each once. A row there is the same row as in
 *   its folder's fold, the same value and name, so the list ticks both together. Only rows already
 *   listed, so another character whose token is on a scene other than the one viewed is left out
 *   there too; a Princess is listed wherever her token is, as she is in her folder's fold.
 * @param {object} world
 * @param {{id: string, name: string, folder: string|null}[]} [world.princesses]
 * @param {{uuid: string, name: string, actorId: string, linked: boolean, type: string|null, folder: string|null}[]} [world.tokens]
 *   the viewed scene's tokens in their order on it, each with its actor's type and folder
 * @param {{uuid: string|null, actorId: string, linked: boolean, type: string|null}[]} [world.combatants]
 *   the combat's combatants in the tracker's order, each as its token (targetValueOfToken)
 * @param {{id: string, name: string, parent: string|null}[]} [world.folders]  the Actors folders
 * @param {string|null} [world.party]  the Party folder's id
 * @param {string} [world.lang]
 * @param {(name: string, n: number) => string} [world.numbered]  a copy's name with its number
 * @returns {{key: string, path: string|null, party: boolean, combat?: true, rows: {value: string, name: string, token: string|null}[]}[]}
 */
export const damageTargetGroups = ({ princesses = [], tokens = [], combatants = [], folders = [], party = null, lang, numbered = (name, n) => `${name} ${n}` } = {}) => {
  const linked = new Set()
  const others = []
  for (const t of tokens) {
    const value = t?.type === 'npc' ? targetValueOfToken(t) : null
    if (!value) continue
    if (t.linked) {
      if (linked.has(t.actorId)) continue
      linked.add(t.actorId)
    }
    others.push({ value, name: String(t.name ?? '').trim(), token: t.uuid, folder: t.folder ?? null })
  }
  const copies = new Map()
  for (const o of others) copies.set(o.name, (copies.get(o.name) ?? 0) + 1)
  const counted = new Map()
  for (const o of others) {
    if (copies.get(o.name) < 2) continue
    counted.set(o.name, (counted.get(o.name) ?? 0) + 1)
    o.name = numbered(o.name, counted.get(o.name))
  }
  const byId = new Map(folders.map(f => [f.id, f]))
  const pathOf = id => {
    const names = []
    const passed = new Set()
    for (let f = byId.get(id); f && !passed.has(f.id); f = byId.get(f.parent)) {
      passed.add(f.id)
      names.unshift(String(f.name ?? ''))
    }
    return names.join(' / ')
  }
  const groups = new Map()
  const rows = [...princesses.map(a => ({ value: a.id, name: String(a.name ?? ''), token: null, folder: a.folder ?? null })), ...others]
  for (const { folder, ...row } of rows) {
    const key = folder && byId.has(folder) ? folder : NO_FOLDER
    if (!groups.has(key)) groups.set(key, { key, path: key === NO_FOLDER ? null : pathOf(key), party: key !== NO_FOLDER && key === party, rows: [] })
    groups.get(key).rows.push(row)
  }
  const byName = (a, b) => String(a).localeCompare(String(b), lang, { numeric: true })
  for (const g of groups.values()) g.rows.sort((a, b) => byName(a.name, b.name))
  const rank = g => (g.party ? 0 : g.path === null ? 2 : 1)
  const folds = [...groups.values()].sort((a, b) => rank(a) - rank(b) || byName(a.path ?? '', b.path ?? ''))
  const listed = new Map(folds.flatMap(g => g.rows.map(r => [r.value, r])))
  const fighting = new Map()
  for (const c of combatants) {
    const value = targetValueOfToken(c)
    if (value && listed.has(value) && !fighting.has(value)) fighting.set(value, { ...listed.get(value) })
  }
  return fighting.size ? [{ key: IN_COMBAT, path: null, party: false, combat: true, rows: [...fighting.values()] }, ...folds] : folds
}

/* -------------------------------------------- */
/*  A test before the damage (sheet/defend.mjs)  */
/* -------------------------------------------- */

/** The Virtues a defend card may ask a Princess to test (GRACE first, the core book's against a blow); anyone else tests their SAVE. */
export const DEFEND_VIRTUES = ['grace', 'resolve', 'wits']

/** What a success on that test does: no damage (the core book's attacks) or half (its blasts and breath). */
export const ON_SUCCESS = ['none', 'half']

/**
 * The Virtue a Princess tests against a spell (the core book's spell list gives one for each): the
 * spell's Save word read as a Virtue, GRACE when it names none (a Gift ability names none).
 */
export const saveVirtueOf = save => DEFEND_VIRTUES.find(v => new RegExp(`\\b${v}\\b`, 'i').test(String(save ?? ''))) ?? DEFEND_VIRTUES[0]

/** The word that says an ability or a spell deals damage, in the GM's own table's words. */
const DAMAGE_WORD = /\bdamage\b/i

/**
 * The damage a Gift Dice card for an ability, or a spell's card, hands to the GM's Apply (the user's
 * ask, 2026-12-08; sheet/area-damage.mjs): its [SUM], when its words (the GM's table's) mention
 * damage; else null. A Gift Dice card keeps its sum; a spell's is its roll's total.
 * @param {{name?: string, data?: object, total?: number|null}} card  the card's name, its facts, its roll's total
 * @returns {number|null}
 */
export const areaDamage = ({ name, data, total = null } = {}) => {
  const text = name === 'gift-dice' ? data?.ability?.text : name === 'spell' ? data?.text : null
  if (!text || !DAMAGE_WORD.test(String(text))) return null
  const sum = name === 'gift-dice' ? data?.sum ?? total : total
  return sum == null || !Number.isFinite(Number(sum)) ? null : whole(sum)
}

/** Half of a hit, rounded down (the maintainer's call, 2026-12-08: the book does not say). */
export const halfDamage = n => Math.floor(whole(n) / 2)

/**
 * What a target's test makes of the damage rolled: a failure takes all of it, past her Armor on a
 * natural 20 (the core book's Fighting page); a success takes half, rounded down, or nothing, as the
 * card asked. Armor comes off what is dealt afterwards (damageTaken): half first, then Armor.
 * @param {{success: boolean, natural?: number|null}} result
 * @param {{amount: number, onSuccess?: string}} hit
 * @returns {{amount: number, half: boolean, avoided: boolean, ignoreArmor: boolean}}
 */
export const defendHit = (result, { amount, onSuccess = 'none' } = {}) => {
  if (result?.success) {
    return onSuccess === 'half'
      ? { amount: halfDamage(amount), half: true, avoided: false, ignoreArmor: false }
      : { amount: 0, half: false, avoided: true, ignoreArmor: false }
  }
  return { amount: whole(amount), half: false, avoided: false, ignoreArmor: Number(result?.natural) === 20 }
}

/**
 * A defend card's rows as they stand: each target with its `result` and its `hit`, kept by the row's number in
 * `results` and `hits`, each under a path of its own (Foundry review #13). They were kept in the rows' one
 * list, a single value to the card's Undo, so a later test or Apply on another row left an undone Apply's row
 * spent, and two clients writing two rows wrote over each other. A card posted before has them in its rows.
 * @param {{targets?: object[], results?: object, hits?: object}} data  the card's facts
 * @returns {object[]}
 */
export const defendRows = data => (Array.isArray(data?.targets) ? data.targets : []).map((t, i) => ({
  ...t,
  result: (data.results && i in data.results ? data.results[i] : t?.result) ?? null,
  hit: (data.hits && i in data.hits ? data.hits[i] : t?.hit) ?? null
}))

/** The state of a row on a defend card: hit once dealt with, else passed or failed once tested, else waiting. */
export const defendState = target => target?.hit ? 'hit' : target?.result ? (target.result.success ? 'passed' : 'failed') : 'waiting'

/**
 * The rows the next Apply deals with, `now` (tested, not yet dealt with), and of them `dice`, the
 * ones whose hit needs the damage rolled: all but a success that takes nothing. And `gone`, the rows
 * still waiting whose target is no longer here (`here(id)` false: a token cleared from the map): no
 * test can reach them, so the Apply marks them gone and the card can be done (Foundry review #9).
 */
export const defendPending = (targets, onSuccess, here = () => true) => {
  const rows = Array.isArray(targets) ? targets : []
  const now = rows.filter(t => t?.result && !t.hit)
  return { now, dice: now.filter(t => !(t.result.success && onSuccess !== 'half')), gone: rows.filter(t => t && !t.result && !t.hit && !here(t.id)) }
}

/**
 * The number of a defend card's row that waits again once a test card read onto it is deleted (Foundry review
 * #9): the row, while it still holds that very test and has not been dealt with; -1 when nothing changes.
 * A friend's Heart Die posts the test again before it deletes the old card, and the new card is read
 * onto the row first, so the row no longer holds the old one by then.
 * @param {object[]} targets  the card's rows
 * @param {string} target  the row the deleted test was tagged for
 * @param {string} testId  the deleted test card's id
 * @returns {number}
 */
export const forgetTest = (targets, target, testId) => {
  const rows = Array.isArray(targets) ? targets : []
  const i = rows.findIndex(t => t?.id === target)
  const row = rows[i]
  return !row || row.hit || !testId || row.result?.testId !== testId ? -1 : i
}

/**
 * The test a defend row keeps, or null to keep what it has. The first test for a row is kept; a later
 * one only as the same roll with more friends' Heart Dice on it (heart-help-card.mjs posts the test
 * again with the help: the same d20, a die more), and nothing once the row was dealt with. A second
 * roll of the test is not taken: one test each.
 * @param {object|null} kept  what the row has, { raw, natural, helps, ... }
 * @param {object|null} incoming  the test card's facts, the same shape
 * @param {{hit?: boolean}} [row]
 */
export const keptResult = (kept, incoming, { hit = false } = {}) => {
  if (hit || !incoming) return null
  if (!kept) return incoming
  const sameRoll = Number(kept.raw) === Number(incoming.raw) && (Number(kept.natural) || null) === (Number(incoming.natural) || null)
  return sameRoll && Number(incoming.helps) > Number(kept.helps) ? incoming : null
}
