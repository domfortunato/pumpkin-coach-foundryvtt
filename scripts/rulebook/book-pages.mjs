/**
 * The Rulebook compendium's pages (world-journal.mjs), worked out from the catalogue: for each book,
 * a page for the whole book and one per section at the first printed page any of its tables or stat
 * blocks stands on. Structure only, pure: the pages point at the GM's own PDF, never hold its text.
 *
 * A section's key is the catalogue's (`sectionOf`), with a Gift's own tables and the Gifts' shared
 * tables folded into one, `gifts`; the core book's monster pages are `monsters`; an adventure is
 * `adventure:<key>`, starting at the page its title is read from when it has one. The whole book is
 * section `book`, printed page null: it opens at the PDF's first page whatever the offset.
 */
import { ALL_SPECS, MONSTER_SPECS, refsOf, sectionOf, sectionOrder } from './catalogue.mjs'

/** The whole book's section key. */
export const WHOLE_BOOK = 'book'

/** A section's page key in the compendium: a Gift's own tables fold into the Gifts'. */
export const pageSection = section => (section === 'gift' ? 'gifts' : section)

/** The page key of a book's section: `<source>:<section>`. */
export const pageKey = (source, section) => `${source}:${pageSection(section)}`

/** A stat block spec's section: the core book's monsters, else its adventure. */
const monsterSection = spec => (spec.key === 'core-monsters' ? 'monsters' : `adventure:${spec.key}`)

/**
 * A book's pages, in page order: { key, section, page } with the whole book first.
 * @param {string} source  a book id (catalogue SOURCES)
 * @param {{specs?: object[], monsters?: object[]}} [catalogue]  the tables and stat blocks to read (the catalogue's by default)
 */
export const bookPages = (source, { specs = ALL_SPECS, monsters = MONSTER_SPECS } = {}) => {
  const first = new Map()
  const note = (section, page) => {
    const key = pageSection(section)
    if (Number.isFinite(page) && (!first.has(key) || page < first.get(key))) first.set(key, page)
  }
  for (const spec of specs) {
    for (const ref of refsOf(spec)) if (ref.source === source) note(sectionOf(spec), ref.page)
  }
  for (const spec of monsters) {
    for (const ref of [spec.titleRef, ...(spec.pages ?? [])].filter(Boolean)) {
      if ((ref.source ?? spec.source) === source) note(monsterSection(spec), ref.page)
    }
  }
  const sections = [...first].map(([section, page]) => ({ key: pageKey(source, section), section, page }))
    .sort((a, b) => a.page - b.page || sectionOrder(a.section) - sectionOrder(b.section))
  return [{ key: pageKey(source, WHOLE_BOOK), section: WHOLE_BOOK, page: null }, ...sections]
}

/**
 * Whether players see a page until the GM says otherwise (the maintainer's ruling, 2026-12-04): the
 * core book's sections, as 'OBSERVER'; its whole book and its adventure, and every page of every
 * other book, as 'NONE'. An adventure is known by its catalogue key (`adventure:<key>`), never its
 * name. A core-ownership level's name, so it stays pure.
 */
export const defaultShown = (source, section) =>
  source === 'core' && section !== WHOLE_BOOK && !String(section ?? '').startsWith('adventure:') ? 'OBSERVER' : 'NONE'

/**
 * The pages that follow a page shown or hidden: the core book's whole book follows its adventure,
 * since the whole book holds the adventure's pages (the maintainer's ruling, 2026-12-04).
 */
export const pagesTiedTo = (source, section) => (source === 'core' && String(section ?? '').startsWith('adventure:') ? [WHOLE_BOOK] : [])

/** The PDF page a printed page opens at: printed page + offset, the whole book (null) at 1. */
export const pdfPageOf = (page, offset = 0) => (Number.isFinite(page) ? Math.max(1, page + (Number(offset) || 0)) : 1)

/**
 * Which of a book's pages shows a table or a thing: the page of its section, else the last section
 * starting at or before its printed page, else the whole book; null for a book with no pages.
 * @param {{key:string, section:string, page:number|null}[]} pages  as bookPages gives them, or the built pages' flags
 * @param {{source:string, section?:string|null, page?:number|null}} at
 */
export const pageFor = (pages, { source, section = null, page = null } = {}) => {
  if (!pages?.length) return null
  if (section) {
    const own = pages.find(p => p.key === pageKey(source, section))
    if (own) return own
  }
  if (Number.isFinite(page)) {
    const before = pages.filter(p => Number.isFinite(p.page) && p.page <= page).sort((a, b) => b.page - a.page)[0]
    if (before) return before
  }
  return pages.find(p => p.section === WHOLE_BOOK) ?? pages[0]
}

/** The viewer's query with a hash after it: core writes the params into the address as text, in both its places. */
export const withHash = (params, hash) => {
  const out = new URLSearchParams(params)
  out.toString = () => `${params}#${hash}`
  return out
}
