/**
 * Read roll tables out of the Game Master's own rulebook PDFs.
 *
 * Pure functions over pdf.js text content (items with a string and a position), with no Foundry
 * dependency, so the same code runs in the GM's browser (the import) and in Node for development
 * (tools/dev/catalogue-check.mjs, against local PDFs; its output is never committed). The two also
 * share how a book is opened, its pages cached and a table read (PDF_OPTIONS, pageLoader,
 * readTable), so the check tool reads the books as the import does. Nothing here holds the books'
 * text: only how their tables are laid out.
 *
 * Ported from Base Knavery's rulebook-tables.js and extended for these books: entries numbered with
 * a period ("7. Something") or as doubles ("3s–Something"), range entries ("3-5:" with the text on
 * the lines below), tables that stand side by side in parts of a page (a region as fractions of
 * the width), a heading that ends a region (`above`), unnumbered lists, labelled paragraphs,
 * paragraphs that open with a name and a colon, a Gift's name set large over its introduction,
 * and the small "(1)" slot markers the book sets a little above or below a weapon's name.
 *
 * The file began as Base Knavery's single rulebook-tables.js. Two parts of it now stand beside it,
 * pure as it is and importing nothing, so the code that needs only them does not import the parser:
 * the row shapes (row-shapes.mjs: a row's name and parts, keyOf) and the marks a `rich` table's
 * text carries (marks.mjs: BOLD, PARA and their drawing).
 *
 * A table is a numbered list in a region of one or more pages. Entries may stand in several
 * sub-columns and may wrap over several lines; a line without a number joins the entry above it in
 * its sub-column. Text above the table's first entry and bare page numbers are dropped.
 */
import { BOLD, PARA } from './marks.mjs'
import { HEAD_SEPARATOR, colonParts, opensWithName, titleCase } from './row-shapes.mjs'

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
 * Text set larger than this many times the body's size is a name, not body text, and a gap wider
 * than PARAGRAPH body sizes between two lines starts a new paragraph: parseRun and monsterBlocks
 * share both.
 */
const NAME_SCALE = 1.08
const PARAGRAPH = 1.8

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

/** How long fontNames waits for one face to load before it reads as unnamed (ms). */
const FACE_WAIT = 2000

/**
 * A face's real name once pdf.js has it, or '' when it fails or takes longer than FACE_WAIT. pdf.js
 * resolves a face only after its FontFace has loaded, which can come after the page's operator list:
 * read at once, a face still loading threw, and lost its bold from one read to the next (Foundry
 * review #8). get(id, callback, errorCallback) waits for it (PDFObjects in the pdf.js build Foundry
 * serves).
 */
const faceName = (objs, id, wait) => new Promise(resolve => {
  const timer = setTimeout(() => resolve(''), wait)
  const done = name => {
    clearTimeout(timer)
    resolve(name)
  }
  try {
    objs.get(id, font => done(String(font?.name ?? '')), () => done(''))
  } catch {
    done('')
  }
})

/**
 * The real name of each face a page's text uses, by the items' `fontName`: pdf.js names a face
 * only once the page's drawing has loaded it. A face it cannot name is '' (never bold).
 * @param {object} page     a pdf.js page
 * @param {{items: object[]}} textContent
 * @param {number} [wait]   how long to wait for each face (ms)
 */
export const fontNames = async (page, textContent, wait = FACE_WAIT) => {
  const names = {}
  try {
    await page.getOperatorList()
  } catch {
    return names
  }
  const ids = [...new Set(textContent.items.map(it => it.fontName).filter(Boolean))]
  const found = await Promise.all(ids.map(id => faceName(page.commonObjs, id, wait)))
  ids.forEach((id, i) => { names[id] = found[i] })
  return names
}

/**
 * How a book is opened, by the GM's browser (reader.mjs) and the check tool alike.
 * fontExtraProperties: without it the browser's pdf.js keeps a face's real name in its worker, and
 * no run could be told bold (fontNames; docs/design.md, Bold and paragraphs in Gift text).
 */
export const PDF_OPTIONS = Object.freeze({ fontExtraProperties: true })

/**
 * A page reader over the open books, with its own cache: `load(ref, rich)` gives a ref's page as
 * the parsers take it, { items, width, rich }, or null when its book is not open or has no such
 * page. A page read for a `rich` table also has its faces named, so bold runs are known (the faces
 * load with the page's drawing, which costs time: only those pages pay it). A page read plain
 * before is read again for a rich table; a page read rich serves a plain read as it is. Build one
 * per read: the books it reads are open only for that read.
 * @param {Object<string, object>} docs  pdf.js documents, by book id
 * @returns {(ref: {source: string, pdfIndex: number}, rich?: boolean) => Promise<{items: object[], width: number, rich: boolean}|null>}
 */
export const pageLoader = docs => {
  const cache = {}
  return async (ref, rich = false) => {
    const doc = docs[ref.source]
    if (!doc || ref.pdfIndex < 1 || ref.pdfIndex > doc.numPages) return null
    const key = pageKey(ref)
    if (!cache[key] || (rich && !cache[key].rich)) {
      const p = await doc.getPage(ref.pdfIndex)
      const vp = p.getViewport({ scale: 1 })
      const content = await p.getTextContent()
      cache[key] = { items: pageItems(content, vp.height, rich ? await fontNames(p, content) : null), width: vp.width, rich }
    }
    return cache[key]
  }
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

/** Typographic clean-up: spaces, and the PDF's ligature forms. */
const tidy = text => text
  .replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl')
  .replace(/\s+([,.;:)])/g, '$1')
  .replace(/\s+/g, ' ')
  .trim()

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

