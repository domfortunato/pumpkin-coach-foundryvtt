/**
 * A token's name broken into lines for its nameplate (canvas/token.mjs; the maintainer's ask,
 * 2026-12-09: core filled each line as full as it could, so a Princess's realm was split and its last
 * word stood alone). Pure, no Foundry: `measure` gives a line's drawn width and `width` the widest a line
 * may be. A name that fits stays one line. One that does not is broken after the words that join a name
 * to her realm (the name form's, `realmJoiner`), so her title and name stand on top and her realm below;
 * each part that is still too wide, or a name with no realm, is broken into as many lines as filling
 * them would take, but evenly, so no last word is left alone. A word wider than the width stays whole.
 * The lines, joined by line breaks.
 */
export const nameLines = (name, measure, width, joiner = null) => {
  const text = String(name ?? '').replace(/\s+/g, ' ').trim()
  if (!text || !(width > 0) || measure(text) <= width) return text
  const at = joiner ? text.indexOf(joiner) : -1
  const parts = at > 0 && at + joiner.length < text.length
    ? [text.slice(0, at + joiner.length).trimEnd(), text.slice(at + joiner.length).trimStart()]
    : [text]
  return parts.map(part => balanced(part, measure, width)).join('\n')
}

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
