/* global foundry, game, ui */
/**
 * The sheet's Level up page (core page 45; the rules are chargen/level-fields.mjs): while a Princess
 * has a level pending (a Game Master raised her, or she started above level 1) and is not being
 * created (creation mode), her owners and the Game Master see a page with the
 * lowest pending level's steps, each rolled once (a Game Master may clear one and it is rolled again),
 * then Done, which posts the steps' card and opens the next pending level. Writes pass pcSilent: the
 * card tells them, not the change log. One step at a time per Princess (serial.mjs).
 */
import { FLAG_SCOPE, SETTINGS, SYSTEM_ID } from '../constants.mjs'
import { foundryRoll } from '../rulebook/world-rows.mjs'
import { LEVEL_DICE, LEVEL_STEPS, abilityChoices, currentLevel, hasStep, levelReady, nextAbility, rollHp, rollLevels, rollVirtues, sameGift, stepPatch, stepsOf, withDone, withoutLevel } from '../chargen/level-fields.mjs'
import { VIRTUES } from '../chargen/rules.mjs'
import { chargenEnabled } from '../chargen/create.mjs'
import { giftIsOff } from '../chargen/gift-switch.mjs'
import { serial } from '../serial.mjs'
import { inMode } from './chargen-mode.mjs'
import { giftList, giftNameOf, ownGift, specialAbility } from './gift-view.mjs'
import { pickRow } from './pick-dialog.mjs'
import { whisperCard } from './roll-cards.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const SILENT = () => ({ pcSilent: true })

/** Core's operator that deletes a key in an update (the `-=key` form is deprecated from 14 until 16). */
const DELETE = () => new foundry.data.operators.ForcedDeletion()

/** Whether the Game Master's Abundant Gifts option is on (core page 45). */
export const abundantGifts = () => Boolean(game.settings.get(SYSTEM_ID, SETTINGS.abundantGifts))

/** Her level-up state: { pending, steps }. */
export const levelState = actor => actor?.getFlag(FLAG_SCOPE, 'levelUp') ?? {}

/** The level she is working through, or null. */
export const pendingLevel = actor => currentLevel(levelState(actor))

/**
 * Whether her creation is under way: she is in creation mode, and the creation feature is on. A step
 * rolled again on the Creation page writes her Heart Points and Virtues over a level-up already
 * rolled, so the Level up page waits for Done Creating (the user's ask, 2026-12-06).
 */
const creating = actor => inMode(actor) && chargenEnabled()

/**
 * Whether this user sees her Level up page: a level pending, the user owns her (a GM always does),
 * and her creation is not under way. It opens by itself as the mode ends (princess-sheet.mjs).
 */
export const canLevel = actor => Boolean(actor?.isOwner) && !actor.limited && !creating(actor) && pendingLevel(actor) != null

/** The abilities she has taken by level. */
const abilitiesOf = actor => actor.getFlag(FLAG_SCOPE, 'abilities') ?? {}

/** An ability as the page and the card say it: its Gift's name (when not her own), its number and name. */
const abilityView = (actor, ability) => {
  if (!ability) return null
  const row = specialAbility(ability, ability.n)
  const own = sameGift(ability, ownGift(actor))
  return { n: ability.n, name: row?.name ?? '', text: row?.text ?? '', gift: own ? '' : giftNameOf(ability) }
}

/** What the Level up page shows. */
export const levelView = actor => {
  const level = pendingLevel(actor)
  if (level == null) return null
  const steps = stepsOf(levelState(actor), level)
  const isGM = game.user.isGM
  const abundant = abundantGifts()
  const ability = abilityView(actor, steps.ability)
  const rows = LEVEL_STEPS.map(key => {
    const has = hasStep(steps, key)
    let value = ''
    if (key === 'hp' && has) value = F('PUMPKINCOACH.Level.HpValue', { roll: steps.hp.roll, gain: steps.hp.gain })
    if (key === 'virtues' && has) {
      value = VIRTUES.map(v => {
        const r = steps.virtues[v]
        return F(r?.gain ? 'PUMPKINCOACH.Level.VirtueUp' : 'PUMPKINCOACH.Level.VirtueSame', { virtue: L(`PUMPKINCOACH.Sheet.Virtue.${v}`), roll: r?.roll ?? '', value: (r?.before ?? 0) + (r?.gain ?? 0) })
      }).join(' · ')
    }
    if (key === 'ability' && has) value = ability.gift ? F('PUMPKINCOACH.Level.AbilityOther', ability) : F('PUMPKINCOACH.Level.AbilityOwn', ability)
    if (key === 'dice') value = L('PUMPKINCOACH.Level.DiceValue')
    return {
      key,
      label: L(`PUMPKINCOACH.Level.Step.${key}`),
      value,
      has,
      roll: key !== 'dice' && !has,
      rollLabel: key === 'hp' ? F('PUMPKINCOACH.Chargen.RollDice', { formula: LEVEL_DICE.hp }) : key === 'virtues' ? F('PUMPKINCOACH.Chargen.RollDice', { formula: LEVEL_DICE.virtue }) : L(abundant ? 'PUMPKINCOACH.Level.ChooseAbility' : 'PUMPKINCOACH.Level.TakeAbility'),
      rollIcon: key === 'ability' ? (abundant ? 'fa-list-check' : 'fa-hand-sparkles') : 'fa-dice',
      clear: isGM && key !== 'dice' && has
    }
  })
  return { level, rows, ready: levelReady(steps), blocked: !levelReady(steps), more: (levelState(actor).pending ?? []).length - 1, abundant }
}

