import { describe, expect, test } from 'vitest'
import { BADGE_CARDS, CARD_NAMES, attackAsRolled, badgesView, cardView, critView, noteLine } from '../../scripts/sheet/roll-cards.mjs'
import { CURSE_ICON } from '../../scripts/sheet/cursed.mjs'
import { markedI18n } from './stand-ins.mjs'

// A stand-in language: every key comes back marked, so a test sees which key was asked for.
const known = new Set(['PUMPKINCOACH.Chargen.Note.name'])
const i18n = markedI18n({ has: k => known.has(k) || k.startsWith('PUMPKINCOACH.Chargen.Step.') })

describe('cardView', () => {
  test('a die roll wears badges: her Ailments, then her curses under the evil eye, each with what it does; none, no row', () => {
    const cursed = [{ row: 2, name: 'BURNT TOAST', tip: 'Everything tastes of smoke.' }, { row: 5, name: 'Soggy Crust', tip: '' }]
    const ailing = [{ key: 'woozy', tip: 'Woozy cooks spill the gravy.' }, { key: 'weary', tip: '' }]
    expect(cardView('d20', { natural: 12, total: 12, mode: 'normal', ailing, cursed }, i18n).badges).toEqual([
      { kind: 'ailment', key: 'woozy', label: '«woozy»', tip: 'Woozy cooks spill the gravy.' },
      // No sentence kept from the GM's table: the system's own words, for the Virtue it weighs on.
      { kind: 'ailment', key: 'weary', label: '«weary»', tip: '«AilmentBadge»{"virtue":"«resolve»"}' },
      { kind: 'curse', icon: 'fa-solid fa-eye-evil', label: 'Burnt Toast', tip: 'Everything tastes of smoke.' },
      { kind: 'curse', icon: 'fa-solid fa-eye-evil', label: 'Soggy Crust', tip: '' }
    ])
    expect(cardView('d20', { natural: 12, total: 12, mode: 'normal' }, i18n).badges).toBeUndefined()
    expect(cardView('d20', { natural: 12, total: 12, mode: 'normal', cursed: [], ailing: [] }, i18n).badges).toBeUndefined()
    // An Ailment the system does not know, or a curse with neither name nor row, is no badge.
    expect(badgesView({ ailing: [{ key: 'sleepy', tip: 'x' }, null], cursed: [{ row: 0, name: '' }, null] }, i18n)).toBeNull()
    // A row the table lacked at the roll is kept nameless and named in the reader's language.
    expect(badgesView({ cursed: [{ row: 3, name: '', tip: '' }] }, i18n)).toEqual([{ kind: 'curse', icon: 'fa-solid fa-eye-evil', label: i18n.F('PUMPKINCOACH.Sheet.CurseN', { n: 3 }), tip: '' }])
    // A card with no die says nothing of either, whatever its facts hold.
    expect(cardView('curse-shared', { name: 'Princess Tansy', row: 2, curse: 'Burnt Toast', text: 'Smoke.', cursed, ailing }, i18n).badges).toBeUndefined()
  })

  test('a card kept from before the Ailments were kept shows its curses as badges', () => {
    const view = cardView('virtue-test', { virtue: 'grace', value: 11, success: true, mode: 'normal', cursed: [{ row: 4, name: 'Lost Whisk', tip: 'Nothing whips.' }] }, i18n)
    expect(view.badges).toEqual([{ kind: 'curse', icon: 'fa-solid fa-eye-evil', label: 'Lost Whisk', tip: 'Nothing whips.' }])
    // An Ailment alone wears its badge too, and each Virtue's Ailment is worded by that Virtue.
    expect(badgesView({ ailing: [{ key: 'befuddled' }, { key: 'woozy' }] }, i18n).map(b => b.tip)).toEqual(['«AilmentBadge»{"virtue":"«wits»"}', '«AilmentBadge»{"virtue":"«grace»"}'])
  })

  test('the cards that wear badges are the die rolls, never a card about a curse or what befell her', () => {
    for (const name of ['virtue-test', 'd20', 'pool', 'heart-dice', 'gift-dice', 'attack', 'item-roll', 'spell', 'first-aid', 'picnic', 'heart-help']) expect(BADGE_CARDS.has(name)).toBe(true)
    for (const name of ['curse', 'curse-shared', 'mishap-mark', 'wounded', 'damage-taken', 'rest', 'healed']) expect(BADGE_CARDS.has(name)).toBe(false)
  })

  test('a Virtue test names the Virtue and the way the d20 was rolled in the reader\'s words', () => {
    expect(cardView('virtue-test', { virtue: 'grace', value: 11, success: true, mode: 'advantage' }, i18n))
      .toEqual({ virtue: '«grace»', value: 11, success: true, crit: null, critHint: null, mode: 'advantage', modeLabel: '«advantage»', plain: false })
  })

  test("a failed test with friends' Heart Dice shows the roll, each die and the roll now, and the outcome as it stands", () => {
    const helped = cardView('virtue-test', { virtue: 'heart', value: 10, success: false, natural: null, total: 14, actorId: 'a', helps: [{ actorId: 'b', name: 'Princess Tansy', face: 3 }, { actorId: 'c', name: 'Princess Fern', face: 2 }] }, i18n)
    expect(helped.success).toBe(true)
    expect(helped.help).toEqual({
      rolled: '«Rolled»{"total":14}',
      lines: ['«Line»{"name":"Princess Tansy","face":3}', '«Line»{"name":"Princess Fern","face":2}'],
      now: '«Now»{"total":9}'
    })
    expect(cardView('virtue-test', { virtue: 'heart', value: 10, success: false, total: 14, actorId: 'a', helps: [{ actorId: 'b', name: 'Princess Tansy', face: 1 }] }, i18n)).toMatchObject({ success: false, help: { now: '«Now»{"total":13}' } })
    expect(cardView('virtue-test', { virtue: 'heart', value: 10, success: false, total: 14, actorId: 'a', helps: [] }, i18n).help).toBeNull()
  })

  test("an attack card shows friends' Heart Dice as a test's does; an attack from before they were kept shows none", () => {
    const attack = { weapon: 'Rolling Pin', virtue: 'resolve', value: 10, total: 13, natural: null, actorId: 'a', success: true, damage: 4, damageFormula: '1d6', helps: [{ actorId: 'b', name: 'Princess Tansy', face: 3 }] }
    expect(cardView('attack', attack, i18n).help).toEqual({ rolled: '«Rolled»{"total":13}', lines: ['«Line»{"name":"Princess Tansy","face":3}'], now: '«Now»{"total":10}' })
    expect(cardView('attack', { ...attack, helps: [] }, i18n).help).toBeNull()
    expect(cardView('attack', { weapon: 'Rolling Pin', virtue: 'resolve', value: 10, success: false }, i18n).help).toBeNull()
  })

  test('a failed test says how many points it is short, as it now stands; a success, a natural 20 or an old card none', () => {
    expect(cardView('virtue-test', { virtue: 'wits', value: 10, success: false, natural: null, total: 15, actorId: 'a', helps: [] }, i18n).short).toBe('5 «ToSucceed»')
    expect(cardView('virtue-test', { virtue: 'wits', value: 10, success: false, total: 11, actorId: 'a', helps: [] }, i18n).short).toBe('1 «ToSucceed»')
    expect(cardView('virtue-test', { virtue: 'wits', value: 10, success: false, total: 15, actorId: 'a', helps: [{ actorId: 'b', name: 'Princess Tansy', face: 3 }] }, i18n).short).toBe('2 «ToSucceed»')
    expect(cardView('virtue-test', { virtue: 'wits', value: 10, success: false, total: 15, actorId: 'a', helps: [{ actorId: 'b', name: 'Princess Tansy', face: 4 }, { actorId: 'c', name: 'Princess Fern', face: 1 }] }, i18n).short).toBeNull()
    expect(cardView('virtue-test', { virtue: 'wits', value: 10, success: true, total: 7, actorId: 'a', helps: [] }, i18n).short).toBeNull()
    expect(cardView('virtue-test', { virtue: 'wits', value: 10, success: false, natural: 20, total: 20, actorId: 'a', helps: [] }, i18n).short).toBeNull()
    // A SAVE keeps its total too (no help), and a card from before keeps none: no line.
    expect(cardView('virtue-test', { virtue: 'save', value: 9, success: false, total: 12 }, i18n).short).toBe('3 «ToSucceed»')
    expect(cardView('virtue-test', { virtue: 'wits', value: 10, success: false }, i18n).short).toBeUndefined()
  })

  test("a friend's Heart Die card names who helps whom and the face", () => {
    expect(cardView('heart-help', { helper: 'Princess Tansy', target: 'Princess Fern', face: 3 }, i18n)).toEqual({
      title: '«CardTitle»{"helper":"Princess Tansy"}',
      line: '«CardLine»{"helper":"Princess Tansy","target":"Princess Fern","face":3}'
    })
  })

  test('a natural 1 or 20 is a chip, and a card from before the natural was kept has none', () => {
    expect(critView(1, i18n)).toEqual({ success: true, label: '«CritSuccess»' })
    expect(critView(20, i18n)).toEqual({ success: false, label: '«CritFailure»' })
    expect(critView(undefined, i18n)).toBeNull()
    expect(critView(7, i18n)).toBeNull()
    expect(cardView('d20', { mode: 'normal', natural: 20 }, i18n).crit).toEqual({ success: false, label: '«CritFailure»' })
  })

  test('a GRACE 20 hints at the Armor ignored, a WITS 1 at the two Actions; nothing else hints', () => {
    expect(cardView('virtue-test', { virtue: 'grace', value: 9, success: false, natural: 20 }, i18n).critHint).toBe('«CritDefend»')
    expect(cardView('virtue-test', { virtue: 'wits', value: 9, success: true, natural: 1 }, i18n).critHint).toBe('«CritInitiative»')
    expect(cardView('virtue-test', { virtue: 'resolve', value: 9, success: true, natural: 1 }, i18n).critHint).toBeNull()
    expect(cardView('virtue-test', { virtue: 'save', value: 9, success: false, natural: 20 }, i18n)).toMatchObject({ crit: { success: false }, critHint: null })
  })

  test('an attack shows its critical 1 and its natural 20 as chips', () => {
    expect(cardView('attack', { weapon: 'Ladle', virtue: 'resolve', value: 9, success: true, critical: true }, i18n).crit).toEqual({ success: true, label: '«CritSuccess»' })
    expect(cardView('attack', { weapon: 'Ladle', virtue: 'resolve', value: 9, success: false, critical: false, fumble: true }, i18n).crit).toEqual({ success: false, label: '«CritFailure»' })
    expect(cardView('attack', { weapon: 'Ladle', virtue: 'resolve', value: 9, success: false, critical: false }, i18n).crit).toBeNull()
  })

  test("a monster's SAVE test names the SAVE, not a Virtue", () => {
    const i18nKeys = { ...i18n, L: k => k }
    expect(cardView('virtue-test', { virtue: 'save', value: 10, success: false, mode: 'normal' }, i18nKeys).virtue).toBe('PUMPKINCOACH.Npc.Save')
  })

  test('a plain roll is plain, and a card made before the mode was kept counts as plain', () => {
    expect(cardView('d20', { mode: 'normal' }, i18n).plain).toBe(true)
    expect(cardView('d20', {}, i18n).plain).toBe(true)
  })

  test('an attack keeps its numbers and the weapon\'s own name', () => {
    const view = cardView('attack', { weapon: 'Rolling pin', virtue: 'resolve', value: 9, success: true, critical: false, damage: 4, damageFormula: '1d6', mode: 'disadvantage' }, i18n)
    expect(view).toMatchObject({ weapon: 'Rolling pin', virtue: '«resolve»', damage: 4, damageFormula: '1d6', modeLabel: '«disadvantage»' })
  })

  test("an attack's title follows its weapon's kind: a thing, bare hands, improvised with or without what", () => {
    const at = data => cardView('attack', { virtue: 'resolve', value: 9, success: false, critical: false, ...data }, i18n).title
    expect(at({ weapon: 'Rolling pin' })).toBe('«AttackTitle»{"weapon":"Rolling pin"}')
    expect(at({ weaponKind: 'unarmed', weapon: '' })).toBe('«AttackTitleUnarmed»')
    expect(at({ weaponKind: 'improvised', weapon: 'Teapot' })).toBe('«AttackTitleImprovisedWith»{"what":"Teapot"}')
    expect(at({ weaponKind: 'improvised', weapon: '' })).toBe('«AttackTitleImprovised»')
    // The weapon's own words stay on the view as before.
    expect(cardView('attack', { weaponKind: 'unarmed', virtue: 'resolve', value: 9 }, i18n).weapon).toBe('«Unarmed»')
  })

  test('an attack names who it is against from the world by each value, and by the name kept only where none resolves', () => {
    const world = new Map([['spoon', 'Saucepan Goblin 2']])
    const here = { ...i18n, target: v => world.get(v) ?? null, names: a => a.join(' + ') }
    const targets = [{ value: 'spoon', name: 'Saucepan Goblin 1' }, { value: 'gone', name: 'Kettle Imp' }, { value: 'blank', name: '' }]
    expect(cardView('attack', { weapon: 'Ladle', virtue: 'resolve', value: 9, targets }, here).against).toBe('«Against»{"names":"Saucepan Goblin 2 + Kettle Imp"}')
    // With no world to read (a language alone), the names kept.
    expect(cardView('attack', { weapon: 'Ladle', virtue: 'resolve', value: 9, targets }, { ...i18n, names: a => a.join(' + ') }).against).toBe('«Against»{"names":"Saucepan Goblin 1 + Kettle Imp"}')
    expect(cardView('attack', { weapon: 'Ladle', virtue: 'resolve', value: 9 }, here).against).toBe('')
  })

  test("the Gift Dice join their doubles the reader's way and keep a Mishap's words as the table has them", () => {
    const mishaps = [{ face: 3, mishap: { name: 'Soup spills', text: 'Everything is damp.' } }, { face: 5, mishap: null }]
    const view = cardView('gift-dice', { n: 4, doubled: [3, 5], mishaps }, i18n)
    expect(view).toEqual({ n: 4, diceTitle: '4 «GiftDiceN»', ability: null, goodie: '', doubled: '3 & 5', mishaps, unread: true, lines: [], sappedLines: [] })
    expect(cardView('gift-dice', { n: 2, doubled: [], mishaps: [] }, i18n).doubled).toBeNull()
  })

  test('the Gift Dice name the ability they were for, its tokens filled from the roll; Other names none', () => {
    const view = cardView('gift-dice', { n: 2, sum: 9, ability: { name: 'Kitchen Sense', text: 'Taste [SUM] pots, [DICE]x a day.' }, doubled: [], mishaps: [] }, i18n)
    expect(view.ability).toEqual({ name: 'Kitchen Sense', blocks: [[{ text: 'Taste ', bold: false }, { token: true, value: '[SUM:\u00a09]' }, { text: ' pots, ', bold: false }, { token: true, value: '[DICE:\u00a02]' }, { text: 'x a day.', bold: false }]] })
    // The table's paragraphs and bold runs come through, tokens filled inside either.
    const rich = cardView('gift-dice', { n: 2, sum: 9, ability: { name: 'Kitchen Sense', text: 'Ladle first: // **Taste [SUM]:** a pot.' }, doubled: [], mishaps: [] }, i18n)
    expect(rich.ability.blocks).toEqual([[{ text: 'Ladle first:', bold: false }], [{ text: 'Taste ', bold: true }, { token: true, value: '[SUM:\u00a09]' }, { text: ':', bold: true }, { text: ' a pot.', bold: false }]])
    expect(cardView('gift-dice', { n: 2, sum: 9, doubled: [], mishaps: [] }, i18n).ability).toBeNull()
    expect(cardView('gift-dice', { n: 2, sum: 9, ability: { name: '', text: 'x' }, doubled: [], mishaps: [] }, i18n).ability).toBeNull()
  })

  test('a sapped roll says a 3 is used up too, and a roll that saps her says she is now', () => {
    const gift = cardView('gift-dice', { n: 2, doubled: [], mishaps: [], sapped: true, spent: 2, kept: 0, short: 0 }, i18n)
    expect(gift.sappedLines).toEqual(['«Sapped»'])
    expect(gift.lines[0]).toMatch(/^«GiftSpentSapped»/)
    expect(cardView('gift-dice', { n: 2, doubled: [3], mishaps: [], sappedNow: true }, i18n).sappedLines).toEqual(['«SappedNow»'])
    expect(cardView('gift-dice', { n: 2, doubled: [], mishaps: [] }, i18n).sappedLines).toEqual([])
    const own = cardView('spell', { spell: 'Kettle Song', source: 'own', n: 2, doubled: [3], mishaps: [], sapped: true, sappedNow: true, spent: 2, kept: 0 }, i18n)
    expect(own.sappedLines).toEqual(['«Sapped»', '«SappedNow»'])
    expect(own.lines[0]).toMatch(/^«OwnSpentSapped»/)
    expect(cardView('spell', { spell: 'Kettle Song', source: 'scroll', n: 1, doubled: [], mishaps: [], spent: 1, kept: 0 }, i18n).lines[0]).toMatch(/^«ScrollUsed»/)
  })

  test('a spell cast at will says no die is used up, for a Princess and anyone else alike', () => {
    for (const npc of [false, true]) {
      const view = cardView('spell', { spell: 'Kettle Song', source: 'atWill', n: 2, doubled: [], mishaps: [], ...(npc ? { npc } : {}) }, i18n)
      expect(view.lines).toEqual(['«AtWillCast»'])
      expect(view.from).toBe('')
      expect(view.sappedLines).toEqual([])
    }
  })

  test('a kept-track roll says what it spent, and what it could not tick', () => {
    expect(cardView('gift-dice', { n: 3, doubled: [], mishaps: [], spent: 2, kept: 1, short: 0 }, i18n).lines)
      .toEqual(['«GiftSpent»{"spent":2,"kept":1}'])
    expect(cardView('heart-dice', { n: 3, spent: 2, short: 1 }, i18n).lines)
      .toEqual(['«HeartSpent»{"spent":2,"kept":0}', '«Short»{"short":1}'])
    expect(cardView('heart-dice', { n: 2 }, i18n).lines).toEqual([])
  })

  test('a Rest and a Picnic tell her Heart Points, the dice, the meal and the Ailments', () => {
    const rest = cardView('rest', { name: 'Clementine', hp: 7, max: 7, healed: 3, heart: 2, gift: 1, kept: 3, meal: 'Jam toast', ailments: true }, i18n)
    expect(rest.title).toBe('«CardTitle»{"name":"Clementine"}')
    expect(rest.lines).toEqual([
      '«Hp»{"hp":7,"max":7,"healed":3}',
      '«Dice»{"heart":"2 «HeartBack»","gift":"1 «GiftBack»"}',
      // Her spent Bonus and Self-Care dice stay spent, and the card says how many.
      '3 «HeartKept»',
      '«Ate»{"food":"Jam toast"}',
      '«AilmentsEnded»'
    ])
    expect(cardView('rest', { name: 'Clementine', hp: 7, max: 7, healed: 0, heart: 0, gift: 0, kept: 0, meal: null }, i18n).lines).not.toContain('0 «HeartKept»')
    // A world without Self-Care Dice names only the Bonus Die; a card from before says both.
    const bonus = cardView('rest', { name: 'Clementine', hp: 7, max: 7, healed: 0, heart: 0, gift: 0, kept: 1, care: false, meal: null }, i18n)
    expect(bonus.lines).toContain('1 «HeartKeptBonus»')
    expect(bonus.lines).not.toContain('1 «HeartKept»')
    expect(cardView('rest', { name: 'Clementine', hp: 7, max: 7, healed: 0, heart: 0, gift: 0, kept: 2, care: true, meal: null }, i18n).lines).toContain('2 «HeartKept»')
    const picnic = cardView('picnic', { name: 'Clementine', dice: 0, hp: 4, max: 7, healed: 0, meal: null, ailments: false }, i18n)
    expect(picnic.lines).toEqual(['«NoDice»', '«Hp»{"hp":4,"max":7,"healed":0}', '«NoFood»'])
  })

  test("a Rest and a Picnic name the wounds they ended, in the GM's table's words, a row it lacks in the reader's", () => {
    const rest = cardView('rest', { name: 'Clementine', hp: 7, max: 7, healed: 0, heart: 0, gift: 0, kept: 0, meal: null, woundsEnded: [{ row: 1, name: 'Spilt Tea' }, { row: 9, name: '' }] }, i18n)
    expect(rest.lines).toContain(i18n.F('PUMPKINCOACH.Rest.WoundsEnded', { wounds: `Spilt Tea & ${i18n.F('PUMPKINCOACH.Wounded.Unnamed', { row: 9 })}` }))
    // A card from before kept the names as words.
    const old = cardView('rest', { name: 'Clementine', hp: 7, max: 7, healed: 0, heart: 0, gift: 0, kept: 0, meal: null, woundsEnded: ['Spilt Tea', 'Dropped Pie'] }, i18n)
    expect(old.lines).toContain('«WoundsEnded»{"wounds":"Spilt Tea & Dropped Pie"}')
    const picnic = cardView('picnic', { name: 'Clementine', dice: 0, hp: 4, max: 7, healed: 0, meal: null, woundsEnded: [] }, i18n)
    expect(picnic.lines.some(l => l.startsWith('«WoundsEnded»'))).toBe(false)
  })

  test('the Wounded prompt names her and asks for the roll; it wears no badges', () => {
    expect(cardView('wound-prompt', { name: 'Clementine' }, i18n)).toEqual({
      title: '«PromptTitle»{"name":"Clementine"}',
      lines: ['«PromptText»{"name":"Clementine"}']
    })
    expect(BADGE_CARDS.has('wound-prompt')).toBe(false)
  })

  test("the creation card titles itself in the reader's words and keeps the tables' own", () => {
    const view = cardView('chargen-card', {
      title: 'mode',
      name: 'Princess Marmalade',
      steps: [{ key: 'virtues', text: null, roll: null, formula: '4d4', dice: [4, 1, 3, 2], chosen: null, table: null },
        { key: 'kit', text: 'A ladle', roll: 7, formula: null, dice: [], chosen: null, table: 'Kit' }],
      notes: [{ key: 'name', table: 'Names' }, { key: 'oddity', table: 'Oddities' }]
    }, i18n)
    expect(view.title).toBe('«ModeCardTitle»{"name":"Princess Marmalade"}')
    expect(view.steps[0]).toEqual({ label: '«virtues»', text: '', dice: '«Dice»{"formula":"4d4","dice":"4 & 1 & 3 & 2"}' })
    expect(view.steps[1]).toEqual({ label: '«kit»', text: 'A ladle', dice: '«Rolled»{"roll":7,"table":"Kit"}' })
    expect(view.notes).toEqual(['«name»{"table":"Names"}', '«table»{"table":"Oddities","step":"«oddity»"}'])
    expect(cardView('chargen-card', { name: 'X' }, i18n).title).toBe('«CardTitle»{"name":"X"}')
  })

  test('the creation card says how many times the Virtues were rolled again, with no dice', () => {
    const view = cardView('chargen-card', { name: 'X', steps: [{ key: 'rerolled', text: null, roll: 3, formula: null, dice: [], chosen: null, table: null }] }, i18n)
    expect(view.steps).toEqual([{ label: '«rerolled»', text: '3 «Rerolled»', dice: '' }])
  })

  test('a note of a step the language has no line for names the step', () => {
    expect(noteLine({ key: 'oddity', table: 'Oddities' }, i18n)).toBe('«table»{"table":"Oddities","step":"«oddity»"}')
  })

  test("a random curse keeps the GM's words and says whether it was ticked", () => {
    expect(cardView('curse', { name: 'Robin', total: 2, row: 2, curse: 'LOST SPOON', text: 'Nothing can be stirred.', had: false }, i18n))
      .toEqual({ icon: 'fa-solid fa-eye-evil', title: '«CardTitle»{"name":"Robin"}', curse: 'LOST SPOON', text: 'Nothing can be stirred.', line: '«Ticked»' })
    expect(cardView('curse', { name: 'Robin', total: 2, row: 2, curse: '', text: '', had: true }, i18n)).toMatchObject({ curse: '«CurseN»{"n":2}', line: '«Had»' })
    expect(cardView('curse', { name: 'Robin', total: 13, row: null }, i18n)).toMatchObject({ curse: '', text: '', line: '«NoRow»{"total":13}' })
  })

  test("every curse wears the evil eye (the user's pick) on the random and shared curse cards, a Mishap and the curse badges of a roll", () => {
    expect(CURSE_ICON).toBe('fa-solid fa-eye-evil')
    expect(cardView('curse', { name: 'Robin', total: 2, row: 2, curse: 'Lost Spoon', text: '', had: false }, i18n).icon).toBe(CURSE_ICON)
    expect(cardView('curse-shared', { name: 'Robin', row: 2, curse: 'Lost Spoon', text: '' }, i18n).icon).toBe(CURSE_ICON)
    expect(cardView('mishap-mark', { name: 'Robin', row: 2, curse: 'Lost Spoon', text: '', had: false }, i18n).icon).toBe(CURSE_ICON)
    expect(cardView('d20', { natural: 3, total: 3, mode: 'normal', cursed: [{ row: 2, name: 'Lost Spoon', tip: '' }] }, i18n).badges[0].icon).toBe(CURSE_ICON)
  })

  test("the market note says bought or took in the reader's words", () => {
    expect(cardView('market-note', { kind: 'bought', name: 'Princess Plum', item: 'Teapot', cost: 3 }, i18n).text).toBe('«Bought»{"name":"Princess Plum","item":"Teapot","cost":3}')
    expect(cardView('market-note', { kind: 'took', name: 'Princess Plum', item: 'Teapot', cost: 0 }, i18n).text).toMatch(/^«Took»/)
  })

  test('a hit on another character: their Armor not hers, down at 0, never Wounded or a Trauma; hers as before', () => {
    const hit = { name: 'Saucepan Goblin 2', raw: 6, armor: 1, taken: 5, hp: 0, max: 5, wounded: false, trauma: false, other: true, down: true }
    expect(cardView('damage-taken', hit, i18n)).toEqual({
      title: '«TakenTitle»{"name":"Saucepan Goblin 2"}',
      lines: ['«TakenArmorOther»{"raw":6,"armor":1,"taken":5}', '«HpLeft»{"hp":0,"max":5}'],
      alerts: ['«Down»{"name":"Saucepan Goblin 2"}']
    })
    expect(cardView('damage-taken', { ...hit, armor: 0, ignoreArmor: true, hp: 3, down: false }, i18n)).toMatchObject({ lines: ['«TakenIgnoredOther»{"taken":5}', '«HpLeft»{"hp":3,"max":5}'], alerts: [] })
    // A Princess's card is as it was: her Armor, and Wounded at 0.
    expect(cardView('damage-taken', { name: 'Princess Plum', raw: 6, armor: 1, taken: 5, hp: 0, max: 5, wounded: true, trauma: false }, i18n)).toMatchObject({
      lines: ['«TakenArmor»{"raw":6,"armor":1,"taken":5}', '«HpLeft»{"hp":0,"max":5}'],
      alerts: ['«Wounded»']
    })
  })

  test('every card has a view', () => {
    for (const name of CARD_NAMES) expect(cardView(name, {}, i18n)).toBeTypeOf('object')
  })
})

