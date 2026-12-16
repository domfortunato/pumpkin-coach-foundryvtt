/* global CONFIG, Handlebars, document, foundry, game */
/**
 * The system's chat cards in each reader's language (the user's rulings, 2026-12-01: the roll cards,
 * then the creation card and the market note). A card's facts are kept in its flag
 * (`flags.pumpkin-coach.card`: the card's name and its facts, as keys, numbers and the GM's own
 * words, never the system's), and every client draws the card again from them in its own language
 * when the message renders, as the change log does (changelog/). The words written when the card
 * was posted, in the poster's language, stay for a client without the system.
 */
import { FLAG_SCOPE, SYSTEM_PATH } from '../constants.mjs'
import { diceRangeKey, isDiceRange } from './magic-rules.mjs'
import { textBlocks } from './gift-lookup.mjs'
import { helpedOutcome } from './heart-help.mjs'
import { listOf, numberList, plural } from '../i18n.mjs'
import { whisperToOwners } from '../whisper.mjs'
import { CURSE_ICON, cursesOn } from './cursed.mjs'
import { AILMENT_OF } from './damage-rules.mjs'
import { AILMENT_TABLE, ailmentBadges, ailmentTexts } from './ailment-view.mjs'
import { damageTargetOf, damageTargetsNow, targetNames, worldTargetName } from './damage-targets.mjs'
import { worldServices } from '../rulebook/world-rows.mjs'
import { VIRTUE_REROLL } from '../chargen/rules.mjs'

/** The roll cards, each a template in templates/chat/. */
export const ROLL_CARDS = ['virtue-test', 'd20', 'pool', 'heart-dice', 'gift-dice', 'attack', 'item-roll', 'rest', 'picnic', 'self-care', 'spell', 'level-up', 'curse', 'curse-shared', 'heart-help', 'damage', 'damage-taken', 'wounded', 'wound-prompt', 'first-aid', 'healed', 'mishap-mark', 'initiative', 'defend', 'pluck-spent']

/**
 * The cards that wear the roller's badges, her Ailments and curses at the roll (the user's asks,
 * 2026-12-05 and 2026-12-06): a die she rolled, her test, her attack, her dice, her cast, her help.
 * Never a card about a curse, nor one about what befell her.
 */
export const BADGE_CARDS = new Set(['virtue-test', 'd20', 'pool', 'heart-dice', 'gift-dice', 'attack', 'item-roll', 'spell', 'first-aid', 'picnic', 'heart-help', 'initiative'])

/** Every card drawn again: its template (none for a card built here) and the element it replaces. */
const CARDS = {
  ...Object.fromEntries(ROLL_CARDS.map(name => [name, {
    path: `${SYSTEM_PATH}/templates/chat/${name}.hbs`,
    selector: `.pc-chat.pc-chat-${name === 'virtue-test' ? 'virtue' : name}`
  }])),
  ability: { path: `${SYSTEM_PATH}/templates/chat/ability.hbs`, selector: '.pc-chat.pc-chat-ability' },
  'chargen-card': { path: `${SYSTEM_PATH}/templates/chargen-card.hbs`, selector: '.pc-card.pc-chargen-card' },
  'market-note': { path: null, selector: '.pc-market-note' }
}
export const CARD_NAMES = Object.keys(CARDS)

/** The kinds an ability card names by key (gift-lookup.mjs abilityToShare): the Gift's own words, an Innate or a Special Ability. */
const ABILITY_KINDS = new Set(['PUMPKINCOACH.Sheet.Gift', 'PUMPKINCOACH.Sheet.Innate', 'PUMPKINCOACH.Sheet.SpecialAbilities'])

/**
 * An attack card's facts as the GM's Apply reads them (damage.mjs damageOfCard; Foundry review #10): hit
 * or miss from the message's roll flag, the damage and its dice from its second roll, never the card's own
 * words for them. Both are the author's to write, and a card saying a hit for 3 over a roll of 60 had the
 * Apply deal 60. `roll` is the message's roll flag, `rolls` its rolls (each `{ total, formula }`); a critical
 * or a natural 20 is read the same way, the card's own word only on a card from before the flag kept it.
 */
export const attackAsRolled = (data, { roll = null, rolls = [] } = {}) => {
  const success = Boolean(roll?.success)
  const dice = success ? rolls?.[1] : null
  const total = dice && dice.total !== null && Number.isFinite(Number(dice.total)) ? Number(dice.total) : null
  return {
    ...data,
    success,
    critical: success && Boolean(roll?.critical ?? data?.critical),
    fumble: !success && Boolean(roll?.fumble ?? data?.fumble),
    damage: total,
    damageFormula: total === null ? null : String(dice.formula ?? '')
  }
}

/* -------------------------------------------- */
/*  The views (pure: the language is given)      */
/* -------------------------------------------- */

/** A skipped step's note, as the creation card and the warning say it. */
export const noteLine = (n, { L, F, has }) => {
  const key = `PUMPKINCOACH.Chargen.Note.${n.key}`
  if (has(key)) return F(key, { table: n.table })
  const stepKey = `PUMPKINCOACH.Chargen.Step.${n.key}`
  return F('PUMPKINCOACH.Chargen.Note.table', { table: n.table, step: has(stepKey) ? L(stepKey) : n.key })
}

/**
 * A creation step as the card shows it: its label, what came of it (the GM's table's words), and the
 * dice; or the line saying how many times the Virtues were rolled again (fields.mjs rerollLowVirtues).
 */
const stepLine = (s, { L, F, P, list }) => {
  if (s.key === 'rerolled') return { label: L('PUMPKINCOACH.Chargen.Step.rerolled'), text: P('PUMPKINCOACH.Chargen.Rerolled', Number(s.roll) || 0, { least: VIRTUE_REROLL.least }), dice: '' }
  let text = s.text ?? (s.roll != null ? String(s.roll) : '')
  if (s.formula && s.text) text = `${s.roll} ${s.text}`
  if (s.chosen) text = F('PUMPKINCOACH.Chargen.Chose', { offers: s.text, chosen: s.chosen })
  let dice = ''
  if (s.formula) dice = F('PUMPKINCOACH.Chargen.Dice', { formula: s.formula, dice: list(s.dice ?? []) })
  else if (s.roll != null) dice = F('PUMPKINCOACH.Chargen.Rolled', { roll: s.roll, table: s.table })
  return { label: L(`PUMPKINCOACH.Chargen.Step.${s.key}`), text, dice }
}

