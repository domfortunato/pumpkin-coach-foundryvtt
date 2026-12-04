/**
 * Read roll tables out of the Game Master's own rulebook PDFs.
 *
 * Pure functions over pdf.js text content (items with a string and a position), with no Foundry
 * dependency, so the same code runs in the GM's browser (the import) and in Node for development
 * (tools/dev/catalogue-check.mjs, against local PDFs; its output is never committed). Nothing here
 * holds the books' text: only how their tables are laid out.
 *
 * Ported from Base Knavery's rulebook-tables.js and extended for these books: entries numbered with
 * a period ("7. Something") or as doubles ("3s–Something"), range entries ("3-5:" with the text on
 * the lines below), tables that stand side by side in parts of a page (a region as fractions of
 * the width), a heading that ends a region (`above`), unnumbered lists, labelled paragraphs,
 * paragraphs that open with a name and a colon, a Gift's name set large over its introduction,
 * and the small "(1)" slot markers the book sets a little above or below a weapon's name.
 *
 * A table is a numbered list in a region of one or more pages. Entries may stand in several
 * sub-columns and may wrap over several lines; a line without a number joins the entry above it in
 * its sub-column. Text above the table's first entry and bare page numbers are dropped.
 */

/** Items closer than this (PDF points) on one line join into one segment. */
const JOIN_GAP = 7
/** A bare entry number joins the text beside it across up to this gap. */
const NUMBER_GAP = 22
/** Lines whose baselines differ by less than this are one line. */
const LINE_TOLERANCE = 2.5
/** A line belongs to an entry whose number stands at most this far below it (a centred number). */
const OWN_TOLERANCE = 7
/** Entry starts further apart than this horizontally are different sub-columns. */
const COLUMN_GAP = 18
/** A slot marker "(1)" at most this far off its name's baseline, and this close after its end. */
const MARKER_DY = 8
const MARKER_GAP = 12
/** Text set at least this fraction of the largest size above a Gift's items is its name. */
const TITLE_SIZE = 0.9

/**
 * The marks a `rich` table's text carries (docs/design.md, Bold and paragraphs in Gift text): a run
 * the book sets in a bold face stands between two BOLD marks, and PARA stands where a paragraph
 * begins. One row stays one line, so the review's text box and parseRows read it as any other.
 */
export const BOLD = '**'
export const PARA = ' // '
/** A face whose name says it is a bold one ("ABCDEF+SomethingHeavyface"); the subset prefix is dropped. */
const BOLD_FACE = /heavy|bold|black/i
export const isBoldFace = name => BOLD_FACE.test(String(name ?? '').replace(/^[A-Z]{6}\+/, ''))
/** A line gap over this many line pitches, or this many body sizes, starts a paragraph. */
const PARA_PITCH = 1.3
const PARA_SIZE = 1.75
/** A line that opens a part of its entry: a bold lead-in that ends in a colon, or a bullet. */
const OPENS_PART = /^(?:\*\*[^*]+:\*\*|(?:\*\*\s*)?[•›])/
/** A bold run that opens a line, its marks taken off (an entry's name needs none: it is the name). */
const unbold = text => text.replace(/^\*\*(.+?)\*\*/, '$1')

/**
 * "17 Something", "17. Something", "3-5: Something" (a hyphen or an en dash), and "17.Something",
 * set with no space after the period (never "1.5", a number).
 */
const ENTRY = /^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?(?:\s*[.:](?!\d)\s*|\s+)(\S.*)$/
/** A number or a range standing alone: "17", "17.", "3–5:". */
const BARE = /^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*[.:]?$/
/** Doubles: "3s–Something", "3s - Something"; and "3s–" standing alone. */
const DOUBLES_ENTRY = /^(\d)s\s*[-–—]\s*(\S.*)$/
const DOUBLES_BARE = /^(\d)s\s*[-–—]?$/
const MARKER = /^\(\d\)$/

/**
 * One page's text items, in PDF points with y growing downward from the top, each with its font
 * size (a Gift's name is the largest text on its page) and whether it is set in a bold face.
 * @param {{items: object[]}} textContent  pdf.js page.getTextContent()
 * @param {number} pageHeight
 * @param {Record<string, string>} [fonts]  each item's `fontName` to the face's real name (the
 *   reader's fontNames); without it nothing is bold
 */
export const pageItems = (textContent, pageHeight, fonts = null) => textContent.items
  .filter(it => typeof it.str === 'string' && it.str.trim())
  .map(it => ({ str: it.str, x: it.transform[4], y: pageHeight - it.transform[5], w: it.width, size: Math.hypot(it.transform[0], it.transform[1]), bold: isBoldFace(fonts?.[it.fontName]) }))

/**
 * The real name of each face a page's text uses, by the items' `fontName`: pdf.js names a face
 * only once the page's drawing has loaded it. A face it cannot name is '' (never bold).
 * @param {object} page     a pdf.js page
 * @param {{items: object[]}} textContent
 */
export const fontNames = async (page, textContent) => {
  const names = {}
  try {
    await page.getOperatorList()
  } catch {
    return names
  }
  for (const id of new Set(textContent.items.map(it => it.fontName).filter(Boolean))) {
    try {
      names[id] = String(page.commonObjs.get(id)?.name ?? '')
    } catch {
      names[id] = ''
    }
  }
  return names
}

/** Whether an item starts inside a region: 'full', 'left', 'right', or { x: [from, to] } as fractions. */
const inRegion = (it, region, pageWidth) => {
  if (!region || region === 'full') return true
  const mid = pageWidth / 2
  if (region === 'left') return it.x < mid - 2
  if (region === 'right') return it.x >= mid - 2
  const [from, to] = region.x
  return it.x >= from * pageWidth && it.x < to * pageWidth
}

const bareText = s => BARE.test(s.trim())
/** An item that opens an entry, "6. Something": where three or more line up, each starts a segment. */
const OPENS_ENTRY = /^\d{1,3}\.\s/
const numberLike = s => bareText(s) || OPENS_ENTRY.test(s.trim())
/** A two-digit number the PDF sets apart, "1 4. Something", read as 14. */
const SPLIT_NUMBER = /^(\d) (\d)\.(?!\d)/

/** Lines of one entry joined: a hyphen at a line's end carries the word over. */
const joinLines = (acc, text) => (!text ? acc : !acc ? text : acc.endsWith('-') ? acc + text : `${acc} ${text}`)
const byPosition = (a, b) => a.y - b.y || a.x - b.x

/** A "(1)" set a little off its line joins the segment that ends just before it. */
const attachMarkers = segs => {
  const dropped = new Set()
  for (const m of segs) {
    if (!MARKER.test(m.text)) continue
    let best = null
    for (const s of segs) {
      if (s === m || MARKER.test(s.text) || s.y === m.y) continue
      const dy = Math.abs(s.y - m.y)
      const gap = m.x - (s.x + s.w)
      if (dy > MARKER_DY || gap < 0 || gap > MARKER_GAP) continue
      if (!best || dy < best.dy) best = { s, dy }
    }
    if (best) {
      best.s.text += ` ${m.text}`
      best.s.w = m.x + m.w - best.s.x
      dropped.add(m)
    }
  }
  return segs.filter(s => !dropped.has(s))
}

