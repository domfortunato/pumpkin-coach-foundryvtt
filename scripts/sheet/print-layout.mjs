/**
 * The print pages' arithmetic (print.mjs), pure: the page, the row caps, the line fits, the Talents
 * section's parts, the portrait's fallback, text out of enriched HTML, absolute URLs for a page with
 * no base of its own, and the dice boxes the sheet and the page both draw.
 */

/**
 * Each of the two fixed pages in mm: the A4 and US Letter intersection, so a Princess is two pages on
 * either paper (docs/design.md, Printing is a browser print page).
 */
export const PAGE = { width: 186, height: 261 }
/** Rows the purse prints before "+N more" (in two lists side by side), and the features. */
export const PURSE_ROWS = 14
export const PURSE_COLUMN_ROWS = 7
export const FEATURE_ROWS = 6

/**
 * How many lines each clamped text of a zone may take, roomiest first (CSS custom properties on the
 * zone). The page tries each in turn and keeps the first whose text fits the zone's fixed box, so a
 * short Gift prints whole and a long one shares its room out; the last step is the tightest.
 *
 * The Gift column on page 1 holds the introduction, the items, the Innate Abilities and the Special
 * Abilities she has reached. Its first steps are roomy because the Mishaps, which shared the column
 * and were always cut, now print whole on page 2 (the user, 2026-12-08), and the abilities above her
 * level are no longer printed: the room goes to the abilities she has, so fewer are cut short.
 */
export const GIFT_FIT = [
  { intro: 5, items: 3, at: 12 },
  { intro: 4, items: 3, at: 10 },
  { intro: 4, items: 3, at: 9 },
  { intro: 4, items: 2, at: 8 },
  { intro: 4, items: 2, at: 7 },
  { intro: 3, items: 2, at: 6 },
  { intro: 3, items: 2, at: 5 },
  { intro: 2, items: 2, at: 4 },
  { intro: 2, items: 1, at: 4 },
  { intro: 1, items: 1, at: 3 }
]
/**
 * The Story column's steps: every field, her appearance and the two parts of the Talents section
 * take the same count. Its curses field moved to page 2, so a roomier first step can fit.
 */
export const STORY_FIT = [{ story: 6 }, { story: 5 }, { story: 4 }, { story: 3 }]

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
 * The level line's sizes ("Level N · pronouns · Gift"), in points: 12.5 as the user set it (2026-12-07),
 * fitted down as the name is, since a long Gift name or long pronouns would otherwise end in an
 * ellipsis with nothing saying so (the user, 2026-12-08).
 */
export const LINE_FIT = { max: 12.5, min: 9.5 }
/**
 * The Virtue names' sizes under their rings, in points: larger and bold (the user, 2026-12-08), and
 * fitted down if a language's longest name would not fit its column, so the head keeps its height.
 */
export const VIRTUE_FIT = { max: 9, min: 7 }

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

/** The whole lines of `linePx` that `px` holds (a pixel's rounding allowed), none below zero. */
export const wholeLines = (px, linePx) => {
  const h = Number(px)
  const line = Number(linePx)
  if (!(h > 0) || !(line > 0)) return 0
  return Math.floor((h + 1) / line)
}

/**
 * Clamp a text to the whole lines its box holds, as the `--lines` custom property its stylesheet
 * reads (page 2's curses section: its box is a share of the page, not a count of lines, so a text
 * longer than it would otherwise be cut through a line). At least one line; the count set.
 */
export const clampToBox = (el, linePx) => {
  if (!el) return null
  const n = Math.max(1, wholeLines(el.clientHeight, linePx))
  el.style.setProperty('--lines', String(n))
  return n
}

/**
 * The Talents section's parts (docs/design.md, Printing is a browser print page; the user,
 * 2026-12-08: the talents in one place, saying where each came from): her Gift's talents, then her
 * other talents, each `{ key, label, text }`, a part with no text left out. `gift` and `other` are the
 * texts, `labels` the language's labels for them.
 */
export const talentParts = ({ gift = '', other = '' } = {}, labels = {}) => [
  { key: 'gift', label: labels.gift ?? '', text: String(gift ?? '').trim() },
  { key: 'other', label: labels.other ?? '', text: String(other ?? '').trim() }
].filter(part => part.text)

/**
 * A thing's uses as the paper starts them: full. The printed sheet is one to play from, not her state
 * now (the user, 2026-12-07), so its dice, Ailments and Trauma print unticked, and her Heart Points
 * print her maximum beside a blank Current to write in (the user, 2026-12-08).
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
