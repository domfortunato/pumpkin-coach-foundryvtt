/* global CONFIG, HTMLElement, Hooks, document, foundry, game */
/**
 * The change log (Air Bladder's, ported at the user's ask, 2026-11-30): a change a user makes to a
 * Princess (audit.mjs says which) is told in a chat card whispered to the GMs and her owners (the
 * maintainer's ruling, 2026-12-04: a player who may only see her is not told).
 *
 * Only the client that made the change posts, so a change is told once however many are connected;
 * a GM's client never posts for someone else's change. The system's own writes, which post cards of
 * their own (creation mode, the market, giving), pass `{ pcSilent: true }` and are not told twice.
 * Writes in the same moment (a batch of items, a sheet's submit) make one card. The card's lines
 * are stored as entries in its flag and written afresh for each reader in the reader's language;
 * no roll is attached (a whispered message with a roll is shown to everyone). One switch, the
 * `change-log` world setting, on by default.
 */
import { FLAG_SCOPE, SYSTEM_ID, SETTINGS } from '../constants.mjs'
import { MAX_LINES, actorEntries, escapeHTML, itemAdded, itemEntries, lineOf, stashActor, stashItem } from './audit.mjs'
import { whisperTo } from '../whisper.mjs'
import { curseName } from '../sheet/curses.mjs'
import { fromThisTab } from '../tab-mark.mjs'

const NS = 'pumpkinCoach'
const ROMAN = ['I', 'II', 'III', 'IV']

export const changeLogEnabled = () => {
  try { return game.settings.get(SYSTEM_ID, SETTINGS.changeLog) !== false } catch { return false }
}

/** A Princess whose changes are told: a world character, not one in a compendium. */
const told = actor => actor?.documentName === 'Actor' && actor.type === 'character' && !actor.pack

/** A field's name, in this reader's language. */
const label = id => {
  const L = k => game.i18n.localize(k)
  const F = (k, d) => game.i18n.format(k, d)
  const [group, key] = id.split('.')
  switch (group) {
    case 'hp': return L('PUMPKINCOACH.Sheet.HeartPoints')
    case 'hpMax': return L('PUMPKINCOACH.ChangeLog.MaxHp')
    case 'armor': return L('PUMPKINCOACH.Sheet.Armor')
    case 'armorSet': return L('PUMPKINCOACH.ChangeLog.ArmorSet')
    case 'level': return L('PUMPKINCOACH.ChangeLog.Level')
    case 'virtue': return L(`PUMPKINCOACH.Sheet.Virtue.${key}`)
    case 'ailment': return L(`PUMPKINCOACH.Sheet.Ailment.${key}`)
    case 'sapped': return L('PUMPKINCOACH.Sheet.Sapped')
    case 'trauma': return F('PUMPKINCOACH.ChangeLog.Trauma', { n: ROMAN[Number(key.slice(3)) - 1] ?? key })
    // The Heart Dice's three sources (system-fields.mjs): Level I to IV and her Gift's extra, the Bonus Die, Self-Care 1 to 5.
    case 'heart':
      if (/^extra/.test(key)) return F('PUMPKINCOACH.ChangeLog.HeartDie', { n: L('PUMPKINCOACH.ChangeLog.Extra') })
      if (/^bonus/.test(key)) return L('PUMPKINCOACH.ChangeLog.HeartBonus')
      if (/^care/.test(key)) return F('PUMPKINCOACH.ChangeLog.HeartCare', { n: key.slice(4) })
      return F('PUMPKINCOACH.ChangeLog.HeartDie', { n: ROMAN[Number(key.slice(5)) - 1] ?? key })
    case 'selfCare': return L('PUMPKINCOACH.Sheet.HeartCareCount')
    case 'gift': return F('PUMPKINCOACH.ChangeLog.GiftDie', { n: /^extra/.test(key) ? L('PUMPKINCOACH.ChangeLog.Extra') : ROMAN[Number(key.slice(4)) - 1] ?? key })
    case 'extra': return L(key === 'heart' ? 'PUMPKINCOACH.ChangeLog.ExtraHeart' : 'PUMPKINCOACH.ChangeLog.ExtraGift')
    default: return id
  }
}

const format = (k, d) => game.i18n.format(k, d)
const linesOf = entries => entries.slice(0, MAX_LINES).map(e => lineOf(e, { format, label })).filter(Boolean)
const byLine = name => format('PUMPKINCOACH.ChangeLog.By', { user: name })

/** The stored body, in the poster's language; each reader's card is written again on render. */
const bodyOf = (userName, entries) =>
  `<div class="pumpkin-coach pc-chat pc-change-log"><p class="pc-change-log-by">${escapeHTML(byLine(userName))}</p><ul>${linesOf(entries).map(l => `<li>${escapeHTML(l)}</li>`).join('')}</ul></div>`

