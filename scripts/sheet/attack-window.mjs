/* global canvas, foundry, game */
/**
 * A Princess's Attack window (the user's ask, 2026-12-08; docs/design.md, Damage and Wounds: A
 * Princess's Attack window), Air Bladder's `askAttack` ported: one window for every attack of hers,
 * opened by the dice rail's burst, the Purse's d20 on a weapon (on that weapon) and her hotbar macro
 * (on its weapon and Virtue), titled just Attack (the user's ask, 2026-12-10). Two folds, closed to
 * start, each head saying what is picked, so the window opens a few lines tall:
 *
 * - Weapon: her weapons with dice, in the sheet's order, then Improvised, its dice typed in its own
 *   row (1d4 to start; typing there picks it), and Unarmed (1). Picking one sets the Virtue to its way.
 * - Virtue: RESOLVE at hand, GRACE ranged.
 *
 * The attack is aimed at her Foundry targets, read as the button is pressed (`targetFold(...).ticked`:
 * only the tokens she may be told about, named as the Damage page names them), so a hit's card names
 * them and the GM's Apply hits them; it had a Target fold of its own until the user's ask of
 * 2026-12-10. The d20's three ways are the footer; the default is filled with the accent (attack.mjs
 * modeButtons), an Ailment on the Virtue picked makes disadvantage the default, glowing, and the mark
 * follows the Virtue as it changes. The Target fold below is the cast dialog's (sheet/magic.mjs),
 * through `targetFold`.
 */
import { attacksOf } from './attacker-rules.mjs'
import { AILING_DEFAULT, D20_DEFAULT, IMPROVISED, UNARMED, attackChoices, attackTargetGroups, modeButtons, openingWeapon, targetHead } from './attack.mjs'
import { damageTargetGroups, targetValueOfToken } from './damage-rules.mjs'
import { bindDamageList, targetNames, tokenFacts, unlightDamageList } from './damage-targets.mjs'
import { ailmentHint, damageOn } from './damage.mjs'
import { dialogBesideOf } from './host-window.mjs'
import { DIALOG_WIDTH, dialogClasses } from './theme.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/* -------------------------------------------- */
/*  The Target fold                              */
/* -------------------------------------------- */

/**
 * The tokens she may be told about on the viewed scene, in groups (attack.mjs attackTargetGroups), and
 * whether a scene is viewed. A copy's number is its number among all the scene's tokens of its name, as
 * the Game Master's list counts them (damage-targets.mjs), so the names on the card are the names the
 * GM's Apply stamps.
 */
const tokenTargets = actor => {
  const scene = canvas?.scene ?? null
  if (!scene) return { scene: false, groups: [] }
  const tokens = scene.tokens.contents
  const names = targetNames({ groups: damageTargetGroups({ tokens: tokens.map(tokenFacts), lang: game.i18n.lang, numbered: (name, n) => F('PUMPKINCOACH.Damage.Copy', { name, n }) }) })
  const targeted = new Set([...(game.user.targets ?? [])].map(t => t.document?.id))
  const rows = []
  for (const token of tokens) {
    // Core's test for whether a user may be shown a token (hidden, unless owned), and the second
    // channel, a secret disposition (TokenDocument#isSecret, read on this client).
    if ((token.hidden && !token.isOwner) || token.isSecret) continue
    const facts = tokenFacts(token)
    const value = targetValueOfToken(facts)
    if (!value) continue
    const princess = facts.type === 'character'
    rows.push({ value, name: princess ? game.actors.get(value)?.name ?? token.name : names.get(value) ?? token.name, princess, token: token.uuid, targeted: targeted.has(token.id) })
  }
  // Her own left out: an unlinked token's actor is that token (its uuid), anyone else their actor.
  return { scene: true, groups: attackTargetGroups(rows, { own: actor?.token?.uuid ?? actor?.id ?? null, lang: game.i18n.lang }) }
}

/** The Target fold's head words: no one in particular, a name, or a name and how many more. */
const targetHeadText = names => {
  const head = targetHead(names)
  if (!head) return L('PUMPKINCOACH.Attack.NoTarget')
  return head.more ? F('PUMPKINCOACH.Attack.TargetMore', { name: head.name, n: head.more }) : head.name
}

/** A fold: its name and head in the summary, its body below; closed to start. */
const foldHtml = (key, name, head, body) => `<details class="pc-attack-fold" data-fold="${key}">` +
  `<summary class="pc-label"><span class="pc-attack-fold-name">${esc(name)}</span> <span class="pc-attack-fold-head">${esc(head)}</span></summary>` +
  `<div class="pc-attack-fold-body">${body}</div></details>`

/**
 * The Target fold for `actor`'s roll, and each row's name by its value; no fold while Damage and Wounds
 * is off. The rows light their token on the map while pointed at (bindTargetFold).
 * @returns {{html: string, names: Map<string, string>, ticked: {value: string, name: string}[]}}
 */