/** A segment's runs as marked text: each bold run between two BOLD marks, the marks hugging its words. */
const markedRuns = runs => {
  const merged = []
  for (const r of runs) {
    if (merged.length && merged.at(-1).bold === r.bold) merged.at(-1).text += r.text
    else merged.push({ ...r })
  }
  return merged.map(r => (r.bold && r.text.trim() ? ` ${BOLD}${r.text.trim()}${BOLD} ` : r.text)).join('')
    // A bold run that ends a word, or stands before its punctuation, keeps no space the book did not set.
    .replace(/ (\*\*) ([,.;:)])/g, '$1$2')
}

/**
 * Lines of one entry joined, each { y, text, size }, top to bottom: PARA stands before a line that
 * starts a paragraph (a gap wider than the entry's line pitch, or a line that opens a part).
 * `fromY` is the baseline of the entry's own first line, when that is not among the lines.
 */
const joinParagraphs = (lines, fromY = null) => {
  const ys = [...new Set([...(fromY === null ? [] : [fromY]), ...lines.map(l => l.y)])].sort((a, b) => a - b)
  // The line pitch is the gap most lines keep (the smallest of those, on a tie): one stray line set
  // a little off the others must not make every gap look wide.
  const gaps = new Map()
  for (let i = 1; i < ys.length; i++) {
    const gap = Math.round(ys[i] - ys[i - 1])
    if (gap > LINE_TOLERANCE) gaps.set(gap, (gaps.get(gap) ?? 0) + 1)
  }
  const pitch = [...gaps].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0]?.[0] ?? Infinity
  let acc = ''
  let prev = fromY
  for (const l of lines) {
    const gap = prev === null ? 0 : l.y - prev
    const wide = gap > pitch * PARA_PITCH || (l.size > 0 && gap > l.size * PARA_SIZE)
    const starts = acc && gap > LINE_TOLERANCE && (wide || OPENS_PART.test(l.text))
    acc = starts ? `${acc}${PARA}${l.text}` : joinLines(acc, l.text)
    prev = l.y
  }
  return acc
}

/** Lines of segments in a region, between two baselines, top to bottom. */
const segments = (items, { pageWidth, region = 'full', belowY = -Infinity, aboveY = Infinity, rich = false }) => {
  const kept = items.filter(it => inRegion(it, region, pageWidth) &&
    it.y > belowY + LINE_TOLERANCE && it.y < aboveY - LINE_TOLERANCE)
  // Where the entry numbers stand: x positions at which three or more numbers (bare, or opening
  // their text, "6. Something") line up. A number there always starts a new segment, however close
  // the end of the entry before it on the same line.
  const counts = new Map()
  for (const it of kept) if (numberLike(it.str)) counts.set(Math.round(it.x), (counts.get(Math.round(it.x)) ?? 0) + 1)
  const numberXs = [...counts].filter(([, n]) => n >= 3).map(([x]) => x)
  const atNumberColumn = it => numberLike(it.str) && numberXs.some(x => Math.abs(x - it.x) <= 1.5)
  const lines = []
  for (const it of [...kept].sort(byPosition)) {
    const line = lines.find(l => Math.abs(l.y - it.y) < LINE_TOLERANCE)
    if (line) line.items.push(it)
    else lines.push({ y: it.y, items: [it] })
  }
  const out = []
  for (const line of lines) {
    let seg = null
    for (const it of line.items.sort((a, b) => a.x - b.x)) {
      // A bare number joins the text beside it even across the wider gap a right-aligned numbering
      // leaves ("1.      Something"); it never joins what is before it.
      const bareNumber = seg && bareText(seg.text)
      const startsEntry = seg && atNumberColumn(it)
      const gap = seg ? it.x - (seg.x + seg.w) : Infinity
      if (seg && !startsEntry && gap < (bareNumber ? NUMBER_GAP : JOIN_GAP)) {
        const space = (bareNumber || gap > 0.8) && !seg.text.endsWith(' ') && !it.str.startsWith(' ')
        seg.text += (space ? ' ' : '') + it.str
        seg.w = it.x + it.w - seg.x
        seg.size = Math.max(seg.size, it.size ?? 0)
        seg.runs.push({ text: (space ? ' ' : '') + it.str, bold: Boolean(it.bold) })
      } else {
        seg = { x: it.x, y: line.y, w: it.w, size: it.size ?? 0, text: it.str, runs: [{ text: it.str, bold: Boolean(it.bold) }] }
        out.push(seg)
      }
    }
  }
  for (const s of out) s.text = (rich ? markedRuns(s.runs) : s.text).replace(/\s+/g, ' ').trim()
  return attachMarkers(out.filter(s => s.text))
}

const plainQuotes = s => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase()
const opens = (s, text) => plainQuotes(s.text).startsWith(plainQuotes(text))
const sameColumn = (s, head) => Math.abs(s.x - head.x) <= COLUMN_GAP

/** A heading's baseline anywhere on the page: the first segment that starts with it, case-insensitive. */
const headingY = (items, { pageWidth, text }) => {
  const hit = segments(items, { pageWidth }).find(s => opens(s, text))
  return hit ? hit.y : null
}

/** Both baselines a table lies between, or null when a named heading is not on the page. */
const bounds = (items, { pageWidth, below, above }) => {
  let belowY = -Infinity
  let aboveY = Infinity
  if (below) {
    const y = headingY(items, { pageWidth, text: below })
    if (y === null) return null
    belowY = y
  }
  if (above) {
    const y = headingY(items, { pageWidth, text: above })
    if (y === null) return null
    aboveY = y
  }
  return { belowY, aboveY }
}

/**
 * Parse one region of one page into numbered entries in reading order.
 *
 * An entry starts at a number: "17. Something" on one line, "3-5:" alone above its lines, or a bare
 * number standing in a column of numbers; with `entry: 'doubles'`, at "3s–Something". Every other
 * line joins the entry in its sub-column whose number stands at most OWN_TOLERANCE below it and
 * nearest above otherwise. A line before any entry in its sub-column is dropped, unless `wraps`
 * says entries run on across sub-columns, when it continues the last entry of the sub-column before.
 * `columns: 1` reads one sub-column however the entries drift (a list set on a slant). `nested`
 * makes a number no higher than the one above it in its sub-column body text (a short list inside
 * an entry). `fence` lets a numbered line outside first..last end the entry above it (a table that
 * shares its column with another's entries). `headSeparator` keeps an entry's first line apart
 * from the lines under it (a spell's name, range and save over its text).
 * @returns {{n:number, to:number, text:string}[]}
 */
