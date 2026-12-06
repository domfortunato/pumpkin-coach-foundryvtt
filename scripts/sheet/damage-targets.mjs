/* global canvas, foundry, game, ui */
/**
 * Who a hit may land on, the Foundry side (docs/design.md, Damage and Wounds): the world read for
 * damage-rules.mjs damageTargetGroups, the list drawn in folds by Actors folder, and its behaviour.
 * One list for the dashboard's Damage page (dashboard-app.mjs, kept live there) and a damage card's
 * Apply picker (damage.mjs askDamageTargets), so both list the same rows the same way.
 *
 * Each Princess is listed by her actor; another character as their tokens on the scene the Game
 * Master is viewing (the user's pick, 2026-12-06): the books' characters' tokens are unlinked, so a
 * hit on the sidebar actor would leave the map's token unhurt and every token placed after it hurt.
 */
import { plural } from '../i18n.mjs'
import { partyFolder } from '../dashboard/party-folder.mjs'
import { damageTargetGroups, targetValueOfToken } from './damage-rules.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const esc = s => foundry.utils.escapeHTML(String(s ?? ''))

/** The scene whose tokens are listed: the one the Game Master is viewing; none without a canvas. */
const viewedScene = () => canvas?.scene ?? null

/** A token as damageTargetGroups reads it: its actor's type and folder are its sidebar actor's. */
const tokenFacts = token => {
  const base = token.baseActor
  return { uuid: token.uuid, name: token.name, actorId: token.actorId, linked: Boolean(token.actorLink), type: base?.type ?? null, folder: base?.folder?.id ?? null }
}

/**
 * The rows now, in their folds, and whether a scene is viewed (its tokens listed).
 * @returns {{scene: boolean, groups: object[]}}
 */
export const damageTargetsNow = () => {
  const scene = viewedScene()
  const groups = damageTargetGroups({
    princesses: game.actors.filter(a => a.type === 'character').map(a => ({ id: a.id, name: a.name, folder: a.folder?.id ?? null })),
    tokens: scene ? scene.tokens.contents.map(tokenFacts) : [],
    folders: game.folders.filter(f => f.type === 'Actor').map(f => ({ id: f.id, name: f.name, parent: f.folder?.id ?? null })),
    party: partyFolder()?.id ?? null,
    lang: game.i18n.lang,
    numbered: (name, n) => F('PUMPKINCOACH.Damage.Copy', { name, n })
  })
  return { scene: Boolean(scene), groups }
}

/** Each row's name by its value, for the cards of a hit: a copy's number goes with it. */
export const targetNames = ({ groups }) => new Map(groups.flatMap(g => g.rows.map(r => [r.value, r.name])))

/**
 * What a tick's value hits: a Princess or a linked character by actor id, an unlinked token by its
 * uuid to its own actor (its changes a delta on the token, the sidebar actor untouched). Null for
 * anything else: a pile, a compendium's document, a uuid that names nothing.
 * @returns {{actor: Actor, token: boolean}|null}
 */
export const damageTargetOf = value => {
  const id = String(value ?? '')
  const actor = game.actors.get(id)
  if (actor) return ['character', 'npc'].includes(actor.type) ? { actor, token: false } : null
  let token = null
  try {
    token = foundry.utils.parseUuid(id)?.collection === game.scenes ? foundry.utils.fromUuidSync(id, { strict: false }) : null
  } catch {
    return null
  }
  if (token?.documentName !== 'Token' || token.actorLink || token.actor?.type !== 'npc') return null
  return { actor: token.actor, token: true }
}

/** A fold's name: its folder's path, or the words for actors in no folder. */
const foldName = group => group.path ?? L('PUMPKINCOACH.Damage.NoFolder')

/** A fold's count: how many it lists, and how many of those are ticked, so a closed fold never hides a tick. */
const foldCount = (size, ticked) => {
  const rows = plural('PUMPKINCOACH.Damage.FoldSize', size)
  return ticked ? F('PUMPKINCOACH.Damage.FoldCount', { rows, ticked: plural('PUMPKINCOACH.Damage.FoldTicked', ticked) }) : F('PUMPKINCOACH.Damage.FoldCountNone', { rows })
}