/** Write a level's step and its patch in one update. */
const writeStep = (actor, level, key, result, patch) => actor.update({
  ...patch,
  [`flags.${FLAG_SCOPE}.levelUp.steps.${level}.${key}`]: result
}, SILENT())

/**
 * The abilities she may take now, each with its name and text, her own first. Under Abundant Gifts, a
 * Gift the GM switched off offers none (chargen/gift-switch.mjs; the recommendation taken with the plan,
 * 2026-12-08): the GM took it off the table. Her own Gift's is offered whatever.
 */
export const abilityOptions = actor => {
  const level = pendingLevel(actor)
  if (level == null) return []
  const gifts = giftList().filter(g => !giftIsOff({ key: g.key, n: g.row }))
  return abilityChoices({ abilities: abilitiesOf(actor), own: ownGift(actor), gifts, level, abundant: abundantGifts() })
    .map(c => ({ ...c, view: abilityView(actor, c) }))
}

/** The ability she takes: her own Gift's next, or under Abundant Gifts the one picked. Null when none (or dismissed). */
const chooseAbility = async (actor, { from } = {}) => {
  const options = abilityOptions(actor)
  if (!options.length) {
    ui.notifications.warn('PUMPKINCOACH.Level.NoAbility', { localize: true })
    return null
  }
  if (options.length === 1) return options[0]
  const entries = options.map((o, i) => ({
    id: String(i),
    label: o.own ? F('PUMPKINCOACH.Level.AbilityOwn', o.view) : F('PUMPKINCOACH.Level.AbilityOther', o.view),
    hint: o.view.text
  }))
  const id = await pickRow({ title: L('PUMPKINCOACH.Level.ChooseAbility'), entries, from })
  return id == null ? null : options[Number(id)] ?? null
}

/**
 * Roll (or, for the ability, take) one step of her pending level. A step already rolled is left
 * as it is: a Game Master clears it first.
 */
export const rollLevelStep = (actor, key, { from } = {}) => {
  // The ability's picker opens before the queue, so a dismissed one holds nothing up.
  const picked = key === 'ability' ? chooseAbility(actor, { from }) : Promise.resolve(null)
  return picked.then(choice => serial(actor?.uuid, async () => {
    if (!canLevel(actor)) return null
    const level = pendingLevel(actor)
    const steps = stepsOf(levelState(actor), level)
    if (hasStep(steps, key)) return null
    // The GM and her owner may both press Roll: after the dice, the step is looked at again (another
    // client's may have landed meanwhile), and the patch is worked out from her data as it is then.
    const taken = () => pendingLevel(actor) !== level || hasStep(stepsOf(levelState(actor), level), key)
    if (key === 'hp') {
      const result = await rollHp(foundryRoll)
      if (taken()) return null
      await writeStep(actor, level, key, result, stepPatch('hp', result, actor._source.system))
      return result
    }
    if (key === 'virtues') {
      const before = actor._source.system
      const result = await rollVirtues(foundryRoll, Object.fromEntries(VIRTUES.map(v => [v, before.virtues?.[v]?.value])))
      if (taken()) return null
      await writeStep(actor, level, key, result, stepPatch('virtues', result, actor._source.system))
      return result
    }
    if (key === 'ability') {
      if (!choice) return null
      // Taken again from the state as it stands now, in case another client took one meanwhile.
      const still = nextAbility(abilitiesOf(actor), ownGift(actor), choice, level)
      if (!still || still.n !== choice.n) return null
      const result = { key: choice.key ?? null, row: choice.row ?? null, n: choice.n }
      await writeStep(actor, level, key, result, { [`flags.${FLAG_SCOPE}.abilities.${level}`]: result })
      return result
    }
    return null
  }))
}

/** A Game Master takes a step's result away again, with what it added, so it can be rolled again. */
export const clearLevelStep = (actor, key) => serial(actor?.uuid, async () => {
  if (!game.user.isGM || !canLevel(actor)) return null
  const level = pendingLevel(actor)
  const result = stepsOf(levelState(actor), level)[key]
  if (!result) return null
  const patch = { ...stepPatch(key, result, actor._source.system, -1), [`flags.${FLAG_SCOPE}.levelUp.steps.${level}.${key}`]: DELETE() }
  if (key === 'ability') patch[`flags.${FLAG_SCOPE}.abilities.${level}`] = DELETE()
  await actor.update(patch, SILENT())
  return true
})