export const parseRegion = (items, { pageWidth, region = 'full', below = null, above = null, first = 1, last = 100, wraps = false, entry = 'numbered', named = false, columns = 0, nested = false, fence = false, headSeparator = null, rich = false }) => {
  const span = bounds(items, { pageWidth, below, above })
  if (!span) return []
  const segs = segments(items, { pageWidth, region, ...span, rich })
  const inRange = (n, to) => n >= first && to <= last && n <= to
  const doubles = entry === 'doubles'

  const startOf = s => {
    // A rich line is read for its number without the marks of a bold run that opens it; the line
    // itself keeps them unless it does start an entry.
    let line = rich ? unbold(s.text) : s.text
    const split = doubles ? null : line.match(SPLIT_NUMBER)
    if (split && inRange(Number(split[1] + split[2]), Number(split[1] + split[2]))) {
      line = line.replace(SPLIT_NUMBER, '$1$2.')
      if (!rich) s.text = line
    }
    const m = line.match(doubles ? DOUBLES_ENTRY : ENTRY)
    if (m) {
      const n = Number(m[1])
      const to = doubles ? n : (m[2] ? Number(m[2]) : n)
      const text = rich ? unbold(doubles ? m[2] : m[3]) : (doubles ? m[2] : m[3])
      // In a table of named entries, a numbered line that opens with no name ("4. Sing …" inside
      // an entry's text) is part of the entry above, not a new one.
      const ok = inRange(n, to) && !/^\d{1,3}$/.test(text.trim()) && (!named || opensWithName(text))
      return ok ? { n, to, text, bare: false } : null
    }
    const b = line.match(doubles ? DOUBLES_BARE : BARE)
    if (!b) return null
    const n = Number(b[1])
    const to = doubles ? n : (b[2] ? Number(b[2]) : n)
    return inRange(n, to) ? { n, to, text: '', bare: true } : null
  }
  // A numbered line outside the range, which ends the entry above when the table is fenced.
  const fenceOf = s => {
    if (doubles) return null
    const m = s.text.match(ENTRY)
    if (!m || /^\d{1,3}$/.test(m[3].trim())) return null
    const n = Number(m[1])
    const to = m[2] ? Number(m[2]) : n
    return inRange(n, to) ? null : { n, to, text: '', bare: false, fence: true }
  }
  const parsed = new Map()
  for (const s of segs) {
    const p = startOf(s) ?? (fence ? fenceOf(s) : null)
    if (p) parsed.set(s, p)
  }
  // Entry starts: "N text", and a bare N where other entries' numbers stand, or everywhere when the
  // table is set as bare numbers over their lines (a range table).
  const withText = segs.filter(s => parsed.get(s)?.bare === false)
  const numberXs = withText.filter(s => !parsed.get(s).fence).map(s => s.x)
  const bareStarts = segs.filter(s => parsed.get(s)?.bare === true &&
    (!withText.length || numberXs.some(x => Math.abs(x - s.x) <= 6)))
  const starts = [...withText, ...bareStarts]
  if (!starts.length) return []

  // Sub-columns, from where the entries start.
  const xs = [...new Set(starts.map(s => Math.round(s.x)))].sort((a, b) => a - b)
  const cols = []
  for (const x of xs) if (!cols.length || x - cols.at(-1) > COLUMN_GAP) cols.push(x)
  const colOf = s => {
    if (columns === 1) return 0
    let c = 0
    for (let i = 0; i < cols.length; i++) if (s.x >= cols[i] - COLUMN_GAP / 2) c = i
    return c
  }

  // A nested list: a number no higher than the last kept in its sub-column is a line of that entry.
  const kept = [...starts].sort((a, b) => colOf(a) - colOf(b) || a.y - b.y)
  const startSet = new Set(kept)
  if (nested) {
    const top = new Map()
    for (const s of kept) {
      const p = parsed.get(s)
      if (p.fence) continue
      const c = colOf(s)
      if (top.has(c) && p.n <= top.get(c)) startSet.delete(s)
      else top.set(c, p.to)
    }
  }

  const entries = kept.filter(s => startSet.has(s)).map(s => {
    const { n, to, text, fence: fenced } = parsed.get(s)
    return { n, to, col: colOf(s), y: s.y, head: text, parts: [], fence: Boolean(fenced) }
  })

  for (const s of segs) {
    if (startSet.has(s) || (BARE.test(s.text) && !(nested && parsed.has(s)))) continue
    const col = colOf(s)
    let owner = null
    // A named entry opens with its name on its number's line, so a line set above that line is not
    // its own (a note beside the heading, a few points above the first entry).
    const above = named ? LINE_TOLERANCE : OWN_TOLERANCE
    for (const e of entries) if (e.col === col && e.y <= s.y + above) owner = e
    if (!owner && wraps) owner = entries.filter(e => e.col < col).at(-1) ?? null
    if (owner) owner.parts.push({ y: s.y, text: s.text, size: s.size })
  }

  return entries
    .filter(e => !e.fence)
    .map(e => {
      const parts = e.parts.sort((a, b) => a.y - b.y)
      const body = rich ? joinParagraphs(parts, e.y) : parts.reduce((acc, p) => joinLines(acc, p.text), '')
      // A named entry set as a short line over its text ("1. Stargazer", then the text below) is
      // given the colon the other layouts set, so every such row reads "Name: text".
      let text = named && body && e.head && !e.head.includes(':') ? `${e.head}: ${body}` : joinLines(e.head, body)
      if (headSeparator && body && e.head) text = `${e.head}${headSeparator}${body}`
      return { n: e.n, to: e.to, text }
    })
    .filter(e => e.text)
}

/**
 * Parse an unnumbered list: every line of the region between its headings is one entry, in order.
 * @returns {{n:number, to:number, text:string}[]}
 */
export const parseList = (items, { pageWidth, region = 'full', below = null, above = null }) => {
  const span = bounds(items, { pageWidth, below, above })
  if (!span) return []
  const lines = []
  for (const s of segments(items, { pageWidth, region, ...span })) {
    const line = lines.find(l => Math.abs(l.y - s.y) < LINE_TOLERANCE)
    if (line) line.text += ` ${s.text}`
    else lines.push({ y: s.y, text: s.text })
  }
  return lines.sort((a, b) => a.y - b.y).map((l, i) => ({ n: i + 1, to: i + 1, text: l.text }))
}

/**
 * Parse unnumbered paragraphs that each open with a name and a colon ("Tinker: You can …"),
 * between the headings, in order: a line that opens that way starts an entry, every other line
 * joins the entry above it in its column, and lines before any entry are dropped.
 * @returns {{n:number, to:number, text:string}[]}
 */
export const parseHeaded = (items, { pageWidth, region = 'full', below = null, above = null, entry = 'name', rich = false }) => {
  const span = bounds(items, { pageWidth, below, above })
  if (!span) return []
  const entries = []
  for (const s of segments(items, { pageWidth, region, ...span, rich }).sort(byPosition)) {
    if (BARE.test(s.text)) continue
    // A name the book sets bold is the entry's name all the same: its marks are taken off.
    const text = rich ? unbold(s.text) : s.text
    const { name } = colonParts(text, entry)
    if (name) entries.push({ x: s.x, y: s.y, parts: [text], lines: [{ y: s.y, text, size: s.size }] })
    else {
      const owner = entries.filter(e => Math.abs(e.x - s.x) <= COLUMN_GAP).at(-1)
      if (owner) {
        owner.parts.push(s.text)
        owner.lines.push({ y: s.y, text: s.text, size: s.size })
      }
    }
  }
  // Entries set in columns are read down each column in turn, left to right, not across.
  const columns = []
  for (const e of [...entries].sort((a, b) => a.x - b.x)) {
    const column = columns.find(c => Math.abs(c.x - e.x) <= COLUMN_GAP)
    if (column) column.entries.push(e)
    else columns.push({ x: e.x, entries: [e] })
  }
  const ordered = columns.flatMap(c => c.entries.sort((a, b) => a.y - b.y))
  return ordered.map((e, i) => ({ n: i + 1, to: i + 1, text: rich ? joinParagraphs(e.lines) : e.parts.reduce(joinLines, '') }))
}

/**
 * Parse one labelled paragraph: the segment that opens with `label` and every segment below it in
 * its column, down to the one that opens with `until` (or the foot of the region). The label itself
 * is dropped. Null when the label is not on the page.
 * @returns {string|null}
 */