export const targetFold = actor => {
  if (!damageOn()) return { html: '', names: new Map(), ticked: [] }
  const now = tokenTargets(actor)
  const all = now.groups.flatMap(g => g.rows)
  const names = new Map(all.map(r => [r.value, r.name]))
  const ticked = all.filter(r => r.targeted).map(r => ({ value: r.value, name: r.name }))
  const row = r => `<label class="checkbox pc-attack-target"${r.token ? ` data-token="${esc(r.token)}"` : ''}><input type="checkbox" name="target" value="${esc(r.value)}"${r.targeted ? ' checked' : ''}> ${esc(r.name)}</label>`
  const body = !now.scene
    ? `<p class="pc-hint">${esc(L('PUMPKINCOACH.Attack.NoScene'))}</p>`
    : now.groups.length
      ? now.groups.map(g => `<div class="pc-attack-group"><p class="pc-attack-group-name">${esc(L(`PUMPKINCOACH.Attack.Group.${g.key}`))}</p>${g.rows.map(row).join('')}</div>`).join('')
      : `<p class="pc-hint">${esc(L('PUMPKINCOACH.Attack.NoOne'))}</p>`
  return { html: foldHtml('target', L('PUMPKINCOACH.Attack.Target'), targetHeadText(ticked.map(t => t.name)), body), names, ticked }
}

/** The values ticked in a Target fold, each once, with their names. */
export const readTargets = (root, names) => [...new Set([...(root?.querySelectorAll('.pc-attack-fold[data-fold="target"] input[name="target"]:checked') ?? [])].map(b => b.value))]
  .map(value => ({ value, name: names?.get(value) ?? '' }))

/** The Target fold's body, where the rows are. */
const targetBody = root => root?.querySelector('.pc-attack-fold[data-fold="target"] .pc-attack-fold-body') ?? null

/** A Target fold's behaviour: its head follows the ticks, and a row lights its token (damage-targets.mjs bindDamageList). */
export const bindTargetFold = root => {
  const body = targetBody(root)
  if (!body) return
  const head = root.querySelector('.pc-attack-fold[data-fold="target"] .pc-attack-fold-head')
  body.addEventListener('change', () => {
    const names = [...body.querySelectorAll('input[name="target"]:checked')].map(b => b.closest('label')?.textContent.trim() ?? '')
    if (head) head.textContent = targetHeadText(names)
  })
  bindDamageList(body)
}

/** The token a Target fold lit put back, as its dialog closes. */
export const releaseTargetFold = root => unlightDamageList(targetBody(root))

/* -------------------------------------------- */
/*  The window                                   */
/* -------------------------------------------- */

/** The weapon each Princess last attacked with from the window, this session. */
const lastWeapon = new Map()

/** The words a choice is named by: a thing's own name, or the reader's word for Improvised or Unarmed. */
const choiceName = c => (c.id === IMPROVISED ? L('PUMPKINCOACH.Attack.Improvised') : c.id === UNARMED ? L('PUMPKINCOACH.Attack.Unarmed') : c.name)

/**
 * Asks with what, which Virtue and how the d20 is rolled; the targets are her Foundry targets. `weaponId`
 * opens on that weapon (an item id, IMPROVISED or UNARMED) when it is on offer; `virtue` (a hotbar
 * macro's) overrides its way.
 * @returns {Promise<null|{mode: string, weaponId: string, virtue: string, formula: string, targets: {value: string, name: string}[]}>}
 */