/**
 * The wounds a Rest or Picnic ended (sheet/rest.mjs), as one line, or none: each `{ row, name }`, its
 * name the GM's table's, or '' for a row the table lacked, named in this reader's language (Foundry
 * review #8, as the curse badges); a card from before keeps plain names.
 */
const woundsEndedLine = (wounds, { F, list }) => {
  const names = (Array.isArray(wounds) ? wounds : []).map(w => typeof w === 'string' ? w : String(w?.name ?? '') || F('PUMPKINCOACH.Wounded.Unnamed', { row: Number(w?.row) || 0 }))
  return names.length ? [F('PUMPKINCOACH.Rest.WoundsEnded', { wounds: list(names) })] : []
}

/** The level-up card: the raise, or the steps of a level done (the ability's words are the GM's own). */
const levelUpView = (data, { L, F, list }) => {
  if (data.kind === 'raise') {
    return {
      title: F('PUMPKINCOACH.Level.RaiseTitle', { name: data.name ?? '', level: data.to }),
      lines: [F('PUMPKINCOACH.Level.RaiseText', { name: data.name ?? '', from: data.from, to: data.to })],
      actorId: data.actorId ?? null,
      openLabel: L('PUMPKINCOACH.Level.OpenSheet')
    }
  }
  const lines = []
  if (data.hp) lines.push(F('PUMPKINCOACH.Level.CardHp', { roll: data.hp.roll, max: data.hp.max, dice: list(data.hp.dice ?? []) }))
  for (const v of Array.isArray(data.virtues) ? data.virtues : []) {
    lines.push(F(v.up ? 'PUMPKINCOACH.Level.VirtueUp' : 'PUMPKINCOACH.Level.VirtueSame', { virtue: L(`PUMPKINCOACH.Sheet.Virtue.${v.key}`), roll: v.roll ?? '', value: v.value }))
  }
  if (data.ability) lines.push(data.ability.gift ? F('PUMPKINCOACH.Level.AbilityOther', data.ability) : F('PUMPKINCOACH.Level.AbilityOwn', data.ability))
  lines.push(L('PUMPKINCOACH.Level.DiceValue'))
  return { title: F('PUMPKINCOACH.Level.DoneTitle', { name: data.name ?? '', level: data.level }), lines, actorId: null }
}

/**
 * A curse of the GM's Curses table as a random curse's card shows it, and a Mishap's follow-up too
 * (docs/design.md, Mishap follow-ups): its name and words the GM's table's, kept as they are, under the
 * curses' one glyph (cursed.mjs CURSE_ICON), as the curse-shared card and the curse badges wear it.
 */
const curseView = (data, { L, F }) => ({
  icon: CURSE_ICON,
  title: F('PUMPKINCOACH.Curse.CardTitle', { name: data.name ?? '' }),
  curse: data.row ? (data.curse || F('PUMPKINCOACH.Sheet.CurseN', { n: data.row })) : '',
  text: data.row ? (data.text ?? '') : '',
  line: !data.row ? F('PUMPKINCOACH.Curse.NoRow', { total: data.total ?? '' }) : L(data.had ? 'PUMPKINCOACH.Curse.Had' : 'PUMPKINCOACH.Curse.Ticked')
})

/** A name the GM's table writes in capitals, as the book prints a curse's, in the card's way: Burnt Toast. */
const asWord = name => /\p{Ll}/u.test(name) ? name : name.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_m, a, b) => a + b.toUpperCase())

/** The Virtue each Ailment weighs on (damage-rules.mjs AILMENT_OF turned round), for an Ailment badge's own words. */
const VIRTUE_OF = Object.fromEntries(Object.entries(AILMENT_OF).map(([virtue, ailment]) => [ailment, virtue]))

/**
 * The roller's Ailments and curses at the roll, as the card's row of badges (the user's pick of a live
 * trial, 2026-12-06; a closed "Cursed" fold before, in the Party page's chip look now): each Ailment by
 * its name, what it does its tip (the sentence of the GM's Ailments table kept at the roll, else the
 * system's own words for the Virtue it weighs on); then each curse under the evil eye, a name the table
 * prints in capitals shown as a word ("Burnt Toast"), what it does its tip (curse-view.mjs curseEffect).
 * A card from before the Ailments were kept shows its curses. Null when there are none.
 */
export const badgesView = ({ ailing, cursed } = {}, { L, F }) => {
  const ills = (Array.isArray(ailing) ? ailing : []).filter(a => VIRTUE_OF[a?.key])
  const curses = (Array.isArray(cursed) ? cursed : []).filter(c => c?.name || Number(c?.row) > 0)
  if (!ills.length && !curses.length) return null
  return [
    ...ills.map(a => ({
      kind: 'ailment',
      key: a.key,
      label: L(`PUMPKINCOACH.Sheet.Ailment.${a.key}`),
      tip: String(a.tip ?? '') || F('PUMPKINCOACH.Sheet.Roll.AilmentBadge', { virtue: L(`PUMPKINCOACH.Sheet.Virtue.${VIRTUE_OF[a.key]}`) })
    })),
    // A row the GM's table lacked at the roll is kept by its number and named in this reader's language (Foundry review #7).
    ...curses.map(c => ({ kind: 'curse', icon: CURSE_ICON, label: c.name ? asWord(String(c.name)) : F('PUMPKINCOACH.Sheet.CurseN', { n: c.row }), tip: String(c.tip ?? '') }))
  ]
}

/** What a meal line says: the food eaten, or that she had none. */
const mealLine = (meal, { F, L }) => meal ? F('PUMPKINCOACH.Rest.Ate', { food: meal }) : L('PUMPKINCOACH.Rest.NoFood')