export const parseParagraph = (items, { pageWidth, region = 'full', label, until = null }) => {
  const segs = segments(items, { pageWidth, region })
  const head = segs.find(s => opens(s, label))
  if (!head) return null
  const stop = until ? segs.find(s => s.y > head.y + LINE_TOLERANCE && sameColumn(s, head) && opens(s, until)) : null
  const lines = segs
    .filter(s => s.y >= head.y - LINE_TOLERANCE && (!stop || s.y < stop.y - LINE_TOLERANCE) && sameColumn(s, head))
    .sort(byPosition)
    .map(s => (s === head ? s.text.slice(label.length) : s.text).trim())
    .filter(Boolean)
  const text = lines.reduce(joinLines, '')
  return text || null
}

/**
 * Parse a Gift's head: above the segment that opens with `label`, the largest text in the region
 * is the Gift's name (over one line or two) and the smaller text in the label's column is its
 * introduction. Returns "NAME. Introduction", the name in capitals so the 'gift' row shape finds
 * it; null when the label is not on the page.
 * @returns {string|null}
 */
export const parseGiftHead = (items, { pageWidth, region = 'full', label }) => {
  const segs = segments(items, { pageWidth, region })
  const head = segs.find(s => opens(s, label))
  if (!head) return null
  const above = segs.filter(s => s.y < head.y - LINE_TOLERANCE && !BARE.test(s.text))
  const max = Math.max(0, ...above.map(s => s.size))
  if (!max) return null
  const isTitle = s => s.size >= max * TITLE_SIZE
  const title = above.filter(isTitle).sort(byPosition).map(s => s.text).join(' ').toUpperCase()
  const intro = above.filter(s => !isTitle(s) && sameColumn(s, head)).sort(byPosition).map(s => s.text).reduce(joinLines, '')
  return intro ? `${title}. ${intro}` : title
}

/**
 * Parse a block of text: everything in the region between the headings, in reading order, as one
 * text. Null when a heading is not on the page or the region is empty.
 * @returns {string|null}
 */
export const parseBlock = (items, { pageWidth, region = 'full', below = null, above = null }) => {
  const span = bounds(items, { pageWidth, below, above })
  if (!span) return null
  const text = segments(items, { pageWidth, region, ...span }).sort(byPosition).map(s => s.text).reduce(joinLines, '')
  return text || null
}

/**
 * A page's title: its largest text (everything set within TITLE_SIZE of the largest), in reading
 * order, as one line. Null when the region holds no text.
 * @returns {string|null}
 */
export const parseTitle = (items, { pageWidth, region = 'full' }) => {
  const segs = segments(items, { pageWidth, region }).filter(s => !BARE.test(s.text))
  const max = Math.max(0, ...segs.map(s => s.size))
  if (!max) return null
  const text = segs.filter(s => s.size >= max * TITLE_SIZE).sort(byPosition).map(s => s.text).join(' ')
  return tidy(text) || null
}

/** Text set at least this many times the body's size is a name over the text under it. */
const HEAD_SCALE = 1.5

