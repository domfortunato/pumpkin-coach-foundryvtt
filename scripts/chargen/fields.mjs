/**
 * The steps of the rulebook's character creation as fields: what each one draws from, how it rolls
 * (over the services princess.mjs describes), what it writes on the actor, and which items are its.
 * One path serves the generator (every field in the book's order, princess.mjs), the sheet's
 * creation mode (one field at a time, rolled, picked or taken away; sheet/chargen-mode.mjs) and the
 * blank Princess. Pure: no Foundry here, so it is tested in Node. Every word comes from the GM's
 * tables at run time (CLAUDE.md, Content policy).
 *
 * A field is { tables, roll(ctx, options), patch(record, strings), has(record), clear(record),
 * text(record), pick?, dice?, list?, itemSource? }:
 *   tables      the catalogue names it draws from; the first is the one a picker lists
 *   roll        rolls it into ctx.record (ctx from `context`); options.value takes the row at that
 *               number instead of rolling, options.offer the offer of an "X or Y" row
 *   patch       what the record's value writes on the actor, as partial actor data
 *   has         whether the record holds a value for it
 *   clear       takes its value (and its items) out of the record
 *   text        its value in a line, for the Creation page
 *   pick        a row of its table can be picked by hand
 *   dice        the formula of a step that is dice, not a table
 *   list        the step takes the whole table, not a roll on it (the kit)
 *   itemSource  the `flags.pumpkin-coach.source` of the items it gives
 *
 * The record is what the Princess has; `strings` are the language file's texts the patches need
 * (unnamed, nameForm, dressedLike, armorItem), passed in so this stays pure.
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { ARMOR_VALUES } from '../system-fields.mjs'
import { escapeHtml } from '../rulebook/marks.mjs'
import { weaponParts } from '../rulebook/row-shapes.mjs'
import { DICE, TABLES, VIRTUES, VIRTUE_REROLL, armorParts, armorText, bonusColumn, giftItems, giftKeyFor, giftTalents, itemFromText, kitLine, offersOf, shieldName, tidySpaces, virtuesLow } from './rules.mjs'

/** The four personality rows, and the sheet's question each one answers. */
const PERSONALITY = { appearance: 'personalityQuestion1', reputation: 'personalityQuestion2', secret: 'personalityQuestion3', motivation: 'personalityQuestion4' }
/** How many times the bonus item is drawn again when it repeats an item already in the purse. */
const BONUS_TRIES = 5

/**
 * Whether a name is only a default one: core names a new actor after its type ("Princess", or
 * "Princess (2)" when one exists) and the system calls an unnamed one "New Princess". Such a name is
 * no first name, so creation rolls her one (the maintainer's report, 2026-12-02). `defaults` are the
 * plain names in the reader's language.
 */
export const isDefaultName = (name, defaults) => {
  const plain = String(name ?? '').trim().replace(/\s*\(\d+\)$/, '').toLowerCase()
  return !plain || defaults.some(d => String(d ?? '').trim().toLowerCase() === plain)
}

/**
 * Whether a Princess's name is no name: a default one in the reader's language (isDefaultName), or
 * still the very name she was made under when that was a default on the client that made her
 * (`madeAs`, which documents.mjs stamps), whatever language that client spoke. A GM reading in one
 * language took another's default for a chosen name, and Roll the rest never named her (Foundry
 * review #10). A name typed since is hers: it is no longer the one she was made under.
 */
export const isUnnamed = (name, { defaults = [], madeAs = null } = {}) =>
  isDefaultName(name, defaults) || (typeof madeAs === 'string' && madeAs.trim() === String(name ?? '').trim())

/** A record with nothing rolled yet. */
export const blankRecord = ({ honorific = '', pronouns = '', first = null } = {}) => ({
  honorific,
  pronouns,
  first,
  adjective: null,
  place: null,
  realm: null,
  godmother: null,
  gift: null,
  virtues: {},
  hp: null,
  personality: {},
  talent: null,
  clothing: null,
  armor: null,
  items: [],
  notes: []
})

/**
 * The record a Princess carries, whole: the stored one filled out to the blank record's shape, or,
 * for a Princess made before the mode or by hand, a blank one that keeps her name as it is. A
 * default name (core's "Princess" from Create Actor; isUnnamed against `defaults` and `madeAs`) is no
 * name: she is a Princess with the `honorific` and a name to roll. The stored record is cloned first:
 * merge shares arrays, and a step pushing into the record's items must not change the actor's flags.
 */
