/**
 * The goodies, as the core book has them for one Gift's first Special Ability (docs/design.md, The goodies),
 * as pure functions tested in Node: a Gift Dice roll makes a treat that holds one spell, picked by a
 * die's face from a list of six in the ability's own words, with the roll's [SUM] and [DICE] kept in
 * it; eaten, it casts that spell with no roll. No names here: the list is read from the GM's row.
 */

/** Whether a thing (a document or its data) is a goodie: it keeps the dice it was made with. */
export const isGoodie = item => (Number(item?.system?.goodie?.dice) || 0) > 0

/** What a goodie was made with: { sum, dice }, or null. */
export const goodieOf = item => (isGoodie(item) ? { sum: Number(item.system.goodie.sum) || 0, dice: Number(item.system.goodie.dice) || 0 } : null)

/**
 * The names an ability's words list by a die's face, "1–Name 2–Name …": { face: name } with all of
 * 1 to 6, or null when the words hold no such list. The tables' marks (bold, paragraph) are ignored.
 * A face's number stands alone, a dash after it and a letter after that, so a page range is no face.
 * @param {string} text
 * @returns {Record<number, string>|null}
 */
export const goodieNames = text => {
  const plain = String(text ?? '').replaceAll('**', ' ').replaceAll(' // ', '  ')
  const marks = [...plain.matchAll(/(?<![\d\p{L}])([1-6])\s*[–—-]\s*(?=\p{L})/gu)]
  const names = {}
  marks.forEach((m, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].index : plain.length
    const name = plain.slice(m.index + m[0].length, end).replace(/[\s.,;:]+$/, '').trim()
    if (name && !(m[1] in names)) names[Number(m[1])] = name
  })
  return [1, 2, 3, 4, 5, 6].every(f => names[f]) ? names : null
}

/**
 * The spell of each face: { face: spell } with all of 1 to 6, each a spell of `spells` named as the
 * list names it (case and spacing apart), or null when the list or any of its spells is missing.
 * @param {string} text  the ability's words
 * @param {Array<{name: string}>} spells  the world's spells
 */
export const goodieFaces = (text, spells) => {
  const names = goodieNames(text)
  if (!names) return null
  const key = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const byName = new Map((spells ?? []).map(s => [key(s.name), s]))
  const faces = {}
  for (const [face, name] of Object.entries(names)) {
    const spell = byName.get(key(name))
    if (!spell) return null
    faces[face] = spell
  }
  return faces
}

/** The spells a roll offers: one for each face rolled, each spell once, in the dice's order. */
export const goodieChoices = (faces, dice) => {
  const seen = new Set()
  const out = []
  for (const d of dice ?? []) {
    const spell = faces?.[d]
    if (!spell || seen.has(spell.name)) continue
    seen.add(spell.name)
    out.push({ face: Number(d), spell })
  }
  return out
}
