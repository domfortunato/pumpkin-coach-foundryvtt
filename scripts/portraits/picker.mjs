/* global foundry, game, ui, DOMParser */
/**
 * The portrait picker: Air Bladder's art picker (module/art-picker.js pickArt) ported with one
 * gallery, the Game Master's own folder (folder.mjs; the user's pick, 2026-12-01). A dialog beside
 * the sheet: the loose pictures, a tile per subfolder opening its pictures, the GM's Refresh, a
 * picture's address, and core's file picker for a user who may browse files. A click picks and
 * closes. And the die on the portrait: a picture from the same subfolder, at random.
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { ART_URL, galleryPool, galleryPortraits } from './gallery.mjs'
import { openFrom } from '../sheet/host-window.mjs'
import { mayScan, portraitFolder, portraitPaths, refreshPortraits } from './folder.mjs'
import { clientPathPrefix, foldersOf, pickFrom, poolFor, withCurrent } from './paths.mjs'
import { dialogClasses } from '../sheet/theme.mjs'

const TEMPLATE = `${SYSTEM_PATH}/templates/portrait-picker.hbs`
const L = k => game.i18n.localize(k)
const nameOf = p => decodeURIComponent(String(p).split('/').pop()).replace(/\.[^.]+$/, '')

/** The template's data from the cached list. */
const pickerData = (paths, current) => {
  const root = portraitFolder()
  const gallery = galleryPortraits(SYSTEM_PATH)
  const { loose, folders } = foldersOf(paths, root)
  const prefix = clientPathPrefix(root)
  return {
    // The drawings that come with the system first, then the GM's own.
    gallery: gallery.map(src => ({ src, label: nameOf(src), selected: src === current })),
    loose: loose.map(src => ({ src, label: nameOf(src), selected: src === current })),
    folders: folders.map(f => ({ ...f, face: `${prefix}${f.key}/${f.names[0]}` })),
    count: paths.length,
    // One string with the artist's name in it, so a language may put the name where it belongs (review #5).
    shippedBy: game.i18n.format('PUMPKINCOACH.Portrait.ShippedBy', { name: `<a href="${foundry.utils.escapeHTML(ART_URL)}" target="_blank" rel="noopener">Lydia Comer</a>` }),
    folder: root,
    canScan: mayScan(),
    canBrowse: game.user.can('FILES_BROWSE')
  }
}

/** A thumbnail, built as an element: a folder's names are the GM's, never markup. */
const cell = (src, current) => {
  const img = document.createElement('img')
  img.className = `pc-portrait-choice${src === current ? ' selected' : ''}`
  img.src = src
  img.dataset.src = src
  img.title = img.alt = nameOf(src)
  return img
}

/**
 * Open the picker. `onPick(src)` is awaited, then the dialog closes; `from` is the sheet, whose child
 * the dialog is (core's renderChild): it opens in the sheet's browser window and moves with it.
 */
export const pickPortrait = async ({ current, onPick, from }) => {
  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, pickerData(portraitPaths(), current))
  const dialog = new foundry.applications.api.DialogV2({
    window: { title: L('PUMPKINCOACH.Portrait.Title'), icon: 'fa-solid fa-image' },
    classes: dialogClasses(from?.actor, 'pc-portrait-dialog'),
    position: { width: 520 },
    content,
    buttons: [{ action: 'close', label: L('PUMPKINCOACH.Portrait.Close'), default: true }]
  })
  await openFrom(dialog, from)
  const root = dialog.element

  const commit = async src => {
    try {
      await onPick(src)
    } catch (err) {
      console.error(err)
      ui.notifications.error('PUMPKINCOACH.Portrait.Failed', { localize: true })
    } finally {
      dialog.close()
    }
  }
  const wireChoices = scope => scope.querySelectorAll('.pc-portrait-choice').forEach(img => img.addEventListener('click', () => commit(img.dataset.src)))

  const wirePane = pane => {
    wireChoices(pane)
    const tiles = pane.querySelector('.pc-portrait-folders')
    const drill = pane.querySelector('.pc-portrait-drill')
    if (tiles && drill) {
      const grid = drill.querySelector('.pc-portrait-grid')
      const prefix = clientPathPrefix(portraitFolder())
      const { folders } = foldersOf(portraitPaths(), portraitFolder())
      tiles.querySelectorAll('.pc-portrait-folder').forEach(btn => btn.addEventListener('click', () => {
        const folder = folders.find(f => f.key === btn.dataset.key)
        if (!folder) return
        grid.replaceChildren(...folder.names.map(n => cell(`${prefix}${folder.key}/${n}`, current)))
        wireChoices(grid)
        tiles.hidden = true
        drill.hidden = false
      }))
      drill.querySelector('.pc-portrait-back')?.addEventListener('click', () => {
        drill.hidden = true
        tiles.hidden = false
      })
    }
    // The GM's Refresh scans again and redraws the pane: a scan can bring new folders, not just pictures.
    const refresh = pane.querySelector('.pc-portrait-refresh')
    refresh?.addEventListener('click', async () => {
      refresh.disabled = true
      const list = await refreshPortraits()
      const html = await foundry.applications.handlebars.renderTemplate(TEMPLATE, pickerData(list, current))
      const fresh = new DOMParser().parseFromString(html, 'text/html').querySelector('.pc-portrait-pane')
      pane.replaceWith(fresh)
      wirePane(fresh)
    })
  }
  wirePane(root.querySelector('.pc-portrait-pane'))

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
 * folder's loose pictures, each { src, label, selected }, with her current picture first when it is
 * none of them (withCurrent). The picker's More… holds the rest.
 */
export const portraitStrip = current => {
  const { gallery, loose } = pickerData(portraitPaths(), current)
  return withCurrent([...gallery, ...loose], current, nameOf(current ?? ''))
}

/** The die on the portrait: another of the system's gallery, or of the current picture's subfolder of the GM's folder (else the folder). */
export const randomPortrait = current => {
  const own = portraitPaths()
  return pickFrom(galleryPool(current, SYSTEM_PATH, own.length > 0) ?? poolFor(current, own), current)
}
