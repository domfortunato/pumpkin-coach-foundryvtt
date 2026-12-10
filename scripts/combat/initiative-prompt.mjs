/* global foundry, game, Hooks */
/**
 * A Princess added to a combat asks to roll her initiative (the user's ask and answers, 2026-12-08;
 * docs/design.md, The combat tracker). Air Bladder has no such prompt, so this is the system's own,
 * built on the tracker's roll (combat.mjs PumpkinCombat#rollInitiative: her WITS test, its Ailment, the
 * curse that puts her first, two Actions on a 1, her side and its card).
 *
 * Who is asked (initiative-rules.mjs initiativeAsks): her players who are on, each on their own client,
 * or the active GM when none of them is on; never about a combatant already rolled or hidden from the
 * players, nor about anyone who is not a Princess. Combatants made together (several tokens toggled at
 * once, or a new combat with its combatants) are gathered for a moment and asked about in one window,
 * whose Roll rolls them in one batch, as Roll All does. Later leaves the tracker's roll button. The
 * window closes by itself once nobody it asks about is owed a roll any more (rolled from the tracker,
 * by Roll All or by another of her players), or its combat is gone, and is drawn again for the rest
 * when only some are. A Princess whose curse puts her first is told she needs no roll. The world setting
 * `initiative-prompt`, on by default, switches it off.
 */
import { SETTINGS, SYSTEM_ID } from '../constants.mjs'
import { listOf, plural } from '../i18n.mjs'
import { ailmentHint } from '../sheet/damage.mjs'
import { AILMENT_OF } from '../sheet/damage-rules.mjs'
import { CURSE_ICON, actsFirstCurse, unnamedCurse } from '../sheet/cursed.mjs'
import { DIALOG_WIDTH, dialogClasses, dialogLead } from '../sheet/theme.mjs'
import { initiativeAsks, owedInitiative } from './initiative-rules.mjs'

const L = key => game.i18n.localize(key)
const F = (key, data) => game.i18n.format(key, data)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

const ICON = 'fa-solid fa-dice-d20'

/**
 * A line naming a Princess whose roll an Ailment makes disadvantage, drawn as the roll dialogs' Ailment
 * line is (damage.mjs ailmentHint: its glyph on the warning strip). Not that line itself: it offers a
 * choice of roll this window does not have, and names nobody (Foundry review #9).
 */
const ailingLine = combatant => {
  const text = F('PUMPKINCOACH.Initiative.AskAiling', { name: combatant.name, ailment: L(`PUMPKINCOACH.Sheet.Ailment.${AILMENT_OF.wits}`) })
  return `<p class="pc-ailing"><i class="fa-solid fa-shield-exclamation" aria-hidden="true"></i><span>${esc(text)}</span></p>`
}

/**
 * A line naming a Princess whom the curse that puts her first spares the roll, in place of her Ailment
 * line: the tracker's roll reads that curse before her WITS (combat.mjs rollInitiative; Foundry review
 * #10). Drawn on the same strip, under the curses' glyph; the curse named as the initiative card names
 * it, the GM's row's name or "Curse N" for a row the table lacks.
 */
const cursedLine = (combatant, curse) => {
  const text = F('PUMPKINCOACH.Initiative.AskCursed', { name: combatant.name, curse: curse.name || unnamedCurse(curse.row) })
  return `<p class="pc-ailing pc-cursed-first"><i class="${CURSE_ICON}" aria-hidden="true"></i><span>${esc(text)}</span></p>`
}

/** What the window says of one combatant's roll: the curse that spares it, else an Ailment on WITS, else nothing. */
const rollLine = combatant => {
  const actor = combatant.actor
  if (!actor) return ''
  const curse = actor.type === 'character' ? actsFirstCurse(actor) : null
  if (curse) return cursedLine(combatant, curse)
  return ailmentHint(actor, ['wits']).keys.length ? ailingLine(combatant) : ''
}

/** How long combatants made together are gathered before they are asked about (ms). */
const GATHER_MS = 200

/** The ids waiting to be asked about, by combat id, and the timer that asks. */
const gathered = new Map()
let gatherTimer = null

/** The open prompts, by combat id: the window (null until it is drawn) and the ids it asks about. */
const open = new Map()

/** The ids of the active users, not GMs, who own an actor. */
const playersOf = actor => actor
  ? game.users.filter(u => u.active && !u.isGM && actor.testUserPermission(u, 'OWNER')).map(u => u.id)
  : []

/** A combatant as initiativeAsks reads it. */
const rowOf = combatant => ({
  id: combatant.id,
  type: combatant.actor?.type,
  initiative: combatant.initiative,
  hidden: combatant.hidden,
  owners: playersOf(combatant.actor)
})