/** The size most of the segments are set in: the body text's. */
const bodySize = segs => {
  const counts = new Map()
  for (const s of segs) {
    const k = Math.round(s.size * 2) / 2
    counts.set(k, (counts.get(k) ?? 0) + s.text.length)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
}

/** A line at most this many body sizes under an entry's last line goes on with it (text wrapped round art). */
const WRAP_PITCH = 1.4

/** Whether a line stands in a name's column: their left edges align, or their centres do (centred text). */
const inColumnOf = (s, head) => Math.abs(s.x - head.x) <= COLUMN_GAP ||
  Math.abs((s.x + s.w / 2) - (head.x + head.w / 2)) <= COLUMN_GAP

/**
 * Parse entries that each stand under a name set larger than their text ("Teapot" over a paragraph,
 * or "Teapot:" opening its first line), between the headings: a line of text belongs to the
 * nearest name above it in its column (left edges or centres aligned), so entries side by side,
 * zigzagged or centred keep their own lines. A line in no name's column goes on with the entry whose
 * last line stands one line pitch above it (WRAP_PITCH) and overlaps it across: a paragraph wrapped
 * round a picture starts its lines further in or out. A name with no text under it (a running head) is no
 * entry. Entries in reading order, top to bottom; `skip` drops the first ones and `count` keeps at
 * most that many. Each reads "Name: text", so the 'item' shape splits it.
 * @returns {{n:number, to:number, text:string}[]}
 */
export const parseTitled = (items, { pageWidth, region = 'full', below = null, above = null, skip = 0, count = Infinity }) => {
  const span = bounds(items, { pageWidth, below, above })
  if (!span) return []
  const segs = segments(items, { pageWidth, region, ...span }).filter(s => !BARE.test(s.text)).sort(byPosition)
  const body = bodySize(segs)
  if (!body) return []
  const heads = []
  for (const s of segs) {
    if (s.size < body * HEAD_SCALE) continue
    // A name over two lines: the line straight under a name, in its size and column, joins it.
    const prev = heads.at(-1)
    if (prev && !prev.lines.length && Math.abs(prev.size - s.size) < 0.5 && s.y - prev.y <= s.size * 1.4 && inColumnOf(s, prev)) {
      prev.name = `${prev.name} ${s.text}`
      prev.y = s.y
      continue
    }
    heads.push({ x: s.x, w: s.w, y: s.y, top: s.y, size: s.size, name: s.text, lines: [], last: null })
  }
  // Under the line before it, overlapping it across: the next line of the same paragraph.
  const goesOn = (s, last) => Boolean(last) && s.y - last.y > LINE_TOLERANCE && s.y - last.y <= body * WRAP_PITCH &&
    s.x < last.x + last.w && last.x < s.x + s.w
  for (const s of segs) {
    if (s.size >= body * HEAD_SCALE) continue
    const owner = heads.filter(h => h.y < s.y - LINE_TOLERANCE && inColumnOf(s, h)).sort((a, b) => b.y - a.y)[0] ??
      heads.filter(h => goesOn(s, h.last)).sort((a, b) => b.last.y - a.last.y)[0]
    if (!owner) continue
    owner.lines.push(s.text)
    owner.last = s
  }
  return heads
    .map(h => {
      // A name that opens its first line ("Teapot: Holds …") carries the start of its text.
      const cut = h.name.indexOf(':')
      const name = (cut >= 0 ? h.name.slice(0, cut) : h.name).trim()
      const text = [cut >= 0 ? h.name.slice(cut + 1).trim() : '', ...h.lines].reduce(joinLines, '')
      return { top: h.top, x: h.x, name, text }
    })
    .filter(e => e.name && e.text)
    .sort((a, b) => a.top - b.top || a.x - b.x)
    .slice(skip, skip + count)
    .map((e, i) => ({ n: i + 1, to: i + 1, text: `${e.name}: ${e.text}` }))
}

/**
 * The name a paragraph gives its subject in its first words: the words before its first "are" or
 * "is", within six, in title case, the last made singular ("Fizzy lemonades are …" -> "Fizzy
 * Lemonade"); '' when it opens otherwise.
 */
export const subjectName = text => {
  const words = String(text ?? '').trim().split(/\s+/)
  const verb = words.slice(0, 7).findIndex((w, i) => i > 0 && /^(are|is)$/i.test(w))
  if (verb < 1) return ''
  const name = titleCase(words.slice(0, verb).join(' ').replace(/[,;:]$/, ''))
  return name.replace(/ies$/, 'y').replace(/([^s])s$/, '$1')
}

/**
 * Parse unnumbered paragraphs between the headings, kept apart by the gaps between them (wider
 * than PARAGRAPH body sizes); text set larger than the body (a heading) is left out. `skip` drops
 * the first ones (an introduction) and `count` keeps at most that many. A paragraph that names its
 * subject in its first words reads "Name: paragraph" (subjectName), so the 'item' shape splits it.
 * @returns {{n:number, to:number, text:string}[]}
 */
export const parseRun = (items, { pageWidth, region = 'full', below = null, above = null, skip = 0, count = Infinity }) => {
  const span = bounds(items, { pageWidth, below, above })
  if (!span) return []
  const all = segments(items, { pageWidth, region, ...span }).filter(s => !BARE.test(s.text))
  const body = bodySize(all)
  const paragraphs = []
  let prev = null
  for (const s of all.filter(s => s.size < body * NAME_SCALE).sort(byPosition)) {
    if (!paragraphs.length || s.y - prev > body * PARAGRAPH) paragraphs.push(s.text)
    else paragraphs[paragraphs.length - 1] = joinLines(paragraphs.at(-1), s.text)
    prev = s.y
  }
  return paragraphs.slice(skip, skip + count).map((p, i) => {
    const name = subjectName(p)
    return { n: i + 1, to: i + 1, text: name ? `${name}: ${p}` : p }
  })
}

/** The kinds whose entries open with a name: "Name: text", or a short name over its text. */
const NAMED_KINDS = new Set(['colon', 'item'])

/** What keeps a spell's first line (name, range, save) apart from its text in a row. */
export const HEAD_SEPARATOR = ' — '

/** What a parser's pages are keyed by: a ref's source and PDF index, "core:16". */
export const pageKey = ref => `${ref.source}:${ref.pdfIndex}`

/**
 * The kinds that are a list of `count` entries rather than numbered rows: a 'list', the 'headed'
 * paragraphs, 'amounts', a 'headed' table whose entries open with an amount ("5sp: …"), the
 * 'titled' entries under names set large, and a 'run' of paragraphs.
 */
export const listLike = spec => ['list', 'headed', 'amounts', 'titled', 'run'].includes(spec.kind)
const PARSERS = { list: parseList, headed: parseHeaded, amounts: parseHeaded, titled: parseTitled, run: parseRun }
const parserFor = spec => PARSERS[spec.kind] ?? parseRegion

/**
 * Parse a resolved table spec (catalogue.mjs resolveSpec: `refs`, and `append` with refs) over its
 * pages, which map pageKey(ref) to { items, width }. `below` applies on the first page and `above`
 * on the last. A 'paragraphs' or 'blocks' table reads one row per ref; `append` rows are each read off their
 * own page. A ref whose source is not in `loaded` is unread, not missing: its rows are listed in
 * `unread` and expected of no one.
 * @returns {{rows: {range:[number,number], text:string}[], missing:number[], duplicates:number[], unread:number[]}}
 */
export const parseTable = (spec, pages, { loaded = null } = {}) => {
  const refs = spec.refs ?? []
  const isLoaded = ref => !loaded || loaded.has(ref.source)
  const pageOf = ref => pages[pageKey(ref)] ?? null
  const unread = []
  if (spec.kind === 'monsters') {
    // Stat blocks, read page by page in order; `count` is how many the catalogue expects.
    if (refs.length && refs.every(r => !isLoaded(r))) return { rows: [], missing: [], duplicates: [], unread: [1], title: null }
    const rows = []
    for (const ref of refs) {
      const page = pageOf(ref)
      if (!page) continue
      for (const b of monsterBlocks(page.items, { pageWidth: page.width, region: ref.region, below: ref.below, above: ref.above })) {
        const { y, ...row } = b
        rows.push({ ...row, page: ref.page ?? null })
      }
    }
    const missing = []
    for (let n = rows.length + 1; n <= (spec.count ?? 0); n++) missing.push(n)
    const titlePage = spec.titleRef ? pageOf(spec.titleRef) : null
    const title = titlePage ? parseTitle(titlePage.items, { pageWidth: titlePage.width, region: spec.titleRef.region }) : null
    return { rows, missing, duplicates: [], unread, title }
  }
  if (spec.kind === 'paragraphs' || spec.kind === 'blocks') {
    const rows = []
    const missing = []
    refs.forEach((ref, i) => {
      const n = i + 1
      if (!isLoaded(ref)) return unread.push(n)
      const page = pageOf(ref)
      // A ref may name its own headings or label, for blocks that each stand under their own.
      const read = spec.kind === 'blocks'
        ? p => parseBlock(p.items, { pageWidth: p.width, region: ref.region, below: ref.below ?? spec.below, above: ref.above ?? spec.above })
        : p => parseParagraph(p.items, { pageWidth: p.width, region: ref.region, label: ref.label ?? spec.label, until: ref.until ?? spec.until })
      const text = page ? read(page) : null
      if (text) rows.push({ range: [n, n], text: tidy(text) })
      else missing.push(n)
    })
    return { rows, missing, duplicates: [], unread }
  }
  const first = spec.first ?? 1
  const last = listLike(spec) ? (spec.count ?? 0) : (spec.last ?? 100)
  // A table whose every page is in a book not read is unread as a whole.
  if (refs.length && refs.every(r => !isLoaded(r))) {
    for (let n = first; n <= last; n++) unread.push(n)
    return { rows: [], missing: [], duplicates: [], unread }
  }
  const all = []
  refs.forEach((ref, i) => {
    const page = pageOf(ref)
    if (!page) return
    all.push(...parserFor(spec)(page.items, {
      pageWidth: page.width,
      region: ref.region,
      below: i === 0 ? spec.below : null,
      above: i === refs.length - 1 ? spec.above : null,
      first,
      last,
      wraps: spec.wraps,
      entry: spec.kind === 'amounts' ? 'amount' : spec.entry,
      named: NAMED_KINDS.has(spec.kind),
      columns: spec.columns,
      nested: spec.nested,
      fence: spec.fence,
      skip: spec.skip,
      count: spec.count,
      headSeparator: spec.kind === 'spell' ? HEAD_SEPARATOR : null,
      rich: Boolean(spec.rich)
    }))
  })
  if (listLike(spec)) {
    const rows = all.map((e, i) => ({ range: [i + 1, i + 1], text: tidy(e.text) }))
    const missing = []
    for (let n = rows.length + 1; n <= last; n++) missing.push(n)
    return { rows, missing, duplicates: [], unread }
  }
  const byN = new Map()
  const duplicates = []
  const put = e => {
    if (byN.has(e.n)) duplicates.push(e.n)
    else byN.set(e.n, e)
  }
  for (const e of all) put(e)
  for (const a of spec.append ?? []) {
    if (!isLoaded(a.ref)) {
      unread.push(a.n)
      continue
    }
    const page = pageOf(a.ref)
    const text = page ? parseGiftHead(page.items, { pageWidth: page.width, region: a.ref.region, label: a.label }) : null
    if (text) put({ n: a.n, to: a.n, text })
  }
  const rows = [...byN.values()].sort((a, b) => a.n - b.n).map(e => ({ range: [e.n, e.to], text: tidy(e.text) }))
  const missing = []
  for (let n = first; n <= last; n++) {
    // A number the book's own table skips (`gaps`) is not missing: no row is invented for it.
    if (unread.includes(n) || spec.gaps?.includes(n)) continue
    if (!rows.some(r => n >= r.range[0] && n <= r.range[1])) missing.push(n)
  }
  return { rows, missing, duplicates, unread }
}

/** Typographic clean-up: spaces, and the PDF's ligature forms. */
const tidy = text => text
  .replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl')
  .replace(/\s+([,.;:)])/g, '$1')
  .replace(/\s+/g, ' ')
  .trim()

