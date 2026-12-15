/* global foundry, game, ui, DOMParser */
/**
 * The portrait picker: Air Bladder's art picker (module/art-picker.js pickArt) ported with one
 * gallery, the Game Master's own folder (folder.mjs; the user's pick, 2026-12-01). A dialog beside
 * the sheet: the loose pictures, a tile per subfolder opening its pictures, the GM's Refresh, a
 * picture's address, and core's file picker for a user who may browse files. A click picks and
 * closes. And the die on the portrait: a picture from the same subfolder of the GM's, at random, else one of
 * the system's gallery, which alone gives a Princess made at random hers (the user's ask, 2026-12-15).
 *
 * It is every character's: a Princess's, and since 2026-12-15 (the user's ask) anyone else's on the plain
 * sheet (npc-sheet.mjs), who has no die and no party to share pictures with.
 *
 * At its foot, the game-icons gallery (icons.mjs; the maintainer's pick of mock-ups, 2026-12-14): a tile per category
 * that opens its icons, as the folder's subfolders do, while the Game Master's setting is on.
 *
 * In One-Shot Character Mode a portrait another Princess of the party has is taken (the user's ask, 2026-12-10;
 * chargen/party-taken.mjs): greyed with who has it and not to be clicked, refused when typed or browsed
 * to, and skipped by the die. Her own current portrait stays hers. `taken` is that Map, or null.
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { ART_URL, diePool, galleryPortraits } from './gallery.mjs'
import { openFrom } from '../sheet/host-window.mjs'
import { mayScan, portraitFolder, portraitPaths, refreshPortraits } from './folder.mjs'
import { ICONS_URL, iconCategories } from './icons.mjs'
import { clientPathPrefix, foldersOf, heldPicture, pickFrom, pictureName, withCurrent } from './paths.mjs'
import { dialogClasses } from '../sheet/theme.mjs'
import { takenBadge } from '../sheet/taken-badge.mjs'

const TEMPLATE = `${SYSTEM_PATH}/templates/portrait-picker.hbs`
const L = k => game.i18n.localize(k)

/** Who has a picture, as `taken` (a Map, or null) says, or null: never for her own current portrait. */
const holderOf = (taken, src, current) => (src && src !== current ? heldPicture(taken, src, globalThis.location?.origin ?? '') : null)

/** The "Taken" badge of a picture another Princess of the party has, or null. */
const badgeOf = (taken, src, current) => {
  const holder = holderOf(taken, src, current)
  return holder === null ? null : takenBadge(holder)
}

/** A picture's choice in the template: its address, name, whether it is hers now, and its badge when taken. */
const choiceOf = (src, current, taken) => ({ src, label: pictureName(src), selected: src === current, taken: badgeOf(taken, src, current) })

/** The template's data from the cached list. */
const pickerData = (paths, current, taken = null) => {
  const root = portraitFolder()
  const gallery = galleryPortraits(SYSTEM_PATH)
  const { loose, folders } = foldersOf(paths, root)
  const prefix = clientPathPrefix(root)
  return {
    // The drawings that come with the system first, then the GM's own.
    gallery: gallery.map(src => choiceOf(src, current, taken)),
    loose: loose.map(src => choiceOf(src, current, taken)),
    folders: folders.map(f => ({ ...f, face: `${prefix}${f.key}/${f.names[0]}` })),
    count: paths.length,
    // One string with the artist's name in it, so a language may put the name where it belongs (review #5).
    shippedBy: game.i18n.format('PUMPKINCOACH.Portrait.ShippedBy', { name: `<a href="${foundry.utils.escapeHTML(ART_URL)}" target="_blank" rel="noopener">Lydia Comer</a>` }),
    folder: root,
    canScan: mayScan(),
    canBrowse: game.user.can('FILES_BROWSE')
  }
}

/**
 * A thumbnail, built as an element: a folder's names are the GM's, never markup. A taken one is the
 * template's taken cell: the picture greyed in a frame with a lock, its badge the tooltip, not clicked.
 */
const cell = (src, current, taken) => {
  const img = document.createElement('img')
  img.className = `pc-portrait-choice${src === current ? ' selected' : ''}`
  img.src = src
  img.dataset.src = src
  img.title = img.alt = pictureName(src)
  const badge = badgeOf(taken, src, current)
  if (badge === null) return img
  img.removeAttribute('title')
  img.alt = `${img.alt}: ${badge}`
  const frame = document.createElement('span')
  frame.className = 'pc-portrait-taken'
  frame.dataset.tooltipText = img.alt
  frame.append(img, takenMark())
  return frame
}

/** The mark on a taken thumbnail, a lock (the user's pick of mock-ups, 2026-12-10): who has it is the tooltip's. */
const takenMark = () => {
  const mark = document.createElement('span')
  mark.className = 'pc-portrait-taken-mark'
  mark.setAttribute('aria-hidden', 'true')
  const lock = document.createElement('i')
  lock.className = 'fa-solid fa-lock'
  lock.inert = true
  mark.append(lock)
  return mark
}

/** The warning for a picture another Princess of the party has, naming who. */
export const warnPortraitTaken = holder => ui.notifications.warn(game.i18n.format('PUMPKINCOACH.Portrait.Taken', { badge: takenBadge(holder) }))

/**
 * Open the picker. `onPick(src)` is awaited, then the dialog closes; `from` is the sheet, whose child
 * the dialog is (core's renderChild): it opens in the sheet's browser window and moves with it.
 * `taken`: the pictures the party's other Princesses have (One-Shot Character Mode), or null.
 */
