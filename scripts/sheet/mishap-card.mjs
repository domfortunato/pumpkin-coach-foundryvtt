/* global Roll, foundry, game, ui */
/**
 * A Mishap's follow-ups on the card of the roll that brought it (docs/design.md, Mishap
 * follow-ups): a button for each thing the Mishap asks that the system can do (mishap-rules.mjs),
 * kept on the message by the roll (rolls.mjs, magic.mjs). Buttons, never automatic: the table may
 * rule otherwise. Each is used once, which the message records, so a card drawn again cannot do it
 * twice. For whoever rolled, when the Princess is theirs, and for a Game Master. Each posts a card of
 * its own, which carries its Undo (chat/undo.mjs keeps a record only on a card the action posted).
 * A Princess's cards only: the follow-ups damage, mark and curse the roller, and damage to anyone
 * else is not built, so a card that speaks for anyone else (a cast by a character who is no
 * Princess keeps none: magic.mjs) runs and draws none, even should its flag carry some
 * (docs/design.md, Magic for anyone who is no Princess).
 */
import { FLAG_SCOPE } from '../constants.mjs'
import { worldServices } from '../chargen/create.mjs'
import { AILMENTS } from '../system-fields.mjs'
import { curseName, curseRows, rollCurse, toggleCurse } from './curses.mjs'
import { tickedRows } from './curse-view.mjs'
import { DAMAGE_APPLIED, applyDamage, applyHeal, control, damageOn, postCard, rollWounded, speakerFor, stamp } from './damage.mjs'
import { fillTokens } from './gift-lookup.mjs'
import { postedCard, rollCard } from './roll-cards.mjs'
import { withUndo } from '../chat/undo.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** The message flags: the follow-ups a roll's Mishaps ask, and which of them were used. */
export const FOLLOW = 'follow'
export const FOLLOW_DONE = 'followDone'

/**
 * A used follow-up's mark: a flag of its own for each (`followDone0`, `followDone1`), so each is a path
 * new to the message, which its Undo deletes alone. Under one `followDone` object (review #6), the
 * first one used was recorded as the whole object, and a second one used since made the first's
 * Undo read it as written over and leave it, its button never back.
 */
export const followDoneKey = index => `${FOLLOW_DONE}${index}`

/** Whether a message's follow-up was used: its own mark, or, on a card from before, the old object's. */
export const isFollowDone = (message, index) =>
  Boolean(message.getFlag(FLAG_SCOPE, followDoneKey(index)) || message.getFlag(FLAG_SCOPE, FOLLOW_DONE)?.[index])

/** The Spells table, by the catalogue's name. */
const SPELLS_TABLE = 'Spells'

const ICONS = { damage: 'fa-solid fa-burst', heal: 'fa-solid fa-heart-circle-plus', ailment: 'fa-solid fa-face-dizzy', curse: 'fa-solid fa-skull-crossbones', wounded: 'fa-solid fa-bandage', spell: 'fa-solid fa-hand-sparkles' }

/** A follow-up's words, in this reader's language. */
export const followLabel = f => {
  switch (f.kind) {
    case 'damage': return f.test
      ? F('PUMPKINCOACH.Mishap.DamageTest', { virtue: L(`PUMPKINCOACH.Sheet.Virtue.${f.test}`), amount: f.formula })
      : F('PUMPKINCOACH.Mishap.Damage', { amount: String(f.formula).replace(/^1d/, 'd') })
    case 'heal': return F('PUMPKINCOACH.Mishap.Heal', { amount: String(f.formula).replace(/^1d/, 'd') })
    case 'ailment': return F('PUMPKINCOACH.Mishap.Ailment', { ailment: L(`PUMPKINCOACH.Sheet.Ailment.${f.ailment}`) })
    case 'curse': return f.row ? F('PUMPKINCOACH.Mishap.CurseRow', { curse: curseName(f.row) || F('PUMPKINCOACH.Sheet.CurseN', { n: f.row }) }) : L('PUMPKINCOACH.Mishap.CurseRandom')
    case 'wounded': return L('PUMPKINCOACH.Mishap.Wounded')
    case 'spell': return L('PUMPKINCOACH.Mishap.Spell')
    default: return ''
  }
}

/** Damage or healing rolled where all can see, then put on her. Mishap damage is no physical blow: Armor does not count. */
const rollOnto = async (actor, f) => {
  // What it is from: the GM's row's name, kept as it is, else the key of the system's words, which
  // each reader's card words (roll-cards.mjs fromWords), never words in this client's language.
  const source = String(f.name ?? '')
  const sourceKey = 'mishap'
  const roll = await new Roll(f.formula).evaluate()
  if (f.kind === 'heal') {
    const { flavor, flag } = await rollCard('item-roll', { name: source, sourceKey })
    await roll.toMessage({ speaker: speakerFor(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag } } })
    return applyHeal(actor, roll.total, { source, sourceKey })
  }
  const { flavor, flag } = await rollCard('damage', { source, sourceKey })
  const message = await roll.toMessage({ speaker: speakerFor(actor), flavor, flags: { [FLAG_SCOPE]: { card: flag, roll: { kind: 'damage' } } } })
  const landed = await applyDamage(actor, { amount: roll.total, physical: false, source, sourceKey })
  // Hers alone: the card is spent. Those near her too: the Game Master's Apply stays, for the others.
  if (landed && message && !f.nearby) await message.setFlag(FLAG_SCOPE, DAMAGE_APPLIED, { applied: [{ id: actor.id, taken: landed.taken }] })
  return landed
}

