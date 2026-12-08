// How the sheet finds a Gift's tables and reads the Gift Dice, over invented flags and text.
import { expect, test } from 'vitest'
import { abilityToShare, doubles, fillTokens, giftTablesFor, introOf, tokenSegments, textBlocks } from '../../scripts/sheet/gift-lookup.mjs'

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
  expect(fillTokens('Mend [SUM] cups for [DICE] rounds.', { sum: 9, dice: 2 })).toBe('Mend [SUM:\u00a09] cups for [DICE:\u00a02] rounds.')
  expect(fillTokens('[sum] and [ DICE ]', { sum: 3, dice: 1 })).toBe('[SUM:\u00a03] and [DICE:\u00a01]')
  // A value is written as it is, never read as a replacement pattern.
  expect(fillTokens('Pay [SUM].', { sum: '$&', dice: 1 })).toBe('Pay [SUM:\u00a0$&].')
  expect(fillTokens(null, { sum: 1, dice: 1 })).toBe('')
})

test('the placeholders as segments: the words as stored, each token its name and value', () => {
  expect(tokenSegments('Whisk [SUM] eggs for [DICE] minutes.', { sum: 7, dice: 2 })).toEqual([
    { text: 'Whisk ' }, { token: true, value: '[SUM:\u00a07]' }, { text: ' eggs for ' }, { token: true, value: '[DICE:\u00a02]' }, { text: ' minutes.' }
  ])
  // Side by side, at the ends, any case and spacing: no empty words between them.
  expect(tokenSegments('[sum][ Dice ]x5', { sum: 4, dice: 1 })).toEqual([{ token: true, value: '[SUM:\u00a04]' }, { token: true, value: '[DICE:\u00a01]' }, { text: 'x5' }])
  expect(tokenSegments('Stir the porridge', { sum: 4, dice: 1 })).toEqual([{ text: 'Stir the porridge' }])
  expect(tokenSegments('', { sum: 4, dice: 1 })).toEqual([])
  expect(tokenSegments(null, { sum: 4, dice: 1 })).toEqual([])
})

test('an introduction loses the name it opens with', () => {
  expect(introOf('SILVER SPOON. It stirs the pot of fate.', 'Silver Spoon')).toBe('It stirs the pot of fate.')
  expect(introOf('Silver Spoon: shiny.', 'Silver Spoon')).toBe('shiny.')
  expect(introOf('It stirs the pot.', 'Silver Spoon')).toBe('It stirs the pot.')
  expect(introOf('', 'Silver Spoon')).toBe('')
  expect(introOf('Anything', '')).toBe('Anything')
})

test('marked words as paragraphs of runs, with and without the tokens filled', () => {
  expect(textBlocks('Whisk eggs. // **Fold:** in [SUM] spoons.')).toEqual([[{ text: 'Whisk eggs.', bold: false }], [{ text: 'Fold:', bold: true }, { text: ' in ', bold: false }, { text: '[SUM]', bold: true }, { text: ' spoons.', bold: false }]])
  expect(textBlocks('**Fold:** in [SUM] spoons.', { sum: 6, dice: 2 })).toEqual([[{ text: 'Fold:', bold: true }, { text: ' in ', bold: false }, { token: true, value: '[SUM:\u00a06]' }, { text: ' spoons.', bold: false }]])
  expect(textBlocks('Stir the porridge')).toEqual([[{ text: 'Stir the porridge', bold: false }]])
  expect(textBlocks('')).toEqual([])
})

test('the rules terms in plain words are bold runs; a bold run and a filled token are left whole', () => {
  const bold = text => textBlocks(text).flat().filter(r => r.bold).map(r => r.text)
  expect(bold('Cooks Nearby must SAVE or drop [DICE] ladles.')).toEqual(['Nearby', 'SAVE', '[DICE]'])
  expect(bold("Add 2 to the cook's SAVEs and Armor; it ends a Curse or breaks the curse.")).toEqual(['SAVEs', 'Armor', 'Curse', 'curse'])
  expect(bold('Test WITS, GRACE or RESOLVE or be Weary, Woozy or Befuddled; it ends an Ailment or Trauma. The cook is Wounded, then Sapped.')).toEqual(['WITS', 'GRACE', 'RESOLVE', 'Weary', 'Woozy', 'Befuddled', 'Ailment', 'Trauma', 'Wounded', 'Sapped'])
  // Spend Time and a Gift Die or Gift Dice with their capitals; the plain words are left alone
  expect(bold('Spend Time at the stove to get back a Gift Die; while Spending Time, roll 2 Gift Dice.')).toEqual(['Spend Time', 'Gift Die', 'Spending Time', 'Gift Dice'])
  expect(bold('Spend a little time on the gift dice of the cake.')).toEqual([])
  // Advantage only as the rule (on a roll); the worn thing, a cursed spoon and a pot nearby are plain words
  expect(bold('You have advantage on whisking and disadvantage on frying.')).toEqual(['advantage', 'disadvantage'])
  expect(bold('A big pot is an advantage. Wear no armor near the cursed spoon nearby.')).toEqual([])
  expect(textBlocks('**Fold Nearby:** then SAVE [SUM].', { sum: 5, dice: 1 })).toEqual([[{ text: 'Fold Nearby:', bold: true }, { text: ' then ', bold: false }, { text: 'SAVE', bold: true }, { text: ' ', bold: false }, { token: true, value: '[SUM:\u00a05]' }, { text: '.', bold: false }]])
})

test('a share icon posts the Gift\'s own words, an innate ability, or a Special Ability once unlocked', () => {
  const view = {
    name: 'Copper Ladle',
    intro: 'It serves the soup of plenty.',
    innate: [{ name: 'Spare Crumpet', text: 'Fill one more bowl.', marked: '**Fill** one more bowl.' }, { name: '', text: 'A ladle never drips.' }],
    special: [{ name: 'Bottomless Pot', text: 'The pot never empties.', unlocked: true }, { name: 'Golden Broth', text: 'The soup shines.', unlocked: false }]
  }
  expect(abilityToShare(view, 'intro')).toEqual({ name: 'Copper Ladle', text: 'It serves the soup of plenty.', kindKey: 'PUMPKINCOACH.Sheet.Gift' })
  expect(abilityToShare({ intro: 'Plain words.' }, 'intro')).toEqual({ name: '', text: 'Plain words.', kindKey: 'PUMPKINCOACH.Sheet.Gift' })
  // A named row posts its marked words when it has them; an unnamed row posts its words as the name.
  expect(abilityToShare(view, 'innate:0')).toEqual({ name: 'Spare Crumpet', text: '**Fill** one more bowl.', kindKey: 'PUMPKINCOACH.Sheet.Innate' })
  expect(abilityToShare(view, 'innate:1')).toEqual({ name: 'A ladle never drips.', text: '', kindKey: 'PUMPKINCOACH.Sheet.Innate' })
  expect(abilityToShare(view, 'special:0')).toEqual({ name: 'Bottomless Pot', text: 'The pot never empties.', kindKey: 'PUMPKINCOACH.Sheet.SpecialAbilities' })
  // A locked Special Ability, a row out of range, a ref of no kind, no ref and no view post nothing.
  expect(abilityToShare(view, 'special:1')).toBeNull()
  expect(abilityToShare(view, 'innate:5')).toBeNull()
  expect(abilityToShare(view, 'innate')).toBeNull()
  expect(abilityToShare(view, 'pantry:0')).toBeNull()
  expect(abilityToShare(view, undefined)).toBeNull()
  expect(abilityToShare(null, 'intro')).toBeNull()
})
