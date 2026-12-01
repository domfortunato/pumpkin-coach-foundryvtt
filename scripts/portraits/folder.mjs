/* global foundry, game, ui */
/**
 * The Game Master's own portrait folder, Air Bladder's custom-portrait folder ported (the user's
 * ask, 2026-12-01: "the same portrait picker mechanism that Air Bladder has", its galleries left out
 * by the user's pick). A world setting names a folder at the data root, never inside the system,
 * which an update overwrites; the active GM scans it (every image, a few levels of subfolders deep)
 * and caches the list in a second world setting, so a player, who may not browse files, still sees
 * the pictures. The picker (picker.mjs) and the die on the portrait read the cache.
 */
import { SYSTEM_ID, SETTINGS } from '../constants.mjs'
import { IMAGE_RE } from './paths.mjs'
import { plural } from '../i18n.mjs'

const MAX_SCAN_DEPTH = 6
const MAX_SCAN_DIRS = 200
const SCAN_PARALLEL = 8

const filePicker = () => foundry.applications.apps.FilePicker.implementation

/** Whether the portrait settings are registered (they come with the system's sheet). */
export const portraitsOn = () => game.settings.settings.has(`${SYSTEM_ID}.${SETTINGS.portraitFolder}`)

/** The folder, relative to the data root, or "" when blank. */
export const portraitFolder = () => (portraitsOn() ? String(game.settings.get(SYSTEM_ID, SETTINGS.portraitFolder) ?? '').trim() : '')

/** The cached image paths of the folder, as the last scan found them. */
export const portraitPaths = () => {
  if (!portraitsOn()) return []
  const list = game.settings.get(SYSTEM_ID, SETTINGS.portraitList)
  return Array.isArray(list) ? list.filter(s => typeof s === 'string' && s) : []
}

/** Who may scan: a GM whose role may write the world's settings (core's SETTINGS_MODIFY), where the list is kept. */
export const mayScan = () => Boolean(game.user?.isGM && game.user.can('SETTINGS_MODIFY'))

/** Only the active GM writes the cache: two GMs scanning at once would race the setting. */
const isScanner = () => mayScan() && (!game.users.activeGM || game.users.activeGM === game.user)

/** The folder made if it is not there yet; a refusal leaves it absent, said nowhere. */
export const ensurePortraitFolder = async () => {
  const dir = portraitFolder()
  if (!dir || !mayScan()) return
  const FP = filePicker()
  try {
    await FP.browse('data', dir)
  } catch {
    try { await FP.createDirectory('data', dir) } catch { /* no permission: the folder stays absent */ }
  }
}

/**
 * Scan the folder and cache its images (Air Bladder's breadth-first scan: at most 200 folders, six
 * deep, eight browsed at a time). The GM only; on a failure the old list stays. Returns the list.
 */
export const refreshPortraits = async () => {
  if (!mayScan()) return portraitPaths()
  const dir = portraitFolder()
  if (!dir) {
    await game.settings.set(SYSTEM_ID, SETTINGS.portraitList, [])
    return []
  }
  try {
    const FP = filePicker()
    const root = await FP.browse('data', dir)
    const files = (root?.files ?? []).filter(f => IMAGE_RE.test(f))
    const browseOrSkip = async path => {
      try { return await FP.browse('data', path) } catch (err) {
        console.warn(`${SYSTEM_ID} | could not scan portrait subfolder ${path}:`, err)
        return null
      }
    }
    const seen = new Set([dir])
    let level = root?.dirs ?? []
    let scanned = 0
    let truncated = false
    for (let depth = 1; level.length; depth++) {
      const batch = []
      for (const path of level) {
        if (seen.has(path)) continue
        seen.add(path)
        if (++scanned > MAX_SCAN_DIRS) { truncated = true; break }
        batch.push(path)
      }
      const next = []
      for (let i = 0; i < batch.length; i += SCAN_PARALLEL) {
        for (const res of await Promise.all(batch.slice(i, i + SCAN_PARALLEL).map(browseOrSkip))) {
          if (!res) continue
          files.push(...(res.files ?? []).filter(f => IMAGE_RE.test(f)))
          const subs = res.dirs ?? []
          if (depth < MAX_SCAN_DEPTH) next.push(...subs)
          else if (subs.length) truncated = true
        }
      }
      level = scanned > MAX_SCAN_DIRS ? [] : next
    }
    if (truncated) console.warn(`${SYSTEM_ID} | the portrait scan of "${dir}" stopped early: more than ${MAX_SCAN_DIRS} folders or deeper than ${MAX_SCAN_DEPTH} levels.`)
    // The folder changed while the scan ran: that change's own scan writes the list.
    if (portraitFolder() !== dir) return portraitPaths()
    await game.settings.set(SYSTEM_ID, SETTINGS.portraitList, files)
    return files
  } catch (err) {
    console.warn(`${SYSTEM_ID} | could not scan the portrait folder:`, err)
    return portraitPaths()
  }
}

/** The settings, registered with the system's sheet (main.mjs). */
export const registerPortraitSettings = () => {
  game.settings.register(SYSTEM_ID, SETTINGS.portraitFolder, {
    name: 'PUMPKINCOACH.Settings.PortraitFolder',
    hint: 'PUMPKINCOACH.Settings.PortraitFolderHint',
    scope: 'world',
    config: true,
    restricted: true,
    type: String,
    filePicker: 'folder',
    default: 'pumpkin-coach-portraits',
    // Every client hears the change; the active GM alone makes the folder and scans it.
    onChange: async () => {
      if (!isScanner()) return
      await ensurePortraitFolder()
      const files = await refreshPortraits()
      ui.notifications.info(plural('PUMPKINCOACH.Portrait.Scanned', files.length))
    }
  })
  game.settings.register(SYSTEM_ID, SETTINGS.portraitList, { scope: 'world', config: false, type: Array, default: [] })
}

/** On login, the active GM makes sure of the folder and scans it, as Air Bladder does. */
export const scanOnReady = async () => {
  if (!portraitsOn() || !isScanner()) return
  await ensurePortraitFolder()
  await refreshPortraits()
}
