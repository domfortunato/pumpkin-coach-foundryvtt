/* global game */
/**
 * Language helpers Foundry's Localization does not give whole: a string in the language's plural
 * form, and a list of numbers or names joined the language's way.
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
  // A translated string picks among the translation's own forms: English's `one` must not win over
  // a translation that gives only `other`. An untranslated one falls back to English's forms.
  const own = k => i18n.has(k, false)
  const has = own(`${key}.other`) ? own : k => i18n.has(k)
  return i18n.format(pluralKey(key, i18n.pluralRules.select(Number(n) || 0), has), { n, ...data })
}

/** Numbers as a list: "1, 2, 3" in English, the language's own separators elsewhere. */
export const numberList = numbers => game.i18n.getListFormatter({ type: 'unit', style: 'short' }).format([...numbers].map(String))

/** Names as a list: "a, b, and c" in English, the language's own words elsewhere. */
export const listOf = items => game.i18n.getListFormatter({ type: 'conjunction' }).format([...items].map(String))
