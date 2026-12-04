// How the sheet finds a Gift's tables and reads the Gift Dice, over invented flags and text.
import { expect, test } from 'vitest'
import { MAX_FREE_DICE, availableDice, defaultDiceCount, doubles, fillTokens, giftTablesFor, introOf, tokenSegments, textBlocks } from '../../scripts/sheet/gift-lookup.mjs'

const tables = [
  { id: 'a', family: 'Innate Abilities', gift: 2, giftKey: 'silvspoon' },
  { id: 'b', family: 'Mishaps', gift: 2, giftKey: 'silvspoon' },
  { id: 'c', family: 'Mishaps', gift: 3, giftKey: null },
  { id: 'd', family: 'Special Abilities', gift: 3, giftKey: 'goldcup' },
  { id: 'e', family: null, gift: null, giftKey: null, key: 'gifts' }
]

test('a Gift finds its tables by key first, then by number, one per family', () => {
  const byKey = giftTablesFor(tables, { key: 'silvspoon', n: 3 })
  expect(byKey['Innate Abilities'].id).toBe('a')
  expect(byKey.Mishaps.id).toBe('b')
  // A family the key does not cover falls back to the number
  expect(byKey['Special Abilities'].id).toBe('d')
  const byNumber = giftTablesFor(tables, { key: 'copotlid', n: 3 })
  expect(byNumber.Mishaps.id).toBe('c')
  expect(byNumber['Innate Abilities']).toBeUndefined()
  expect(giftTablesFor(tables, {})).toEqual({})
  expect(giftTablesFor(null, { key: 'silvspoon' })).toEqual({})
})

test('doubles are the faces that come up twice or more', () => {
  expect(doubles([3, 5])).toEqual([])
  expect(doubles([4, 4])).toEqual([4])
  expect(doubles([6, 2, 6, 2, 1])).toEqual([2, 6])
  expect(doubles([1, 1, 1])).toEqual([1])
  expect(doubles([])).toEqual([])
  expect(doubles(null)).toEqual([])
})

test('the book\'s placeholders are filled from the roll', () => {
  expect(fillTokens('Mend [SUM] cups for [DICE] rounds.', { sum: 9, dice: 2 })).toBe('Mend 9 cups for 2 rounds.')
  expect(fillTokens('[sum] and [ DICE ]', { sum: 3, dice: 1 })).toBe('3 and 1')
  expect(fillTokens(null, { sum: 1, dice: 1 })).toBe('')
})

test('the placeholders as segments: the words as stored, each token its value', () => {
  expect(tokenSegments('Whisk [SUM] eggs for [DICE] minutes.', { sum: 7, dice: 2 })).toEqual([
    { text: 'Whisk ' }, { token: true, value: '7' }, { text: ' eggs for ' }, { token: true, value: '2' }, { text: ' minutes.' }
  ])
  // Side by side, at the ends, any case and spacing: no empty words between them.
  expect(tokenSegments('[sum][ Dice ]x5', { sum: 4, dice: 1 })).toEqual([{ token: true, value: '4' }, { token: true, value: '1' }, { text: 'x5' }])
  expect(tokenSegments('Stir the porridge', { sum: 4, dice: 1 })).toEqual([{ text: 'Stir the porridge' }])
  expect(tokenSegments('', { sum: 4, dice: 1 })).toEqual([])
  expect(tokenSegments(null, { sum: 4, dice: 1 })).toEqual([])
})

test('the default count is the level\'s dice less the spent ones, at least one', () => {
  const keys = ['gift1', 'gift2', 'gift3', 'gift4', 'extraGift']
  expect(defaultDiceCount({}, 1, keys)).toBe(1)
  expect(defaultDiceCount({}, 3, keys)).toBe(3)
  expect(defaultDiceCount({ gift1: true }, 3, keys)).toBe(2)
  expect(defaultDiceCount({ gift1: true, gift2: true, gift3: true }, 3, keys)).toBe(1)
  expect(defaultDiceCount({ extraGift: false }, 9, keys)).toBe(4)
  expect(defaultDiceCount(null, 0, keys)).toBe(1)
})