/**
 * A kept-track roll's line: what it spent until a Rest, and any it could not tick. `shortLine` words
 * the dice it could not tick for a card of anyone who is no Princess (a count, so a plural string).
 */
const spentLines = (data, { F }, key, shortLine = null) => {
  if (data.spent === undefined || data.spent === null) return []
  const lines = [F(key, { spent: data.spent, kept: data.kept ?? 0 })]
  if (data.short > 0) lines.push(shortLine ? shortLine(data.short) : F('PUMPKINCOACH.Sheet.Roll.Short', { short: data.short }))
  return lines
}

/**
 * A sapped roll's lines (core page 54): a 3 used up too, and, when this roll sapped her, that she is
 * now; `nowKey` words that for anyone who is no Princess.
 */
const sappedLines = (data, { L }, nowKey = 'PUMPKINCOACH.Sheet.Roll.SappedNow') => [
  ...(data.sapped ? [L('PUMPKINCOACH.Sheet.Roll.Sapped')] : []),
  ...(data.sappedNow ? [L(nowKey)] : [])
]

/**
 * What a card is from, in this reader's words: the words kept (a Mishap row's name in the GM's table,
 * the dashboard's source, a thing's name), else the system's words the card's `sourceKey` names
 * ('mishap': a Mishap row with no name, or none read), which the flag keeps as that key, never as
 * words in the poster's language (review #6); '' when neither.
 */
export const fromWords = (words, key, { L }) => String(words ?? '') || (SOURCE_KEYS[key] ? L(SOURCE_KEYS[key]) : '')

/** The system's words a card's `sourceKey` names: a Mishap's, and an attack's Improvised or Unarmed (rolls.mjs weaponAttack). */
const SOURCE_KEYS = { mishap: 'PUMPKINCOACH.Mishap.Source', improvised: 'PUMPKINCOACH.Attack.Improvised', unarmed: 'PUMPKINCOACH.Attack.Unarmed' }

/**
 * An attack's weapon in this reader's words: a thing's name; Improvised, with what she typed; Unarmed.
 */
const weaponWords = (data, { L, F }) => {
  if (data.weaponKind === 'unarmed') return L('PUMPKINCOACH.Attack.Unarmed')
  if (data.weaponKind === 'improvised') return data.weapon ? F('PUMPKINCOACH.Attack.ImprovisedWith', { what: data.weapon }) : L('PUMPKINCOACH.Attack.Improvised')
  return String(data.weapon ?? '')
}

/**
 * An attack card's title in this reader's words, by its weapon's kind (Foundry review #9: the one title
 * for a thing named Unarmed as though it were one): with bare hands; improvised, with what she typed; or
 * with a thing.
 */
const attackTitle = (data, { L, F }) => {
  if (data.weaponKind === 'unarmed') return L('PUMPKINCOACH.Sheet.Roll.AttackTitleUnarmed')
  if (data.weaponKind === 'improvised') return data.weapon ? F('PUMPKINCOACH.Sheet.Roll.AttackTitleImprovisedWith', { what: data.weapon }) : L('PUMPKINCOACH.Sheet.Roll.AttackTitleImprovised')
  return F('PUMPKINCOACH.Sheet.Roll.AttackTitle', { weapon: String(data.weapon ?? '') })
}

/** A damage or healing card's "From" line, when it is from something (fromWords). */
const fromLines = (data, i18n) => {
  const source = fromWords(data.source, data.sourceKey, i18n)
  return source ? [i18n.F('PUMPKINCOACH.Damage.From', { source })] : []
}

/**
 * A d20's natural 1 or 20 as the card's chip (the book: a 1 always succeeds, a 20 always fails), or
 * null; a card posted before the natural was kept has none.
 */
export const critView = (natural, { L }) => {
  if (Number(natural) === 1) return { success: true, label: L('PUMPKINCOACH.Sheet.Roll.CritSuccess') }
  if (Number(natural) === 20) return { success: false, label: L('PUMPKINCOACH.Sheet.Roll.CritFailure') }
  return null
}

/**
 * What a natural roll means beyond the test (core page 50), as a hint line: a GRACE 20 while
 * defending lets the blow ignore her Armor; a WITS 1 at initiative gives two Actions on her first turn.
 */
const critHint = (virtue, natural, { L }) => {
  if (virtue === 'grace' && Number(natural) === 20) return L('PUMPKINCOACH.Sheet.Roll.CritDefend')
  if (virtue === 'wits' && Number(natural) === 1) return L('PUMPKINCOACH.Sheet.Roll.CritInitiative')
  return null
}

/**
 * Friends' Heart Dice on a test or attack card (heart-help-card.mjs): what was rolled, each die taken
 * off, and the roll now; null with no help.
 */
const helpView = (data, outcome, { F }) => {
  const helps = Array.isArray(data.helps) ? data.helps : []
  if (!helps.length) return null
  return {
    rolled: F('PUMPKINCOACH.HeartHelp.Rolled', { total: data.total }),
    lines: helps.map(h => F('PUMPKINCOACH.HeartHelp.Line', { name: h.name ?? '', face: Number(h.face) || 0 })),
    now: F('PUMPKINCOACH.HeartHelp.Now', { total: outcome.lowered })
  }
}

/**
 * The defend card (sheet/defend.mjs) as it shows: its head, then a row for each target, `id` the tick's
 * value the card's buttons find the row by. `virtue` is the Virtue's name in this reader's language.
 */
