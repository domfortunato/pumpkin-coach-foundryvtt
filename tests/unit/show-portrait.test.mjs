import { describe, expect, test } from 'vitest'
import { mayShowPortrait } from '../../scripts/portraits/show.mjs'

// Show to all (portraits/show.mjs): who may show the picture of a character or an item, Base Knavery's rule.
describe('who may show a portrait to all', () => {
  const blank = 'icons/svg/mystery-man.svg'
  const owner = { id: 'cook', isGM: false }
  const guest = { id: 'guest', isGM: false }
  const gm = { id: 'gm', isGM: true }
  const actor = (img, owners = ['cook']) => ({ img, testUserPermission: (user, level) => level === 'OWNER' && owners.includes(user.id) })

  test('a Game Master on any character, an owner on theirs, no one else', () => {
    const ladle = actor('kitchen/spoons/ladle.webp')
    expect(mayShowPortrait(ladle, gm, blank)).toBe(true)
    expect(mayShowPortrait(ladle, owner, blank)).toBe(true)
    expect(mayShowPortrait(ladle, guest, blank)).toBe(false)
    expect(mayShowPortrait(ladle, null, blank)).toBe(false)
  })

  test("never with no picture or Foundry's blank one", () => {
    for (const img of ['', null, undefined, blank]) {
      expect(mayShowPortrait(actor(img), gm, blank)).toBe(false)
      expect(mayShowPortrait(actor(img), owner, blank)).toBe(false)
    }
    expect(mayShowPortrait(null, gm, blank)).toBe(false)
  })

  test("any other of core's icons may be shown, as Base Knavery allows", () => {
    expect(mayShowPortrait(actor('icons/svg/skull.svg'), gm, blank)).toBe(true)
  })

  test("an item by its owner's rule, never with its own blank picture, the bag", () => {
    class Thing {
      static DEFAULT_ICON = 'icons/svg/item-bag.svg'
      constructor (img) { this.img = img }
      testUserPermission (user, level) { return level === 'OWNER' && user.id === 'cook' }
    }
    const ladle = new Thing('kitchen/spoons/ladle.webp')
    expect(mayShowPortrait(ladle, gm)).toBe(true)
    expect(mayShowPortrait(ladle, owner)).toBe(true)
    expect(mayShowPortrait(ladle, guest)).toBe(false)
    expect(mayShowPortrait(new Thing(Thing.DEFAULT_ICON), gm)).toBe(false)
    expect(mayShowPortrait(new Thing(Thing.DEFAULT_ICON), owner)).toBe(false)
  })
})
