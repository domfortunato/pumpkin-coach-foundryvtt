// Review #6: a submit the sheet drops part of draws the sheet again when no update did, over
// invented values and a stand-in sheet.
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { formNumbers, keepClearedNumbers, redrawn, submitRestoring } from '../../scripts/sheet/form-numbers.mjs'

/** Enough of Foundry's utils and fields for form-numbers.mjs. */
class NumberField { constructor ({ nullable = false } = {}) { this.nullable = nullable } }
const flattenObject = (obj, prefix = '') => Object.entries(obj).reduce((out, [k, v]) => {
  const path = prefix ? `${prefix}.${k}` : k
  return v && typeof v === 'object' && !Array.isArray(v) ? { ...out, ...flattenObject(v, path) } : { ...out, [path]: v }
}, {})
const expandObject = flat => {
  const out = {}
  for (const [path, v] of Object.entries(flat)) {
    const keys = path.split('.')
    const last = keys.pop()
    keys.reduce((o, k) => (o[k] ??= {}), out)[last] = v
  }
  return out
}

beforeAll(() => {
  globalThis.foundry = { utils: { flattenObject, expandObject }, data: { fields: { NumberField } } }
})
afterAll(() => { delete globalThis.foundry })

/** A stand-in sheet over a document whose `system.spoons` may not be null and `system.ladle` may. */
const sheetOf = () => {
  const fields = { spoons: new NumberField(), ladle: new NumberField({ nullable: true }) }
  const sheet = { renders: 0, document: { system: { schema: { getField: path => fields[path] } }, schema: { getField: () => undefined } } }
  sheet.render = async () => { sheet.renders++ }
  return sheet
}

describe('a submit that drops a change', () => {
  test('keeps the same object when nothing was emptied, so the caller can tell', () => {
    const sheet = sheetOf()
    const data = { name: 'Colander', system: { spoons: 3, ladle: null } }
    expect(keepClearedNumbers(sheet.document, data)).toBe(data)
    const emptied = { name: 'Colander', system: { spoons: null, ladle: 2 } }
    expect(keepClearedNumbers(sheet.document, emptied)).toEqual({ name: 'Colander', system: { ladle: 2 } })
  })

  test('an emptied box with nothing else changed draws the sheet again, once', async () => {
    const sheet = sheetOf()
    formNumbers(sheet, { system: { spoons: null } })
    const result = await submitRestoring(sheet, async () => ({}))
    expect(result).toEqual({})
    expect(sheet.renders).toBe(1)
    // The mark was taken: the next submit with nothing dropped draws nothing.
    formNumbers(sheet, { system: { spoons: 4 } })
    await submitRestoring(sheet, async () => ({}))
    expect(sheet.renders).toBe(1)
  })

  test('an update that went through draws it already: no second render', async () => {
    const sheet = sheetOf()
    formNumbers(sheet, { name: 'Whisk', system: { spoons: null } })
    await submitRestoring(sheet, async () => ({ updated: {} }))
    expect(sheet.renders).toBe(0)
    expect(redrawn({ created: {} })).toBe(true)
    expect(redrawn(undefined)).toBe(false)
  })

  test("the sheet's own refusal draws it again the same way", async () => {
    const sheet = sheetOf()
    formNumbers(sheet, { system: { spoons: 2 } })
    await submitRestoring(sheet, async () => ({}), true)
    expect(sheet.renders).toBe(1)
    await submitRestoring(sheet, async () => ({}), false)
    expect(sheet.renders).toBe(1)
  })

  test('a mark left by a submit that never reached its update does not carry over', async () => {
    const sheet = sheetOf()
    formNumbers(sheet, { system: { spoons: null } })
    // That submit failed validation; the next one drops nothing.
    formNumbers(sheet, { system: { spoons: 5 } })
    await submitRestoring(sheet, async () => ({}))
    expect(sheet.renders).toBe(0)
  })

  test('a submit that starts while another awaits its update keeps its own mark', async () => {
    const sheet = sheetOf()
    let finish
    formNumbers(sheet, { system: { spoons: null } })
    const first = submitRestoring(sheet, () => new Promise(resolve => { finish = resolve }))
    formNumbers(sheet, { system: { spoons: 6 } })
    await submitRestoring(sheet, async () => ({}))
    expect(sheet.renders).toBe(0)
    finish({})
    await first
    expect(sheet.renders).toBe(1)
  })
})