/**
 * The segments of a region that lie between two headings (`below` starts it, `above` ends it), or
 * null when a named heading is not on the page. Both headings are looked for on the whole page, in
 * its plain segments, whatever the region and however the table's own lines are read: a heading is
 * the first segment that starts with it, case-insensitive (docs/design.md, The parser, and what the
 * book taught it).
 */
const between = (items, { pageWidth, region = 'full', below = null, above = null, rich = false }) => {
  const page = below || above ? segments(items, { pageWidth }) : []
  const low = below ? page.find(s => opens(s, below)) : null
  const high = above ? page.find(s => opens(s, above)) : null
  if ((below && !low) || (above && !high)) return null
  return segments(items, { pageWidth, region, belowY: low ? low.y : -Infinity, aboveY: high ? high.y : Infinity, rich })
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
  const segs = between(items, { pageWidth, region, below, above, rich })
  if (!segs) return []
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
  const segs = between(items, { pageWidth, region, below, above })
  if (!segs) return []
  const lines = []
  for (const s of segs) {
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
  const segs = between(items, { pageWidth, region, below, above, rich })
  if (!segs) return []
  const entries = []
  for (const s of segs.sort(byPosition)) {
    if (BARE.test(s.text)) continue
    // A name the book sets bold is the entry's name all the same: its marks are taken off.
    const text = rich ? unbold(s.text) : s.text
    const { name } = colonParts(text, entry)
    if (name) entries.push({ x: s.x, y: s.y, parts: [text], lines: [{ y: s.y, text, size: s.size }] })
    else {
      const owner = entries.filter(e => sameColumn(s, e)).at(-1)
      if (owner) {
        owner.parts.push(s.text)
        owner.lines.push({ y: s.y, text: s.text, size: s.size })
      }
    }
  }
  // Entries set in columns are read down each column in turn, left to right, not across.
  const columns = []
  for (const e of [...entries].sort((a, b) => a.x - b.x)) {
    const column = columns.find(c => sameColumn(e, c))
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
  const segs = between(items, { pageWidth, region, below, above })
  if (!segs) return null
  const text = segs.sort(byPosition).map(s => s.text).reduce(joinLines, '')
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
  const segs = between(items, { pageWidth, region, below, above })?.filter(s => !BARE.test(s.text)).sort(byPosition)
  if (!segs) return []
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
  const all = between(items, { pageWidth, region, below, above })?.filter(s => !BARE.test(s.text))
  if (!all) return []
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

/** What a parser's pages are keyed by: a ref's source and PDF index, "core:16". */
export const pageKey = ref => `${ref.source}:${ref.pdfIndex}`

/**
 * The kinds that are a list of `count` entries rather than numbered rows: a 'list', the 'headed'
 * paragraphs, 'amounts', a 'headed' table whose entries open with an amount ("5sp: …"), the
 * 'titled' entries under names set large, and a 'run' of paragraphs.
 */
export const listLike = spec => ['list', 'headed', 'amounts', 'titled', 'run'].includes(spec.kind)
/** The kinds that read one row per ref, each off its own page: 'paragraphs' and 'blocks'. */
export const readsPerRef = spec => spec?.kind === 'paragraphs' || spec?.kind === 'blocks'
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
  // Every number from `from` to `to`, none when `to` is lower.
  const numbers = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)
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
    const missing = numbers(rows.length + 1, spec.count ?? 0)
    const titlePage = spec.titleRef ? pageOf(spec.titleRef) : null
    const title = titlePage ? parseTitle(titlePage.items, { pageWidth: titlePage.width, region: spec.titleRef.region }) : null
    return { rows, missing, duplicates: [], unread, title }
  }
  if (readsPerRef(spec)) {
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
  if (refs.length && refs.every(r => !isLoaded(r))) return { rows: [], missing: [], duplicates: [], unread: numbers(first, last) }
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
    return { rows, missing: numbers(rows.length + 1, last), duplicates: [], unread }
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

/** The pages a resolved spec reads, in the order they are read: its refs, its appended rows' refs, then its title page. */
export const specRefs = spec => [...(spec.refs ?? []), ...(spec.append ?? []).map(a => a.ref), ...(spec.titleRef ? [spec.titleRef] : [])]

/**
 * Read one resolved table (catalogue.mjs resolveSpec) off the books: its pages (specRefs) loaded in
 * turn with `load` (a pageLoader), their faces named when the table is `rich`, then parsed.
 * `loaded` holds the ids of the books opened. The GM's browser (reader.mjs) and the check tool
 * both read a table this way, so the check tool reads the books as the import does.
 * @returns {Promise<object>} the spec with parseTable's rows, missing, duplicates and unread (and a stat block table's title)
 */
export const readTable = async (spec, load, loaded) => {
  const pages = {}
  for (const ref of specRefs(spec)) {
    const p = await load(ref, Boolean(spec.rich))
    if (p) pages[pageKey(ref)] = p
  }
  return { ...spec, ...parseTable(spec, pages, { loaded }) }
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
/** A name sits at most this far above its stat line, and is set larger than the body (NAME_SCALE). */
const NAME_REACH = 30
/** The attack line follows its stat line within this; a block's text ends at a gap wider than this. */
const NEXT_LINE = 15
const BLOCK_GAP = 40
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
  const segs = between(items, { pageWidth, region, below, above })?.sort(byPosition)
  if (!segs) return []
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
