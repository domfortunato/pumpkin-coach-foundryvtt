/* global game */
/**
 * Language helpers Foundry's Localization does not give whole: a string in the language's plural
 * form, and a list of numbers joined the language's way.
 */

/**
 * The key of a plural string: `<key>.<category>` for the language's category of `n` (zero, one, two,
 * few, many, other), else `<key>.other`, which every plural string has.
 * @param {string} key
 * @param {string} category   Intl.PluralRules#select's answer
 * @param {(k: string) => boolean} has
 */
export const pluralKey = (key, category, has) => (has(`${key}.${category}`) ? `${key}.${category}` : `${key}.other`)

/** A plural string, formatted with `data` (and `n`). */
export const plural = (key, n, data = {}) => {
  const i18n = game.i18n
  return i18n.format(pluralKey(key, i18n.pluralRules.select(Number(n) || 0), k => i18n.has(k)), { n, ...data })
}

/** Numbers as a list: "1, 2, 3" in English, the language's own separators elsewhere. */
export const numberList = numbers => game.i18n.getListFormatter({ type: 'unit', style: 'short' }).format([...numbers].map(String))
