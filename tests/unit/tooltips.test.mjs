// The sheet's tooltips: ids on the templates, texts in the language file, arguments off the element.
import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from 'vitest'
import { tipArgs, tipKey } from '../../scripts/sheet/tooltips.mjs'

const lang = JSON.parse(readFileSync(new URL('../../lang/en.json', import.meta.url), 'utf8')).PUMPKINCOACH
const templatesDir = new URL('../../templates/sheet/', import.meta.url)
const templates = readdirSync(templatesDir).filter(f => f.endsWith('.hbs')).map(f => readFileSync(new URL(f, templatesDir), 'utf8'))

test('a tip id names its language key', () => {
  expect(tipKey('hp')).toBe('PUMPKINCOACH.Tip.hp')
})

test('the format arguments come off the element, under their own names', () => {
  expect(tipArgs({ pcTip: 'virtue', pcArgVirtue: 'Grace', pcArgValue: '12', tooltipText: 'x', pcArg: 'no', action: 'y' }))
    .toEqual({ virtue: 'Grace', value: '12' })
  expect(tipArgs()).toEqual({})
})

test('every tip on the sheet has a text, and every text its arguments', () => {
  const tips = new Map()
  for (const html of templates) {
    for (const tag of html.match(/<[^>]*data-pc-tip="[^"]+"[^>]*>/g) ?? []) {
      // A tag may carry a tip in each branch of an {{#if}} (a held Heart Die's, header.hbs).
      const args = [...tag.matchAll(/data-pc-arg-([a-z]+)=/g)].map(m => m[1]).sort()
      for (const [, id] of tag.matchAll(/data-pc-tip="([^"]+)"/g)) tips.set(id, args)
    }
  }
  expect(tips.size).toBeGreaterThan(10)
  for (const [id, args] of tips) {
    const text = lang.Tip[id]
    expect(text, `Tip.${id}`).toBeTypeOf('string')
    const wanted = [...text.matchAll(/\{([a-z]+)\}/gi)].map(m => m[1]).sort()
    expect(wanted, `Tip.${id} arguments`).toEqual(args)
  }
  // No tip text without a place on the sheet
  for (const id of Object.keys(lang.Tip)) expect(tips.has(id), `Tip.${id} unused`).toBe(true)
})

test('a tip never mentions a rulebook page', () => {
  for (const [id, text] of Object.entries(lang.Tip)) expect(text, `Tip.${id}`).not.toMatch(/\bp(age|\.)\s*\d/i)
})