/* -------------------------------------------- */
/*  Gathering and posting                        */
/* -------------------------------------------- */

/** The entries waiting to be posted, by actor id and asker, flushed once the current writes are done. */
const pending = new Map()

/**
 * A change the GM's client made for a player (a Drop, piles/pile.mjs) passes `{ pcBy: <user id> }`:
 * the card names that player, not the GM whose client wrote it.
 */
const byOf = options => (typeof options?.pcBy === 'string' && game.users.get(options.pcBy)) || game.user

const queue = (actor, entries, by = game.user) => {
  if (!entries.length) return
  const key = `${actor.id}.${by.id}`
  const was = pending.get(key)
  if (was) return was.entries.push(...entries)
  pending.set(key, { actor, by, entries: [...entries] })
  setTimeout(() => flush(key), 0)
}

const flush = async key => {
  const job = pending.get(key)
  pending.delete(key)
  if (!job?.entries.length || !changeLogEnabled()) return
  const actor = job.actor
  const whisper = whisperTo(game.users.filter(u => u.isGM || actor.testUserPermission(u, 'OWNER')).map(u => u.id))
  const data = { user: job.by.id, userName: job.by.name, entries: job.entries }
  try {
    const ChatMessage = CONFIG.ChatMessage.documentClass
    await ChatMessage.create({
      speaker: actor.token ? ChatMessage.getSpeaker({ token: actor.token }) : ChatMessage.getSpeaker({ actor }),
      content: bodyOf(job.by.name, job.entries),
      whisper,
      flags: { [FLAG_SCOPE]: { changeLog: data } }
    })
  } catch (err) {
    console.error('Pumpkin Coach | the change log could not post its card', err)
  }
}

/**
 * Whether this client tells a change: one this very tab asked for (tab-mark.mjs: another tab of the same
 * user receives the same options), not one of the system's silent writes, the switch on. In a pre-hook
 * the mark may not be there yet, so only the user is checked; the after-hook, which posts, checks the mark.
 */
const mine = (options, userId) => fromThisTab(options, userId) && !options?.pcSilent && changeLogEnabled()
const mineBefore = (options, userId) => userId === game.user.id && !options?.pcSilent && changeLogEnabled()

/* -------------------------------------------- */
/*  The hooks                                    */
/* -------------------------------------------- */

export const registerChangeLog = () => {
  // The old values, before the change goes to the server; kept in the update's options by id.
  Hooks.on('preUpdateActor', (actor, changed, options, userId) => {
    if (!told(actor) || !mineBefore(options, userId)) return
    const before = stashActor(actor._source, foundry.utils.flattenObject(changed))
    if (Object.keys(before).length) (options[NS] ??= {})[actor.id] = before
  })
  Hooks.on('updateActor', (actor, _changed, options, userId) => {
    if (!told(actor) || !mine(options, userId)) return
    queue(actor, actorEntries(options[NS]?.[actor.id], actor._source, { curseName }))
  })

  Hooks.on('preUpdateItem', (item, changed, options, userId) => {
    if (!told(item.parent) || !mineBefore(options, userId)) return
    const before = stashItem(item._source, foundry.utils.flattenObject(changed))
    if (Object.keys(before).length) (options[NS] ??= {})[item.id] = before
  })
  Hooks.on('updateItem', (item, _changed, options, userId) => {
    if (!told(item.parent) || !mine(options, userId)) return
    queue(item.parent, itemEntries(options[NS]?.[item.id], item._source))
  })

  Hooks.on('createItem', (item, options, userId) => {
    if (told(item.parent) && mine(options, userId)) queue(item.parent, [itemAdded(item.name, true)])
  })
  Hooks.on('deleteItem', (item, options, userId) => {
    if (told(item.parent) && mine(options, userId)) queue(item.parent, [itemAdded(item.name, false)], byOf(options))
  })
}

/**
 * A change log card, written again for this reader in the reader's language, from its flag. A
 * card the reader may not see is left alone, and the poster's name is the stored one if the user
 * has since gone.
 */
export const bindChangeLog = (message, html) => {
  const data = message.getFlag?.(FLAG_SCOPE, 'changeLog')
  const root = html instanceof HTMLElement ? html : null
  if (!data || !root || !message.isContentVisible) return
  const card = root.querySelector('.pc-change-log')
  if (!card) return
  const entries = Array.isArray(data.entries) ? data.entries : []
  const by = document.createElement('p')
  by.className = 'pc-change-log-by'
  by.textContent = byLine(game.users.get(data.user)?.name ?? String(data.userName ?? ''))
  const list = document.createElement('ul')
  for (const line of linesOf(entries)) {
    const li = document.createElement('li')
    li.textContent = line
    list.append(li)
  }
  card.replaceChildren(by, list)
}