const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')

/**
 * Marked text as paragraphs of runs: [[{ text, bold }]]. A BOLD mark with no partner is plain text.
 * @param {string} marked
 */
export const markedBlocks = marked => String(marked ?? '').split(/\s+\/\/\s+/).map(part => {
  const runs = []
  const pieces = part.trim().split(BOLD)
  // An odd count of pieces is balanced marks: every second piece is bold.
  const balanced = pieces.length % 2 === 1
  if (!balanced) return part.trim() ? [{ text: part.trim(), bold: false }] : []
  pieces.forEach((text, i) => { if (text) runs.push({ text, bold: i % 2 === 1 }) })
  return runs
}).filter(runs => runs.length)

/** Marked text as the HTML a table's row stores: a <p> for each paragraph, <strong> for each bold run. */
export const markedToHtml = marked => markedBlocks(marked)
  .map(runs => `<p>${runs.map(r => (r.bold ? `<strong>${escapeHtml(r.text)}</strong>` : escapeHtml(r.text))).join('')}</p>`)
  .join('')

/** Marked text without its marks: a paragraph's start reads as a space. */
export const unmarked = marked => markedBlocks(marked).map(runs => runs.map(r => r.text).join('')).join(' ').replace(/\s+/g, ' ').trim()

/** The key of a table's name: lower case, accents dropped, runs of anything else one "-". */
export const keyOf = name => String(name ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')

/* -------------------------------------------- */
/*  Row shapes                                   */
/* -------------------------------------------- */

const GLUE = new Set(['and', 'a', 'an', 'of', 'the', 'or'])
/** Small words a paragraph's name may hold inside it ("Song of the Sea", "Light in the Dark"). */
const NAME_GLUE = new Set([...GLUE, '&', 'is', 'in', 'on', 'to', 'for', 'with', 'at', 'by', 'from', 'up'])
const CAPS_WORD = /^[A-Z][A-Z'’-]*[,.]?$/
const SLOTS = /^\(\d\)$/
/** "Name: text", the name at most this many words. */
const NAME_WORDS = 6
const COLON_ENTRY = /^([^:]{1,60}):\s+(\S.*)$/

/** "A TAILOR" -> "A Tailor"; "(2)" and "&" stay; glue words stay lower unless first. */
export const titleCase = s => s.split(/\s+/).map((w, i) => {
  if (SLOTS.test(w) || w === '&') return w
  const lower = w.toLowerCase()
  if (GLUE.has(lower) && i > 0) return lower
  return lower[0].toUpperCase() + lower.slice(1)
}).join(' ')

/** "X or Y": the two choices a row offers; a row without "or" is one choice. */
export const choices = text => text.split(/\s+or\s+/i).map(s => s.trim()).filter(Boolean)

/**
 * The name a gift paragraph sets in capitals ("… a WILD HEART. Because …" -> "Wild Heart"): the first
 * run of two or more capitalised words, else the first capitalised word, else null.
 */
export const giftName = text => {
  const m = text.match(/\b([A-Z]{2,}(?:\s+[A-Z]{2,})+)\b/) ?? text.match(/\b([A-Z]{2,})\b/)
  return m ? titleCase(m[1]) : null
}

/**
 * A row that opens with a name in capitals, then its description: "A TAILOR Thimble hat" ->
 * { name: "A Tailor", rest: "Thimble hat" }. "(2)", "&" and glue words may sit inside the name
 * ("HELM (1) and a CLOAK (1)"), but the name never ends on a glue word.
 */
export const namedParts = text => {
  const words = text.split(/\s+/)
  let end = 0
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (CAPS_WORD.test(w) || SLOTS.test(w) || w === '&') end = i + 1
    else if (!GLUE.has(w.toLowerCase())) break
  }
  if (!end) return { name: '', rest: text }
  return { name: titleCase(words.slice(0, end).join(' ').replace(/[,.]$/, '')), rest: words.slice(end).join(' ') }
}

/** Whether a run of words reads as a paragraph's name: short, each word capitalised or a small word. */
const isEntryName = name => {
  const words = name.trim().split(/\s+/).filter(Boolean)
  // A thing's slots may follow its name: "Kettle (1)".
  if (words.length > 1 && SLOTS.test(words.at(-1))) words.pop()
  if (!words.length || words.length > NAME_WORDS || !/^[A-Z]/.test(words[0])) return false
  return words.every((w, i) => /^[A-Z]/.test(w) || (i > 0 && NAME_GLUE.has(w.toLowerCase())))
}

/**
 * A paragraph that opens with its name and a colon: "Tinker: You can mend …" ->
 * { name: "Tinker", rest: "You can mend …" }. A line whose text before the first colon does not
 * read as a name is no entry: { name: "", rest: text }.
 */
/** An amount as an entry's name: a number and a short unit, with a few words after ("5sp", "100sp or more"). */
const AMOUNT_NAME = /^\d+\s*[a-z]{1,4}(?:\s+[a-z]+){0,3}$/i

/**
 * The name before the first ": " and the rest, or no name when the text does not open with one.
 * `entry` is 'name' (a short capitalised name) or 'amount' (a number with its unit).
 */
export const colonParts = (text, entry = 'name') => {
  const m = String(text ?? '').match(COLON_ENTRY)
  const ok = m && (entry === 'amount' ? AMOUNT_NAME.test(m[1].trim()) : isEntryName(m[1]))
  if (!ok) return { name: '', rest: String(text ?? '') }
  return { name: m[1].trim(), rest: m[2].trim() }
}

/** Whether an entry's first line opens with its name: "Name: text", or a short name on its own. */
const opensWithName = text => Boolean(colonParts(text).name) || isEntryName(text)

/**
 * A weapon row: "Ladle (1) d4 damage. Hot soup …" ->
 * { name: "Ladle", slots: 1, damage: "d4", description: "Hot soup …" }; null when the row
 * has no "dN damage".
 */
export const weaponParts = text => {
  const m = text.match(/^(.+?)\s*(?:\((\d)\))?\s+d(\d+)\s+damage\.?\s*(.*)$/s)
  if (!m) return null
  return { name: m[1].trim(), slots: m[2] ? Number(m[2]) : null, damage: `d${m[3]}`, description: m[4].trim() }
}

/** A Gift Die count in brackets: "(3 GD)", "(d12 damage, 3 GD)". */
const GD_COUNT = /(\d+)\s*GD\b/i

/**
 * A magic thing's row: "Name (1): (2 GD) text" or "Name: text" ->
 * { name: "Name", slots: 1, gd: 2, die: null, text: "text" }; the slots, Gift Dice and die null when
 * not given. Brackets right after the colon are read when every one of them is slots (a lone
 * number), a Gift Dice count, or a damage die with or without a Gift Dice count after a comma, a
 * colon after them dropped; otherwise the text keeps them all.
 */
export const itemParts = text => {
  const { name, rest } = colonParts(text)
  if (!name) return null
  const slot = name.match(/\s*\((\d)\)$/)
  const parts = { name: slot ? name.slice(0, slot.index).trim() : name, slots: slot ? Number(slot[1]) : null, gd: null, die: null, text: rest }
  const found = { slots: parts.slots, gd: null, die: null }
  let body = rest
  let read = false
  for (let lead = body.match(/^\(([^)]*)\)\s*:?\s*/); lead; lead = body.match(/^\(([^)]*)\)\s*:?\s*/)) {
    const inner = lead[1].trim()
    const gd = inner.match(GD_COUNT)
    const die = inner.match(/^(\d*d\d+)\s+damage\b/i)
    if (/^\d$/.test(inner) && found.slots === null) found.slots = Number(inner)
    else if (die) {
      found.die = die[1].toLowerCase().replace(/^1d/, 'd')
      if (gd) found.gd = Number(gd[1])
    } else if (gd && inner === gd[0].trim()) found.gd = Number(gd[1])
    else return parts
    body = body.slice(lead[0].length)
    read = true
  }
  return read ? { ...parts, ...found, text: body.trim() } : parts
}

