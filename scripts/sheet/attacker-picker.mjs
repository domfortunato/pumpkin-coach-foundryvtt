/* global foundry, game */
/**
 * The Damage page's attacker picker (the user's ask, 2026-12-08; docs/design.md, Damage and Wounds: The
 * attacker picker): an Attacker select of every character who is no Princess (attacker-rules.mjs), then
 * an Attack select of theirs; picking fills Source with the attack and who makes it, and the damage with
 * its dice, both still the Game Master's to change. An attacker with one attack has it picked at once.
 * Picked alone, an attacker with no attack fills Source with their name. The lists follow the world while
 * the page is open (Dashboard syncDamageTargets), keeping what was picked while it is still there.
 */
import { attackerGroups, attacksOf } from './attacker-rules.mjs'
import { damageTargetOf } from './damage-targets.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/**
 * Who may attack now: the target list's rows of tokens (`targets`, damage-targets.mjs damageTargetsNow),
 * which are only of characters who are no Princess, then the sidebar's characters.
 */
export const attackersNow = targets => attackerGroups({
  scene: (targets?.groups ?? []).flatMap(g => g.rows).filter(r => r.token),
  npcs: game.actors.filter(a => a.type === 'npc').map(a => ({ id: a.id, name: a.name, folder: a.folder?.id ?? null })),
  folders: game.folders.filter(f => f.type === 'Actor').map(f => ({ id: f.id, name: f.name, parent: f.folder?.id ?? null })),
  lang: game.i18n.lang
})

/** Each select's options as last written, so a patch that changes nothing writes nothing. */
const written = new WeakMap()

/** Write a select's options when they differ, so a list the Game Master has open is not shut by a patch. */
const writeOptions = (select, html) => {
  if (written.get(select) === html) return
  select.innerHTML = html
  written.set(select, html)
}

const option = (value, label, { selected = false, disabled = false } = {}) => `<option value="${esc(value)}"${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}>${esc(label)}</option>`

/** The Attacker select's options: none first, then a group for the scene's tokens and one for each folder. */
const attackerOptions = (groups, picked) => option('', L('PUMPKINCOACH.Damage.AttackerNone'), { selected: !picked }) + groups.map(g => {
  const label = g.scene ? L('PUMPKINCOACH.Damage.AttackerScene') : g.path ?? L('PUMPKINCOACH.Damage.NoFolder')
  return `<optgroup label="${esc(label)}">${g.rows.map(r => option(r.value, r.name, { selected: r.value === picked })).join('')}</optgroup>`
}).join('')

/** The attacks of the attacker picked, read from their actor (an unlinked token's own). */
const attacksNow = value => {
  const actor = value ? damageTargetOf(value)?.actor : null
  return actor ? attacksOf(actor.items.contents) : []
}

/**
 * The Attack select for the attacker picked: hidden with none; a line saying so when they have no
 * attack; else a line asking for one and their attacks, what was picked kept while it is still there.
 * `fill`: the attacker was just picked, so an only attack is picked and the fields filled.
 */
const showAttacks = (page, { fill = false } = {}) => {
  const value = page.querySelector('[name=attacker]')?.value ?? ''
  const select = page.querySelector('[name=attack]')
  const group = select?.closest('.form-group')
  if (!select || !group) return
  group.hidden = !value
  const attacks = attacksNow(value)
  const kept = attacks.some(a => a.id === select.value) ? select.value : ''
  const html = attacks.length
    ? option('', L('PUMPKINCOACH.Damage.AttackPick')) + attacks.map(a => option(a.id, F('PUMPKINCOACH.Damage.AttackOption', { name: a.name, formula: a.formula }))).join('')
    : option('', L('PUMPKINCOACH.Damage.AttackNone'), { disabled: true })
  writeOptions(select, html)
  select.value = kept
  if (!fill) return
  if (attacks.length === 1) {
    select.value = attacks[0].id
    fillFromAttack(page)
  } else if (value && !attacks.length) {
    const source = page.querySelector('[name=source]')
    if (source) source.value = attackerName(page)
  }
}

/** The attacker's name as the select shows it: a token's copy numbered. */
const attackerName = page => page.querySelector('[name=attacker]')?.selectedOptions?.[0]?.textContent ?? ''

/** Source and the damage from the attack picked: "the attack (who makes it)" and its dice. */
const fillFromAttack = page => {
  const id = page.querySelector('[name=attack]')?.value
  const attack = id ? attacksNow(page.querySelector('[name=attacker]')?.value).find(a => a.id === id) : null
  if (!attack) return
  const source = page.querySelector('[name=source]')
  const formula = page.querySelector('[name=formula]')
  if (source) source.value = F('PUMPKINCOACH.Damage.AttackSource', { attack: attack.name, attacker: attackerName(page) })
  if (formula) formula.value = attack.formula
}

/**
 * The Attacker select brought up to date with the world (`targets`, the target list as just read), and
 * the Attack select with it; an attacker gone is unpicked.
 */
export const patchAttackers = (page, targets) => {
  const select = page?.querySelector('[name=attacker]')
  if (!select) return
  const groups = attackersNow(targets)
  const picked = groups.some(g => g.rows.some(r => r.value === select.value)) ? select.value : ''
  writeOptions(select, attackerOptions(groups, picked))
  select.value = picked
  showAttacks(page)
}

const bound = new WeakSet()

/** The picker's behaviour on a drawn page, once per page element: its lists filled, and each pick acted on. */
export const bindAttackerPicker = (page, targets) => {
  if (!page || bound.has(page)) return
  bound.add(page)
  page.querySelector('[name=attacker]')?.addEventListener('change', () => showAttacks(page, { fill: true }))
  page.querySelector('[name=attack]')?.addEventListener('change', () => fillFromAttack(page))
  patchAttackers(page, targets)
}