test('an introduction loses the name it opens with', () => {
  expect(introOf('SILVER SPOON. It stirs the pot of fate.', 'Silver Spoon')).toBe('It stirs the pot of fate.')
  expect(introOf('Silver Spoon: shiny.', 'Silver Spoon')).toBe('shiny.')
  expect(introOf('It stirs the pot.', 'Silver Spoon')).toBe('It stirs the pot.')
  expect(introOf('', 'Silver Spoon')).toBe('')
  expect(introOf('Anything', '')).toBe('Anything')
})

test('the default dice count follows the count a player set, the extra die included', () => {
  const keys = ['heart1', 'heart2', 'heart3', 'heart4', 'extraHeart']
  expect(defaultDiceCount({}, 1, keys, 5)).toBe(5)
  expect(defaultDiceCount({ heart1: true }, 4, keys, 2)).toBe(1)
  expect(defaultDiceCount({ heart1: true, heart2: true }, 4, keys, 2)).toBe(1)
  expect(defaultDiceCount({ heart3: true }, 1, keys, 5)).toBe(4)
  expect(defaultDiceCount({}, 3, keys, undefined)).toBe(3)
  // The extra die counts when she has it.
  expect(defaultDiceCount({}, 3, keys, undefined, true)).toBe(4)
})

test('the free Heart Dice count is held to 1 to 5, and is her level while unset', () => {
  expect(MAX_FREE_DICE).toBe(5)
  expect(availableDice(undefined, 3)).toBe(3)
  expect(availableDice(null, 2)).toBe(2)
  expect(availableDice('', 4)).toBe(4)
  expect(availableDice(undefined, 9)).toBe(5)
  expect(availableDice(undefined, 0)).toBe(1)
  expect(availableDice(5, 1)).toBe(5)
  expect(availableDice('2', 4)).toBe(2)
  expect(availableDice(0, 4)).toBe(1)
  expect(availableDice(12, 1)).toBe(5)
  expect(availableDice(2.6, 1)).toBe(3)
  expect(availableDice('lots', 2)).toBe(2)
})

test('marked words as paragraphs of runs, with and without the tokens filled', () => {
  expect(textBlocks('Whisk eggs. // **Fold:** in [SUM] spoons.')).toEqual([[{ text: 'Whisk eggs.', bold: false }], [{ text: 'Fold:', bold: true }, { text: ' in ', bold: false }, { text: '[SUM]', bold: true }, { text: ' spoons.', bold: false }]])
  expect(textBlocks('**Fold:** in [SUM] spoons.', { sum: 6, dice: 2 })).toEqual([[{ text: 'Fold:', bold: true }, { text: ' in ', bold: false }, { token: true, value: '6' }, { text: ' spoons.', bold: false }]])
  expect(textBlocks('Stir the porridge')).toEqual([[{ text: 'Stir the porridge', bold: false }]])
  expect(textBlocks('')).toEqual([])
})

test('the rules terms in plain words are bold runs; a bold run and a filled token are left whole', () => {
  const bold = text => textBlocks(text).flat().filter(r => r.bold).map(r => r.text)
  expect(bold('Cooks Nearby must SAVE or drop [DICE] ladles.')).toEqual(['Nearby', 'SAVE', '[DICE]'])
  expect(bold("Add 2 to the cook's SAVEs and Armor; it ends a Curse or breaks the curse.")).toEqual(['SAVEs', 'Armor', 'Curse', 'curse'])
  expect(bold('Test WITS, GRACE or RESOLVE or be Weary, Woozy or Befuddled; it ends an Ailment or Trauma. The cook is Wounded, then Sapped.')).toEqual(['WITS', 'GRACE', 'RESOLVE', 'Weary', 'Woozy', 'Befuddled', 'Ailment', 'Trauma', 'Wounded', 'Sapped'])
  // Advantage only as the rule (on a roll); the worn thing, a cursed spoon and a pot nearby are plain words
  expect(bold('You have advantage on whisking and disadvantage on frying.')).toEqual(['advantage', 'disadvantage'])
  expect(bold('A big pot is an advantage. Wear no armor near the cursed spoon nearby.')).toEqual([])
  expect(textBlocks('**Fold Nearby:** then SAVE [SUM].', { sum: 5, dice: 1 })).toEqual([[{ text: 'Fold Nearby:', bold: true }, { text: ' then ', bold: false }, { text: 'SAVE', bold: true }, { text: ' ', bold: false }, { token: true, value: '5' }, { text: '.', bold: false }]])
})
