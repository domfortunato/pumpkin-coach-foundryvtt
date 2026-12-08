// The pure parts of the 2026-12-04 playtest asks, over invented values (kitchen things).
import { describe, expect, test } from 'vitest'
import { ARMOR_MAX, armorFrom, equipSwaps, isBodyArmor, isShield, shieldLacksArmor } from '../../scripts/system-fields.mjs'
import { PICKER_MAX, bindDicePickers, dicePicker, pickerDieOf, pickerMax, pickerValue } from '../../scripts/sheet/dice-picker.mjs'
import { itemKind } from '../../scripts/chargen/order.mjs'
import { shieldUpdates } from '../../scripts/data/armor-upgrade.mjs'
import { giftItems, shieldName, titleCase } from '../../scripts/chargen/rules.mjs'
import { armorStock } from '../../scripts/market/stock.mjs'

const gear = (id, armor, equipped, name = 'Pot coat') => ({ id, type: 'item', name, system: { armor, equipped } })

describe('armor: one body armor, one shield, at most 3 worn', () => {
  const coat = gear('coat', 1, true, 'Apron coat')
  const plate = gear('plate', 2, false, 'Saucepan plate')
  const lid = gear('lid', 1, true, 'Lid shield')
  const lid2 = gear('lid2', 1, false, 'Tray Shield')
  const spoon = { id: 'spoon', type: 'item', name: 'Spoon', system: { equipped: true } }
  const items = [coat, plate, lid, lid2, spoon]

  test('a shield is a gear item named as one; body armor has Armor and is no shield', () => {
    expect(isShield(lid)).toBe(true)
    expect(isShield({ ...lid, type: 'feature' })).toBe(false)
    expect(isBodyArmor(coat)).toBe(true)
    expect(isBodyArmor(lid)).toBe(false)
    expect(isBodyArmor(spoon)).toBe(false)
  })

  test('putting on body armor takes off the other; a shield the other shield; anything else nothing', () => {
    expect(equipSwaps(items, plate)).toEqual(['coat'])
    expect(equipSwaps(items, lid2)).toEqual(['lid'])
    expect(equipSwaps(items, spoon)).toEqual([])
    expect(equipSwaps(items, coat)).toEqual([])
  })

  test('what she wears is capped at 3; a value set by hand is not', () => {
    expect(ARMOR_MAX).toBe(3)
    const all = [gear('a', 2, true), gear('b', 1, true), gear('c', 1, true, 'Lid shield')]
    expect(armorFrom(all, null)).toMatchObject({ value: 3, worn: 3 })
    expect(armorFrom(all, 5)).toMatchObject({ value: 5, worn: 3, overridden: true })
  })

  test('everything carried counts, but only her best body armor and her best shield', () => {
    // Light and heavy carried: the heavy alone.
    expect(armorFrom([coat, plate], null).value).toBe(2)
    // Heavy and a shield: 3.
    expect(armorFrom([plate, lid2], null).value).toBe(3)
    // Two shields: one.
    expect(armorFrom([lid, lid2], null).value).toBe(1)
    // All of it: heavy and one shield, at the cap.
    expect(armorFrom(items, null).value).toBe(3)
    // A Gift's own Armor only while she carries no body armor; a value typed over it still wins.
    expect(armorFrom([lid2], null, { gift: 'spriteag', level: 4 })).toMatchObject({ value: 2, fromGift: true })
    expect(armorFrom([coat, lid2], null, { gift: 'spriteag', level: 4 })).toMatchObject({ value: 2, fromGift: false })
    expect(armorFrom(items, 0, { gift: 'spriteag', level: 4 })).toMatchObject({ value: 0, worn: 3, overridden: true })
  })
})

