/* global foundry, game, ui */
/**
 * The dashboard's Party page (Air Bladder's Party sheet, ported; the user's ask, 2026-12-01): the
 * Game Master's table of the party, one row a Princess, in marching order. The roster is the Actors
 * folder named Party (Air Bladder's way: the GM benches a Princess by moving her out), found by the
 * system's flag first, then by its name. Every cell reads what her sheet shows; her load counts her
 * things and spells as the sheet does (encumbrance.mjs), against double her RESOLVE, the most she may carry.
 *
 * Bulk buttons act on the ticked rows (the user's pick): an Ailment marked or cleared, and spent
 * Heart Dice and Gift Dice given back (docs/design.md, Heart Dice from two sources). Marking and restoring ask once, naming those they change; clearing does not ask,
 * as the sheet's own boxes do not.
 */
import { FLAG_SCOPE, SYSTEM_ID, SETTINGS, isWorldWriter, mayWriteWorld } from '../constants.mjs'
import { itemKind } from '../chargen/order.mjs'
import { usesOf } from '../sheet/uses-rules.mjs'
import { coinsOf, marketEnabled, playersMayShop } from '../market/market.mjs'
import { arrivalData, refuseCoins } from '../give/offer.mjs'
import { plural } from '../i18n.mjs'
import { giftOf, giftRowFor, giftRows } from '../sheet/gift-view.mjs'
import { pluckOf, pluckOn, pluckOpen } from '../sheet/pluck.mjs'
import { diceUpdate, giftKeys, heartKeys, restPatch } from '../sheet/dice-track.mjs'
import { dialogBesideOf } from '../sheet/host-window.mjs'
import { dashboardTheme, themedDialogClasses } from '../sheet/theme.mjs'
import { postedCard } from '../sheet/roll-cards.mjs'
import { AILMENTS, GIFT_DICE, HEART_DICE, ITEM_TYPES, TRAUMA, VIRTUES, levelOf } from '../system-fields.mjs'
import { loadOf } from '../encumbrance.mjs'
import { carryOf, diceLeft, hpTone, inMarchingOrder, isHurt, movedInOrder, usesTotal } from './rows.mjs'
import { partyFolder, playerUsersOf } from './party-folder.mjs'
import { partyFull, plainText, uniqueParty, warnPartyFull } from '../chargen/party-taken.mjs'
import { currentLevel } from '../chargen/level-fields.mjs'
import { curseChips, curseRows } from '../sheet/curses.mjs'
import { CURSE_ICON } from '../sheet/cursed.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** The GM's note on a Princess: her flag, hidden from the sheet but not secret (it rides the actor). */
export const NOTE_FLAG = 'gmNote'
export const NOTE_MAX = 200

/** The Party folder (party-folder.mjs, a module of its own so the Damage page reaches it without a cycle). */
export { partyFolder }

/** A new Party folder, the system's own (flagged). */
const makePartyFolder = () => foundry.documents.Folder.create({
  name: L('PUMPKINCOACH.Dashboard.Party.FolderName'), type: 'Actor', flags: { [FLAG_SCOPE]: { party: true } }
})

/**
 * The Party folder made by default (the maintainer's ask, 2026-12-04), once per world, by the active
 * GM who may write settings: a world that has one (the system's, or the GM's own named Party) is only
 * marked, and a folder the GM deletes later is not made again (the dashboard still offers to).
 */
export const ensurePartyFolder = async () => {
  if (!isWorldWriter()) return null
  if (game.settings.get(SYSTEM_ID, SETTINGS.partyFolderMade)) return partyFolder()
  const folder = partyFolder() ?? await makePartyFolder()
  await game.settings.set(SYSTEM_ID, SETTINGS.partyFolderMade, true)
  return folder
}

/**
 * A new Princess goes into the Party folder (the maintainer's ask, 2026-12-04) unless a folder was
 * chosen for her or she is bound for a compendium. Core's Create Actor, the generator and a blank
 * Princess all pass here, on the creating client (the preCreateActor hook; false refuses the creation).
 *
 * A full party (every Gift or every godmother held there: chargen/party-taken.mjs partyFull) takes no
 * new Princess (the user's pick, 2026-12-10): one made here, by core's Create Actor with no folder
 * chosen or with the Party folder chosen, is refused with the warning (the generator refused her
 * before rolling). A copy or an import from a compendium is made but never filed in the folder while
 * the party is unique (One-Shot Character Mode, uniqueParty): moving one in is the GM's call. Core's
 * Duplicate keeps the folder, so a copy of a Party Princess is taken out of it (review #12: she
 * repeated her Gift and godmother there); an import dropped on the folder is the GM's own move, and
 * stays. One made under an id of its own (`keepId`: an Adventure's import) is put back, not new: she stays
 * where the Adventure has her, and no full party refuses her (Foundry review #13).
 */
