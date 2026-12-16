/* global CONST, HTMLElement, Hooks, foundry, game, ui */
/**
 * A star on the Princesses a user plays, in the Actors sidebar (the user's picks of six mock-ups,
 * 2026-12-10, after One-Shot Character Mode's warning named a Princess nobody knew a player owned). A player sees a
 * star after the name of each Princess they play: given Owner on her by name, or assigned her as their character in
 * User Configuration, which core does not make them her owner for (the user's pick, 2026-12-16). The Game Master,
 * who owns them all, sees it on every Princess a player plays so, with the players' names beside it. The default
 * level never counts. One-Shot Character Mode still counts Owner by name alone (chargen/party-taken.mjs
 * partyPrincessesOf). Drawn at each render of the directory: core redraws it when an actor's ownership changes.
 * Her sheet's title bar names the same players (sheet/princess-sheet.mjs title).
 */

/** A user's assigned character's id: a User's `character` is the actor, a plain record's its id. */
const characterIdOf = user => (typeof user?.character === 'string' ? user.character : user?.character?.id) ?? null

/** Pure: does `user` play her: given Owner on her by name, or assigned her (`actorId`) as their character. */
const playsHer = (user, ownership, owner, actorId) =>
  (ownership?.[user.id] ?? 0) >= owner || (Boolean(actorId) && characterIdOf(user) === actorId)

/**
 * Pure: what the star says for `viewer` on a Princess with this `ownership`: null for no star, [] for
 * a player's own, or the names of the players who play her for a Game Master.
 * @param {object} ownership  her ownership levels by user id
 * @param {{id: string, name: string, isGM: boolean, character?: string|object}[]} users
 * @param {{id: string, isGM: boolean, character?: string|object}} viewer
 * @param {number} owner      the Owner level
 * @param {string} [actorId]  her id, to find the players assigned her
 */
export const starFor = (ownership, users, viewer, owner, actorId = null) => {
  if (!viewer) return null
  if (!viewer.isGM) return playsHer(viewer, ownership, owner, actorId) ? [] : null
  const names = playerOwners(ownership, users, owner, actorId)
  return names.length ? names : null
}

/** Pure: the names of the players (never a Game Master) who play her, in the users' order. */
export const playerOwners = (ownership, users, owner, actorId = null) =>
  users.filter(u => !u.isGM && playsHer(u, ownership, owner, actorId)).map(u => u.name)

/** The players who play a Princess, as the star and her sheet's title bar name them. */
export const playerNamesOf = actor => playerOwners(actor?.ownership, game.users.contents, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER, actor?.id)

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
    const names = starFor(actor.ownership, users, game.user, owner, actor.id)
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
 * The stars at every Actors directory render. When a player is renamed, changes role or character or goes, a
 * GM's directory is drawn again (and a player's, for their own character), and every client's open Princess
 * sheets take their title bar again
 * (sheet/princess-sheet.mjs title): the title alone, as core's frame sets it, with no render, and only
 * on a Princess sheet (`pc-sheet`; Foundry review #12: every window of a Princess, Configure Ownership
 * among them, was drawn again whole, a form being typed in too). Called once, at init.
 */
export const registerOwnedStars = () => {
  Hooks.on('renderActorDirectory', (_app, html) => markRows(html))
  const redraw = (user) => {
    if (game.user?.isGM || user?.isSelf) ui.actors?.render()
    for (const app of foundry.applications.instances.values()) {
      if (!app.rendered || !app.hasFrame || !app.element?.classList.contains('pc-sheet') || !app.window?.title) continue
      app.window.title.innerText = String(app.title ?? '').replace(/\s+/g, ' ').trim()
    }
  }
  Hooks.on('updateUser', (user, changed) => { if (['name', 'role', 'character'].some(k => k in changed)) redraw(user) })
  Hooks.on('createUser', (user) => { if (user.character) redraw(user) })
  Hooks.on('deleteUser', (user) => redraw(user))
}
