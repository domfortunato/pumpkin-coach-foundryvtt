/* global ResizeObserver, getComputedStyle */
/**
 * The name in the head of the sheet shrinks to fit its bar (the user's ask, 2026-12-01: a long name
 * was cut short). The bar keeps its height (the head's grid sets it); only the letters get smaller,
 * from the stylesheet's 40px down to NAME_MIN, and a name too long even then scrolls as an input does.
 */
// 15, not 18, since the heading face became Fondamento (2026-12-02), about a fifth wider than the old one.
export const NAME_MIN = 15

/**
 * The font size, in half pixels, at which text `width` wide at size `max` fits in `room`.
 * Never above `max` nor below `min`; with nothing to measure, `max`.
 */
export const fittedSize = (width, room, max, min = NAME_MIN) => {
  if (!(width > 0) || !(room > 0) || !(max > 0)) return max
  return Math.max(min, Math.min(max, Math.floor((2 * max * room) / width) / 2))
}

const canvases = new WeakMap()
const textWidth = (doc, text, font) => {
  if (!canvases.has(doc)) canvases.set(doc, doc.createElement('canvas').getContext('2d'))
  const ctx = canvases.get(doc)
  ctx.font = font
  return ctx.measureText(text).width
}

/** Size the name input's letters to its present width and text (or its placeholder, when empty). */
export const fitName = input => {
  if (!input?.isConnected) return
  input.style.fontSize = ''
  const style = getComputedStyle(input)
  const max = parseFloat(style.fontSize)
  const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const width = textWidth(input.ownerDocument, input.value || input.placeholder || '', `${style.fontWeight} ${max}px ${style.fontFamily}`)
  let size = fittedSize(width, room, max)
  if (size < max) input.style.fontSize = `${size}px`
  // The canvas can read a little narrower than the input draws (kerning, rounding, a browser's font
  // fallback): step down by half pixels while the drawn text still overflows.
  while (size > NAME_MIN && input.scrollWidth > input.clientWidth) {
    size = Math.max(NAME_MIN, size - 0.5)
    input.style.fontSize = `${size}px`
  }
}

/**
 * Keep the name fitted while the sheet is open: as she is typed, as the window is resized, and once
 * the display font has loaded. Returns the observer, for the sheet to disconnect when it renders
 * again or closes.
 */
export const watchName = input => {
  if (!input) return null
  const fit = () => fitName(input)
  input.addEventListener('input', fit)
  const observer = new ResizeObserver(fit)
  observer.observe(input)
  input.ownerDocument.fonts?.ready.then(fit)
  fit()
  return observer
}