export const recordFrom = (stored, { name = '', defaults = [], madeAs = null, honorific = '' } = {}) => {
  if (!stored) return isUnnamed(name, { defaults, madeAs }) ? blankRecord({ honorific }) : blankRecord({ first: name || null })
  const record = merge(blankRecord(), JSON.parse(JSON.stringify(stored)))
  if (!Array.isArray(record.items)) record.items = []
  if (!Array.isArray(record.notes)) record.notes = []
  return record
}

/** A row number given by the caller, or undefined to roll. */
const wanted = value => {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : undefined
}

/** How many times a roll is made again when it lands on a row the GM switched off (ctx.take's `skip`). */
export const SKIP_TRIES = 20

/** A name as party uniqueness compares it (chargen/party-taken.mjs): no case, its spaces tidied. */
export const normName = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * Who of the party has a name: the holder `map` keeps for it (chargen/party-taken.mjs: a Map of names,
 * as normName keeps them, to whoever plays her), '' when it keeps none (a Set), or null when no one has it.
 */
export const nameHolder = (map, name) => {
  if (!map?.size || name == null) return null
  const id = normName(name)
  return map.has(id) ? (map.get?.(id) ?? '') : null
}

/** Whether a name is one another Princess of the party has (nameHolder). */
export const takenName = (map, name) => nameHolder(map, name) !== null

/**
 * Who of the party has a Gift ({ key, n }), as nameHolder answers: `map` keeps each by its system key
 * and by "#n", its number in the Gifts table, as the switched-off ones are kept (gift-pick.mjs).
 */
export const giftHolder = (map, { key = null, n = null } = {}) => {
  if (!map?.size) return null
  const id = key && map.has(key) ? key : (n != null && map.has(`#${n}`) ? `#${n}` : null)
  return id == null ? null : (map.get?.(id) ?? '')
}

/** Whether a Gift ({ key, n }) is one another Princess of the party has (giftHolder). */
export const takenGift = (map, gift) => giftHolder(map, gift ?? {}) !== null

/**
 * The procedure's context over the services (roll, draw, rows, random, and the optional giftOff, a
 * Gift the GM switched off: chargen/gift-switch.mjs; virtueDice, the Virtues' formula, the book's
 * by default; virtueReroll, whether three low Virtues are rolled again; godmother, the number of the
 * Fairy Godmother the GM chose for every new Princess, or null: gift-switch.mjs chosenGodmother; taken,
 * what the party's other Princesses have, which the rolls avoid: chargen/party-taken.mjs; see princess.mjs): the
 * record being filled, the steps taken (for the card), the notes of what was skipped, and the
 * helpers the fields roll with. By default the notes are the record's own. `rerolls` counts the
 * times the Virtues were rolled again, so a caller writes all three when they were.
 */