describe('the dice picker', () => {
  test('one die at first, held within its dice; a choice of none only where allowed', () => {
    expect(pickerValue({ max: 4 })).toBe(1)
    expect(pickerValue({ max: 4, value: 9 })).toBe(4)
    expect(pickerValue({ max: 4, value: 0 })).toBe(1)
    expect(pickerValue({ max: 4, value: 0, zero: true })).toBe(0)
    expect(pickerMax(40)).toBe(PICKER_MAX)
    expect(pickerMax(0)).toBe(1)
  })

  test('a radio per die, the first checked, the glyph its die, a hidden none for the picnic', () => {
    const html = dicePicker({ name: 'count', max: 3, die: 'd4', label: 'How many?' })
    expect(html.match(/type="radio"/g)).toHaveLength(3)
    expect(html).toContain('value="1" checked')
    expect(html).toContain('fa-dice-d4')
    expect(html).not.toContain('pc-pick-none')
    const picnic = dicePicker({ name: 'dice', max: 2, value: 2, zero: true })
    expect(picnic).toContain('pc-pick-none')
    expect(picnic).toContain('value="2" checked')
    expect(picnic).toContain('data-zero')
  })

  test('six dice and a dropdown up to twelve, kept in step: a count past the dice lights the last', () => {
    const html = dicePicker({ name: 'count', max: 6, more: 12, die: 'd6', label: 'How many?', moreLabel: 'Plenty', labelOf: n => `${n} spoons` })
    expect(html.match(/type="radio"/g)).toHaveLength(6)
    expect(html).toContain('value="1" checked')
    expect(html.match(/<option /g)).toHaveLength(12)
    expect(html).toContain('<option value="1" selected>1 spoons</option>')
    expect(html).toContain('<select name="more"')
    expect(html).toContain('Plenty')
    // A count past the dice: the last die lit, the dropdown on the count.
    const nine = dicePicker({ max: 6, more: 12, value: 9 })
    expect(nine).toContain('value="6" checked')
    expect(nine).toContain('<option value="9" selected>')
    // No dropdown unless it reaches past the dice; without one, the picker is as before.
    expect(dicePicker({ max: 6, more: 6 })).not.toContain('<select')
    expect(dicePicker({ max: 3, die: 'd4', label: 'How many?' })).toBe(dicePicker({ max: 3, die: 'd4', label: 'How many?', more: null }))
    expect(dicePicker({ max: 3 })).not.toContain('pc-dice-pick"')
    expect(pickerDieOf(4, 6)).toBe(4)
    expect(pickerDieOf(9, 6)).toBe(6)
    expect(pickerDieOf('12', 6)).toBe(6)
    expect(pickerDieOf(0, 6)).toBe(1)
    expect(pickerDieOf(40, 6)).toBe(6)
  })

  test('labels are escaped', () => {
    expect(dicePicker({ max: 1, label: '<b>"x"</b>' })).toContain('aria-label="&lt;b&gt;&quot;x&quot;&lt;/b&gt;"')
  })

  test('the dropdown follows a click on the die already lit, which fires no change (Foundry review #9)', () => {
    // Stand-ins for the dialog's elements, just enough for bindDicePickers: their listeners by type.
    const element = extra => {
      const on = {}
      const add = (type, fn) => { on[type] = [...(on[type] ?? []), fn] }
      return { ...extra, dataset: {}, on, addEventListener: add }
    }
    const select = element({ value: '9' })
    const picker = element({
      querySelectorAll: () => Array.from({ length: 6 }),
      querySelector: () => null,
      closest: () => ({ querySelector: () => select })
    })
    bindDicePickers({ querySelectorAll: () => [picker] })
    // A count of nine lights the sixth die: a click on it checks nothing new, so only its click is heard.
    picker.on.click.forEach(fn => fn({ target: { type: 'radio', value: '6' } }))
    expect(select.value).toBe('6')
    // A change still sets it; a click on a die's glyph, not its radio, moves nothing.
    picker.on.change.forEach(fn => fn({ target: { type: 'radio', value: '3' } }))
    expect(select.value).toBe('3')
    picker.on.click.forEach(fn => fn({ target: {} }))
    expect(select.value).toBe('3')
  })
})

describe('a shield always has its hand', () => {
  const lid = { _id: 'lid', type: 'item', name: 'Pot lid shield', system: { armor: 0, roll: { diceNum: 1, diceSize: '', diceBonus: '' } } }
  test('named as a shield, with no Armor and no die, it lacks its Armor', () => {
    expect(shieldLacksArmor(lid)).toBe(true)
    expect(shieldLacksArmor({ ...lid, system: { armor: 1 } })).toBe(false)
    expect(shieldLacksArmor({ ...lid, system: { armor: 0, roll: { diceNum: 1, diceSize: 'd6' } } })).toBe(false)
    expect(shieldLacksArmor({ ...lid, name: 'Pot lid' })).toBe(false)
  })
  test('it is armor whatever its Armor, so the row has the hand', () => {
    expect(itemKind(lid)).toBe('armor')
    expect(itemKind({ ...lid, name: 'Pot lid' })).toBe('other')
  })
  test("the one-time upgrade gives each such shield a shield's Armor, and nothing else", () => {
    expect(shieldUpdates([lid, { _id: 'cup', type: 'item', name: 'Tin cup', system: { armor: 0 } }])).toEqual([{ _id: 'lid', 'system.armor': 1 }])
  })
})

describe('one name for the shield', () => {
  test('title case leaves the small words after the first', () => {
    expect(titleCase('pot lid shield')).toBe('Pot Lid Shield')
    expect(titleCase('shield of tin')).toBe('Shield of Tin')
  })
  test("a Gift's shield is title-cased; the other things are left as read", () => {
    expect(giftItems('a ladle; pot lid shield').map(i => i.name)).toEqual(['A ladle', 'Pot Lid Shield'])
  })
  test("the first Gift shield names every shield, else the Armor table's word", () => {
    expect(shieldName(['a ladle', 'tea towel; pot lid shield'], 'Shield')).toBe('Pot Lid Shield')
    expect(shieldName(['a ladle'], 'Shield')).toBe('Shield')
    expect(shieldName([], 'Shield')).toBe('Shield')
  })
  test("the market's shield takes it", () => {
    const rows = [{ name: 'Heavy (2) with a Shield (2)' }]
    expect(armorStock(rows, ['pot lid shield']).map(i => i.name)).toEqual(['Heavy', 'Pot Lid Shield'])
  })
})

describe('what players see of the Rulebook by default', () => {
  test("the core book's sections; not its whole book or its adventure; nothing of another book", async () => {
    const { defaultShown, pagesTiedTo, WHOLE_BOOK } = await import('../../scripts/rulebook/book-pages.mjs')
    expect(defaultShown('core', 'creation')).toBe('OBSERVER')
    expect(defaultShown('core', 'monsters')).toBe('OBSERVER')
    expect(defaultShown('core', WHOLE_BOOK)).toBe('NONE')
    expect(defaultShown('core', 'adventure:core-adventure-1')).toBe('NONE')
    expect(defaultShown('dragon', 'creation')).toBe('NONE')
    expect(defaultShown('bog', 'gifts')).toBe('NONE')
    expect(pagesTiedTo('core', 'adventure:core-adventure-1')).toEqual([WHOLE_BOOK])
    expect(pagesTiedTo('core', 'creation')).toEqual([])
    expect(pagesTiedTo('dragon', 'adventure:dragon-adventure')).toEqual([])
  })
})