const defendView = (data, i18n, virtue) => {
  const { L, F } = i18n
  const source = fromWords(data.source, data.sourceKey, i18n)
  const save = L('PUMPKINCOACH.Npc.Save')
  const targets = Array.isArray(data.targets) ? data.targets : []
  const rows = targets.map(t => {
    const r = t?.result
    const h = t?.hit
    const test = t?.princess ? virtue : save
    let status = F('PUMPKINCOACH.Defend.Waiting', { virtue: test })
    let state = 'waiting'
    if (r) {
      state = r.success ? 'passed' : 'failed'
      status = F(r.success ? 'PUMPKINCOACH.Defend.Passed' : 'PUMPKINCOACH.Defend.Failed', { total: Number(r.total) || 0, value: Number(r.value) || 0 })
    }
    let took = ''
    if (h) {
      state = 'hit'
      took = h.avoided ? L('PUMPKINCOACH.Defend.Avoided') : h.gone ? L('PUMPKINCOACH.Defend.Gone') : F(h.half ? 'PUMPKINCOACH.Defend.TookHalf' : 'PUMPKINCOACH.Defend.Took', { taken: Number(h.taken) || 0 })
    }
    return { id: String(t?.id ?? ''), name: String(t?.name ?? ''), status, took, state, crit: r ? critView(r.natural, i18n) : null }
  })
  return {
    title: source ? F('PUMPKINCOACH.Defend.TitleFrom', { source }) : L('PUMPKINCOACH.Defend.Title'),
    lines: [
      F('PUMPKINCOACH.Defend.Tests', { virtue }),
      // Damage already rolled (a Gift ability's or a spell's [SUM], area-damage.mjs) is said once, as rolled.
      data.fixed ? F('PUMPKINCOACH.Defend.Fixed', { total: Number(data.rolled) || 0 }) : F('PUMPKINCOACH.Defend.Dice', { formula: String(data.formula ?? '') }),
      L(data.onSuccess === 'half' ? 'PUMPKINCOACH.Defend.OnSuccessHalf' : 'PUMPKINCOACH.Defend.OnSuccessNone'),
      ...(data.each ? [L('PUMPKINCOACH.Defend.EachRoll')] : []),
      ...(data.rolled != null && !data.fixed ? [F('PUMPKINCOACH.Defend.Rolled', { total: Number(data.rolled) || 0 })] : [])
    ],
    rows
  }
}

/**
 * A card's facts as what it shows, in the language `i18n` speaks: `L(key)`, `F(key, data)`,
 * `has(key)`, and `list(numbers)` joining numbers the language's way.
 */
export const cardView = (name, data, i18n) => {
  const view = viewOf(name, data, i18n)
  const badges = BADGE_CARDS.has(name) && badgesView(data, i18n)
  return badges ? { ...view, badges } : view
}

