/* global Hooks, foundry, game, performance */
/**
 * One at a time over every tab of this user, where serial.mjs is one at a time in this tab alone. The
 * active Game Master with the world open in two tabs has two queues, and two presses answered by two of
 * them in the same instant crossed: one Pluck took back two cards (docs/design.md, One turn over a user's tabs).
 *
 * Each job takes a number: a line of its own in its user's flags, which nobody sees and any role may write.
 * The server makes the writes to a user one after another and tells every tab of them in that order, its
 * own answer included, so once this line's write is answered the lines already there are the ones ahead of
 * it, and no tab can think otherwise. It waits for those to go, does its job and takes its line away. The line is
 * refreshed while it stands: one that has stopped changing is a tab that closed or crashed, and is cleared.
 */
import { FLAG_SCOPE } from './constants.mjs'
import { serial } from './serial.mjs'
import { linesAhead, linesLeft } from './turn-rules.mjs'

/** The turn every button that deals or takes back harm from a card shares: they write the same cards and Heart Points. */
export const CARDS = 'cards'

const LINES = 'turns'
/** How often a line is refreshed, how long one may stand unchanged before its tab is taken for gone, and how often a waiting job looks. */
const BEAT_MS = 3000
const GONE_MS = 12000
const LOOK_MS = 500
/** A line this old when this user's tab is ready was left by a tab that is gone. */
const OLD_MS = 300000

const pathOf = id => `flags.${FLAG_SCOPE}.${LINES}.${id}`
const linesNow = () => game.user?.flags?.[FLAG_SCOPE]?.[LINES] ?? {}
const drop = id => game.user.update({ [pathOf(id)]: new foundry.data.operators.ForcedDeletion() })
const warn = what => err => console.warn(`Pumpkin Coach | ${what}`, err)

/** This user's record changed, or it is time to look again (a hidden tab's timers are slow; the hook is not). */
const change = () => new Promise(resolve => {
  const done = () => {
    Hooks.off('updateUser', hook)
    clearTimeout(timer)
    resolve()
  }
  const hook = Hooks.on('updateUser', user => { if (user.isSelf) done() })
  const timer = setTimeout(done, LOOK_MS)
})

/** Wait for every line ahead of `id` under `key` to go: taken away by its own tab, or cleared here once its tab is gone. */
const waitBehind = async (id, key) => {
  let ahead = linesAhead(linesNow(), id, key).map(line => ({ ...line, since: performance.now() }))
  while (ahead.length) {
    await change()
    const { left, gone } = linesLeft(ahead, linesNow(), performance.now(), GONE_MS)
    for (const line of gone) await drop(line).catch(warn('a closed tab\'s turn could not be cleared'))
    ahead = left
  }
}

/**
 * Run `job` when no other job under `key` runs in any tab of this user, in the order asked; resolves or
 * rejects as `job` does. Never inside another turn, nor in a queue or a recording a turn's job waits for.
 * When the line cannot be written the job runs all the same, one at a time in this tab.
 */
export const inTurn = (key, job) => serial(`turn:${key}`, async () => {
  const id = foundry.utils.randomID()
  const stand = () => game.user.update({ [pathOf(id)]: { key, at: game.time.serverTime } })
  let beat = null
  try {
    await stand()
    beat = setInterval(() => stand().catch(warn('a turn could not be refreshed')), BEAT_MS)
    await waitBehind(id, key)
  } catch (err) {
    warn('a turn could not be taken, so this tab goes on without one')(err)
  }
  try {
    return await job()
  } finally {
    clearInterval(beat)
    await drop(id).catch(warn('a turn could not be given up'))
  }
})

/** Lines a closed tab left in this user's record, cleared when a tab is ready. */
export const clearOldTurns = async () => {
  const old = Object.entries(linesNow()).filter(([, line]) => !(game.time.serverTime - Number(line?.at) < OLD_MS))
  if (old.length) await game.user.update(Object.fromEntries(old.map(([id]) => [pathOf(id), new foundry.data.operators.ForcedDeletion()])))
}