/** This client's user, as initiativeAsks reads it. */
const me = () => ({ user: game.user.id, isGM: game.user.isGM, activeGM: game.user.isActiveGM })

/** The ids of a combat's combatants still owed a roll, of those given. */
const owedIn = (combat, ids) => owedInitiative(ids, combat?.combatants?.contents ?? [])

/** A combatant joined a combat: gathered, if this client is to ask about it. */
const onCreate = combatant => {
  if (!game.settings.get(SYSTEM_ID, SETTINGS.initiativePrompt)) return
  const combat = combatant.parent
  if (!combat || !initiativeAsks([rowOf(combatant)], me()).length) return
  if (!gathered.has(combat.id)) gathered.set(combat.id, new Set())
  gathered.get(combat.id).add(combatant.id)
  clearTimeout(gatherTimer)
  gatherTimer = setTimeout(askGathered, GATHER_MS)
}

/** Ask about what was gathered, one window for each combat (an open one is replaced, with its ids kept). */
const askGathered = () => {
  gatherTimer = null
  for (const [combatId, ids] of [...gathered]) {
    gathered.delete(combatId)
    const combat = game.combats.get(combatId)
    const had = open.get(combatId)
    const all = owedIn(combat, [...new Set([...(had?.ids ?? []), ...ids])])
    if (!all.length) continue
    // A window not drawn yet has no dialog to close: drawn, it finds itself replaced and closes (ask).
    if (had) {
      open.delete(combatId)
      had.dialog?.close()
    }
    ask(combat, all)
  }
}

/**
 * The window for one combat's ids: Roll rolls those still owed, in one batch; Later leaves them. It is
 * registered before it is drawn (Foundry review #9: registered only once drawn, a roll meanwhile left it
 * asking about someone rolled, and a second gathering opened a second window beside it). Drawn, it
 * closes at once when nobody it asks about is owed a roll any more, or a newer window replaced it.
 */
const ask = async (combat, ids) => {
  const combatants = ids.map(id => combat.combatants.get(id)).filter(Boolean)
  if (!combatants.length) return
  const entry = { ids, dialog: null }
  open.set(combat.id, entry)
  const lines = combatants.map(rollLine).join('')
  const names = listOf(combatants.map(c => c.name))
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: L('PUMPKINCOACH.Initiative.AskTitle'), icon: ICON },
    classes: dialogClasses(combatants[0].actor, 'pc-initiative-ask'),
    position: { width: DIALOG_WIDTH },
    content: dialogLead(plural('PUMPKINCOACH.Initiative.Ask', combatants.length, { names }), ICON) + lines,
    rejectClose: false,
    buttons: [
      { action: 'roll', label: 'PUMPKINCOACH.Initiative.AskRoll', icon: ICON, default: true },
      { action: 'later', label: 'PUMPKINCOACH.Initiative.AskLater', icon: 'fa-solid fa-clock' }
    ],
    render: (_event, dialog) => {
      entry.dialog = dialog
      if (open.get(combat.id) !== entry || !owedIn(game.combats.get(combat.id), ids).length) dialog.close()
    }
  }).finally(() => {
    if (open.get(combat.id) === entry) open.delete(combat.id)
  })
  if (answer !== 'roll') return
  const owed = owedIn(combat, ids)
  if (owed.length) await combat.rollInitiative(owed)
}

/**
 * A combat's prompt closes once nobody it asks about is owed a roll, or the combat is gone. While some
 * still are, one rolled or gone is no longer named: the window is replaced by one asking about the rest,
 * as askGathered replaces it (Foundry review #10: its names and lines were drawn once, and kept naming
 * her). The new window asks about exactly those owed, so it is replaced again only when another is not.
 */
const recheck = combatId => {
  const entry = open.get(combatId)
  if (!entry) return
  const combat = game.combats.get(combatId)
  const owed = owedIn(combat, entry.ids)
  if (owed.length === entry.ids.length) return
  open.delete(combatId)
  entry.dialog?.close()
  if (owed.length) ask(combat, owed)
}

/** The hooks, set at ready (main.mjs). */
export const registerInitiativePrompt = () => {
  Hooks.on('createCombatant', combatant => onCreate(combatant))
  Hooks.on('updateCombatant', (combatant, change) => {
    if ('initiative' in change) recheck(combatant.parent?.id)
  })
  Hooks.on('deleteCombatant', combatant => recheck(combatant.parent?.id))
  Hooks.on('deleteCombat', combat => recheck(combat.id))
}
