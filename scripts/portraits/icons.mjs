/* global foundry, game */
/**
 * The portrait picker's game-icons gallery (the maintainer's ask, 2026-12-14; docs/design.md, "The game-icons
 * gallery"): Base Knavery's game-icons.net icons, restyled in the sheet's ink (tools/dev/import-game-icons.mjs),
 * in their categories under art/game-icons/, listed in its manifest.json. The picker shows them at its foot as
 * category tiles while the Game Master's setting is on. The die on the portrait never rolls one.
 */
import { SETTINGS, SYSTEM_ID, SYSTEM_PATH } from '../constants.mjs'

export const ICONS_DIR = `${SYSTEM_PATH}/art/game-icons`
export const ICONS_URL = 'https://game-icons.net'

/** Whether the picker shows the icons: on unless the Game Master turned them off. */
export const iconsOn = () => game.settings.get(SYSTEM_ID, SETTINGS.portraitIcons) !== false

export const registerIconSetting = () => game.settings.register(SYSTEM_ID, SETTINGS.portraitIcons, {
  name: 'PUMPKINCOACH.Settings.PortraitIcons',
  hint: 'PUMPKINCOACH.Settings.PortraitIconsHint',
  scope: 'world',
  config: false,
  restricted: true,
  type: Boolean,
  default: true
})

let manifest = null
/**
 * The gallery's manifest.json, fetched once. It never rejects: when it cannot be read the picker shows no icons,
 * and nothing is kept, so the next picker tries again.
 */
const loadManifest = async () => {
  try {
    manifest ??= await foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`${ICONS_DIR}/manifest.json`))
    return manifest
  } catch (err) {
    console.warn('Pumpkin Coach | the icons gallery could not be read', err)
    return { categories: [] }
  }
}

/** A category's name in the user's language, else its folder's. */
const categoryLabel = key => {
  const id = `PUMPKINCOACH.Portrait.IconFolder.${key}`
  return game.i18n.has(id) ? game.i18n.localize(id) : key
}

/**
 * The picker's categories, each { key, label, face, srcs } (the face its first icon, as Base Knavery's tiles), or
 * none while the setting is off.
 */
export const iconCategories = async () => {
  if (!iconsOn()) return []
  const { categories = [] } = await loadManifest()
  return categories.filter(c => c.names?.length).map(({ key, names }) => {
    const srcs = names.map(n => `${ICONS_DIR}/${key}/${n}`)
    return { key, label: categoryLabel(key), face: srcs[0], srcs }
  })
}
