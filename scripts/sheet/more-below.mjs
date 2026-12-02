/* global ResizeObserver, game */
/**
 * "There is more below" (the maintainer's ask, 2026-12-02, after a Gifts page cut off at the window's
 * foot): while the open page can scroll further down, its foot fades out and a round down-arrow sits
 * over it, bouncing gently; a click scrolls down most of a page. At the bottom both go. Watched on
 * every render, a page turn (core's changeTab draws nothing), a scroll, a fold opened and a resize.
 */

/** How near the bottom counts as the bottom, in px. */
export const MORE_GAP = 24

/** Whether a scrolling box has more below than the gap. Pure: any { scrollHeight, clientHeight, scrollTop }. */
export const moreBelow = box => Boolean(box) && box.scrollHeight - box.clientHeight - box.scrollTop > MORE_GAP

/**
 * Watch the sheet's open page: `{ update, disconnect }`, or null with no content to watch. The arrow is
 * one button on the frame (the window content is not positioned, so the frame places it), kept over
 * the page, above the foot.
 */
export const watchMore = app => {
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
  const pages = () => [...content.querySelectorAll(':scope > .pc-tab')]
  const open = () => pages().find(t => t.classList.contains('active') && t.offsetParent !== null) ?? null
  const update = () => {
    const page = open()
    const more = moreBelow(page)
    for (const t of pages()) t.classList.toggle('pc-more-below', t === page && more)
    cue.hidden = !more
    if (more) {
      const foot = content.querySelector(':scope > .pc-foot')
      const pad = parseFloat(root.ownerDocument.defaultView.getComputedStyle(content).paddingBottom) || 0
      cue.style.bottom = `${(foot?.offsetHeight ?? 0) + pad + 14}px`
    }
  }
  cue.onclick = () => {
    const page = open()
    page?.scrollBy({ top: Math.round(page.clientHeight * 0.8), behavior: 'smooth' })
  }
  const onChange = () => update()
  content.addEventListener('scroll', onChange, true)
  content.addEventListener('toggle', onChange, true)
  const sizes = new ResizeObserver(onChange)
  sizes.observe(content)
  for (const page of pages()) {
    sizes.observe(page)
    for (const child of page.children) sizes.observe(child)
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