/**
 * An enchanted weapon's row: "LADLE OF DOOM (2) : (d12 damage, 3 GD) text" ->
 * { name: "Ladle of Doom", slots: 2, die: "d12", gd: 3, text: "text" }; null without a damage die.
 */
export const magicWeaponParts = text => {
  const m = String(text ?? '').match(/^(.+?)\s*(?:\((\d)\))?\s*:\s*\(\s*(\d*d\d+)\s+damage\s*(?:,\s*([^)]*))?\)\s*(.*)$/is)
  if (!m) return null
  const gd = (m[4] ?? '').match(GD_COUNT)
  return { name: titleCase(m[1].trim()), slots: m[2] ? Number(m[2]) : null, die: m[3].toLowerCase().replace(/^1d/, 'd'), gd: gd ? Number(gd[1]) : null, text: m[5].trim() }
}

/**
 * A spell's row: its first line, then HEAD_SEPARATOR, then its text:
 * "Soup Storm Range: Nearby, Save: WITS — A cloud of soup …" ->
 * { name: "Soup Storm", range: "Nearby", save: "WITS", text: "A cloud of soup …" }; null when the
 * row has no "Range:". A row typed without the separator reads its range as the first word.
 */
export const spellParts = text => {
  const t = String(text ?? '')
  const cut = t.indexOf(HEAD_SEPARATOR.trim())
  const head = cut >= 0 ? t.slice(0, cut).trim() : t
  const body = cut >= 0 ? t.slice(cut + 1).trim() : ''
  const m = head.match(/^(.+?)\s+Range\s*:\s*(.+?)(?:\s*,\s*Save\s*:\s*([A-Za-z]+))?\s*$/)
  if (cut >= 0 && m) return { name: m[1].trim(), range: m[2].trim(), save: m[3] ? m[3].toUpperCase() : null, text: body }
  const loose = t.match(/^(.+?)\s+Range\s*:\s*(\S+)(?:\s*,\s*Save\s*:\s*([A-Za-z]+))?\s*(.*)$/)
  if (!loose) return null
  return { name: loose[1].trim(), range: loose[2].replace(/,$/, ''), save: loose[3] ? loose[3].toUpperCase() : null, text: loose[4].trim() }
}

/**
 * Shape a parsed row for its table's kind, into what the roll table stores: a short `name` (what a
 * roll shows) and, for the kinds that carry more, the full text as `description`.
 *   gift            the name set in capitals; the paragraph
 *   named           the name in capitals; what follows it
 *   colon, headed   the name before the colon; what follows it
 *   amounts         the amount before the colon ("5sp"); what follows it
 *   weapon          the weapon's name; the whole row, so its slots and damage stay readable
 *   item, titled, run  the thing's name without its slots; the whole row (slots, Gift Dice, text)
 *   magic-weapon    the weapon's name; the whole row
 *   spell           the spell's name; the whole row (range, save, text)
 *   else            the text as the name, no description
 */
export const shapeRow = (kind, row) => {
  const base = { range: row.range }
  if (kind === 'gift') {
    const name = giftName(row.text)
    return name ? { ...base, name, description: row.text } : { ...base, name: row.text, description: '' }
  }
  if (kind === 'named') {
    const { name, rest } = namedParts(row.text)
    return name ? { ...base, name, description: rest } : { ...base, name: row.text, description: '' }
  }
  if (kind === 'colon' || kind === 'headed' || kind === 'amounts') {
    const { name, rest } = colonParts(row.text, kind === 'amounts' ? 'amount' : 'name')
    return name ? { ...base, name, description: rest } : { ...base, name: row.text, description: '' }
  }
  if (kind === 'weapon') {
    const w = weaponParts(row.text)
    return w ? { ...base, name: w.name, description: row.text } : { ...base, name: row.text, description: '' }
  }
  if (kind === 'item' || kind === 'titled' || kind === 'run' || kind === 'magic-weapon' || kind === 'spell') {
    const parts = kind === 'item' || kind === 'titled' || kind === 'run' ? itemParts(row.text) : kind === 'spell' ? spellParts(row.text) : magicWeaponParts(row.text)
    return parts ? { ...base, name: parts.name, description: row.text } : { ...base, name: row.text, description: '' }
  }
  return { ...base, name: row.text, description: '' }
}

/* -------------------------------------------- */
/*  The review's text form                       */
/* -------------------------------------------- */

/** Rows as the review shows them: one per line, "N text" or "N-M text". */
export const rowsToText = rows => rows
  .map(r => (r.range[0] === r.range[1] ? `${r.range[0]} ${r.text}` : `${r.range[0]}-${r.range[1]} ${r.text}`))
  .join('\n')

/**
 * Rows back from the review's text: a line's number or range ("7", "7.", "3-5:", "3–5"), then its
 * text; a line without a number follows the line before.
 * @returns {{range:[number,number], text:string}[]}
 */
export const parseRows = raw => {
  const rows = []
  let next = 1
  for (const line of String(raw ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
    const m = line.match(/^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?(?:[.:)]|\s)\s*(.+)$/)
    let range
    let text
    if (m) {
      const a = Number(m[1])
      const b = m[2] ? Number(m[2]) : a
      range = [Math.min(a, b), Math.max(a, b)]
      text = m[3].trim()
    } else {
      range = [next, next]
      text = line
    }
    next = range[1] + 1
    rows.push({ range, text })
  }
  return rows
}

/* -------------------------------------------- */
/*  Stat blocks                                  */
/* -------------------------------------------- */