// Foundry review #10.
describe('a card drawn from what the GM acts on', () => {
  const card = { weapon: 'Ladle', virtue: 'resolve', value: 9, success: true, critical: false, damage: 3, damageFormula: '1d4', mode: 'normal' }

  test("an attack's hit and damage are its message's roll flag and second roll, never the card's own words", () => {
    // The card says a hit for 3; its roll says 60: it is drawn as 60, the dice of the roll.
    const drawn = attackAsRolled(card, { roll: { success: true, critical: false }, rolls: [{ total: 15, formula: '1d20' }, { total: 60, formula: '60' }] })
    expect(drawn).toMatchObject({ success: true, damage: 60, damageFormula: '60', weapon: 'Ladle' })
    expect(cardView('attack', drawn, i18n)).toMatchObject({ success: true, showDamage: true, damage: 60, damageFormula: '60' })
    // The flag says a miss: a miss, with no damage line, whatever the card says.
    const missed = attackAsRolled(card, { roll: { success: false }, rolls: [{ total: 15, formula: '1d20' }, { total: 60, formula: '60' }] })
    expect(missed).toMatchObject({ success: false, critical: false, damage: null, damageFormula: null })
    expect(cardView('attack', missed, i18n).showDamage).toBe(false)
    // A hit with no damage roll draws no damage line; with no flag at all, it is no hit.
    expect(cardView('attack', attackAsRolled(card, { roll: { success: true }, rolls: [{ total: 15, formula: '1d20' }] }), i18n).showDamage).toBe(false)
    expect(attackAsRolled(card, {}).success).toBe(false)
  })

  test("an attack's critical and natural 20 follow the flag, and the card's own word only where the flag kept none", () => {
    expect(attackAsRolled({ ...card, critical: true }, { roll: { success: true, critical: false }, rolls: [] }).critical).toBe(false)
    expect(attackAsRolled({ ...card, critical: true }, { roll: { success: true }, rolls: [] }).critical).toBe(true)
    // No critical on a miss, and no natural 20 on a hit.
    expect(attackAsRolled({ ...card, critical: true }, { roll: { success: false, critical: true }, rolls: [] }).critical).toBe(false)
    expect(attackAsRolled(card, { roll: { success: true, fumble: true }, rolls: [] }).fumble).toBe(false)
    expect(attackAsRolled(card, { roll: { success: false, fumble: true }, rolls: [] }).fumble).toBe(true)
  })

  test('an attack posted with its own roll shows the damage it rolled; a miss shows none', () => {
    expect(cardView('attack', card, i18n).showDamage).toBe(true)
    expect(cardView('attack', { ...card, success: false, damage: null, damageFormula: null }, i18n).showDamage).toBe(false)
    // A damage of 0 is still a damage rolled.
    expect(cardView('attack', { ...card, damage: 0 }, i18n).showDamage).toBe(true)
  })

  test("an ability card names its kind by key in the reader's language, and keeps words given as words", () => {
    const view = cardView('ability', { name: 'Kitchen Sense', text: 'Taste a pot.', kindKey: 'PUMPKINCOACH.Sheet.Innate' }, i18n)
    expect(view).toEqual({ name: 'Kitchen Sense', blocks: [[{ text: 'Taste a pot.', bold: false }]], kind: '«Innate»' })
    expect(cardView('ability', { name: 'Kitchen Sense', kindKey: 'PUMPKINCOACH.Sheet.Gift' }, i18n).kind).toBe('«Gift»')
    expect(cardView('ability', { name: 'Kitchen Sense', kindKey: 'PUMPKINCOACH.Sheet.SpecialAbilities' }, i18n).kind).toBe('«SpecialAbilities»')
    // A key that is no kind is not looked up; words given in place of a key are kept as they are.
    expect(cardView('ability', { name: 'Kitchen Sense', kindKey: 'PUMPKINCOACH.Undo.Tip' }, i18n).kind).toBe('')
    expect(cardView('ability', { name: 'Kitchen Sense', kind: 'Innate Ability' }, i18n).kind).toBe('Innate Ability')
    expect(cardView('ability', { name: 'Kitchen Sense' }, i18n)).toEqual({ name: 'Kitchen Sense', blocks: [], kind: '' })
  })

  test("a Wounded roll on a row the GM's table lacks names it in the reader's words, as her sheet does", () => {
    expect(cardView('wounded', { name: 'Princess Plum', total: 9, row: 9, wound: '', text: '', ailments: [], trauma: false }, i18n).wound).toBe('«Unnamed»{"row":9}')
    expect(cardView('wounded', { name: 'Princess Plum', total: 4, row: 4, wound: 'Spilt Tea', text: '', ailments: [], trauma: false }, i18n).wound).toBe('Spilt Tea')
    expect(cardView('wounded', { name: 'Princess Plum', total: 30, row: null }, i18n).wound).toBe('')
  })
})