export const fileNewPrincess = (actor, data, options) => {
  if (actor?.type !== 'character' || actor.pack || options?.keepId) return
  const folder = partyFolder()
  if (!folder) return
  const into = data?.folder
  if (into && into !== folder.id) return
  const copy = actor._stats?.duplicateSource || actor._stats?.compendiumSource
  if (copy && uniqueParty()) {
    if (into && actor._stats?.duplicateSource) actor.updateSource({ folder: null })
    return
  }
  const full = partyFull()
  if (full) {
    warnPartyFull(full)
    return false
  }
  if (!into) actor.updateSource({ folder: folder.id })
}

/** The party: every Princess in the Party folder. */
export const partyMembers = () => partyFolder()?.contents.filter(a => a.type === 'character') ?? []

/** The party in marching order (the world setting, leader first). */
export const marchingOrder = () => inMarchingOrder(partyMembers(), game.settings.get(SYSTEM_ID, SETTINGS.marchingOrder), game.i18n.lang)

/** Who plays her, named: the users assigned her, else the players given Owner on her by name (party-folder.mjs playerUsersOf). */
export const playersOf = actor => game.i18n.getListFormatter({ type: 'conjunction' }).format(playerUsersOf(actor).map(u => u.name))

/** The Princesses with a player who are not in the party yet, for the offer to make or fill the folder. */
export const unfiledPrincesses = () => {
  const folder = partyFolder()
  return game.actors.filter(a => a.type === 'character' && a.hasPlayerOwner && (!folder || a.folder?.id !== folder.id))
}

/** One row of the table, read off the actor. */
export const rowFor = (actor, index, gifts = giftRows(), curses = curseRows()) => {
  const sys = actor.system ?? {}
  const level = levelOf(sys)
  const gear = actor.items.filter(i => i.type === ITEM_TYPES.gear)
  const hp = { value: Number(sys.hp?.value) || 0, max: Number(sys.hp?.max) || 0 }
  const hurt = isHurt(hp.value, hp.max)
  const virtues = VIRTUES.map(v => ({ key: v, value: Number(sys.virtues?.[v]?.value) || 0 }))
  const resolve = virtues.find(v => v.key === 'resolve')?.value ?? 0
  const lights = gear.filter(i => itemKind(i) === 'light')
  const food = gear.filter(i => itemKind(i) === 'food')
  const lightUses = usesTotal(lights.map(usesOf))
  const meals = usesTotal(food.map(usesOf))
  const { key, n } = giftOf(actor)
  const gift = giftRowFor(gifts, { key, n })
  const coins = coinsOf(actor)
  const trauma = TRAUMA.filter(t => sys.trauma?.[t]).length
  return {
    id: actor.id,
    position: index + 1,
    name: actor.name,
    img: actor.img,
    player: playersOf(actor),
    pronouns: sys.pronouns?.value ?? '',
    gift: gift?.name ?? key ?? '',
    // The Gift's introduction as the cell's tip (the user's ask, 2026-12-08), the words the Gift picker's panel shows.
    giftTip: gift?.intro ?? '',
    // Her Fairy Godmother as plain words, the tip of the wand after the Gift (the user's pick, 2026-12-15); none, no wand.
    godmother: plainText(sys.fairyGodmother),
    level,
    // A level the GM raised her to that she has still to work through (sheet/level-up.mjs).
    levelPending: currentLevel(actor.getFlag?.(FLAG_SCOPE, 'levelUp')),
    // Below her most, a red splotch before the numbers (the user's pick of a live trial, 2026-12-06), its words the tip.
    hp: { ...hp, tone: hpTone(hp.value, hp.max), hurt, hurtTip: hurt ? plural('PUMPKINCOACH.Dashboard.Party.Hurt', hp.max, { value: hp.value }) : '' },
    virtues,
    armor: Number(sys.armor?.value) || 0,
    coins: coins ?? '',
    carry: carryOf(loadOf(actor.items), resolve),
    heart: diceLeft(sys.heartDice, heartKeys(actor)),
    // Her Pluck and her ceiling, "2/3" (sheet/pluck.mjs; the user's ask, 2026-12-10), drawn while the world plays with Pluck Points.
    pluck: pluckOf(sys),
    giftDice: diceLeft(sys.giftDice, giftKeys(actor)),
    light: lights.length
      ? { uses: lightUses, tone: lights.some(usesOf) && !lightUses ? 'alert' : '', tip: plural('PUMPKINCOACH.Dashboard.Party.LightTip', lightUses) }
      : null,
    meals: { n: meals, tone: meals ? '' : 'alert' },
    ailments: AILMENTS.filter(a => sys.ailments?.[a]).map(a => ({ key: a, label: L(`PUMPKINCOACH.Sheet.Ailment.${a}`) })),
    // Her curses, named by the GM's Curses table, each chip's tooltip what it does (sheet/curses.mjs).
    curses: curseChips(actor, curses),
    trauma: { n: trauma, of: TRAUMA.length, tone: trauma ? 'alert' : '' },
    note: String(actor.getFlag(FLAG_SCOPE, NOTE_FLAG) ?? '')
  }
}

