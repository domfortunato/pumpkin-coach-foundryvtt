// A shown table's rows (dashboard/tables.mjs rowText; Foundry review #8): the name and the description
// both, as core's results show them, over invented rows in the shapes the import stores.
import { beforeAll, describe, expect, test } from 'vitest'
import { escapeHtml } from '../../scripts/rulebook/marks.mjs'

let rowText
beforeAll(async () => {
  // The module defines a window class at its top, so a stand-in base is there before it loads.
  globalThis.foundry = { applications: { api: { ApplicationV2: class {} } }, utils: { escapeHTML: escapeHtml } }
  rowText = (await import('../../scripts/dashboard/tables.mjs')).rowText
})

describe('a shown row', () => {
  test('a name kept apart from its text leads the first paragraph, in bold', () => {
    expect(rowText({ name: 'A Baker', description: '<p>Floury apron, warm loaf.</p>' })).toBe('<p><strong>A Baker</strong> Floury apron, warm loaf.</p>')
    expect(rowText({ name: '5sp', description: '<p>Spoons and string.</p><p>And a bun.</p>' })).toBe('<p><strong>5sp</strong> Spoons and string.</p><p>And a bun.</p>')
    // A GM's own row, plain text or a paragraph with attributes.
    expect(rowText({ name: 'Teapot', description: 'Chipped spout.' })).toBe('<strong>Teapot</strong> Chipped spout.')
    expect(rowText({ name: 'Teapot', description: '<p class="x">Chipped.</p>' })).toBe('<p class="x"><strong>Teapot</strong> Chipped.</p>')
  })

  test('a text that already holds its name is shown alone: a paragraph in capitals, a whole row', () => {
    const gift = '<p>You carry a <strong>COPPER KETTLE</strong>. It sings when it boils.</p>'
    expect(rowText({ name: 'Copper Kettle', description: gift })).toBe(gift)
    const thing = '<p>Butter Churn (2): Churns all night.</p>'
    expect(rowText({ name: 'Butter Churn', description: thing })).toBe(thing)
    // Read through its entities: an apostrophe and an ampersand as the import and the editor store them.
    expect(rowText({ name: "Cook's Pots & Pans", description: '<p>Cook&#x27;s Pots &amp; Pans: they clang.</p>' })).toBe('<p>Cook&#x27;s Pots &amp; Pans: they clang.</p>')
  })

  test('a name alone is escaped; no name shows the description; nothing shows nothing', () => {
    expect(rowText({ name: 'Jam <jar>', description: '' })).toBe('Jam &lt;jar&gt;')
    expect(rowText({ name: 'Ladle', description: '   ' })).toBe('Ladle')
    expect(rowText({ name: '', description: '<p>Just crumbs.</p>' })).toBe('<p>Just crumbs.</p>')
    expect(rowText({})).toBe('')
    // The name is escaped in front of a description too.
    expect(rowText({ name: 'Salt & Pepper', description: '<p>Two shakers.</p>' })).toBe('<p><strong>Salt &amp; Pepper</strong> Two shakers.</p>')
  })
})
