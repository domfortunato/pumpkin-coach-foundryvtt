/**
 * The Princess sheet's number controls: the Heart Points bar's steps, and the shield's − and +
 * steps, circular arrow and typed box. The bar's steps, the arrow and the box are Air Bladder's
 * widgets, which Air Bladder keeps in its sheet class; the shield's steps copy the bar's
 * (docs/design.md, A Princess's Armor). Here they sit beside the sheet, as Rest (rest.mjs) and the
 * rail (tab-rail.mjs) do, and the sheet's actions keep their guards. Each write is queued per
 * Princess and reads her inside the job, so presses land in the order made: her Heart Points in one
 * queue, which the steps, Rest, Picnic, first aid, damage and healing share (hpQueue), her Armor in
 * another (armorQueue), her Pluck in a third (stepPluck).
 */
import { serial } from '../serial.mjs'
import { armorOverrideFor, armorOverrideTyped } from '../system-fields.mjs'
import { hpStepValue } from './dice-track.mjs'
import { pluckOf } from './pluck.mjs'

/** Run `job` in her Heart Points queue, which the bar's steps, damage, healing, first aid, Rest and Picnic share. */
export const hpQueue = (actor, job) => serial(`hp:${actor.uuid}`, job)

/** Run `job` in her Armor queue: the shield's box, its steps and its arrow (docs/design.md, A Princess's Armor). */
export const armorQueue = (actor, job) => serial(`armor:${actor.uuid}`, job)

/**
 * The Heart Points bar's steps: one up or down, never below 0 nor above her maximum when she has
 * one (dice-track.mjs hpStepValue). Queued per Princess and read inside the job, so two quick
 * presses move her by two.
 */
export const stepHp = (actor, step) => hpQueue(actor, () => actor.update({ 'system.hp.value': hpStepValue(actor.system.hp?.value, actor.system.hp?.max, step) }))

/**
 * The shield's steps: her Armor one up or down, never below 0, set by hand over what she has
 * equipped; a step that lands on what she wears gives it back to it (no circular arrow), the rule a
 * token's Armor follows too (system-fields.mjs armorOverrideFor). Queued per Princess and read
 * inside the job, as the Heart Points steps are.
 */
export const stepArmor = (actor, step) => armorQueue(actor, () => {
  const write = armorOverrideFor((Number(actor.system.armor?.value) || 0) + step, actor.system.armor)
  if (write === undefined) return
  return actor.update({ 'system.armor.override': write })
})

/**
 * Pluck's steps (pluck.mjs; docs/design.md, Pluck Points): her Pluck one up or down. Queued per
 * Princess and read inside the job, as the Armor steps are; the Princess model holds it to 0 to 5,
 * or to her ceiling while locked, so a step past it writes nothing new.
 */
export const stepPluck = (actor, step, options = {}) => serial(`pluck:${actor.uuid}`, () => {
  const { value } = pluckOf(actor.system)
  return actor.update({ 'system.pluck.value': value + step }, options)
})

/** The circular arrow on the shield: back to what she wears, in the steps' and the box's queue for her (review of 2026-12-04). */
export const resetArmor = actor => armorQueue(actor, () => actor.update({ 'system.armor.override': null }))

/**
 * The shield's number is no form field: typing one sets her Armor by hand (`armor.override`), and an
 * emptied box gives it back to what she wears (Air Bladder's armor input), as typing what she wears
 * does: the token's rule and the steps' (armorOverrideFor; the maintainer's ruling, 2026-12-04;
 * docs/design.md, A Princess's Armor). Any other number is kept as typed. It joins the steps' queue
 * for her and reads her inside the job, so a step and a typed number land in the order made. A number
 * that changes nothing writes nothing; no update then draws the sheet again, so the handler puts the
 * box back to the Armor she shows (a typed 1.5 or 01 would stay in it). Bound on each render.
 */
export const bindArmorBox = sheet => {
  sheet.element.querySelector('input.pc-armor-input')?.addEventListener('change', event => {
    event.stopPropagation()
    if (!sheet.isEditable) return
    const input = event.currentTarget
    const raw = input.value
    const actor = sheet.actor
    armorQueue(actor, () => {
      const armor = actor.system.armor ?? {}
      const write = armorOverrideTyped(raw, armor)
      if (write !== undefined) return actor.update({ 'system.armor.override': write })
      if (input.isConnected) input.value = String(Number(armor.value) || 0)
    })
  })
}