/** The bulk acts, each over the ticked rows it would change. */
export const BULK = {
  markAilment: { label: 'PUMPKINCOACH.Dashboard.Party.Mark', confirm: 'PUMPKINCOACH.Dashboard.Party.MarkConfirm' },
  clearAilment: { label: 'PUMPKINCOACH.Dashboard.Party.Clear' },
  restoreDice: { label: 'PUMPKINCOACH.Dashboard.Party.RestoreDice', confirm: 'PUMPKINCOACH.Dashboard.Party.RestoreConfirm' }
}

/** What "Give back spent dice" writes to a Princess: her spent Heart Dice, Level and Bonus, and Gift Dice unticked; {} when none is spent. */
const givenBack = system => ({
  ...diceUpdate('heartDice', restPatch(system.heartDice, HEART_DICE).patch),
  ...diceUpdate('giftDice', restPatch(system.giftDice, GIFT_DICE).patch)
})

const nameList = actors => game.i18n.getListFormatter({ type: 'conjunction' }).format(actors.map(a => a.name))

/** What the Party page draws. */
export const partyContext = (picks, ailment) => {
  const gifts = giftRows()
  const curses = curseRows()
  const rows = marchingOrder().map((a, i) => ({ ...rowFor(a, i, gifts, curses), picked: picks.has(a.id) }))
  const folder = partyFolder()
  const unfiled = unfiledPrincesses()
  // Pluck Points (sheet/pluck.mjs), while the world plays with them: the column for everyone who sees
  // the page, the lock (togglePluck) for a GM who may write settings.
  const pluck = { show: pluckOn(), can: game.user.isGM && mayWriteWorld() && pluckOn(), on: pluckOpen() }
  // The party placed on the scene viewed (party-tools.mjs placeParty).
  const tools = game.user.isGM
  // Players may shop (the player-market setting; the user's ask, 2026-12-10): a switch for the GM, live
  // while the Marketplace is on and the GM may write settings (togglePlayerMarket).
  const market = { show: game.user.isGM, can: game.user.isGM && mayWriteWorld() && marketEnabled(), on: playersMayShop() }
  return {
    rows,
    folder: folder?.name ?? null,
    // A curse chip's glyph, the sheets' own (sheet/cursed.mjs CURSE_ICON).
    curseIcon: CURSE_ICON,
    // The page's foot, always (the user's ask, 2026-12-06): only the folder's Princesses are here, by its own name.
    reminder: F('PUMPKINCOACH.Dashboard.Party.FolderReminder', { folder: folder?.name ?? L('PUMPKINCOACH.Dashboard.Party.FolderName') }),
    offerFolder: unfiled.length > 0,
    offerLabel: folder ? plural('PUMPKINCOACH.Dashboard.Party.FillFolder', unfiled.length) : plural('PUMPKINCOACH.Dashboard.Party.MakeFolder', unfiled.length),
    virtueHeads: VIRTUES.map(v => L(`PUMPKINCOACH.Sheet.Virtue.${v}`)),
    noteMax: NOTE_MAX,
    allPicked: rows.length > 0 && rows.every(r => r.picked),
    nonePicked: !rows.some(r => r.picked),
    ailments: AILMENTS.map(a => ({ key: a, label: L(`PUMPKINCOACH.Sheet.Ailment.${a}`), selected: a === ailment })),
    bulk: Object.entries(BULK).map(([id, b]) => ({ id, label: L(b.label) })),
    pluck,
    tools,
    market,
    // They share one row (templates/dashboard/party.hbs), drawn while any shows. Whether players create
    // Princesses moved to the CharGen page (chargen-page.mjs; the user's ask, 2026-12-09).
    sessionRow: pluck.can || tools || market.show
  }
}