/** A stat line: "HP 3 SAVE 7 Armor 1", with or without colons and commas. */
const STAT_LINE = /^HP:?\s*(\d{1,3})\s*,?\s*SAVE:?\s*(\d{1,2})\s*,?\s*Armor:?\s*(\d{1,2})\b\s*(.*)$/i
/** An attack line holds a die or a flat amount in brackets: "Spout (d4)", "Kick (1)". */
const ATTACK_MARK = /\(\s*(?:\d*d\d+|\d+)\b/i
/** A name sits at most this far above its stat line, and is set at least this much larger. */
const NAME_REACH = 30
const NAME_SCALE = 1.08
/** The attack line follows its stat line within this; a block's text ends at a gap wider than this. */
const NEXT_LINE = 15
const BLOCK_GAP = 40
/** A gap wider than this many body sizes between two lines starts a new paragraph. */
const PARAGRAPH = 1.8
/** How much two segments must overlap, as a share of the narrower, to stand in one column. */
const OVERLAP = 0.3

const span = s => [s.x, s.x + s.w]
const overlapShare = ([a0, a1], [b0, b1]) => {
  const inter = Math.min(a1, b1) - Math.max(a0, b0)
  const narrow = Math.max(1, Math.min(a1 - a0, b1 - b0))
  return inter / narrow
}

/**
 * The stat blocks on one page: under a name set larger than its text, the line "HP n SAVE n Armor
 * n", then an attack line, then a description down the block's column. A block's column is where
 * its name, stats and attack stand; a line of text belongs to the nearest block above it whose
 * column it shares, so blocks side by side, centred or full width each keep their own lines. The
 * description ends at the next block, a heading set larger than the block's name, a wide gap, or
 * the region's foot. Paragraphs are kept apart, as "\n" in `description`.
 * @returns {{name:string, hp:number, save:number, armor:number, attack:string, description:string, y:number}[]}
 */
export const monsterBlocks = (items, { pageWidth, region = 'full', below = null, above = null }) => {
  const bound = bounds(items, { pageWidth, below, above })
  if (!bound) return []
  const segs = segments(items, { pageWidth, region, ...bound }).sort(byPosition)
  const used = new Set()
  const blocks = []
  for (const stat of segs) {
    const m = stat.text.match(STAT_LINE)
    if (!m) continue
    used.add(stat)
    const body = stat.size || 9
    // The name: the nearest larger text just above, in the stat line's column, and a line above it
    // when the name wraps.
    const names = []
    let top = stat
    for (;;) {
      const reach = names.length ? top.size * 1.6 : NAME_REACH
      const cand = segs.filter(s => !used.has(s) && s.y < top.y - LINE_TOLERANCE && top.y - s.y <= reach &&
        s.size > body * NAME_SCALE && overlapShare(span(s), span(stat)) > 0).sort((a, b) => b.y - a.y)[0]
      if (!cand || (names.length && Math.abs(cand.size - names[0].size) > 0.5)) break
      names.unshift(cand)
      used.add(cand)
      top = cand
    }
    // The attack: the line under the stats when it holds a die (or opens one that does, "Lunges
    // twice:" over its attacks), and the next when it runs on.
    const attack = []
    let last = stat
    const extra = m[4].trim()
    const lineUnder = from => segs.find(s => !used.has(s) && s.y > from.y + LINE_TOLERANCE && s.y - from.y <= NEXT_LINE &&
      overlapShare(span(s), span(stat)) > 0 && Math.abs(s.size - body) < 0.6)
    for (;;) {
      const next = lineUnder(last)
      if (!next) break
      const sofar = attack.map(a => a.text).join(' ')
      const runsOn = attack.length && (/\b(and|or|with)$|[,(:]$/i.test(sofar) || (sofar.split('(').length > sofar.split(')').length))
      const opener = !attack.length && /:$/.test(next.text) && ATTACK_MARK.test(lineUnder(next)?.text ?? '')
      if (attack.length ? !runsOn : !(ATTACK_MARK.test(next.text) || opener)) break
      attack.push(next)
      used.add(next)
      last = next
    }
    const heads = [...names, stat, ...attack]
    blocks.push({
      name: names.map(s => s.text).join(' '),
      nameSize: names[0]?.size ?? body * 1.5,
      body,
      hp: Number(m[1]),
      save: Number(m[2]),
      armor: Number(m[3]),
      attack: [extra, ...attack.map(s => s.text)].filter(Boolean).reduce(joinLines, ''),
      top: heads[0].y,
      foot: last.y,
      x: [Math.min(...heads.map(s => s.x)), Math.max(...heads.map(s => s.x + s.w))],
      lines: []
    })
  }
  if (!blocks.length) return []
  // Every other line goes to the nearest block above it in its column.
  for (const s of segs) {
    if (used.has(s) || BARE.test(s.text)) continue
    const owner = blocks.filter(b => b.foot < s.y - LINE_TOLERANCE && overlapShare(span(s), b.x) >= OVERLAP)
      .sort((a, b) => b.top - a.top)[0]
    if (owner) owner.lines.push(s)
  }
  return blocks.map(b => {
    // A later block in the same column ends this one, as does a heading or a wide gap.
    const nextTop = Math.min(...blocks.filter(o => o !== b && o.top > b.top && overlapShare(o.x, b.x) >= OVERLAP).map(o => o.top))
    const paragraphs = []
    let prev = b.foot
    for (const s of b.lines.sort(byPosition)) {
      if (s.y >= nextTop - LINE_TOLERANCE || s.size > b.nameSize + 0.5 || s.y - prev > BLOCK_GAP) break
      if (!paragraphs.length || s.y - prev > b.body * PARAGRAPH) paragraphs.push(s.text)
      else paragraphs[paragraphs.length - 1] = joinLines(paragraphs.at(-1), s.text)
      prev = s.y
    }
    return { name: tidy(b.name), hp: b.hp, save: b.save, armor: b.armor, attack: tidy(b.attack), description: paragraphs.map(tidy).join('\n'), y: b.top }
  })
}

/**
 * The attacks an attack line names, each a name and its die (or a flat amount): "Spout (d4)",
 * "Lunges twice: Spout (d4) and Lid (d6)", "Ladle (d4, or d8 when hot)" -> [{ name, die, note }].
 * `die` is "d4" or a flat number as a string; `note` is the rest of the brackets. An attack with
 * no bracket at all gives no attacks.
 * @returns {{name:string, die:string, note:string}[]}
 */
export const attackParts = text => {
  const out = []
  const re = /([^()]*?)\(\s*(\d*d\d+|\d+)\b\s*,?\s*([^)]*)\)/gi
  for (const m of String(text ?? '').matchAll(re)) {
    // The words just before the bracket: after a colon, a joining word, or an opening count of attacks.
    const name = m[1].split(/[:;]/).at(-1).trim()
      .replace(/^(?:,|and|or|then)\s+/i, '')
      .replace(/^attacks?\s+(?:once|twice|thrice|\w+\s+times)(?:\s+or\s+\w+)?\s+/i, '')
      .trim()
    out.push({ name: name || '', die: m[2].toLowerCase().replace(/^1d/, 'd'), note: m[3].trim() })
  }
  return out
}

/** Stat blocks as the review shows them: one per line, "Name | HP | SAVE | Armor | attack | description", paragraphs split by " // ". */
export const monstersToText = rows => rows
  .map(r => [r.name, r.hp, r.save, r.armor, r.attack, String(r.description ?? '').split('\n').join(' // ')].map(v => String(v ?? '').replace(/\|/g, '/').trim()).join(' | '))
  .join('\n')

/**
 * Stat blocks back from the review's text: one per line, the fields split by "|". A number that
 * cannot be read is 0, and a line with no name is dropped.
 * @returns {{name:string, hp:number, save:number, armor:number, attack:string, description:string}[]}
 */
export const parseMonsterRows = raw => String(raw ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
  const [name = '', hp, save, armor, attack = '', ...rest] = line.split('|').map(s => s.trim())
  const num = v => {
    const n = Number.parseInt(v, 10)
    return Number.isFinite(n) && n >= 0 ? n : 0
  }
  return { name, hp: num(hp), save: num(save), armor: num(armor), attack, description: rest.join(' / ').split(/\s*\/\/\s*/).filter(Boolean).join('\n') }
}).filter(r => r.name)