const viewOf = (name, data, i18n) => {
  const { L, F, list } = i18n
  // A count of dice in the language's plural form: one Heart Die, more Heart Dice.
  const P = i18n.P ?? ((k, n, d = {}) => F(`${k}.other`, { n, ...d }))
  const mode = data.mode ?? 'normal'
  const modeView = { mode, modeLabel: L(`PUMPKINCOACH.Sheet.Roll.${mode}`), plain: mode === 'normal' }
  // A monster's one SAVE is tested as a Virtue is (rolls.mjs saveTest).
  const virtue = data.virtue === 'save' ? L('PUMPKINCOACH.Npc.Save') : data.virtue ? L(`PUMPKINCOACH.Sheet.Virtue.${data.virtue}`) : ''
  switch (name) {
    case 'virtue-test': {
      const view = { virtue, value: data.value, success: data.success, crit: critView(data.natural, i18n), critHint: critHint(data.virtue, data.natural, i18n), ...modeView }
      if (data.total == null) return view
      const helps = Array.isArray(data.helps) ? data.helps : []
      const outcome = helpedOutcome({ total: data.total, value: data.value, natural: data.natural, helps })
      // A failed test says how many points short it is, as it now stands (the maintainer's ask,
      // 2026-12-04): the roll less any help, over the Virtue. Not on a natural 20, which no points mend.
      const shortBy = outcome.success || Number(data.natural) === 20 ? 0 : outcome.lowered - (Number(data.value) || 0)
      const short = shortBy > 0 ? P('PUMPKINCOACH.Sheet.Roll.ToSucceed', shortBy) : null
      return { ...view, success: outcome.success, short, help: helpView(data, outcome, i18n) }
    }
    // An initiative test (combat/combat.mjs): her WITS, or an ally's SAVE, against the d20; the side it
    // puts her on; two Actions on a natural 1; the Ailment that made it disadvantage. With `curse` her
    // curse put her first and nothing was rolled: the GM's row's name, or the row's number for one the
    // table lacks (docs/design.md, The combat tracker).
    case 'initiative': {
      if (data.curse) {
        const curse = String(data.curse.name ?? '') || F('PUMPKINCOACH.Sheet.CurseN', { n: Number(data.curse.row) || 0 })
        return { title: L('PUMPKINCOACH.Initiative.CardTitle'), cursed: F('PUMPKINCOACH.Initiative.CurseFirst', { curse }), success: true, outcome: L('PUMPKINCOACH.Initiative.ActsFirst') }
      }
      const natural = Number(data.natural)
      return {
        title: F('PUMPKINCOACH.Initiative.Title', { virtue }),
        value: data.value,
        ...modeView,
        ailing: data.ailment ? F('PUMPKINCOACH.Initiative.Ailing', { ailment: L(`PUMPKINCOACH.Sheet.Ailment.${data.ailment}`) }) : null,
        success: Boolean(data.success),
        outcome: L(data.success ? 'PUMPKINCOACH.Initiative.ActsFirst' : 'PUMPKINCOACH.Initiative.ActsLast'),
        crit: critView(data.natural, i18n),
        twoActions: natural === 1 ? L('PUMPKINCOACH.Initiative.TwoActions') : null
      }
    }
    // A friend's Heart Die, rolled for a failed Virtue test: who helps whom, and the face taken off.
    case 'heart-help': return {
      title: F('PUMPKINCOACH.HeartHelp.CardTitle', { helper: data.helper ?? '' }),
      line: F('PUMPKINCOACH.HeartHelp.CardLine', { helper: data.helper ?? '', target: data.target ?? '', face: Number(data.face) || 0 })
    }
    case 'd20': return { crit: critView(data.natural, i18n), ...modeView }
    case 'attack': {
      const natural = data.critical ? 1 : data.fumble ? 20 : null
      // Who it is against (the Attack window's targets, attack-window.mjs): named from the world by the value
      // the GM's Apply hits (`i18n.target`, i18nHere), and by the name kept at the roll only for one that names
      // no one here now. The kept name is the author's word, tied to nothing (Foundry review #9).
      const nameOf = t => i18n.target?.(t?.value) ?? String(t?.name ?? '')
      const targets = Array.isArray(data.targets) ? data.targets.map(nameOf).filter(Boolean) : []
      const names = i18n.names ?? (a => a.join(', '))
      // The damage line only with a damage rolled (drawn from the message's roll: attackAsRolled).
      const showDamage = Boolean(data.success) && data.damage !== null && data.damage !== undefined
      // Friends' Heart Dice on a miss (heart-help-card.mjs; since 2026-12-10): the lines as a test's.
      const help = data.total == null ? null : helpView(data, helpedOutcome({ total: data.total, value: data.value, natural: data.natural, helps: data.helps }), i18n)
      return { title: attackTitle(data, i18n), weapon: weaponWords(data, i18n), against: targets.length ? F('PUMPKINCOACH.Attack.Against', { names: names(targets) }) : '', virtue, value: data.value, success: data.success, critical: data.critical, crit: critView(natural, i18n), damage: data.damage, damageFormula: data.damageFormula, showDamage, help, ...modeView }
    }
    case 'heart-dice': return { n: data.n, diceTitle: P('PUMPKINCOACH.Sheet.Roll.HeartDiceN', data.n), lines: spentLines(data, i18n, 'PUMPKINCOACH.Sheet.Roll.HeartSpent') }
    case 'gift-dice': {
      const doubled = Array.isArray(data.doubled) ? data.doubled : []
      const mishaps = Array.isArray(data.mishaps) ? data.mishaps : []
      // The ability the dice were for: its name and words the GM's table's, [SUM] and [DICE] filled in from the roll.
      const ability = data.ability?.name ? { name: String(data.ability.name), blocks: textBlocks(data.ability.text, { sum: data.sum ?? '', dice: data.n }) } : null
      return { n: data.n, diceTitle: P('PUMPKINCOACH.Sheet.Roll.GiftDiceN', data.n), ability, goodie: data.goodie ? F('PUMPKINCOACH.Goodie.Baked', { goodie: data.goodie, sum: data.sum ?? 0 }) : '', doubled: doubled.length ? list(doubled) : null, mishaps, unread: mishaps.some(m => !m.mishap), lines: spentLines(data, i18n, data.sapped ? 'PUMPKINCOACH.Sheet.Roll.GiftSpentSapped' : 'PUMPKINCOACH.Sheet.Roll.GiftSpent'), sappedLines: sappedLines(data, i18n) }
    }
    // A spell cast (sheet/magic.mjs): the spell's words are the GM's own, kept as they are; a [DICE]
    // range is the reader's word for how far the dice cast reach. A cast by anyone who is no Princess
    // (`npc`) words their Gift Dice as theirs, given back by the GM, not by a Rest they do not have.
    case 'spell': {
      const doubled = Array.isArray(data.doubled) ? data.doubled : []
      const mishaps = Array.isArray(data.mishaps) ? data.mishaps : []
      const sapped = data.sapped ? 'Sapped' : ''
      const npc = Boolean(data.npc)
      const giftKey = npc ? `PUMPKINCOACH.Magic.NpcSpent${sapped}` : `PUMPKINCOACH.Sheet.Roll.GiftSpent${sapped}`
      const spentKey = data.source === 'own' ? `PUMPKINCOACH.Magic.OwnSpent${sapped}` : data.source === 'scroll' ? 'PUMPKINCOACH.Magic.ScrollUsed' : giftKey
      const range = isDiceRange(data.range) ? L(`PUMPKINCOACH.Magic.Range.${diceRangeKey(data.n)}`) : String(data.range ?? '')
      return {
        spell: data.spell ?? '',
        from: data.item ? F('PUMPKINCOACH.Magic.CastFrom', { item: data.item }) : data.source === 'scroll' ? L('PUMPKINCOACH.Magic.FromScroll') : data.source === 'mishap' ? L('PUMPKINCOACH.Mishap.FromMishap') : data.source === 'goodie' ? F('PUMPKINCOACH.Goodie.From', { sum: data.sum ?? 0 }) : '',
        n: data.n,
        diceLine: P('PUMPKINCOACH.Magic.DiceN', data.n),
        range: range ? F('PUMPKINCOACH.Magic.RangeLine', { range }) : '',
        save: data.save ? F('PUMPKINCOACH.Magic.SaveLine', { save: data.save }) : '',
        text: data.text ?? '',
        doubled: doubled.length ? list(doubled) : null,
        mishaps,
        unread: mishaps.some(m => !m.mishap),
        // A spell cast at will spends nothing (sheet/magic.mjs): one line says so, for anyone.
        lines: data.source === 'atWill' ? [L('PUMPKINCOACH.Magic.AtWillCast')] : spentLines(data, i18n, spentKey, npc ? short => P('PUMPKINCOACH.Magic.NpcShort', short) : null),
        sappedLines: npc ? sappedLines(data, i18n, 'PUMPKINCOACH.Magic.NpcSappedNow') : sappedLines(data, i18n)
      }
    }
    // A Rest and a Picnic (sheet/rest.mjs): her Heart Points, the dice, the meal, the Ailments.
    case 'rest': return {
      title: F('PUMPKINCOACH.Rest.CardTitle', { name: data.name ?? '' }),
      lines: [
        F('PUMPKINCOACH.Rest.Hp', { hp: data.hp, max: data.max, healed: data.healed ?? 0 }),
        F('PUMPKINCOACH.Rest.Dice', { heart: P('PUMPKINCOACH.Rest.HeartBack', data.heart ?? 0), gift: P('PUMPKINCOACH.Rest.GiftBack', data.gift ?? 0) }),
        // Her Bonus Die, spent, stays spent (the maintainer's ruling, 2026-12-04). A card from the days of
        // Self-Care dice reads the same: they are no longer Heart Dice (docs/design.md, Pluck Points).
        ...(data.kept > 0 ? [P('PUMPKINCOACH.Rest.HeartKeptBonus', data.kept)] : []),
        mealLine(data.meal, i18n),
        ...(data.ailments ? [L('PUMPKINCOACH.Rest.AilmentsEnded')] : []),
        ...woundsEndedLine(data.woundsEnded, i18n),
        ...(data.spoiled > 0 ? [P('PUMPKINCOACH.Goodie.Spoiled', data.spoiled)] : [])
      ]
    }
    case 'picnic': return {
      title: F('PUMPKINCOACH.Picnic.CardTitle', { name: data.name ?? '' }),
      lines: [
        data.dice > 0 ? P('PUMPKINCOACH.Picnic.Spent', data.dice) : L('PUMPKINCOACH.Picnic.NoDice'),
        F('PUMPKINCOACH.Rest.Hp', { hp: data.hp, max: data.max, healed: data.healed ?? 0 }),
        mealLine(data.meal, i18n),
        ...(data.ailments ? [L('PUMPKINCOACH.Rest.AilmentsEnded')] : []),
        ...woundsEndedLine(data.woundsEnded, i18n)
      ]
    }
    // A random curse (sheet/curses.mjs): the curse's name and text are the GM's table's, kept as they are.
    case 'curse': return curseView(data, i18n)
    // A curse shared to the chat from her sheet or the dashboard (sheet/curses.mjs postCurse).
    case 'curse-shared': return { icon: CURSE_ICON, title: F('PUMPKINCOACH.Curse.SharedTitle', { name: data.name ?? '' }), curse: data.curse || F('PUMPKINCOACH.Sheet.CurseN', { n: data.row }), text: data.text ?? '' }
    // Damage and Wounds (sheet/damage.mjs): the dashboard's roll, what a hit did to her, the Wounded
    // roll (the row's name and words are the GM's table's), first aid, and healing.
    // With `each`, every target had a roll of their own (the Damage page's One roll for each): who, and what.
    case 'damage': {
      const source = fromWords(data.source, data.sourceKey, i18n)
      const each = Array.isArray(data.each) ? data.each : []
      return {
        title: source ? F('PUMPKINCOACH.Damage.CardTitleFrom', { source }) : L('PUMPKINCOACH.Damage.CardTitle'),
        lines: each.map(e => F('PUMPKINCOACH.Damage.EachLine', { name: e?.name ?? '', total: Number(e?.total) || 0 }))
      }
    }
    // A test asked for before the damage (sheet/defend.mjs): what it is from, the test, the dice and what a
    // success does, then a row for each target: waiting, their result, and once dealt with what they took.
    case 'defend': return defendView(data, i18n, virtue)
    // Another character's (`other`): their Armor not "hers", and at 0 they are down, with no Wounded or Trauma.
    case 'damage-taken': return {
      title: F('PUMPKINCOACH.Damage.TakenTitle', { name: data.name ?? '' }),
      lines: [
        ...fromLines(data, i18n),
        data.armor > 0
          ? F(data.other ? 'PUMPKINCOACH.Damage.TakenArmorOther' : 'PUMPKINCOACH.Damage.TakenArmor', { raw: data.raw ?? 0, armor: data.armor, taken: data.taken ?? 0 })
          : F(data.ignoreArmor ? (data.other ? 'PUMPKINCOACH.Damage.TakenIgnoredOther' : 'PUMPKINCOACH.Damage.TakenIgnored') : 'PUMPKINCOACH.Damage.Taken', { taken: data.taken ?? 0 }),
        F('PUMPKINCOACH.Damage.HpLeft', { hp: data.hp ?? 0, max: data.max ?? 0 })
      ],
      alerts: data.other
        ? (data.down ? [F('PUMPKINCOACH.Damage.Down', { name: data.name ?? '' })] : [])
        : [...(data.trauma ? [L('PUMPKINCOACH.Damage.Trauma')] : []), ...(data.wounded && !data.trauma ? [L('PUMPKINCOACH.Damage.Wounded')] : [])]
    }
    // The prompt at her fall to 0 (sheet/damage.mjs promptWounded); its Roll button is added as it is drawn.
    case 'wound-prompt': return {
      title: F('PUMPKINCOACH.Wounded.PromptTitle', { name: data.name ?? '' }),
      lines: [F('PUMPKINCOACH.Wounded.PromptText', { name: data.name ?? '' })]
    }
    // A row the GM's table lacks is named in this reader's words, as her sheet names it (Foundry review #10).
    case 'wounded': return {
      title: F('PUMPKINCOACH.Wounded.CardTitle', { name: data.name ?? '' }),
      wound: data.row ? (data.wound || F('PUMPKINCOACH.Wounded.Unnamed', { row: data.row })) : '',
      text: data.row ? (data.text ?? '') : '',
      lines: data.unbuilt
        ? [L('PUMPKINCOACH.Wounded.Unbuilt')]
        : !data.row
            ? [F('PUMPKINCOACH.Wounded.NoRow', { total: data.total ?? '' })]
            : [
                ...(Array.isArray(data.ailments) ? data.ailments : []).map(k => F('PUMPKINCOACH.Wounded.Marked', { ailment: L(`PUMPKINCOACH.Sheet.Ailment.${k}`) })),
                ...(data.trauma ? [L('PUMPKINCOACH.Wounded.Trauma')] : [])
              ]
    }
    case 'first-aid': return {
      title: F('PUMPKINCOACH.FirstAid.CardTitle', { name: data.name ?? '' }),
      lines: [
        data.kit
          ? (data.helper ? F('PUMPKINCOACH.FirstAid.KitBy', { helper: data.helper }) : L('PUMPKINCOACH.FirstAid.KitLine'))
          : F('PUMPKINCOACH.FirstAid.Test', { helper: data.helper ?? '', value: data.value ?? 0 }),
        F(data.success ? 'PUMPKINCOACH.FirstAid.Back' : 'PUMPKINCOACH.FirstAid.Still', { name: data.name ?? '' })
      ]
    }
    case 'healed': return {
      title: F('PUMPKINCOACH.Heal.CardTitle', { name: data.name ?? '' }),
      lines: [
        ...fromLines(data, i18n),
        F('PUMPKINCOACH.Rest.Hp', { hp: data.hp ?? 0, max: data.max ?? 0, healed: data.healed ?? 0 })
      ]
    }
    // What a Mishap's follow-up ticked on her (sheet/mishap-card.mjs): an Ailment, by its key, or a curse
    // of the GM's Curses table, its name and words the GM's own, as a random curse's card shows them.
    case 'mishap-mark': return data.ailment
      ? {
          icon: 'fa-solid fa-face-dizzy',
          title: F('PUMPKINCOACH.Mishap.AilmentTitle', { name: data.name ?? '', ailment: L(`PUMPKINCOACH.Sheet.Ailment.${data.ailment}`) }),
          curse: '',
          text: '',
          line: L(data.had ? 'PUMPKINCOACH.Mishap.AilmentHad' : 'PUMPKINCOACH.Mishap.AilmentTicked')
        }
      : curseView(data, i18n)
    // A thing's die rolled (sheet/rolls.mjs rollItem), or a Mishap's healing (its row's name, or the system's words).
    case 'item-roll': return { ...data, name: fromWords(data.name, data.sourceKey, i18n) }
    // A Gift ability or the Gift's own words shared from her sheet (rolls.mjs postAbility): the name and words
    // the GM's tables', the kind by its key in this reader's language (Foundry review #10: it was stored in
    // the poster's); a caller that gives the kind's words, not its key, keeps them.
    case 'ability': return {
      name: String(data.name ?? ''),
      blocks: textBlocks(String(data.text ?? '')),
      kind: ABILITY_KINDS.has(data.kindKey) ? L(data.kindKey) : String(data.kind ?? '')
    }
    // A level-up (sheet/level-up.mjs): a raise says so and opens her sheet; a level done tells its steps.
    case 'level-up': return levelUpView(data, i18n)
    // Pluck Points unlocked or locked (dashboard/party.mjs togglePluck). The id is the Self-Care Dice
    // card's it replaced, so such a card in the log reads in Pluck's words.
    // Pluck spent to take a d20 roll back (chat/pluck-undo.mjs): her name, in the user's words.
    case 'pluck-spent': return { title: L('PUMPKINCOACH.Pluck.SpentTitle'), text: F('PUMPKINCOACH.Pluck.Spent', { name: String(data.name ?? '') }) }
    case 'self-care': return data.on
      ? { title: L('PUMPKINCOACH.Pluck.CardOnTitle'), text: L('PUMPKINCOACH.Pluck.CardOnText') }
      : { title: L('PUMPKINCOACH.Pluck.CardOffTitle'), text: L('PUMPKINCOACH.Pluck.CardOffText') }
    case 'chargen-card': return {
      title: F(data.title === 'mode' ? 'PUMPKINCOACH.Chargen.ModeCardTitle' : 'PUMPKINCOACH.Chargen.CardTitle', { name: data.name ?? '' }),
      steps: (Array.isArray(data.steps) ? data.steps : []).map(s => stepLine(s, i18n)),
      notes: (Array.isArray(data.notes) ? data.notes : []).map(n => noteLine(n, i18n))
    }
    case 'market-note': return {
      text: F(data.kind === 'took' ? 'PUMPKINCOACH.Market.Took' : 'PUMPKINCOACH.Market.Bought', { name: data.name ?? '', item: data.item ?? '', cost: data.cost ?? 0 })
    }
    default: return { ...data }
  }
}