/** A confirm in the dashboard's own browser window and in its theme (sheet/theme.mjs dashboardTheme), true only on Yes. */
const confirmIn = (app, title, text) => foundry.applications.api.DialogV2.confirm({
  window: { title },
  classes: themedDialogClasses(dashboardTheme()),
  content: `<p>${foundry.utils.escapeHTML(text)}</p>`,
  rejectClose: false,
  ...dialogBesideOf(app)
}).then(answer => answer === true)

/**
 * The Party page's behaviour, held by the dashboard: the ticks, the bulk buttons, the notes, the
 * marching-order drag and an item dropped on a row. Bound to the part's own element on each render
 * of the part, never the whole window, which renders its other parts alone.
 */
export class PartyPage {
  constructor (app) {
    this.app = app
  }

  /** The ticked rows, by actor id; they survive a redraw. */
  picks = new Set()

  /** The Ailment the bulk buttons mark or clear. */
  ailment = AILMENTS[0]

  #renderOnBlur = false
  #dragging = null

  pruneTicks () {
    const ids = new Set(partyMembers().map(a => a.id))
    for (const id of this.picks) if (!ids.has(id)) this.picks.delete(id)
  }

  /** Once per window: a redraw asked for while a note had focus runs when the focus leaves. */
  bindFrame (frame) {
    frame.addEventListener('focusout', () => { if (this.#renderOnBlur) this.queueRender() })
  }

  bind (root) {
    const DragDrop = foundry.applications.ux.DragDrop.implementation
    new DragDrop({
      dragSelector: 'tr[data-actor-id]',
      dropSelector: 'tr[data-actor-id]',
      // A row moves only for a GM who may write the marching order, a world setting; any GM may drop an item.
      permissions: { dragstart: () => mayWriteWorld(), drop: () => game.user.isGM },
      callbacks: {
        dragstart: event => this.#onDragStart(event),
        dragover: event => this.#markDropTarget(event),
        dragleave: event => event.currentTarget?.classList?.remove('pc-drop-target'),
        dragend: () => this.#clearDrag(),
        drop: event => this.#onDrop(event)
      }
    }).bind(root)
    for (const input of root.querySelectorAll('input[data-note]')) {
      input.addEventListener('change', event => this.#onNoteChange(event))
      input.addEventListener('dragstart', event => event.stopPropagation())
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault()
          input.blur()
        }
      })
    }
    for (const box of root.querySelectorAll('input[data-pick]')) {
      box.addEventListener('change', () => this.#onPick(box))
      box.addEventListener('dragstart', event => event.stopPropagation())
    }
    root.querySelector('input[data-pick-all]')?.addEventListener('change', event => this.#onPickAll(event.currentTarget))
    root.querySelector('select[data-ailment]')?.addEventListener('change', event => { this.ailment = event.currentTarget.value })
    this.#syncTicks(root)
  }

  /** Redraw the Party part soon, once; not while the GM is typing a note. */
  queueRender = foundry.utils.debounce(() => {
    const app = this.app
    if (!app.rendered) return
    const active = app.element?.ownerDocument?.activeElement
    if (active?.matches?.('input[data-note]') && app.element.contains(active)) {
      this.#renderOnBlur = true
      return
    }
    this.#renderOnBlur = false
    app.render({ parts: ['party'] })
  }, 150)

  #onPick (box) {
    const id = box.closest('tr[data-actor-id]')?.dataset.actorId
    if (!id) return
    if (box.checked) this.picks.add(id)
    else this.picks.delete(id)
    this.#syncTicks(box.closest('.pc-party'))
  }

  #onPickAll (box) {
    const root = box.closest('.pc-party')
    for (const row of root.querySelectorAll('input[data-pick]')) {
      row.checked = box.checked
      const id = row.closest('tr[data-actor-id]')?.dataset.actorId
      if (!id) continue
      if (box.checked) this.picks.add(id)
      else this.picks.delete(id)
    }
    this.#syncTicks(root)
  }

  #syncTicks (root) {
    if (!root) return
    const boxes = [...root.querySelectorAll('input[data-pick]')]
    const ticked = boxes.filter(b => b.checked).length
    const all = root.querySelector('input[data-pick-all]')
    if (all) {
      all.checked = boxes.length > 0 && ticked === boxes.length
      all.indeterminate = ticked > 0 && ticked < boxes.length
    }
    for (const b of root.querySelectorAll('button[data-bulk]')) b.disabled = ticked === 0
  }