/** The level's card facts: keys, numbers and the GM's own words. `max`, her most Heart Points after the level. */
const doneFacts = (actor, level, steps, max = Number(actor._source.system.hp?.max) || 0) => {
  const ability = abilityView(actor, steps.ability)
  return {
    kind: 'done',
    name: actor.name,
    level,
    hp: steps.hp ? { roll: steps.hp.roll, dice: steps.hp.dice ?? [], max } : null,
    virtues: VIRTUES.map(v => ({ key: v, roll: steps.virtues?.[v]?.roll ?? null, value: (steps.virtues?.[v]?.before ?? 0) + (steps.virtues?.[v]?.gain ?? 0), up: Boolean(steps.virtues?.[v]?.gain) })),
    ability: ability ? { n: ability.n, name: ability.name, gift: ability.gift } : null
  }
}

/** Whisper a level-up card to the Game Masters and her owners. */
const postLevelCard = (actor, data, rolls = [], operation = {}) => whisperCard(actor, 'level-up', data, {}, { rolls, ...operation })

/** Done: the level comes off her pending list, and its card is posted; the next pending level opens. */
export const finishLevel = actor => serial(actor?.uuid, async () => {
  if (!canLevel(actor)) return null
  const state = levelState(actor)
  const level = currentLevel(state)
  const steps = stepsOf(state, level)
  if (!levelReady(steps)) return null
  const facts = doneFacts(actor, level, steps)
  await actor.update({
    [`flags.${FLAG_SCOPE}.levelUp.pending`]: withoutLevel(state.pending, level),
    [`flags.${FLAG_SCOPE}.levelUp.done`]: withDone(state.done, level),
    [`flags.${FLAG_SCOPE}.levelUp.steps.${level}`]: DELETE()
  }, SILENT())
  await postLevelCard(actor, facts).catch(err => console.warn('Pumpkin Coach | the level-up card could not be posted', err))
  return facts
})

/**
 * A Princess made at random above level 1 (chargen/create.mjs createPrincess, and core-create.mjs's
 * Randomly Generate): every pending level rolled at once and written in one update, her Heart Points
 * filled, then one level card per level, as Done posts (the user's ruling and picks, 2026-12-07;
 * chargen/level-fields.mjs rollLevels). Nothing while she is being made by hand: canLevel is false in
 * creation mode, and her New level page opens as the mode ends.
 * @param {object} [operation] passed to her update and each card, such as `pcUndo` when the GM's client
 *   makes her for a player (chargen/create.mjs serveCreate; Foundry review #10)
 * @returns {Promise<object[]|null>} each level's results, or null when nothing was pending
 */
export const rollStartLevels = (actor, operation = {}) => serial(actor?.uuid, async () => {
  if (!canLevel(actor)) return null
  const state = levelState(actor)
  const result = await rollLevels({
    roll: foundryRoll,
    system: actor._source.system,
    pending: state.pending,
    done: state.done,
    abilities: abilitiesOf(actor),
    own: ownGift(actor)
  })
  if (!result.levels.length) return null
  const update = {
    ...result.system,
    [`flags.${FLAG_SCOPE}.levelUp.pending`]: result.pending,
    [`flags.${FLAG_SCOPE}.levelUp.done`]: result.done
  }
  for (const { level, ability } of result.levels) {
    if (state.steps?.[level]) update[`flags.${FLAG_SCOPE}.levelUp.steps.${level}`] = DELETE()
    if (ability) update[`flags.${FLAG_SCOPE}.abilities.${level}`] = ability
  }
  await actor.update(update, { ...SILENT(), ...operation })
  for (const l of result.levels) {
    // The level's d4 and d20s ride on its card, so their dice are thrown and sound (roll-cards.mjs whisperCard).
    await postLevelCard(actor, doneFacts(actor, l.level, { hp: l.hp, virtues: l.virtues, ability: l.ability }, l.max), l.thrown, operation)
      .catch(err => console.warn('Pumpkin Coach | the level-up card could not be posted', err))
  }
  return result.levels
})

/**
 * The card a raise posts, in the very tab of the Game Master who raised her (main.mjs, updateActor):
 * whispered to her owners and the Game Masters, with a button that opens her sheet.
 */
export const postRaise = (actor, raise) => raise && postLevelCard(actor, { kind: 'raise', name: actor.name, actorId: actor.id, from: raise.from, to: raise.to })
  .catch(err => console.warn('Pumpkin Coach | the level-up card could not be posted', err))

/** The raise card's button: her sheet, which opens on its Level up page while a level is pending. */
export const bindRaiseButton = html => {
  for (const button of html?.querySelectorAll?.('button[data-pc-open-sheet]') ?? []) {
    button.addEventListener('click', event => {
      event.preventDefault()
      const actor = game.actors.get(button.dataset.pcOpenSheet)
      if (actor?.testUserPermission(game.user, 'OBSERVER')) actor.sheet.render({ force: true })
    })
  }
}

/** The dashboard's and the head's word for a pending level-up: "Level 3 to work through", or ''. */
export const pendingText = actor => {
  const level = pendingLevel(actor)
  return level == null ? '' : F('PUMPKINCOACH.Level.Pending', { level })
}

/** Exposed for probes. */
export const levelApi = { levelState, pendingLevel, levelView, abilityOptions, rollLevelStep, clearLevelStep, finishLevel, rollStartLevels }