export const pickPortrait = async ({ current, onPick, from, taken = null }) => {
  const icons = await iconCategories()
  const iconsBy = game.i18n.format('PUMPKINCOACH.Portrait.IconsBy', { link: `<a href="${foundry.utils.escapeHTML(ICONS_URL)}" target="_blank" rel="noopener">game-icons.net</a>` })
  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, { ...pickerData(portraitPaths(), current, taken), icons, iconsBy })
  const dialog = new foundry.applications.api.DialogV2({
    window: { title: L('PUMPKINCOACH.Portrait.Title'), icon: 'fa-solid fa-image' },
    classes: dialogClasses(from?.actor, 'pc-portrait-dialog'),
    position: { width: 520 },
    content,
    buttons: [{ action: 'close', label: L('PUMPKINCOACH.Portrait.Close'), default: true }]
  })
  await openFrom(dialog, from)
  const root = dialog.element

  // A taken picture typed or browsed to is refused, and the picker stays open for another.
  const commit = async src => {
    const holder = holderOf(taken, src, current)
    if (holder !== null) return warnPortraitTaken(holder)
    try {
      await onPick(src)
    } catch (err) {
      console.error(err)
      ui.notifications.error('PUMPKINCOACH.Portrait.Failed', { localize: true })
    } finally {
      dialog.close()
    }
  }
  const wireChoices = scope => scope.querySelectorAll('.pc-portrait-choice').forEach(img => {
    if (!img.closest('.pc-portrait-taken')) img.addEventListener('click', () => commit(img.dataset.src))
  })

  // Tiles that open their pictures in their place, and Back that returns: the folder's subfolders and the icons'
  // categories. `open(key)` is a tile's { srcs, label }, or null.
  const wireDrill = (scope, open) => {
    const tiles = scope.querySelector('.pc-portrait-folders')
    const drill = scope.querySelector('.pc-portrait-drill')
    if (!tiles || !drill) return
    const grid = drill.querySelector('.pc-portrait-grid')
    const crumb = drill.querySelector('.pc-portrait-crumb')
    tiles.querySelectorAll('.pc-portrait-folder').forEach(btn => btn.addEventListener('click', () => {
      const tile = open(btn.dataset.key)
      if (!tile) return
      grid.replaceChildren(...tile.srcs.map(src => cell(src, current, taken)))
      wireChoices(grid)
      if (crumb) crumb.textContent = `· ${tile.label}`
      tiles.hidden = true
      drill.hidden = false
    }))
    drill.querySelector('.pc-portrait-back')?.addEventListener('click', () => {
      drill.hidden = true
      tiles.hidden = false
    })
  }

  const wirePane = pane => {
    wireChoices(pane)
    const prefix = clientPathPrefix(portraitFolder())
    const { folders } = foldersOf(portraitPaths(), portraitFolder())
    wireDrill(pane, key => {
      const folder = folders.find(f => f.key === key)
      return folder ? { srcs: folder.names.map(n => `${prefix}${folder.key}/${n}`), label: folder.label } : null
    })
    // The GM's Refresh scans again and redraws the pane: a scan can bring new folders, not just pictures.
    const refresh = pane.querySelector('.pc-portrait-refresh')
    refresh?.addEventListener('click', async () => {
      refresh.disabled = true
      const list = await refreshPortraits()
      const html = await foundry.applications.handlebars.renderTemplate(TEMPLATE, pickerData(list, current, taken))
      const fresh = new DOMParser().parseFromString(html, 'text/html').querySelector('.pc-portrait-pane')
      pane.replaceWith(fresh)
      wirePane(fresh)
    })
  }
  wirePane(root.querySelector('.pc-portrait-pane'))
  const iconPane = root.querySelector('.pc-portrait-icons')
  if (iconPane) wireDrill(iconPane, key => icons.find(c => c.key === key) ?? null)

  const url = root.querySelector('.pc-portrait-url-input')
  const applyUrl = () => { const v = url?.value.trim(); if (v) commit(v) }
  root.querySelector('.pc-portrait-url-set')?.addEventListener('click', applyUrl)
  url?.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); applyUrl() } })

  root.querySelector('.pc-portrait-browse')?.addEventListener('click', () => {
    const FilePicker = foundry.applications.apps.FilePicker.implementation
    openFrom(new FilePicker({
      type: 'image',
      current: current || portraitFolder(),
      callback: path => commit(path)
    }), dialog)
  })
  return dialog
}

/**
 * The Creation page's strip (the maintainer's ask, 2026-12-04): the system's gallery, then the GM's
 * folder's loose pictures, each { src, label, selected, taken }, with her current picture first when it
 * is none of them (withCurrent). The picker's More… holds the rest. `taken` as the picker's.
 */
export const portraitStrip = (current, taken = null) => {
  const { gallery, loose } = pickerData(portraitPaths(), current, taken)
  return withCurrent([...gallery, ...loose], current, pictureName(current))
}

/** Who has a picture of the strip or the sheet (`taken` as the picker's), or null: never for her own current portrait. */
export const portraitHolder = (taken, src, current) => holderOf(taken, src, current)

/**
 * The die on the portrait, and a Princess made at random (`current` null): another of the current picture's
 * subfolder while it is one of the GM's folder, else one of the system's gallery (gallery.mjs diePool), none
 * another Princess of the party has while any other is left.
 */
export const randomPortrait = (current, taken = null) => pickFrom(diePool(current, SYSTEM_PATH, portraitPaths()), current, Math.random, taken)