/**
 * This client's language, for cardView, and `target`, who a tick's value is in this world now
 * (damage-targets.mjs worldTargetName), or null; the list of targets is read once for a card.
 */
export const i18nHere = () => {
  let listed = null
  return {
    L: k => game.i18n.localize(k),
    F: (k, d) => game.i18n.format(k, d),
    has: k => game.i18n.has(k),
    P: (k, n, d) => plural(k, n, d),
    list: numberList,
    names: listOf,
    target: value => {
      if (!value || !damageTargetOf(value)) return null
      listed ??= targetNames(damageTargetsNow())
      return worldTargetName(value, listed)
    }
  }
}

/* -------------------------------------------- */
/*  Posting and drawing                          */
/* -------------------------------------------- */

const noteElement = (doc, view) => {
  const p = doc.createElement('p')
  p.className = 'pumpkin-coach pc-market-note'
  const icon = doc.createElement('i')
  icon.className = 'fa-solid fa-store'
  icon.inert = true
  p.append(icon, ` ${view.text}`)
  return p
}

/** A card's HTML and its flag, in this client's language, for the message that carries it. */
export const postedCard = async (name, data) => {
  const view = cardView(name, data, i18nHere())
  const { path } = CARDS[name]
  const html = path ? await foundry.applications.handlebars.renderTemplate(path, view) : noteElement(document, view).outerHTML
  return { html, flag: { name, data } }
}

