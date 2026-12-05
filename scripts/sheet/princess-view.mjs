/**
 * The rules of the Princess sheet's context that need no Foundry (princess-sheet.mjs), pure, so they
 * are tested in Node: each row's extra die, the Gift select, her Gift's title and talents line (the
 * print page's too, print.mjs), and the Purse's encumbrance note. The sheet passes in what is
 * Foundry's: the GM's Gifts rows, the language's words and formats, and core's HTML escaping.
 */
import { extraFromGift, hasExtra } from '../system-fields.mjs'

/**
 * The extra die of each row (docs/design.md, The extra die): hers by her Gift (locked), by Robes &
 * Hats while she wears no armor (locked: `system`, the prepared data, CharacterData), or by a grant
 * (the toggle on the box). `source` is her stored data. Not drawn until granted: a "+" after the row
 * grants it (`give`). The Heart Dice's extra is her Gift's alone.
 */
export const extraRows = (source, system) => Object.fromEntries(['heart', 'gift'].map(row => [row, {
  has: hasExtra(system, row),
  fromGift: extraFromGift(source, row),
  fromItem: row === 'gift' && !extraFromGift(source, row) && !source.extraDice?.gift && Boolean(system.extraDice?.fromItem),
  give: row === 'gift' && !hasExtra(system, row)
}]))

/**
 * The Gift select: no Gift (`noneLabel`) first, then the GM's Gifts table rows (`rows`, gift-view.mjs
 * giftRows) that match a system key, under the GM's names, plus the stored key (`current`) by itself
 * when it is not among them (the table not built, or named otherwise).
 */
export const giftSelect = (rows, current, noneLabel) => {
  const options = rows.filter(r => r.key).map(r => ({ value: r.key, label: r.name }))
  if (current && !options.some(o => o.value === current)) options.push({ value: current, label: current })
  return [{ value: '', label: noneLabel }, ...options]
}

/** Her Gift's title (gift-view.mjs giftView): the GM's name for it, else its key; '' with none. */
export const giftTitle = gift => gift?.name ?? gift?.key ?? ''

/** Her Gift's talents as one line, joined by `list` (the language's list); '' when it gives none. */
export const talentsLine = (gift, list) => gift?.talents?.length ? list(gift.talents) : ''

/**
 * The Purse's encumbrance note as HTML: the language's sentence, escaped, with her RESOLVE and its
 * number set bold in it (the maintainer's ask, 2026-12-04). The sentence names the place as
 * {resolve}, so a translation keeps its own word order. `format` is the language's format and `esc`
 * core's HTML escaping: the sheet draws the note unescaped.
 */
export const loadNote = ({ limit, max }, { format, esc }) => {
  const mark = '@@pc-resolve@@'
  const resolve = `<strong>${esc(format('PUMPKINCOACH.Load.Resolve', { limit }))}</strong>`
  return esc(format('PUMPKINCOACH.Load.Note', { resolve: mark, max })).replace(mark, resolve)
}