  /**
   * Run a bulk act over the ticked rows, in marching order.
   * @returns {Promise<number>} how many Princesses it changed
   */
  async runBulk (id, { confirmed = false } = {}) {
    const spec = BULK[id]
    if (!spec || !game.user.isGM) return 0
    this.pruneTicks()
    const picked = marchingOrder().filter(a => this.picks.has(a.id))
    const ailment = this.ailment
    const targets = picked.filter(a => {
      if (id === 'restoreDice') return Object.keys(givenBack(a.system)).length > 0
      const has = Boolean(a.system.ailments?.[ailment])
      return id === 'markAilment' ? !has : has
    })
    if (!targets.length) {
      ui.notifications.info('PUMPKINCOACH.Dashboard.Party.NothingToChange', { localize: true })
      return 0
    }
    if (spec.confirm && !confirmed) {
      const text = F(spec.confirm, { names: nameList(targets), ailment: L(`PUMPKINCOACH.Sheet.Ailment.${ailment}`) })
      if (!await confirmIn(this.app, L(spec.label), text)) return 0
    }
    for (const a of targets) {
      if (id === 'restoreDice') await a.update(givenBack(a.system))
      else await a.update({ [`system.ailments.${ailment}`]: id === 'markAilment' })
    }
    return targets.length
  }

  /**
   * Pluck Points, Unlocked or Locked (the user's ask, 2026-12-10; sheet/pluck.mjs). Unlocking (it asks
   * first) sets every Princess's Pluck and ceiling back to 0 (the user's pick), then her Pluck is set
   * again, up to 5; locking writes nothing to anyone, her Pluck then moving only between 0 and what was
   * set. Each tells the table in a public card. The new state (true unlocked), or null when nothing
   * happened.
   */
  async togglePluck ({ confirmed = false } = {}) {
    if (!game.user.isGM || !mayWriteWorld() || !pluckOn()) return null
    const on = !pluckOpen()
    if (on && !confirmed && !await confirmIn(this.app, L('PUMPKINCOACH.Pluck.ConfirmTitle'), L('PUMPKINCOACH.Pluck.Confirm'))) return null
    if (on) {
      // Every Princess, filed in the Party folder or not, written before the lock opens: the reset is the
      // one write the lock lets through (`pcPluckReset`). The card tells it, so the change log keeps quiet.
      const reset = game.actors.filter(a => a.type === 'character' && Object.values(pluckOf(a._source.system)).some(n => n > 0))
      const updates = reset.map(a => ({ _id: a.id, 'system.pluck.value': 0, 'system.pluck.max': 0 }))
      if (updates.length) await foundry.documents.Actor.updateDocuments(updates, { pcSilent: true, pcPluckReset: true })
    }
    await game.settings.set(SYSTEM_ID, SETTINGS.pluckLock, on)
    const { html, flag } = await postedCard('self-care', { on })
    await foundry.utils.getDocumentClass('ChatMessage').create({ author: game.user.id, content: html, flags: { [FLAG_SCOPE]: { card: flag } } })
    return on
  }

  /**
   * Players may shop, on or off (the player-market setting; the user's ask, 2026-12-10: a switch on the
   * Party page, in the CharGen page's style, that shows and hides the players' Marketplace button). The
   * setting's change opens each player's Actors tab when it turns on (settings.mjs; party-tools.mjs
   * openActorsForPlayer). The new state, or null when this user may not switch it: a GM who may write
   * settings, while the Marketplace is on.
   */
  async togglePlayerMarket () {
    if (!game.user.isGM || !mayWriteWorld() || !marketEnabled()) return null
    const on = !playersMayShop()
    await game.settings.set(SYSTEM_ID, SETTINGS.playerMarket, on)
    return on
  }