/** A roll card: its flavor and its flag. */
export const rollCard = async (name, data) => {
  const { html, flag } = await postedCard(name, data)
  return { flavor: html, flag }
}

/**
 * A roll card's facts with the roller's badges as they stand at the roll, when the card is one that
 * wears them (BADGE_CARDS): `ailing`, her Ailments, each with the sentence of the GM's Ailments table
 * that says what it does ('' while it is not built; ailment-view.mjs), and `cursed`, her curses
 * (cursed.mjs), each only when she has any and the facts carry none yet. Kept on the card, so an
 * Ailment or a curse ended later leaves it as rolled. Anyone who rolls has both: a Princess or an NPC.
 */
export const withBadges = (actor, name, data) => {
  if (!BADGE_CARDS.has(name) || !actor) return data
  const add = {}
  if (!data?.ailing) {
    const ailments = actor.system?.ailments
    const ailing = Object.values(ailments ?? {}).some(Boolean) ? ailmentBadges(ailments, ailmentTexts(worldServices().rows(AILMENT_TABLE))) : []
    if (ailing.length) add.ailing = ailing
  }
  if (!data?.cursed) {
    const cursed = cursesOn(actor, undefined, () => '')
    if (cursed.length) add.cursed = cursed
  }
  return Object.keys(add).length ? { ...data, ...add } : data
}

