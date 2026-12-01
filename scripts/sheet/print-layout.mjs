/**
 * The print page's arithmetic (print.mjs), pure: the page, the row caps, the portrait's fallback,
 * text out of enriched HTML, absolute URLs for a page with no base of its own, and the dice boxes
 * the sheet and the page both draw.
 */

/** One fixed page in mm: the A4 and US Letter intersection, so a Princess is one page on either paper. */
export const PAGE = { width: 186, height: 261 }
/** Rows the purse prints before "+N more", and the features. */
export const PURSE_ROWS = 14
export const FEATURE_ROWS = 6

/** The first `cap` rows, and how many were left off. */
export const capRows = (rows, cap) => {
  const list = Array.isArray(rows) ? rows : []
  const n = Math.max(0, Number(cap) || 0)
  return { rows: list.slice(0, n), more: Math.max(0, list.length - n) }
}

/** Her portrait: the actor's picture unless it is Foundry's blank one, then the prototype token's, else none. */
export const portraitOf = ({ img, tokenImg, blank } = {}) => {
  const real = src => (src && src !== blank ? src : '')
  return real(img) || real(tokenImg) || ''
}

/** Whether a path is already a URL of its own: a scheme, or protocol-relative. */
export const isAbsolute = p => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(String(p ?? ''))

/**
 * An absolute URL for the page. A URL of its own passes through (a route helper would mangle it);
 * a path goes through `route` (the server's route prefix) and is resolved against `origin`.
 */
export const absoluteUrl = (path, { route = p => p, origin }) => {
  if (!path) return ''
  if (isAbsolute(path)) return path
  return new URL(route(path), origin).href
}

/** Enriched HTML as one run of text: block tags as spaces, inline tags off, the common entities decoded. */
export const flatText = html => String(html ?? '')
  .replace(/<\/?(br|hr|p|div|li|ul|ol|h\d|table|tr|td|th|section|blockquote)\b[^>]*>/gi, ' ')
  .replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#0*39;|&apos;/gi, "'")
  .replace(/&amp;/gi, '&')
  .replace(/\s+/g, ' ')
  .trim()

/**
 * Tick boxes for the Heart or Gift Dice: the numbered boxes (one a level) and the extra one, each
 * with its label; a numbered box past the Princess's level is `beyond` (drawn dimmed). With
 * `available` (the GM's free Heart Dice option), every box from that count on is `beyond`, the extra
 * one included.
 */
export const diceBoxes = (keys, stored, level, { numerals = ['I', 'II', 'III', 'IV'], extraLabel = '+', available } = {}) => keys.map((key, i) => ({
  key,
  checked: Boolean(stored?.[key]),
  label: i < numerals.length ? numerals[i] : extraLabel,
  beyond: available === undefined ? i < numerals.length && i >= level : i >= available
}))
