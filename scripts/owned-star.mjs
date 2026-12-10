/* global CONST, HTMLElement, Hooks, game, ui */
/**
 * A star on the Princesses a user owns, in the Actors sidebar (the user's picks of six mock-ups,
 * 2026-12-10, after One-shot's warning named a Princess nobody knew a player owned). A player sees a
 * star after the name of each Princess the player is given Owner on by name, the rule One-shot Princesses
 * counts by (chargen/party-taken.mjs partyPrincessesOf). The Game Master, who owns them all, sees it on
 * every Princess a player owns so, with the players' names beside it. The default level never counts.
 * Drawn at each render of the directory: core redraws it when an actor's ownership changes.
 */

/**
 * Pure: what the star says for `viewer` on a Princess with this `ownership`: null for no star, [] for
 * a player's own, or the names of the players who own her for a Game Master.
 * @param {object} ownership  her ownership levels by user id
 * @param {{id: string, name: string, isGM: boolean}[]} users
 * @param {{id: string, isGM: boolean}} viewer
 * @param {number} owner      the Owner level
 */
export const starFor = (ownership, users, viewer, owner) => {
  const owns = u => (ownership?.[u.id] ?? 0) >= owner
  if (!viewer) return null
  if (!viewer.isGM) return owns(viewer) ? [] : null
  const names = users.filter(u => !u.isGM && owns(u)).map(u => u.name)
  return names.length ? names : null
}

/** The stars on one directory's Princess rows, its old ones taken away first (a render may keep rows). */
const markRows = html => {
  const root = html instanceof HTMLElement ? html : null
  if (!root) return
  const users = game.users.contents
  const owner = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER
  for (const row of root.querySelectorAll('li.directory-item.entry[data-entry-id]')) {
    row.querySelectorAll(':scope > .pc-own-star, :scope > .pc-own-who').forEach(el => el.remove())
    const actor = game.actors.get(row.dataset.entryId)
    if (actor?.type !== 'character') continue
    const names = starFor(actor.ownership, users, game.user, owner)
    if (!names) continue
    const label = names.length
      ? game.i18n.format('PUMPKINCOACH.Sidebar.OwnedBy', { names: game.i18n.getListFormatter({ type: 'conjunction' }).format(names) })
      : game.i18n.localize('PUMPKINCOACH.Sidebar.OwnedByYou')
    if (names.length) {
      const who = document.createElement('span')
      who.className = 'pc-own-who'
      who.textContent = game.i18n.getListFormatter({ type: 'conjunction', style: 'narrow' }).format(names)
      row.append(who)
    }
    const star = document.createElement('i')
    star.className = 'fa-solid fa-star pc-own-star'
    star.setAttribute('role', 'img')
    star.setAttribute('aria-label', label)
    star.dataset.tooltipText = label
    row.append(star)
  }
}

/** The stars at every Actors directory render, and again for a GM when a player is renamed, changes role or goes. Called once, at init. */
export const registerOwnedStars = () => {
  Hooks.on('renderActorDirectory', (_app, html) => markRows(html))
  const redraw = () => { if (game.user?.isGM) ui.actors?.render() }
  Hooks.on('updateUser', (_user, changed) => { if ('name' in changed || 'role' in changed) redraw() })
  Hooks.on('deleteUser', redraw)
}