export const context = ({ roll, draw, rows, random, giftOff = () => false, godmother = null, virtueDice = DICE.virtue, virtueReroll = false, taken = null }, record, { steps = [], notes = record.notes } = {}) => {
  const ctx = { record, steps, notes, draw, rows, random, giftOff, godmother, virtueDice, virtueReroll, taken, rerolls: 0 }
  ctx.note = (key, table) => notes.push({ key, table })
  /**
   * Draw a row (or take the one at `value`) and record the step; null, with a note, when the table is
   * not there. A drawn row that `skip` refuses (a Gift the GM switched off, gift-switch.mjs) or `avoid`
   * refuses (what another Princess of the party has, party-taken.mjs) is rolled again, as Air Bladder's
   * pool leaves out a background switched off; past SKIP_TRIES, a row neither refuses is taken at
   * random, and the step shows no roll. When every row is one `avoid` refuses, a repeat is let through
   * (the party has every one), but never a row `skip` refuses; with `hard` (her Gift and her godmother:
   * no repeat ever, the user's pick, 2026-12-10) no row is taken, and the note `${key}Taken` says why.
   * A row taken by `value` is never refused.
   */
  ctx.take = async (key, table, value, { skip, avoid, hard = false } = {}) => {
    const given = wanted(value)
    let row = await draw(table, { value: given })
    let rolled = given == null
    const refuse = skip || avoid ? r => Boolean(skip?.(r) || avoid?.(r)) : null
    if (row && rolled && refuse) {
      for (let i = 0; i < SKIP_TRIES && refuse(row); i++) row = (await draw(table, {})) ?? row
      if (refuse(row)) {
        const all = (await rows(table)) ?? []
        let open = all.filter(r => !refuse(r))
        if (!open.length && hard) {
          ctx.note(`${key}Taken`, table)
          return null
        }
        // Every row taken by the party: the roll stands as a repeat, unless it is one switched off.
        if (!open.length) open = skip?.(row) ? all.filter(r => !skip(r)) : []
        if (open.length) {
          row = (await draw(table, { value: open[random(open.length)].range[0] })) ?? row
          rolled = false
        }
      }
    }
    if (!row) {
      ctx.note(key, table)
      return null
    }
    steps.push({ key, table, roll: rolled ? row.total : null, text: row.name })
    return row
  }
  /**
   * A row that offers two choices: the one at `offer`, else one at random among those `avoid` lets
   * through (an offer the party has: party-taken.mjs), or among both when it lets none; the step shows both.
   */
  ctx.choose = (row, offer, avoid = null) => {
    const offers = offersOf(row.name)
    if (offers.length < 2) return row.name
    let chosen = Number.isInteger(offer) && offers[offer] != null ? offers[offer] : null
    if (chosen == null) {
      const open = avoid ? offers.filter(o => !avoid(o)) : offers
      const from = open.length ? open : offers
      chosen = from[random(from.length)]
    }
    steps.at(-1).chosen = chosen
    return chosen
  }
  ctx.dice = async (key, formula, text = null) => {
    const r = await roll(formula)
    // `thrown`: the Roll itself when Foundry's dice made it (rulebook/world-rows.mjs foundryRoll), for the card's dice.
    steps.push({ key, formula, roll: r.total, dice: r.dice, text, ...(r.roll ? { thrown: r.roll } : {}) })
    return r.total
  }
  /** The record's items of one source, replaced. */
  ctx.replaceItems = (source, items) => {
    record.items = record.items.filter(i => i.source !== source)
    record.items.push(...items)
  }
  return ctx
}

/** The record's items of one source. */
export const itemsOf = (record, source) => (record?.items ?? []).filter(i => i.source === source)
const dropItems = (record, source) => { record.items = record.items.filter(i => i.source !== source) }

/** A text as one paragraph of HTML, or nothing. */
const para = s => (s ? `<p>${escapeHtml(s)}</p>` : '')
/** Items as one line, in the language's words when `s` (create.mjs strings) is given. */
const names = (items, s = {}) => (s.list ?? (a => a.join(', ')))(items.map(i => (i.quantity > 1 ? (s.times?.({ name: i.name, n: i.quantity }) ?? `${i.name} ×${i.quantity}`) : i.name)))
/** A field whose value is its items alone (the kit, the purse, the weapon). */
const itemsField = source => ({
  itemSource: source,
  patch: () => ({}),
  has: r => itemsOf(r, source).length > 0,
  clear: r => dropItems(r, source),
  text: (r, s) => names(itemsOf(r, source), s)
})

/** The Princess's name: her title and first name, "of" her realm when she has one; unnamed until she has a first name. */
export const nameOf = (record, strings) => {
  const named = record.first ? [record.honorific, record.first].filter(Boolean).join(' ') : strings.unnamed
  return tidySpaces(record.realm ? strings.nameForm({ name: named, realm: record.realm }) : named)
}
const realm = record => { record.realm = record.adjective && record.place ? `${record.adjective} ${record.place}` : null }

/**
 * A field that is one roll on one table, its row's name the value. `avoid(ctx)` gives the rows its
 * roll steers clear of (ctx.take's `avoid`), or nothing; `hard`, that it never repeats one (ctx.take).
 */
