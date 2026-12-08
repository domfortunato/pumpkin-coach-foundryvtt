// A shown table's rows (dashboard/tables.mjs rowText; Foundry review #8 and #9): the name and the
// description both, as core's results show them, over invented rows in the shapes the import stores.
import { beforeAll, describe, expect, test } from 'vitest'
import { escapeHtml } from '../../scripts/rulebook/marks.mjs'
import { shapeRow } from '../../scripts/rulebook/row-shapes.mjs'

let rowText, WHOLE_ROW_KINDS
beforeAll(async () => {
  // The module defines a window class at its top, so a stand-in base is there before it loads.
  globalThis.foundry = { applications: { api: { ApplicationV2: class {} } }, utils: { escapeHTML: escapeHtml } }
  ;({ rowText, WHOLE_ROW_KINDS } = await import('../../scripts/dashboard/tables.mjs'))
})

describe('a shown row', () => {
  test('a name kept apart from its text leads the first paragraph, in bold', () => {
    expect(rowText({ name: 'A Baker', description: '<p>Floury apron, warm loaf.</p>' }, 'named')).toBe('<p><strong>A Baker</strong> Floury apron, warm loaf.</p>')
    expect(rowText({ name: '5sp', description: '<p>Spoons and string.</p><p>And a bun.</p>' }, 'amounts')).toBe('<p><strong>5sp</strong> Spoons and string.</p><p>And a bun.</p>')
    // A GM's own row, plain text or a paragraph with attributes.
    expect(rowText({ name: 'Teapot', description: 'Chipped spout.' })).toBe('<strong>Teapot</strong> Chipped spout.')
    expect(rowText({ name: 'Teapot', description: '<p class="x">Chipped.</p>' })).toBe('<p class="x"><strong>Teapot</strong> Chipped.</p>')
  })

  test('a kind that keeps the name apart shows it, though the text says it again (Foundry review #9)', () => {
    // The name mid-sentence, and its letters inside another word.
    expect(rowText({ name: 'Tea Cosy', description: '<p>Knitted; a tea cosy keeps the pot warm.</p>' }, 'colon'))
      .toBe('<p><strong>Tea Cosy</strong> Knitted; a tea cosy keeps the pot warm.</p>')
    expect(rowText({ name: 'Pan', description: '<p>Pancakes for everyone.</p>' }, 'headed')).toBe('<p><strong>Pan</strong> Pancakes for everyone.</p>')
    // Even a text that opens with it: the kind says the name is not in it.
    expect(rowText({ name: 'Whisk', description: '<p>Whisk hard until it peaks.</p>' }, 'colon')).toBe('<p><strong>Whisk</strong> Whisk hard until it peaks.</p>')
  })

  test('a whole-row kind shows its text alone: a paragraph in capitals, a whole row', () => {
    const gift = '<p>You carry a <strong>COPPER KETTLE</strong>. It sings when it boils.</p>'
    expect(rowText({ name: 'Copper Kettle', description: gift }, 'gift')).toBe(gift)
    const thing = '<p>Butter Churn (2): Churns all night.</p>'
    expect(rowText({ name: 'Butter Churn', description: thing }, 'item')).toBe(thing)
    expect(rowText({ name: 'Ladle', description: '<p>Ladle (1) d4 damage. Hot soup.</p>' }, 'weapon')).toBe('<p>Ladle (1) d4 damage. Hot soup.</p>')
  })

  test('a table not built from the books drops the name only when its text opens with it', () => {
    const thing = '<p>Butter Churn (2): Churns all night.</p>'
    expect(rowText({ name: 'Butter Churn', description: thing })).toBe(thing)
    // Read through its entities: an apostrophe and an ampersand as the import and the editor store them.
    expect(rowText({ name: "Cook's Pots & Pans", description: '<p>Cook&#x27;s Pots &amp; Pans: they clang.</p>' })).toBe('<p>Cook&#x27;s Pots &amp; Pans: they clang.</p>')
    // Mentioned mid-sentence, or its letters opening a longer word: the name is shown.
    expect(rowText({ name: 'Colander', description: '<p>Rinse peas in the colander.</p>' })).toBe('<p><strong>Colander</strong> Rinse peas in the colander.</p>')
    expect(rowText({ name: 'Pan', description: '<p>Pancakes for everyone.</p>' })).toBe('<p><strong>Pan</strong> Pancakes for everyone.</p>')
  })

  test('a name alone is escaped; no name shows the description; nothing shows nothing', () => {
    expect(rowText({ name: 'Jam <jar>', description: '' })).toBe('Jam &lt;jar&gt;')
    expect(rowText({ name: 'Ladle', description: '   ' })).toBe('Ladle')
    expect(rowText({ name: '', description: '<p>Just crumbs.</p>' })).toBe('<p>Just crumbs.</p>')
    expect(rowText({ name: '', description: '<p>Just crumbs.</p>' }, 'colon')).toBe('<p>Just crumbs.</p>')
    expect(rowText({})).toBe('')
    // The name is escaped in front of a description too.
    expect(rowText({ name: 'Salt & Pepper', description: '<p>Two shakers.</p>' })).toBe('<p><strong>Salt &amp; Pepper</strong> Two shakers.</p>')
  })

  test('the whole-row kinds are those whose shaped description is the whole row', () => {
    const rows = {
      gift: 'You carry a COPPER KETTLE. It sings.',
      weapon: 'Ladle (1) d4 damage. Hot soup.',
      item: 'Butter Churn (2): Churns all night.',
      titled: 'Butter Churn (2): Churns all night.',
      run: 'Butter Churn (2): Churns all night.',
      'magic-weapon': 'LADLE OF DOOM (2): (d12 damage, 3 GD) Stirs itself.',
      spell: 'Soup Storm Range: Nearby, Save: WITS — A cloud of soup.',
      named: 'A BAKER Floury apron',
      colon: 'Tea Cosy: keeps the pot warm.',
      headed: 'Tea Cosy: keeps the pot warm.',
      amounts: '5sp: spoons and string.'
    }
    for (const [kind, text] of Object.entries(rows)) {
      const s = shapeRow(kind, { range: [1, 1], text })
      expect(s.name, kind).toBeTruthy()
      expect(s.description === text, kind).toBe(WHOLE_ROW_KINDS.has(kind))
    }
  })
})
