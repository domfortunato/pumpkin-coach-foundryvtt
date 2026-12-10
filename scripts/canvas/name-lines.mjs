/**
 * A token's name broken into lines for its nameplate (canvas/token.mjs; the maintainer's ask,
 * 2026-12-09: core filled each line as full as it could, so a Princess's realm was split and its last
 * word stood alone). Pure, no Foundry: `measure` gives a line's drawn width and `width` the widest a line
 * may be. A name that fits stays one line. One that does not is broken before the words that join a name
 * to her realm (the name form's, `realmJoiner`), so her title and name stand on top and "of" and her
 * realm below (the maintainer, 2026-12-10: "of" had ended the first line); those words are bound to the
 * word after them (bindJoiner), so they never end a line. A joiner that is no word (", ") closes the
 * first line instead. Each part that is still too wide, or a name with no realm, is broken
 * into as many lines as filling them would take, but evenly, so no last word is left alone. A word wider
 * than the width stays whole. The lines, joined by line breaks. A name already bound (the print page's)
 * is read the same, measured and returned unbound.
 */
export const nameLines = (name, measure, width, joiner = null) => {
  const text = String(name ?? '').replace(/\s+/g, ' ').trim()
  const sized = s => measure(unbound(s))
  if (!text || !(width > 0) || sized(text) <= width) return unbound(text)
  const words = leadingWords(joiner)
  if (words) {
    const bound = bindJoiner(text, joiner)
    const at = bound.indexOf(` ${words}${GLUE}`)
    const parts = at > 0 ? [bound.slice(0, at), bound.slice(at + 1)] : [bound]
    return unbound(parts.map(part => balanced(part, sized, width)).join('\n'))
  }
  const at = joiner ? text.indexOf(joiner) : -1
  const parts = at > 0 && at + joiner.length < text.length
    ? [text.slice(0, at + joiner.length).trimEnd(), text.slice(at + joiner.length).trimStart()]
    : [text]
  return unbound(parts.map(part => balanced(part, sized, width)).join('\n'))
}

/**
 * What binds a joiner's words to the word after them while a name is broken: no whitespace, so the
 * breaking never splits there and never folds it into a space. Read back as a space (unbound).
 */
const GLUE = '\u2060'

/** A joiner's words, bound to one another, when it has words and spaces round them (" of ", " de la "); else null. */
const leadingWords = joiner => {
  const j = String(joiner ?? '')
  const words = j.trim()
  return words && /\p{L}/u.test(words) && /^\s/.test(j) && /\s$/.test(j) ? words.replace(/ /g, GLUE) : null
}

/** A name with every joiner's words bound to one another and to the word after them, so they start a line and never end one. */
export const bindJoiner = (text, joiner) => {
  const words = leadingWords(joiner)
  return words ? String(text).split(` ${words.split(GLUE).join(' ')} `).join(` ${words}${GLUE}`) : String(text)
}

/**
 * Where a joiner breaks a bound name (bindJoiner), counted in its words: before a joiner's words, after
 * one that is no word (", ", " · "); 0 when it has none, or only at its start or end.
 */
export const joinerBreak = (bound, joiner) => {
  const words = leadingWords(joiner)
  const at = words ? bound.indexOf(` ${words}${GLUE}`) : (joiner ? bound.indexOf(joiner) : -1)
  const end = words ? at : at + String(joiner ?? '').length
  if (at <= 0 || end >= bound.length) return 0
  return bound.slice(0, end).trim().split(' ').length
}

/** A bound name as it is read and drawn: its bound spaces plain again. */
export const unbound = text => String(text).split(GLUE).join(' ')

/**
 * The words between a name and her realm in a name form such as "{name} of {realm}", or null; its
 * spaces read as nameLines reads a name's, any run of them one plain space (Foundry review #11: a form
 * with a non-breaking space never matched). The form is the reader's language: a name made in another,
 * whose joining words differ, finds none and is only balanced.
 */
export const realmJoiner = form => {
  const middle = String(form ?? '').split('{name}')[1]?.split('{realm}')
  const joiner = middle && middle.length > 1 ? middle[0].replace(/\s+/g, ' ') : ''
  return joiner.trim() ? joiner : null
}

/**
 * Words broken into as many lines as filling them would take, with the widest line as narrow as it can
 * be; of two breaks as narrow, the one with the longer first line.
 */
const balanced = (text, measure, width) => {
  if (measure(text) <= width) return text
  const words = text.split(' ')
  const line = (i, j) => words.slice(i, j).join(' ')
  const fits = (i, j) => j - i === 1 || measure(line(i, j)) <= width
  let count = 0
  for (let i = 0; i < words.length; count++) {
    let j = i + 1
    while (j < words.length && fits(i, j + 1)) j++
    i = j
  }
  const memo = new Map()
  const best = (i, k) => {
    if (i === words.length) return k === 0 ? { widest: 0, ends: [] } : null
    if (k === 0) return null
    const key = `${i}:${k}`
    if (memo.has(key)) return memo.get(key)
    let out = null
    for (let j = i + 1; j <= words.length && fits(i, j); j++) {
      const rest = best(j, k - 1)
      if (!rest) continue
      const widest = Math.max(measure(line(i, j)), rest.widest)
      if (!out || widest <= out.widest) out = { widest, ends: [j, ...rest.ends] }
    }
    memo.set(key, out)
    return out
  }
  const split = best(0, count)
  if (!split) return text
  let from = 0
  return split.ends.map(to => {
    const l = line(from, to)
    from = to
    return l
  }).join('\n')
}