const tableField = (key, table, { pick = true, set, get, patch, offers = false, avoid, hard = false } = {}) => ({
  tables: [table],
  pick,
  roll: async (ctx, { value, offer } = {}) => {
    const row = await ctx.take(key, table, value, { avoid: avoid?.(ctx) ?? undefined, hard })
    set(ctx.record, row ? (offers ? ctx.choose(row, offer) : row.name) : null, row)
  },
  patch,
  has: r => get(r) != null,
  clear: r => set(r, null, null),
  text: r => String(get(r) ?? '')
})
/**
 * Her realm, an adjective and a place, steers clear of a realm another Princess of the party has (the
 * user's ask, 2026-12-09: the whole realm, so "Pale Tarn" is not "Umber Tarn"): each half avoids the rows
 * that would make one with the other half she has. With neither half yet, nothing is avoided; when every
 * row would, a repeat is let through (ctx.take).
 */
const realmAvoid = (ctx, key) => {
  const set = ctx.taken?.realm
  const other = key === 'adjective' ? ctx.record.place : ctx.record.adjective
  if (!set?.size || !other) return null
  return r => takenName(set, key === 'adjective' ? `${r.name} ${other}` : `${other} ${r.name}`)
}
const namePart = (key, table, { offers = false } = {}) => tableField(key, table, {
  offers,
  set: (r, v) => { r[key] = v; realm(r) },
  get: r => r[key],
  patch: (r, s) => ({ name: nameOf(r, s) }),
  ...(key === 'adjective' || key === 'place' ? { avoid: ctx => realmAvoid(ctx, key) } : {})
})
/**
 * The Virtues rolled again while none is above the line (rules.mjs VIRTUE_REROLL; the virtue-reroll
 * setting), all three each time, as many times as it takes up to the cap. The card keeps only the
 * rolls that were kept: the Virtues' earlier steps go, and one step says how many times they were
 * rolled again. Runs after any Virtue roll that leaves all three set, so in creation mode the roll
 * that completes them rolls the other two again too, whatever the sheet showed.
 */
export const rerollLowVirtues = async ctx => {
  const { record, steps } = ctx
  let tries = 0
  while (virtuesLow(record.virtues) && tries < VIRTUE_REROLL.tries) {
    tries++
    for (let i = steps.length - 1; i >= 0; i--) if (steps[i].formula && VIRTUES.includes(steps[i].key)) steps.splice(i, 1)
    for (const v of VIRTUES) record.virtues[v] = await ctx.dice(v, ctx.virtueDice)
  }
  if (!tries) return
  ctx.rerolls += tries
  const at = steps.findLastIndex(s => s.key === 'rerolled')
  if (at >= 0) steps.splice(at, 1)
  steps.push({ key: 'rerolled', roll: ctx.rerolls })
}

const virtueField = v => ({
  tables: [],
  dice: DICE.virtue,
  virtue: true,
  roll: async ctx => {
    ctx.record.virtues[v] = await ctx.dice(v, ctx.virtueDice)
    if (ctx.virtueReroll) await rerollLowVirtues(ctx)
  },
  patch: r => (r.virtues[v] != null ? { system: { virtues: { [v]: { value: r.virtues[v] } } } } : {}),
  has: r => r.virtues[v] != null,
  clear: r => { r.virtues[v] = null },
  text: r => String(r.virtues[v] ?? '')
})
const personalityField = k => tableField(k, TABLES[k], {
  set: (r, v) => { r.personality[k] = v },
  get: r => r.personality[k],
  patch: r => ({ system: { [PERSONALITY[k]]: para(r.personality[k]) } })
})

/** The Fairy Godmother: a table field whose roll takes the GM's chosen row, when there is one (ctx.godmother). */
const godmotherField = () => {
  const field = tableField('godmother', TABLES.godmother, {
    set: (r, v) => { r.godmother = v },
    get: r => r.godmother,
    patch: r => ({ system: { fairyGodmother: para(r.godmother) } }),
    avoid: ctx => (ctx.taken?.godmother?.size ? r => takenName(ctx.taken.godmother, r.name) : null),
    hard: true
  })
  return { ...field, roll: (ctx, options = {}) => field.roll(ctx, ctx.godmother ? { ...options, value: ctx.godmother } : options) }
}