/** One tick: the box, then the name after it as text (a token's row names its token, lit while hovered). */
const rowHtml = row => `<label class="checkbox pc-damage-target"${row.token ? ` data-token="${esc(row.token)}"` : ''}><input type="checkbox" name="target" value="${esc(row.value)}"> ${esc(row.name)}</label>`

/** One fold: the Party's open, the rest closed, until the Game Master opens or closes one. */
const foldHtml = group => `<details class="pc-damage-group" data-group="${esc(group.key)}"${group.party ? ' open' : ''}>` +
  `<summary class="pc-label"><span class="pc-damage-group-name">${esc(foldName(group))}</span> <span class="pc-damage-group-count">${esc(foldCount(group.rows.length, 0))}</span></summary>` +
  `<div class="pc-damage-group-rows">${group.rows.map(rowHtml).join('')}</div></details>`

/**
 * The list: "Tick selected tokens", the line saying tokens come from the scene being viewed (shown
 * while none is), the folds, and the line saying there is nobody (shown while there is nobody).
 * Both lines are always drawn, so the live patch only shows or hides them.
 */
export const damageListHtml = ({ scene, groups }) =>
  `<button type="button" class="pc-button pc-inline pc-damage-tick-selected"><i class="fa-solid fa-object-group" inert></i> ${esc(L('PUMPKINCOACH.Damage.TickSelected'))}</button>` +
  `<p class="pc-hint pc-damage-noscene"${scene ? ' hidden' : ''}>${esc(L('PUMPKINCOACH.Damage.NoScene'))}</p>` +
  `<div class="pc-damage-groups">${groups.map(foldHtml).join('')}</div>` +
  `<p class="pc-hint pc-damage-none"${groups.length ? ' hidden' : ''}>${esc(L('PUMPKINCOACH.Damage.NoTargets'))}</p>`

/** Each fold's count brought up to date with its ticks. */
export const countTicks = root => {
  for (const fold of root?.querySelectorAll('details.pc-damage-group') ?? []) {
    const boxes = [...fold.querySelectorAll('input[name=target]')]
    const ticked = boxes.filter(b => b.checked).length
    const count = fold.querySelector('.pc-damage-group-count')
    const text = foldCount(boxes.length, ticked)
    if (count && count.textContent !== text) count.textContent = text
    fold.classList.toggle('pc-ticked', ticked > 0)
  }
}

/** The token a row lights: its placeable on the canvas, when the scene is drawn. */
const placeableOf = uuid => {
  if (!uuid || !canvas?.ready) return null
  try {
    return foundry.utils.fromUuidSync(uuid, { strict: false })?.object ?? null
  } catch {
    return null
  }
}

/**
 * "Tick selected tokens": the rows of the tokens the Game Master has selected on the map ticked (a
 * Princess's token ticks her row), their folds opened. None selected that is listed, it says so.
 */
const tickSelected = root => {
  const controlled = canvas?.ready ? canvas.tokens?.controlled ?? [] : []
  const values = new Set(controlled.map(t => targetValueOfToken(tokenFacts(t.document))).filter(Boolean))
  let ticked = 0
  for (const box of root.querySelectorAll('input[name=target]')) {
    if (!values.has(box.value)) continue
    box.checked = true
    ticked++
    const fold = box.closest('details')
    if (fold) fold.open = true
  }
  if (!ticked) ui.notifications.info('PUMPKINCOACH.Damage.NoneSelected', { localize: true })
  countTicks(root)
}

const bound = new WeakSet()

/** The token each list lights while a row is pointed at, and its row's uuid. */
const lit = new WeakMap()

/**
 * The token a list lit put back (core's hover out), when the pointer leaves its row and whenever the
 * list or the row goes with the pointer still on it: the picker closed by Enter, the dashboard closed,
 * the row patched away (Foundry review #7). A token deleted meanwhile is let be.
 */
