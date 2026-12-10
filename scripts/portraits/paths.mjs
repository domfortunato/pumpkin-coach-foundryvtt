/**
 * The portrait folder's paths, pure (no Foundry): Air Bladder's custom-portrait helpers
 * (module/character-generator.js clientPathPrefix, module/art-picker.js splitCustomPaths,
 * randomPortraitInSameFolder's choice), ported for the GM's own portrait folder (folder.mjs).
 */

/** The image files a scan keeps. */
export const IMAGE_RE = /\.(?:webp|png|jpe?g|gif|svg|avif|bmp)$/i

/**
 * The prefix every scanned path of the folder `root` starts with, with its trailing slash: Foundry's
 * browse hands back web paths, percent-encoded, so a root typed with a space is encoded the same way
 * (an already encoded root is left as it is). "" for no root.
 */
export const clientPathPrefix = (root, encode = globalThis.foundry?.utils?.encodeURL ?? encodeURI) => {
  const trimmed = String(root ?? '').replace(/\/+$/, '')
  if (!trimmed) return ''
  let encoded
  try {
    encoded = decodeURIComponent(trimmed) !== trimmed ? trimmed : encode(trimmed)
  } catch {
    encoded = encode(trimmed)
  }
  return `${encoded}/`
}

/** A folder's display name: percent-decoded, each word given a capital unless it has one. */
export const folderLabel = key => {
  let text = String(key ?? '')
  try { text = decodeURIComponent(text) } catch { /* keep it as it is */ }
  return text.split('/').map(part => part.split(/[\s_-]+/).filter(Boolean)
    .map(w => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' ')).join(' / ')
}

/** A picture's display name: its file name, percent-decoded when it can be, without its extension. */
export const pictureName = src => {
  let name = String(src ?? '').split('/').pop()
  try { name = decodeURIComponent(name) } catch { /* keep it as it is */ }
  return name.replace(/\.[^.]+$/, '')
}

/**
 * The scanned paths split into the images loose in the folder and its subfolders (each a key, the
 * path under the folder, and its images' names), the subfolders by their label.
 */
export const foldersOf = (paths, root, encode) => {
  const prefix = clientPathPrefix(root, encode)
  const loose = []
  const byKey = new Map()
  for (const p of paths ?? []) {
    const rest = prefix && p.startsWith(prefix) ? p.slice(prefix.length) : null
    const cut = rest === null ? -1 : rest.lastIndexOf('/')
    if (cut < 0) { loose.push(p); continue }
    const key = rest.slice(0, cut)
    const name = rest.slice(cut + 1)
    if (!key || !name) { loose.push(p); continue }
    if (!byKey.has(key)) byKey.set(key, [])
    byKey.get(key).push(name)
  }
  const folders = [...byKey.entries()].map(([key, names]) => ({ key, names, label: folderLabel(key) }))
    .sort((a, b) => a.label.localeCompare(b.label))
  return { loose, folders }
}

/**
 * The pool a die on the portrait rolls from: the images in the current picture's own subfolder
 * when it is one of the folder's (so a folder of fairies keeps rolling fairies), else the whole
 * folder.
 */
export const poolFor = (current, paths) => {
  const all = paths ?? []
  if (!all.includes(current)) return all
  const dir = current.slice(0, current.lastIndexOf('/') + 1)
  const same = all.filter(p => p.startsWith(dir) && !p.slice(dir.length).includes('/'))
  return same.length > 1 ? same : all
}

/**
 * One of the pool, never the current picture when there is another, nor one `avoid` holds (a Map or a
 * Set holding the pictures another Princess of the party has; chargen/party-taken.mjs) while any other is left: with
 * every one held, any (the user's ask, 2026-12-10). Null for an empty pool.
 */
export const pickFrom = (pool, current, random = Math.random, avoid = null) => {
  if (!pool?.length) return null
  const others = pool.filter(p => p !== current)
  const free = avoid?.size ? others.filter(p => !avoid.has(p)) : others
  const choices = free.length ? free : others.length ? others : pool
  return choices[Math.floor(random() * choices.length)]
}

/**
 * Who has a picture (`taken`, a Map of pictures to holders; chargen/party-taken.mjs), or null when no one
 * does: the address as given, and as a path on this server (`origin` and leading slashes read away), so a
 * picture typed with its full address or a leading slash is found too.
 */
export const heldPicture = (taken, src, origin = '') => {
  if (!taken?.size || !src) return null
  const given = String(src).trim()
  let path = origin && given.startsWith(`${origin}/`) ? given.slice(origin.length) : given
  path = path.replace(/^\/+/, '')
  const key = [given, path, `/${path}`].find(k => taken.has(k))
  return key === undefined ? null : taken.get(key)
}

/** Whether a picture is core's default (an `icons/svg/` icon) or none: no portrait picked yet. */
export const isDefaultPicture = src => !src || String(src).startsWith('icons/svg/')

/**
 * The Creation page's strip with her current picture in it (the maintainer's ask, 2026-12-04: a
 * picture picked from a subfolder, by address or by Browse showed nowhere): first and selected when
 * it is none of the strip's, unless it is the default icon. `choices` are { src, label, selected }.
 */
export const withCurrent = (choices, current, label) => {
  const list = choices ?? []
  if (isDefaultPicture(current) || list.some(c => c.src === current)) return list
  return [{ src: current, label, selected: true }, ...list]
}

/**
 * How far to scroll a strip so a thumbnail stands wholly in view, moving as little as it can: the
 * strip's new scrollLeft, or its old one when the thumbnail is already in view. Pure, from offsets.
 */
export const stripScroll = ({ scrollLeft, width }, { left, size }) => {
  if (left < scrollLeft) return left
  if (left + size > scrollLeft + width) return left + size - width
  return scrollLeft
}