export const FIELDS = {
  // 1. A name: one roll on each of three columns, read together, unless one was typed. A rolled first
  // name steers clear of one another Princess of the party has (party-taken.mjs): the row's other offer
  // is taken, and a row whose offers are all taken is rolled again.
  first: {
    ...namePart('first', TABLES.first, { offers: true }),
    roll: async (ctx, { typed, value, offer } = {}) => {
      const name = tidySpaces(typed)
      if (name) {
        ctx.record.first = name
        return
      }
      const set = ctx.taken?.first
      const taken = set?.size ? o => takenName(set, o) : null
      const row = await ctx.take('first', TABLES.first, value, taken ? { avoid: r => offersOf(r.name).every(taken) } : {})
      ctx.record.first = row ? ctx.choose(row, offer, taken) : null
    }
  },
  adjective: namePart('adjective', TABLES.adjective),
  place: namePart('place', TABLES.place),

  // 2. The Fairy Godmother, and the Gift with its own items and talents. The Gift's talents are
  // recorded for the card and the sheet, not written into the Princess's other talents: the book
  // keeps them beside the Gift, and the sheet shows them from the Gift's own table.
  // Each steers clear of what another Princess of the party has (party-taken.mjs; the user's ask,
  // 2026-12-09), and never repeats one: with every one taken, she gets none (the user's pick,
  // 2026-12-10). A Gift the GM switched off is never taken. With a Fairy Godmother the GM chose for
  // every new Princess (ctx.godmother; the user's ask, 2026-12-14), hers is taken whatever was rolled or
  // asked for, and the party shares her (party-taken.mjs partyTaken holds no godmother against her).
  godmother: godmotherField(),
  gift: {
    tables: [TABLES.gift],
    pick: true,
    itemSource: 'gift',
    roll: async (ctx, { value } = {}) => {
      const { record } = ctx
      const gift = r => ({ key: giftKeyFor(r.name), n: r.range?.[0] ?? null })
      const row = await ctx.take('gift', TABLES.gift, value, {
        skip: r => ctx.giftOff(gift(r)),
        avoid: ctx.taken?.gift?.size ? r => takenGift(ctx.taken.gift, gift(r)) : undefined,
        hard: true
      })
      record.gift = null
      dropItems(record, 'gift')
      if (!row) return
      record.gift = { n: row.range[0], name: row.name, description: row.description, key: giftKeyFor(row.name), talents: [] }
      if (!record.gift.key) ctx.note('giftKey', row.name)
      const kit = await ctx.draw(TABLES.giftItems, { value: record.gift.n })
      if (kit) ctx.replaceItems('gift', giftItems(kit.name).map(i => ({ ...i, quantity: 1, source: 'gift' })))
      else ctx.note('giftItems', TABLES.giftItems)
      const talents = await ctx.draw(TABLES.giftTalents, { value: record.gift.n })
      if (talents) {
        record.gift.talents = giftTalents(talents.name)
        ctx.steps.push({ key: 'giftTalents', table: TABLES.giftTalents, roll: null, text: talents.name })
      } else ctx.note('giftTalents', TABLES.giftTalents)
    },
    patch: r => ({
      system: { giftChoice: { value: r.gift?.key ?? '' } },
      flags: { [FLAG_SCOPE]: { chargen: { gift: r.gift ? { n: r.gift.n, name: r.gift.name } : null } } }
    }),
    has: r => r.gift != null,
    clear: r => {
      r.gift = null
      dropItems(r, 'gift')
    },
    text: r => r.gift?.name ?? ''
  },

  // 3. Stats: the Virtues in order, then Heart Points.
  ...Object.fromEntries(VIRTUES.map(v => [v, virtueField(v)])),
  hp: {
    tables: [],
    dice: DICE.hp,
    roll: async ctx => { ctx.record.hp = await ctx.dice('hp', DICE.hp) },
    patch: r => (r.hp != null ? { system: { hp: { value: r.hp, max: r.hp } } } : {}),
    has: r => r.hp != null,
    clear: r => { r.hp = null },
    text: r => String(r.hp ?? '')
  },

  // 4. Personality, and the hidden talent beside the Gift's own.
  ...Object.fromEntries(Object.keys(PERSONALITY).map(k => [k, personalityField(k)])),
  talent: tableField('talent', TABLES.talent, {
    offers: true,
    set: (r, v) => { r.talent = v },
    get: r => r.talent,
    patch: r => ({ system: { otherTalents: para(r.talent) } })
  }),

  // 5. Stuff: the kit everyone packs, clothes, armor, the purse and a weapon.
  kit: {
    ...itemsField('kit'),
    tables: [TABLES.kit],
    list: true,
    roll: async ctx => {
      const kit = await ctx.rows(TABLES.kit)
      dropItems(ctx.record, 'kit')
      if (!kit) return ctx.note('kit', TABLES.kit)
      const items = []
      for (const row of kit) {
        const line = kitLine(row.name)
        // The kit's dice line is her coins: the marketplace pays from it.
        if (line.formula) items.push({ name: line.name, quantity: await ctx.dice('kit', line.formula, line.name), slots: 0, source: 'kit', coins: true })
        else items.push({ name: line.name, quantity: 1, slots: line.slots, source: 'kit' })
      }
      ctx.replaceItems('kit', items)
    }
  },
  clothing: tableField('clothing', TABLES.clothing, {
    set: (r, v, row) => { r.clothing = row ? { name: row.name, description: row.description } : null },
    get: r => r.clothing?.name,
    patch: (r, s) => ({
      system: {
        appearance: r.clothing
          ? para(r.clothing.description ? s.dressedLike({ name: r.clothing.name, clothes: r.clothing.description }) : r.clothing.name)
          : ''
      }
    })
  }),
  armor: {
    tables: [TABLES.armor],
    pick: true,
    itemSource: 'armor',
    roll: async (ctx, { value } = {}) => {
      const row = await ctx.take('armor', TABLES.armor, value)
      ctx.record.armor = null
      dropItems(ctx.record, 'armor')
      if (!row) return
      const parts = armorParts(row.name)
      ctx.record.armor = { ...parts, name: row.name, description: row.description }
      // A row of armor and a shield may carry no text of its own: the armor's is another row's.
      const text = String(row.description ?? '').trim() || (parts.armor ? armorText(await ctx.rows(TABLES.armor), parts.armor) : '')
      const items = []
      // Dealt equipped: her Armor is worked out from what she wears (system-fields.mjs armorFrom).
      if (parts.armor) items.push({ kind: 'armor', name: parts.word, description: text, quantity: 1, slots: parts.slots, source: 'armor', armor: parts.armor, equipped: true })
      // The shield under the one name every shield takes (rules.mjs shieldName), from the GM's Gift Items rows.
      if (parts.shield) {
        const name = shieldName(((await ctx.rows(TABLES.giftItems)) ?? []).map(r => r.name), parts.shieldWord)
        items.push({ kind: 'shield', name, quantity: 1, slots: parts.shield, source: 'armor', armor: 'shield', equipped: true })
      }
      ctx.replaceItems('armor', items)
    },
    // Her Armor comes from the armor she is dealt, equipped; any value typed over it is let go.
    patch: () => ({ system: { armor: { override: null } } }),
    has: r => r.armor != null,
    clear: r => {
      r.armor = null
      dropItems(r, 'armor')
    },
    text: r => r.armor?.name ?? ''
  },
  purse: {
    ...itemsField('purse'),
    tables: [...TABLES.purse, TABLES.bonus],
    roll: async ctx => {
      const purse = []
      const items = []
      for (const table of TABLES.purse) {
        const row = await ctx.take('purse', table)
        if (!row) continue
        purse.push(row.name)
        items.push({ ...itemFromText(row.name), quantity: 1, source: 'purse' })
      }
      const bonus = await ctx.take('bonus', TABLES.bonus)
      if (bonus) {
        const column = bonusColumn(bonus.name)
        if (!column) ctx.note('bonusColumn', bonus.name)
        else {
          const table = TABLES.purse[column === 'any' ? ctx.random(TABLES.purse.length) : column - 1]
          let extra = null
          for (let i = 0; i < BONUS_TRIES && !extra; i++) {
            const row = await ctx.draw(table)
            if (!row) break
            if (!purse.includes(row.name) || i === BONUS_TRIES - 1) extra = row
          }
          if (extra) {
            ctx.steps.push({ key: 'bonusItem', table, roll: extra.total, text: extra.name })
            items.push({ ...itemFromText(extra.name), quantity: 1, source: 'purse' })
          } else ctx.note('bonusItem', table)
        }
      }
      ctx.replaceItems('purse', items)
    }
  },
  weapon: {
    ...itemsField('weapon'),
    tables: [TABLES.weapon],
    pick: true,
    roll: async (ctx, { value } = {}) => {
      const row = await ctx.take('weapon', TABLES.weapon, value)
      dropItems(ctx.record, 'weapon')
      if (!row) return
      const parts = weaponParts(row.description || row.name)
      ctx.replaceItems('weapon', [{
        name: parts?.name ?? row.name,
        description: parts?.description ?? '',
        quantity: 1,
        slots: parts?.slots ?? 0,
        damage: parts?.damage ?? null,
        source: 'weapon',
        // Dealt in her hand (Air Bladder's equip).
        equipped: true
      }])
    }
  }
}

