/**
 * The print page's arithmetic (print.mjs), pure: the page, the row caps, the portrait's fallback,
 * text out of enriched HTML, absolute URLs for a page with no base of its own, and the dice boxes
 * the sheet and the page both draw.
 */

/** One fixed page in mm: the A4 and US Letter intersection, so a Princess is one page on either paper. */
export const PAGE = { width: 186, height: 261 }
/** Rows the purse prints before "+N more" (in two lists side by side), and the features. */
export const PURSE_ROWS = 14
export const PURSE_COLUMN_ROWS = 7
export const FEATURE_ROWS = 6

/**
 * How many lines each clamped text of a zone may take, roomiest first (CSS custom properties on the
 * zone). The page tries each in turn and keeps the first whose text fits the zone's fixed box, so a
 * short Gift prints whole and a long one shares its room out; the last step is the tightest.
 */
export const GIFT_FIT = [
  { intro: 4, items: 3, at: 8, mishap: 3 },
  { intro: 4, items: 2, at: 7, mishap: 2 },
  { intro: 3, items: 2, at: 6, mishap: 2 },
  { intro: 3, items: 2, at: 5, mishap: 2 },
  { intro: 3, items: 2, at: 5, mishap: 1 },
  { intro: 2, items: 2, at: 4, mishap: 1 },
  { intro: 2, items: 1, at: 4, mishap: 1 },
  { intro: 1, items: 1, at: 3, mishap: 1 }
]
export const STORY_FIT = [{ story: 5 }, { story: 4 }, { story: 3 }]

/** The first `cap` rows, and how many were left off. */
export const capRows = (rows, cap) => {
  const list = Array.isArray(rows) ? rows : []
  const n = Math.max(0, Number(cap) || 0)
  return { rows: list.slice(0, n), more: Math.max(0, list.length - n) }
}

/** Rows in lists of `per` rows each, the first list first; one empty list when there are none. */
export const splitColumns = (rows, per) => {
  const list = Array.isArray(rows) ? rows : []
  const n = Math.max(1, Number(per) || 1)
  const out = []
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n))
  return out.length ? out : [[]]
}

/**
 * Fit a zone: set each step's line counts on it as custom properties until its content fits its
 * box; the step kept (the last when none fits, and the zone is then marked as cut).
 */
export const fitZone = (zone, steps) => {
  if (!zone || !steps?.length) return null
  for (const step of steps) {
    for (const [key, value] of Object.entries(step)) zone.style.setProperty(`--${key}`, String(value))
    if (zone.scrollHeight <= zone.clientHeight + 1) return step
  }
  return steps.at(-1)
}

/** The name's sizes on the print page, in points: the stylesheet's, and the smallest it is fitted down to. */
export const NAME_FIT = { max: 22, min: 14, step: 0.5 }

/**
 * Fit a one-line text to its box's width (the print page's name; the user, 2026-12-07: a long name had
 * pushed the whole page past the paper's edge): its font size in points, stepped down from `max` while
 * the text runs past the box, to `min` at most, where its ellipsis shows. The size kept.
 */
export const fitLine = (el, { max, min, step = 0.5 } = NAME_FIT) => {
  if (!el) return null
  let size = max
  el.style.fontSize = `${size}pt`
  while (size > min && el.scrollWidth > el.clientWidth + 1) {
    size = Math.max(min, size - step)
    el.style.fontSize = `${size}pt`
  }
  return size
}

/**
 * A thing's uses as the paper starts them: full. The printed sheet is one to play from, not her state
 * now (the user, 2026-12-07), so its dice, Ailments and Trauma print unticked and her Heart Points full too.
 */
export const fullUses = uses => (uses ? { ...uses, value: uses.max } : null)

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

/** The numerals of the numbered dice boxes and of the Trauma boxes, the sheets' and the page's. */
export const ROMAN = ['I', 'II', 'III', 'IV']

/**
 * Tick boxes for the Gift Dice: the numbered boxes (one a level) and the extra one, each with its
 * label; a numbered box past the Princess's level is `beyond` (left out), and so is the extra one
 * unless she has it (`extra`). The Heart Dice have three sources of their own (heartBoxes).
 */
export const diceBoxes = (keys, stored, level, { numerals = ROMAN, extraLabel = '+', extra = false } = {}) => keys.map((key, i) => ({
  key,
  checked: Boolean(stored?.[key]),
  label: i < numerals.length ? numerals[i] : extraLabel,
  isExtra: i >= numerals.length,
  beyond: i < numerals.length ? i >= level : !extra
}))

/**
 * Her Heart Dice as boxes, in the three groups of their sources (`groups`, dice-track.mjs heartSources;
 * docs/design.md, Heart Dice from three sources): each `{ key, label, checked }` against `heartDice`,
 * the stored ticks. Her Level dice are numbered I to IV and her Gift's extra one takes `extraLabel`,
 * the Bonus Die `bonusLabel`, the Self-Care dice 1 to 5. The sheet passes its words, the print
 * page + and B.
 */
export const heartBoxes = (groups, heartDice, { extraLabel, bonusLabel }) => {
  const box = (key, label) => ({ key, label, checked: Boolean(heartDice?.[key]) })
  return {
    level: groups.level.map((key, i) => box(key, key === 'extraHeart' ? extraLabel : ROMAN[i])),
    bonus: groups.bonus.map(key => box(key, bonusLabel)),
    care: groups.care.map((key, i) => box(key, String(i + 1)))
  }
}
