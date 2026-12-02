/**
 * The picture a character built from a book's stat block is given: one of the game-icons.net icons in
 * art/game-icons/ (CC BY 3.0, credited in its CREDITS.md), matched by plain words. Each icon in
 * icons.json lists the words for what it shows; the words of the character's name are tried from the
 * last (the noun of "Teapot Golem" is its last word), then the words of its description in order,
 * and anything unmatched gets the fallback. Pure, so it is tested without Foundry.
 */

/** A word's plain form: lower case, letters only, a plural "s" dropped ("Hounds" -> "hound"). */
const plainWord = w => {
  const s = String(w ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '')
  return s.length > 3 && s.endsWith('s') && !s.endsWith('ss') ? s.slice(0, -1) : s
}
const wordsOf = text => String(text ?? '').split(/[^\p{L}'’-]+/u).flatMap(w => w.split(/['’-]/)).map(plainWord).filter(Boolean)

/** Every icon's words in their plain form, by word: the first icon listing a word owns it. */
const indexOf = icons => {
  const byWord = new Map()
  for (const icon of icons?.icons ?? []) {
    for (const w of icon.words ?? []) {
      const p = plainWord(w)
      if (p && !byWord.has(p)) byWord.set(p, icon.file)
    }
  }
  return byWord
}

/**
 * The icon file for a character: by its name's words from the last, then its description's words.
 * @param {{name:string, description?:string}} character
 * @param {{fallback:string, icons:{file:string, words:string[]}[]}} icons  art/game-icons/icons.json
 * @returns {string}  a file name in art/game-icons/
 */
export const iconFor = ({ name, description = '' }, icons) => {
  const byWord = indexOf(icons)
  for (const w of wordsOf(name).reverse()) if (byWord.has(w)) return byWord.get(w)
  for (const w of wordsOf(description)) if (byWord.has(w)) return byWord.get(w)
  return icons?.fallback ?? ''
}