/** The fields in the book's order: the procedure, and the Creation page's rows. */
/**
 * The rolls a creation card carries, so Dice So Nice throws them and core plays its dice sound once
 * for the card (the user's ruling, 2026-12-07, Air Bladder's way): her Virtues' and Heart Points'
 * alone; the table rolls stay silent. Rolls with no dice go last (Air Bladder's lesson: Dice So Nice
 * throws nothing for a message whose first roll has none).
 */
export const THROWN_KEYS = Object.freeze(new Set([...VIRTUES, 'hp']))
export const thrownRolls = steps => {
  const rolls = (steps ?? []).filter(s => s?.thrown && THROWN_KEYS.has(s.key)).map(s => s.thrown)
  return [...rolls.filter(r => r.dice?.length), ...rolls.filter(r => !r.dice?.length)]
}

export const ORDER = ['first', 'adjective', 'place', 'godmother', 'gift', ...VIRTUES, 'hp', ...Object.keys(PERSONALITY), 'talent', 'kit', 'clothing', 'armor', 'purse', 'weapon']

const isPlain = v => v !== null && typeof v === 'object' && !Array.isArray(v)
/** Two plain objects merged, the second's values winning; arrays are replaced, not joined. */
export const merge = (a, b) => {
  const out = { ...(a ?? {}) }
  for (const [k, v] of Object.entries(b ?? {})) out[k] = isPlain(v) && isPlain(out[k]) ? merge(out[k], v) : v
  return out
}

