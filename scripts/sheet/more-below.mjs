/* global ResizeObserver, game */
/**
 * "There is more below" (the maintainer's ask, 2026-12-02, after a Gifts page cut off at the window's
 * foot): while the open page can scroll further down, its foot fades out and a round down-arrow sits
 * over it, bouncing gently; a click scrolls down most of a page. At the bottom both go. Watched on
 * every render, a page turn (core's changeTab draws nothing), a scroll, a fold opened and a resize.
 * The Princess sheet's pages are its `.pc-tab`s over its foot; the one-page sheets (an NPC's, an
 * item's, a pile's) pass their `.pc-doc` and no foot (the maintainer's ask, 2026-12-04). The dashboard's
 * Party and Tables pages scroll a box inside the page, which it names as the scroller (the user's ask,
 * 2026-12-10: the arrow when a page cannot open whole).
 */

/** How near the bottom counts as the bottom, in px. */
export const MORE_GAP = 24

/** Whether a scrolling box has more below than the gap. Pure: any { scrollHeight, clientHeight, scrollTop }. */
export const moreBelow = box => Boolean(box) && box.scrollHeight - box.clientHeight - box.scrollTop > MORE_GAP

/** How many px of a scrolling box's content its height hides, whatever its scroll. Pure: any { scrollHeight, clientHeight }. */
export const hiddenHeight = box => (box ? Math.max(0, Math.ceil(box.scrollHeight - box.clientHeight)) : 0)

/** The box that scrolls in a page: the first match of `scroller` inside it, else the page itself. */
export const scrollerOf = (page, scroller = null) => (scroller && page?.querySelector(scroller)) || page || null

/**
 * Watch the sheet's open page: `{ update, disconnect }`, or null with no content to watch. The arrow is
 * one button on the frame (the window content is not positioned, so the frame places it), kept over
 * the page, above the foot. `page` selects the pages among the window content's children, `foot` the
 * foot, or null for none, and `scroller` the box that scrolls inside a page, where it is not the page.
 */
export const watchMore = (app, { page: pageSel = ':scope > .pc-tab', foot: footSel = ':scope > .pc-foot', scroller = null } = {}) => {
  const root = app?.element
  const content = root?.querySelector(':scope > .window-content')
  if (!content) return null
  let cue = root.querySelector(':scope > .pc-more')
  if (!cue) {
    cue = root.ownerDocument.createElement('button')
    cue.type = 'button'
    cue.className = 'pc-more'
    cue.hidden = true
    const label = game.i18n.localize('PUMPKINCOACH.Sheet.MoreBelow')
    cue.setAttribute('aria-label', label)
    cue.dataset.tooltipText = label
    cue.innerHTML = '<i class="fa-solid fa-angles-down" inert></i>'
    root.append(cue)
  }
  const pages = () => [...content.querySelectorAll(pageSel)]
  // One page alone is always the open one; among several, the active one shown.
  const open = () => {
    const all = pages()
    return all.length === 1 ? all[0] : all.find(t => t.classList.contains('active') && t.offsetParent !== null) ?? null
  }
  // The fade is on what scrolls, and a box scrolling inside a page has the arrow over its own foot: on the
  // dashboard's Party page a line stands under it. Measured on screen, so undone from the window's scale.
  const update = () => {
    const page = open()
    const box = scrollerOf(page, scroller)
    const more = moreBelow(box)
    for (const t of pages()) scrollerOf(t, scroller)?.classList.toggle('pc-more-below', t === page && more)
    cue.hidden = !more
    if (!more) return
    if (box !== page) {
      const frame = root.getBoundingClientRect()
      const scale = (frame.height / root.offsetHeight) || 1
      cue.style.bottom = `${(frame.bottom - box.getBoundingClientRect().bottom) / scale + 14}px`
      return
    }
    const foot = footSel ? content.querySelector(footSel) : null
    const pad = parseFloat(root.ownerDocument.defaultView.getComputedStyle(content).paddingBottom) || 0
    cue.style.bottom = `${(foot?.offsetHeight ?? 0) + pad + 14}px`
  }
  cue.onclick = () => {
    const box = scrollerOf(open(), scroller)
    box?.scrollBy({ top: Math.round(box.clientHeight * 0.8), behavior: 'smooth' })
  }
  const onChange = () => update()
  content.addEventListener('scroll', onChange, true)
  content.addEventListener('toggle', onChange, true)
  const sizes = new ResizeObserver(onChange)
  sizes.observe(content)
  for (const page of pages()) {
    sizes.observe(page)
    for (const child of page.children) sizes.observe(child)
    const box = scrollerOf(page, scroller)
    if (box !== page) for (const child of box.children) sizes.observe(child)
  }
  update()
  return {
    update,
    disconnect: () => {
      sizes.disconnect()
      content.removeEventListener('scroll', onChange, true)
      content.removeEventListener('toggle', onChange, true)
    }
  }
}
