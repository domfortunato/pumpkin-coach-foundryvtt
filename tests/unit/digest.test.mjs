// The never-overwrite rule the books' builders share (rulebook/digest.mjs buildStatus and sealedBy;
// docs/design.md, The import): what a Build does to a document it built before, and whether that
// document's digest still matches it. Fake documents with invented kitchen things; no Foundry.
import { describe, expect, test, vi } from 'vitest'
import { FLAG_SCOPE } from '../../scripts/constants.mjs'
import { buildStatus, htmlAsStored, sealedBy, storedHtml } from '../../scripts/rulebook/digest.mjs'

/** A stand-in document: its flags by scope, and the stored data toObject gives (counted). */
const fakeDoc = (flags = {}, source = { name: 'Copper Ladle', system: { slots: 1 } }) => ({
  flags,
  getFlag: (scope, key) => flags[scope]?.[key],
  toObject: vi.fn(() => structuredClone(source))
})
const built = rulebook => fakeDoc({ [FLAG_SCOPE]: { key: 'copper-ladle', rulebook } })

describe('buildStatus', () => {
  test('no document is new, and nothing is asked', () => {
    const sealed = vi.fn(() => true)
    expect(buildStatus(null, sealed)).toBe('new')
    expect(buildStatus(undefined, sealed)).toBe('new')
    expect(sealed).not.toHaveBeenCalled()
  })

  test('a document made by hand, with no rulebook flag, is kept', () => {
    const sealed = vi.fn(() => true)
    expect(buildStatus(fakeDoc(), sealed)).toBe('keep')
    expect(buildStatus(fakeDoc({ [FLAG_SCOPE]: { key: 'copper-ladle' } }), sealed)).toBe('keep')
    expect(sealed).not.toHaveBeenCalled()
  })

  test('built from the book but never sealed (a Build cut off) is built again, without asking the seal', () => {
    const sealed = vi.fn(() => false)
    expect(buildStatus(built({ built: '0.2.0', source: 'core' }), sealed)).toBe('replace')
    expect(sealed).not.toHaveBeenCalled()
  })

  test('a rulebook flag with neither digest nor build stamp is kept', () => {
    const sealed = vi.fn(() => true)
    expect(buildStatus(built({ source: 'core' }), sealed)).toBe('keep')
    expect(sealed).not.toHaveBeenCalled()
  })

  test('a sealed document is replaced while its seal matches, kept once it does not', () => {
    const doc = built({ built: '0.2.0', hash: 'abc123' })
    const sealed = vi.fn(() => true)
    expect(buildStatus(doc, sealed)).toBe('replace')
    expect(sealed).toHaveBeenCalledWith(doc)
    expect(buildStatus(doc, () => false)).toBe('keep')
  })

  test('a hash under another scope is not this system\'s seal', () => {
    const doc = fakeDoc({ 'other-system': { rulebook: { hash: 'abc123' } } })
    expect(buildStatus(doc, () => true)).toBe('keep')
  })
})

describe('sealedBy', () => {
  const nameOf = s => `n:${s.name}`
  const slotsOf = s => `s:${s.system.slots}`

  test('no digest, no match, and the stored data is never read', () => {
    const doc = built({ built: '0.2.0' })
    const digest = vi.fn(nameOf)
    expect(sealedBy(doc, digest)).toBe(false)
    expect(sealedBy(fakeDoc(), digest)).toBe(false)
    expect(digest).not.toHaveBeenCalled()
    expect(doc.toObject).not.toHaveBeenCalled()
  })

  test('each digest is given the stored data (toObject)', () => {
    const doc = built({ hash: 'n:Copper Ladle' })
    const digest = vi.fn(nameOf)
    expect(sealedBy(doc, digest)).toBe(true)
    expect(digest).toHaveBeenCalledWith({ name: 'Copper Ladle', system: { slots: 1 } })
    expect(doc.toObject).toHaveBeenCalledTimes(1)
  })

  test('the current form matches, and the older form is not worked out', () => {
    const older = vi.fn(slotsOf)
    expect(sealedBy(built({ hash: 'n:Copper Ladle' }), nameOf, older)).toBe(true)
    expect(older).not.toHaveBeenCalled()
  })

  test('an older form still counts when the current one does not match', () => {
    expect(sealedBy(built({ hash: 's:1' }), nameOf, slotsOf)).toBe(true)
  })

  test('changed since: no form matches', () => {
    expect(sealedBy(built({ hash: 'n:Tin Whisk' }), nameOf, slotsOf)).toBe(false)
    expect(sealedBy(built({ hash: 'n:Tin Whisk' }), nameOf)).toBe(false)
  })
})

describe('HTML as the server stores it', () => {
  test('a quote, an apostrophe and a no-break space read the same however they were written', () => {
    expect(storedHtml('<p>&quot;Tea&quot; &amp; Cook&#x27;s&nbsp;pot</p>')).toBe(storedHtml('<p>"Tea" &amp; Cook\'s pot</p>'))
    expect(storedHtml(null)).toBe('')
  })

  test('only the HTML fields named are read so, and nothing else changes', () => {
    const source = { name: 'Ladle', system: { description: '<p>&quot;Stir&quot;</p>', recharge: '&quot;x&quot;', weight: 1 } }
    expect(htmlAsStored(source, ['description'])).toEqual({ name: 'Ladle', system: { description: '<p>"Stir"</p>', recharge: '&quot;x&quot;', weight: 1 } })
    expect(source.system.description).toBe('<p>&quot;Stir&quot;</p>')
    expect(htmlAsStored({ name: 'Ladle', system: {} }, ['description'])).toEqual({ name: 'Ladle', system: {} })
  })
})