/** The patches of every field, merged: what the record writes on the actor. */
export const actorPatch = (record, strings, keys = ORDER) => keys.reduce((data, key) => merge(data, FIELDS[key].patch(record, strings)), {})

/**
 * The record as Actor data for the system's `character` type: its fields, as its template names
 * them (the clothes under the sheet's "my appearance", the four personality rows under its four
 * questions), the pronouns, and the system's flag with the record itself, so the sheet's creation
 * mode can roll or pick any step again.
 */
export const actorData = (record, strings, { version = null, mode = false, handBuilt = false } = {}) => {
  const data = merge({ name: nameOf(record, strings), type: 'character', system: {} }, actorPatch(record, strings))
  if (record.pronouns) data.system.pronouns = { value: record.pronouns }
  return merge(data, { flags: { [FLAG_SCOPE]: { chargen: { version, record: JSON.parse(JSON.stringify(record)), mode, handBuilt } } } })
}

/**
 * Items of the record as Item data for the system's `item` type: slots as weight, a damage die as
 * the roll, a `cost` when the item has one (the marketplace's), the source flagged, and the coins
 * flagged as such.
 */
export const itemData = (items, strings) => items.map(i => ({
  name: i.kind === 'armor' ? strings.armorItem({ kind: i.name }) : i.name,
  type: 'item',
  system: {
    quantity: i.quantity ?? 1,
    weight: i.slots ?? 0,
    cost: i.cost ?? '',
    description: para(i.description),
    // A thing with no damage has no roll written: the model's own (one die, no size) applies, so a
    // die chosen later on its sheet rolls at once (review #3; the old 0 dice dated from the host's d4).
    ...(i.damage ? { roll: { diceNum: 1, diceSize: i.damage, diceBonus: '' } } : {}),
    // Armor and shields carry the Armor their class gives (the book's); armor and a weapon dealt are equipped.
    ...(ARMOR_VALUES[i.armor] ? { armor: ARMOR_VALUES[i.armor] } : {}),
    ...(i.equipped ? { equipped: true } : {})
  },
  flags: { [FLAG_SCOPE]: { source: i.source, ...(i.coins ? { coins: true } : {}) } }
}))