  /** Put the Princesses with a player into the Party folder, making it first if there is none; asks once, naming them. */
  async fileParty ({ confirmed = false } = {}) {
    if (!game.user.isGM) return 0
    const unfiled = unfiledPrincesses()
    if (!unfiled.length) return 0
    const folder = partyFolder()
    if (!confirmed) {
      const text = F(folder ? 'PUMPKINCOACH.Dashboard.Party.FillConfirm' : 'PUMPKINCOACH.Dashboard.Party.MakeConfirm',
        { names: nameList(unfiled), folder: folder?.name ?? L('PUMPKINCOACH.Dashboard.Party.FolderName') })
      if (!await confirmIn(this.app, L('PUMPKINCOACH.Dashboard.Party.FolderTitle'), text)) return 0
    }
    const into = folder ?? await makePartyFolder()
    await foundry.documents.Actor.updateDocuments(unfiled.map(a => ({ _id: a.id, folder: into.id })))
    return unfiled.length
  }

  async #onNoteChange (event) {
    const input = event.currentTarget
    const actor = game.actors.get(input.closest('[data-actor-id]')?.dataset.actorId)
    if (!actor || !game.user.isGM) return
    const value = String(input.value ?? '').trim().slice(0, NOTE_MAX)
    if (value) await actor.setFlag(FLAG_SCOPE, NOTE_FLAG, value)
    else if (actor.getFlag(FLAG_SCOPE, NOTE_FLAG) !== undefined) await actor.unsetFlag(FLAG_SCOPE, NOTE_FLAG)
  }

  #onDragStart (event) {
    const row = event.currentTarget.closest('tr[data-actor-id]')
    this.#dragging = row?.dataset.actorId ?? null
    if (!this.#dragging) return
    row.classList.add('pc-dragging')
    // A type nothing else reads, so a row dropped on the canvas or a sheet is ignored there.
    event.dataTransfer.setData('text/plain', JSON.stringify({ type: 'PumpkinCoachPartyRow', id: this.#dragging }))
    event.dataTransfer.effectAllowed = 'move'
  }

  #markDropTarget (event) {
    for (const el of this.app.element?.querySelectorAll('.pc-drop-target') ?? []) el.classList.remove('pc-drop-target')
    event.currentTarget?.classList?.add('pc-drop-target')
  }

  #clearDrag () {
    this.#dragging = null
    for (const el of this.app.element?.querySelectorAll('.pc-drop-target, .pc-dragging') ?? []) el.classList.remove('pc-drop-target', 'pc-dragging')
  }

  /** A drop on a row: an item goes to that Princess; a row moves in the marching order. */
  async #onDrop (event) {
    let data = null
    try { data = JSON.parse(event.dataTransfer.getData('text/plain')) } catch { data = null }
    const to = event.currentTarget?.closest('tr[data-actor-id]')?.dataset.actorId
    const from = this.#dragging ?? (data?.type === 'PumpkinCoachPartyRow' ? data.id : null)
    this.#clearDrag()
    if (!to || !game.user.isGM) return
    if (data?.type === 'Item') return this.giveItem(game.actors.get(to), data)
    if (mayWriteWorld()) await this.move(from, to)
  }

  /** Move a Princess in the marching order: onto a later row she goes after it, onto an earlier one before it. */
  async move (from, to) {
    const next = from ? movedInOrder(marchingOrder().map(a => a.id), from, to) : null
    if (next) await game.settings.set(SYSTEM_ID, SETTINGS.marchingOrder, next)
    return Boolean(next)
  }

  /** An item dropped on a row: a copy for her, as a drop on her sheet makes one; her own item does nothing. */
  async giveItem (actor, data) {
    if (!actor || !game.user.isGM || actor.type !== 'character') return null
    const item = await foundry.documents.Item.implementation.fromDropData(data)
    if (!item || item.parent?.uuid === actor.uuid) return null
    // As a drop on her sheet: no creation step's, at the bottom of her list, never coins (give/offer.mjs).
    const source = arrivalData(item)
    if (!source) return refuseCoins()
    const [created] = await actor.createEmbeddedDocuments('Item', [source])
    if (created) ui.notifications.info('PUMPKINCOACH.Dashboard.Party.Given', { format: { item: created.name, name: actor.name } })
    return created ?? null
  }
}