export const askAttack = async (actor, { weaponId, virtue, from } = {}) => {
  const weapons = attacksOf(actor.items.contents).map(w => ({ ...w, description: actor.items.get(w.id)?.system?.description ?? '' }))
  const choices = attackChoices(weapons)
  const chosen = openingWeapon(choices, { preselect: weaponId, last: lastWeapon.get(actor.id) })
  const first = choices.find(c => c.id === chosen)
  const startVirtue = ['resolve', 'grace'].includes(virtue) ? virtue : first?.virtue ?? 'resolve'
  const values = Object.fromEntries(['resolve', 'grace'].map(k => [k, Number(actor.system.virtues?.[k]?.value) || 0]))
  const virtueWords = k => F(k === 'grace' ? 'PUMPKINCOACH.Sheet.Roll.AttackRanged' : 'PUMPKINCOACH.Sheet.Roll.AttackAtHand', { virtue: L(`PUMPKINCOACH.Sheet.Virtue.${k}`), value: values[k] })
  const weaponHead = (name, formula) => F('PUMPKINCOACH.Attack.WeaponHead', { name, formula })

  // Improvised's dice are typed in its row, where the others show theirs (the user's pick, 2026-12-10).
  const weaponRows = choices.map(c => `<label class="pc-attack-weapon"><input type="radio" name="weapon" value="${esc(c.id)}" data-virtue="${c.virtue}" data-formula="${esc(c.formula)}"${c.id === chosen ? ' checked' : ''}> ` +
    `<span class="pc-attack-weapon-name">${esc(choiceName(c))}</span> ` +
    (c.id === IMPROVISED
      ? `<input type="text" name="formula" class="pc-attack-formula" value="${esc(c.formula)}" aria-label="${esc(L('PUMPKINCOACH.Attack.Formula'))}">`
      : `<span class="pc-attack-die">${esc(c.formula)}</span>`) + '</label>').join('')
  const virtueRows = ['resolve', 'grace'].map(k => `<label class="pc-attack-virtue"><input type="radio" name="virtue" value="${k}"${k === startVirtue ? ' checked' : ''}> ${esc(virtueWords(k))}</label>`).join('')
  // An Ailment on either Virtue is told above the folds; one on the Virtue picked makes disadvantage the default.
  const ailing = ailmentHint(actor, ['resolve', 'grace'])
  const presetOf = v => (ailing.keys.includes(v) ? 'disadvantage' : 'normal')
  const content = `<div class="pc-attack">${ailing.html}` +
    foldHtml('weapon', L('PUMPKINCOACH.Attack.Weapon'), first ? weaponHead(choiceName(first), first.formula) : '', weaponRows) +
    foldHtml('virtue', L('PUMPKINCOACH.Attack.Virtue'), virtueWords(startVirtue), `<div class="pc-attack-virtues">${virtueRows}</div>`) + '</div>'

  const read = (mode, _event, button) => {
    const form = button.form
    return {
      mode,
      weaponId: form?.querySelector('input[name="weapon"]:checked')?.value ?? chosen,
      virtue: form?.querySelector('input[name="virtue"]:checked')?.value ?? startVirtue,
      formula: String(form?.elements?.formula?.value ?? '').trim(),
      targets: targetFold(actor).ticked
    }
  }
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: L('PUMPKINCOACH.Attack.Title'), icon: 'fa-solid fa-burst' },
    ...dialogBesideOf(from),
    classes: dialogClasses(actor, 'pc-attack-dialog'),
    position: { width: DIALOG_WIDTH },
    content,
    rejectClose: false,
    render: (_event, dialog) => {
      const root = dialog.element
      const head = key => root.querySelector(`.pc-attack-fold[data-fold="${key}"] .pc-attack-fold-head`)
      const formula = root.querySelector('input[name="formula"]')
      // The footer's default follows the Virtue: the one Enter presses, filled with the accent, or
      // glowing when an Ailment set it.
      const syncMode = () => {
        const v = root.querySelector('input[name="virtue"]:checked')?.value ?? startVirtue
        const preset = presetOf(v)
        const ail = ailing.keys.includes(v)
        for (const b of root.querySelectorAll('footer button[data-action]')) {
          const on = b.dataset.action === preset
          b.type = on ? 'submit' : 'button'
          b.classList.toggle(AILING_DEFAULT, on && ail)
          b.classList.toggle(D20_DEFAULT, on && !ail)
          b.toggleAttribute('autofocus', on)
        }
        const h = head('virtue')
        if (h) h.textContent = virtueWords(v)
      }
      const syncWeapon = () => {
        const radio = root.querySelector('input[name="weapon"]:checked')
        const isImprovised = radio?.value === IMPROVISED
        const c = choices.find(x => x.id === radio?.value)
        const h = head('weapon')
        if (c && h) h.textContent = weaponHead(choiceName(c), isImprovised ? formula?.value.trim() || c.formula : c.formula)
      }
      for (const r of root.querySelectorAll('input[name="weapon"]')) {
        r.addEventListener('change', () => {
          // A weapon picked sets the Virtue to its way.
          const way = root.querySelector(`input[name="virtue"][value="${r.dataset.virtue}"]`)
          if (way) way.checked = true
          syncWeapon()
          syncMode()
        })
      }
      // Typing Improvised's dice, or clicking into them, picks it (a click on a field inside a label
      // does not check the label's radio). Focus alone does not: Tab passes through the field on its way
      // to the rest of the window, and took the weapon picked with it (Foundry review #13).
      const pickImprovised = () => {
        const radio = root.querySelector(`input[name="weapon"][value="${IMPROVISED}"]`)
        if (radio && !radio.checked) {
          radio.checked = true
          radio.dispatchEvent(new Event('change', { bubbles: true }))
        }
      }
      formula?.addEventListener('pointerdown', pickImprovised)
      formula?.addEventListener('input', () => {
        pickImprovised()
        syncWeapon()
      })
      for (const r of root.querySelectorAll('input[name="virtue"]')) r.addEventListener('change', syncMode)
      syncWeapon()
      syncMode()
    },
    buttons: modeButtons(read, presetOf(startVirtue), { ailing: ailing.keys.includes(startVirtue) })
  })
  if (!answer || typeof answer !== 'object') return null
  lastWeapon.set(actor.id, answer.weaponId)
  return answer
}