/** Who a card speaks as: the actor, as core's ChatMessage.getSpeaker has it. */
export const speakerOf = actor => CONFIG.ChatMessage.documentClass.getSpeaker({ actor })

/**
 * Post a card with no roll, spoken by the actor, made as core's Roll#toMessage makes a message, so the
 * user's message mode applies. `flags` sits beside the card in the system's flags. The message made.
 */
export const postCardMessage = async (actor, name, data, flags = {}, { messageMode = null } = {}) => {
  const { html, flag } = await postedCard(name, data)
  const Message = CONFIG.ChatMessage.documentClass
  const msg = new Message({ author: game.user.id, speaker: speakerOf(actor), content: html, flags: { [FLAG_SCOPE]: { card: flag, ...flags } } })
  msg.applyMode(messageMode || game.settings.get('core', 'messageMode'))
  return Message.create(msg)
}

/**
 * Post a roll on its card (core's Roll#toMessage, so the user's message mode applies unless
 * `messageMode` names one: a spell cast by anyone who is no Princess, magic-rules.mjs
 * castMessageMode), spoken by the actor. `flags` sits beside the card in the system's flags: the
 * roll's facts, a Mishap's follow-ups. The message made.
 */
export const postRollCard = async (actor, roll, name, data, flags = {}, { messageMode = null } = {}) => {
  const { flavor, flag } = await rollCard(name, withBadges(actor, name, data))
  return roll.toMessage({ speaker: speakerOf(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, ...flags } } }, messageMode ? { messageMode } : {})
}

/**
 * Post a card whispered to the GMs and the actor's owners (whisper.mjs says when to fewer), spoken
 * by the actor: the creation card, the level-up card and the market note. `flags` sits beside the
 * card in the system's flags. `rolls` ride on it so their dice are thrown (Air Bladder's way, the
 * user's ruling, 2026-12-07): Dice So Nice throws a created message's rolls with no call of ours, and
 * core gives a message with rolls its dice sound, once. The card's content still shows (core draws
 * rolls only into an empty one); a reader it is not whispered to sees core's "rolled privately"
 * line, as for any private roll, and bindRollCard leaves that hidden. Any other option is the create's
 * operation, such as `pcUndo` for a card the GM's client posts for a player (Foundry review #10).
 */
export const whisperCard = async (actor, name, data, flags = {}, { rolls = [], ...operation } = {}) => {
  const { html, flag } = await postedCard(name, data)
  const Message = CONFIG.ChatMessage.documentClass
  return Message.create({
    speaker: Message.getSpeaker({ actor }),
    whisper: whisperToOwners(actor),
    content: html,
    ...(rolls.length ? { rolls } : {}),
    flags: { [FLAG_SCOPE]: { card: flag, ...flags } }
  }, operation)
}

/**
 * Give a card's dice their moment before a sheet covers them: two seconds at most (Air Bladder's
 * awaitDiceAnimation, its ruling of 2026-09-02: the sheet may cover dice still rolling, not at
 * once). Dice So Nice's own wait resolves at once when it shows nothing; with no Dice So Nice
 * there is nothing to wait for. A dice module's failure never holds a Princess up.
 * @returns {Promise<boolean>} whether the animation finished
 */
export const diceGlimpse = async (messageId, { timeoutMs = 2000 } = {}) => {
  if (!messageId || typeof game.dice3d?.waitFor3DAnimationByMessageID !== 'function') return false
  let timer = null
  try {
    return await Promise.race([
      Promise.resolve(game.dice3d.waitFor3DAnimationByMessageID(messageId)).then(() => true),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), timeoutMs) })
    ])
  } catch (err) {
    console.warn('Pumpkin Coach | waiting on the dice failed', err)
    return false
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** The partial that draws words in paragraphs of runs (gift-lookup.mjs textBlocks), on the cards, the Gifts page and the ability card. */
export const TEXT_BLOCKS_PARTIAL = `${SYSTEM_PATH}/templates/parts/text-blocks.hbs`

/** The partial that draws the doubles line and its Mishaps on the Gift Dice and spell cards, in each card's own words. */
export const CHAT_MISHAPS_PARTIAL = `${SYSTEM_PATH}/templates/parts/chat-mishaps.hbs`

/** The partial that draws a roll card's badges (badgesView). */
export const CHAT_BADGES_PARTIAL = `${SYSTEM_PATH}/templates/parts/chat-badges.hbs`

/** The templates loaded at start, so a card can be drawn again as its message renders, without waiting. */
export const loadRollCards = () => foundry.applications.handlebars.loadTemplates([...Object.values(CARDS).map(c => c.path).filter(Boolean), TEXT_BLOCKS_PARTIAL, CHAT_MISHAPS_PARTIAL, CHAT_BADGES_PARTIAL])

/**
 * Draw a rendered message's card again in this client's language (the `renderChatMessageHTML` hook,
 * main.mjs). Only a card Foundry shows is redrawn: a hidden roll's stays hidden. An attack's hit and
 * damage are drawn from the message's roll, as the GM's Apply reads them (attackAsRolled).
 */
export const bindRollCard = (message, html) => {
  const card = message.getFlag?.(FLAG_SCOPE, 'card')
  const spec = card && CARDS[card.name]
  if (!spec || !card.data) return
  const old = html?.querySelector?.(spec.selector)
  if (!old) return
  const data = card.name === 'attack'
    ? attackAsRolled(card.data, { roll: message.getFlag(FLAG_SCOPE, 'roll'), rolls: (message.rolls ?? []).map(r => ({ total: r?.total ?? null, formula: r?.formula ?? '' })) })
    : card.data
  const view = cardView(card.name, data, i18nHere())
  let fresh
  if (spec.path) {
    const template = Handlebars.partials[spec.path]
    if (typeof template !== 'function') return
    const box = old.ownerDocument.createElement('div')
    box.innerHTML = template(view, { allowProtoMethodsByDefault: true, allowProtoPropertiesByDefault: true })
    fresh = box.firstElementChild
  } else {
    fresh = noteElement(old.ownerDocument, view)
  }
  if (fresh) old.replaceWith(fresh)
}
