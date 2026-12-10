/* global CONST, HTMLElement, Hooks, foundry, game, ui */
/**
 * A star on the Princesses a user owns, in the Actors sidebar (the user's picks of six mock-ups,
 * 2026-12-10, after One-Shot Character Mode's warning named a Princess nobody knew a player owned). A player sees a
 * star after the name of each Princess the player is given Owner on by name, the rule One-Shot Character Mode
 * counts by (chargen/party-taken.mjs partyPrincessesOf). The Game Master, who owns them all, sees it on
 * every Princess a player owns so, with the players' names beside it. The default level never counts.
 * Drawn at each render of the directory: core redraws it when an actor's ownership changes. Her sheet's
 * title bar names the same players (sheet/princess-sheet.mjs title).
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
  if (!viewer) return null
  if (!viewer.isGM) return (ownership?.[viewer.id] ?? 0) >= owner ? [] : null
  const names = playerOwners(ownership, users, owner)
  return names.length ? names : null
}

/** Pure: the names of the players (never a Game Master) given Owner on her by name, in the users' order. */
export const playerOwners = (ownership, users, owner) =>
  users.filter(u => !u.isGM && (ownership?.[u.id] ?? 0) >= owner).map(u => u.name)

/** The players who own a Princess by name, as the star and her sheet's title bar name them. */
export const playerNamesOf = actor => playerOwners(actor?.ownership, game.users.contents, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER)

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

/**
 * The stars at every Actors directory render. When a player is renamed, changes role or goes, a GM's
 * directory is drawn again, and every client's open Princess sheets take their title bar again
 * (sheet/princess-sheet.mjs title): the title alone, as core's frame sets it, with no render, and only
 * on a Princess sheet (`pc-sheet`; Foundry review #12: every window of a Princess, Configure Ownership
 * among them, was drawn again whole, a form being typed in too). Called once, at init.
 */
export const registerOwnedStars = () => {
  Hooks.on('renderActorDirectory', (_app, html) => markRows(html))
  const redraw = () => {
    if (game.user?.isGM) ui.actors?.render()
    for (const app of foundry.applications.instances.values()) {
      if (!app.rendered || !app.hasFrame || !app.element?.classList.contains('pc-sheet') || !app.window?.title) continue
      app.window.title.innerText = String(app.title ?? '').replace(/\s+/g, ' ').trim()
    }
  }
  Hooks.on('updateUser', (_user, changed) => { if ('name' in changed || 'role' in changed) redraw() })
  Hooks.on('deleteUser', redraw)
}