export const unlightDamageList = root => {
  const held = root ? lit.get(root) : null
  if (!held) return
  lit.delete(root)
  if (!held.token.destroyed) held.token._onHoverOut(new window.PointerEvent('pointerout'))
}

/**
 * The list's behaviour, wherever it is drawn: each fold's count follows its ticks; a token's row
 * lights the token on the map while hovered, core's own hover as the combat tracker gives it (only
 * where core would: the token layer active, the token seen), put back after; and "Tick selected
 * tokens" ticks the rows of the tokens selected. Bound once to each list element drawn.
 */
export const bindDamageList = root => {
  if (!root || bound.has(root)) return
  bound.add(root)
  root.addEventListener('change', event => {
    if (event.target?.matches?.('input[name=target]')) countTicks(root)
  })
  root.addEventListener('pointerover', event => {
    const uuid = event.target?.closest?.('[data-token]')?.dataset.token
    const token = placeableOf(uuid)
    if (!token || !token.visible || !token._canHover(game.user, event)) return
    token._onHoverIn(event, { hoverOutOthers: true })
    lit.set(root, { token, uuid })
  }, { passive: true })
  root.addEventListener('pointerout', () => unlightDamageList(root), { passive: true })
  root.addEventListener('click', event => {
    if (event.target?.closest?.('.pc-damage-tick-selected')) tickSelected(root)
  })
  countTicks(root)
}

/**
 * The list brought up to date in place (the dashboard's live Damage page): rows added, renamed, moved
 * between folds or taken off, folds added, renamed or taken off, in order. An element already in its
 * place is never moved, so ticks, focus and each fold's open state stay; a row taken off goes with its
 * tick. A new fold opens only if it is the Party's.
 */
export const patchDamageList = (root, { scene, groups }) => {
  const list = root?.querySelector('.pc-damage-groups')
  if (!list) return
  const doc = list.ownerDocument
  const made = html => {
    const t = doc.createElement('template')
    t.innerHTML = html
    return t.content.firstElementChild
  }
  const valueOf = label => label.querySelector('input[name=target]')?.value
  const wanted = new Set(groups.flatMap(g => g.rows.map(r => r.value)))
  const labels = new Map()
  for (const label of list.querySelectorAll('label.pc-damage-target')) {
    if (wanted.has(valueOf(label))) labels.set(valueOf(label), label)
    else label.remove()
  }
  const keys = new Set(groups.map(g => g.key))
  const folds = new Map()
  for (const fold of list.querySelectorAll(':scope > details.pc-damage-group')) {
    // A fold no longer drawn goes; a row of it still listed is put in its new fold below.
    if (keys.has(fold.dataset.group)) folds.set(fold.dataset.group, fold)
    else fold.remove()
  }
  let next = list.firstElementChild
  for (const group of groups) {
    const fold = folds.get(group.key) ?? made(foldHtml({ ...group, rows: [] }))
    const name = fold.querySelector('.pc-damage-group-name')
    if (name && name.textContent !== foldName(group)) name.textContent = foldName(group)
    if (fold === next) next = fold.nextElementSibling
    else list.insertBefore(fold, next)
    const body = fold.querySelector('.pc-damage-group-rows')
    let at = body.firstElementChild
    for (const row of group.rows) {
      const label = labels.get(row.value) ?? made(rowHtml(row))
      // The name is the text after the box, as rowHtml draws it.
      const text = label.lastChild?.nodeType === doc.TEXT_NODE ? label.lastChild : label.appendChild(doc.createTextNode(''))
      if (text.textContent !== ` ${row.name}`) text.textContent = ` ${row.name}`
      if (row.token) label.dataset.token = row.token
      else delete label.dataset.token
      if (label === at) at = label.nextElementSibling
      else body.insertBefore(label, at)
    }
  }
  root.querySelector('.pc-damage-noscene')?.toggleAttribute('hidden', scene)
  root.querySelector('.pc-damage-none')?.toggleAttribute('hidden', groups.length > 0)
  const held = lit.get(root)
  if (held && ![...list.querySelectorAll('[data-token]')].some(label => label.dataset.token === held.uuid)) unlightDamageList(root)
  countTicks(root)
}