/** A random spell from the GM's Spells table, on a spell's card, the Mishap's roll filling its [SUM] and [DICE]. */
const randomSpell = async (actor, f) => {
  const hit = await worldServices().draw(SPELLS_TABLE)
  if (!hit) {
    ui.notifications.warn('PUMPKINCOACH.Mishap.SpellsUnbuilt', { localize: true })
    return null
  }
  const { html, flag } = await postedCard('spell', { spell: hit.name ?? '', source: 'mishap', text: fillTokens(hit.description ?? '', { sum: f.sum, dice: f.dice }), n: f.dice, doubled: [], mishaps: [] })
  const Message = foundry.utils.getDocumentClass('ChatMessage')
  const msg = new Message({ author: game.user.id, speaker: speakerFor(actor), content: html, flags: { [FLAG_SCOPE]: { card: flag } } })
  msg.applyMode(game.settings.get('core', 'messageMode'))
  return Message.create(msg)
}

/**
 * An Ailment ticked on her, and a card saying so (already ticked, the card says that, and nothing is
 * written): the card tells it, so the write is silent, as the Wounded roll's is, and the follow-up's
 * Undo has a card to stand on.
 */
const markAilment = async (actor, f) => {
  if (!AILMENTS.includes(f.ailment)) return null
  const had = Boolean(actor.system.ailments?.[f.ailment])
  if (!had) await actor.update({ [`system.ailments.${f.ailment}`]: true }, { pcSilent: true })
  await postCard(actor, 'mishap-mark', { name: actor.name, ailment: f.ailment, had })
  return true
}

/**
 * A curse of the GM's Curses table ticked by its row, and a card saying so as a random curse's card
 * does (its name and words the GM's table's; already on her, nothing is written). Silent, as that
 * one's: the sheet's tick by hand, through the same toggleCurse, stays told by the change log.
 */
const markCurse = async (actor, row) => {
  if (!Number.isInteger(row) || row < 1) return null
  const had = tickedRows(actor._source.system.curses).includes(row)
  if (!had) await toggleCurse(actor, row, true, { pcSilent: true })
  const hit = (curseRows() ?? []).find(r => Number(r.range?.[0]) === row)
  await postCard(actor, 'mishap-mark', { name: actor.name, row, curse: String(hit?.name ?? '').trim(), text: String(hit?.description ?? ''), had })
  return true
}

const run = async (actor, f) => {
  switch (f.kind) {
    case 'damage':
    case 'heal': return rollOnto(actor, f)
    case 'ailment': return markAilment(actor, f)
    case 'curse': return f.row ? markCurse(actor, f.row) : rollCurse(actor)
    case 'wounded': return rollWounded(actor)
    case 'spell': return randomSpell(actor, f)
    default: return null
  }
}

/** The Princess a card speaks for, whose follow-ups they are, or null for anyone else. */
const rollerOf = message => {
  const actor = game.actors.get(message.speaker?.actor)
  return actor?.type === 'character' ? actor : null
}

/** The follow-ups under way on this client, so a second click does nothing. */
const running = new Set()

/** Do one follow-up of a message, once. */
export const runFollowUp = async (message, index) => {
  const f = message.getFlag(FLAG_SCOPE, FOLLOW)?.[index]
  const actor = rollerOf(message)
  const key = `${message.id}:${index}`
  if (!f || !actor?.isOwner || isFollowDone(message, index) || running.has(key)) return null
  running.add(key)
  try {
    // One Undo for the follow-up and its cards; undone, its mark goes and its button comes back (chat/undo.mjs).
    return await withUndo(async () => {
      const done = await run(actor, f)
      if (done) await message.setFlag(FLAG_SCOPE, followDoneKey(index), true)
      return done
    })
  } finally {
    running.delete(key)
  }
}

/**
 * A rendered message (the `renderChatMessageHTML` hook, after the card is drawn again): a button
 * for each follow-up not yet used, for its roller (her owner) or a Game Master; a line for each used.
 */
export const bindMishapCard = (message, html) => {
  if (!damageOn()) return
  const follow = message.getFlag?.(FLAG_SCOPE, FOLLOW)
  const box = html?.querySelector?.('.pc-chat')
  // Anyone else's card carries none (magic.mjs): nothing is drawn, even from a flag that says
  // otherwise. A card whose Princess is gone still shows the follow-ups used.
  if (game.actors.get(message.speaker?.actor) && !rollerOf(message)) return
  if (!Array.isArray(follow) || !follow.length || !box || box.querySelector('.pc-mishap-follow')) return
  const actor = rollerOf(message)
  const may = Boolean(actor?.isOwner && (message.isAuthor || game.user.isGM))
  const faces = new Set(follow.map(f => f.face)).size
  follow.forEach((f, index) => {
    const words = faces > 1 ? F('PUMPKINCOACH.Mishap.OnFace', { face: f.face, label: followLabel(f) }) : followLabel(f)
    if (isFollowDone(message, index)) {
      const line = stamp(F('PUMPKINCOACH.Mishap.Done', { label: words }))
      line.classList.add('pc-mishap-follow')
      box.append(line)
    } else if (may) {
      const button = control('pc-mishap-follow', ICONS[f.kind] ?? 'fa-solid fa-bolt', words)
      if (f.nearby) button.dataset.tooltipText = L('PUMPKINCOACH.Mishap.NearbyTip')
      button.addEventListener('click', () => runFollowUp(message, index))
      box.append(button)
    }
  })
}
