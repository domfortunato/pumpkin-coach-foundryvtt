// The offer's states and who may do what, over invented names.
import { expect, test } from 'vitest'
import { REFUSALS, STATES, accepted, cancelled, declined, giftData, judgeAnswer, judgeDone, landingData, lapsed, newOffer, offerButtons, orderTargets, reopened, settled, stackOnto, stackableSource } from '../../scripts/give/offer-state.mjs'

const offer = () => newOffer({ giverUuid: 'Actor.g', targetUuid: 'Actor.t', itemId: 'i1', item: { name: 'Tin cup', img: 'cup.png', slots: '1' } })

test('a new offer is open and names its parts', () => {
  expect(offer()).toEqual({ state: 'open', giverUuid: 'Actor.g', targetUuid: 'Actor.t', itemId: 'i1', item: { name: 'Tin cup', img: 'cup.png', slots: 1 }, acceptorId: null })
  expect(newOffer({ giverUuid: 'a', targetUuid: 'b', itemId: 'c' }).item).toEqual({ name: '', img: null, slots: 0 })
  expect(STATES).toEqual(['open', 'accepted', 'settled', 'declined', 'cancelled', 'lapsed'])
  expect(REFUSALS).toEqual(['answered', 'busy', 'notYours', 'targetGone', 'lapsed', 'off'])
})

test('the transitions keep everything but the state and the acceptor', () => {
  const o = offer()
  const a = accepted(o, 'u2')
  expect(a).toMatchObject({ state: 'accepted', acceptorId: 'u2', itemId: 'i1' })
  expect(settled(a).state).toBe('settled')
  expect(reopened(a)).toMatchObject({ state: 'open', acceptorId: null })
  expect(declined(o).state).toBe('declined')
  expect(cancelled(o).state).toBe('cancelled')
  expect(lapsed(o).state).toBe('lapsed')
  for (const s of [a, settled(a), reopened(a), declined(o), cancelled(o), lapsed(o)]) expect(STATES).toContain(s.state)
  expect(o.state).toBe('open')
})

test('the buttons: answer for the target\'s owner or the GM on a card whose author owns the giver; cancel for the author or the GM', () => {
  const o = offer()
  expect(offerButtons(o, { ownsTarget: true, authorOwnsGiver: true })).toEqual({ accept: true, decline: true, cancel: false })
  expect(offerButtons(o, { isGM: true, authorOwnsGiver: true })).toEqual({ accept: true, decline: true, cancel: true })
  expect(offerButtons(o, { isAuthor: true, authorOwnsGiver: true })).toEqual({ accept: false, decline: false, cancel: true })
  expect(offerButtons(o, { isAuthor: true, ownsTarget: true, authorOwnsGiver: true })).toEqual({ accept: true, decline: true, cancel: true })
  // A crafted card: its author does not own the giver, so no one can accept it, not even the GM
  expect(offerButtons(o, { isGM: true, ownsTarget: true, authorOwnsGiver: false })).toEqual({ accept: false, decline: false, cancel: true })
  expect(offerButtons(o, { authorOwnsGiver: true })).toEqual({ accept: false, decline: false, cancel: false })
  for (const s of [settled(o), declined(o), cancelled(o), lapsed(o)]) {
    expect(offerButtons(s, { isGM: true, isAuthor: true, ownsTarget: true, authorOwnsGiver: true })).toEqual({ accept: false, decline: false, cancel: false })
  }
  // An offer stuck in "accepted" can be taken back by its author or the GM, and answered by no one
  const stuck = accepted(o, 'u')
  expect(offerButtons(stuck, { isGM: true, isAuthor: true, ownsTarget: true, authorOwnsGiver: true })).toEqual({ accept: false, decline: false, cancel: true })
  expect(offerButtons(stuck, { ownsTarget: true, authorOwnsGiver: true })).toEqual({ accept: false, decline: false, cancel: false })
  // With giving turned off, no one answers; the author or the GM can still take it back
  expect(offerButtons(o, { isGM: true, ownsTarget: true, authorOwnsGiver: true, enabled: false })).toEqual({ accept: false, decline: false, cancel: true })
  expect(offerButtons(o, { ownsTarget: true, authorOwnsGiver: true, enabled: false })).toEqual({ accept: false, decline: false, cancel: false })
  expect(offerButtons(null, { isGM: true })).toEqual({ accept: false, decline: false, cancel: false })
})

test('only an item bought, given or made by hand takes one more of the same; a creation step\'s never', () => {
  for (const s of [undefined, null, '', 'market', 'given']) expect(stackableSource(s), String(s)).toBe(true)
  for (const s of ['kit', 'purse', 'weapon', 'armor', 'gift', 'clothing']) expect(stackableSource(s), s).toBe(false)
})

test('one more of the same stacks onto a thing of the same kind, name and picture, bought, given or her own', () => {
  const scope = 'pumpkin-coach'
  const cup = { name: 'Tin cup', type: 'item', img: 'cup.png', flags: { [scope]: { source: 'given' } } }
  const own = { name: 'Copper kettle', type: 'item', img: 'kettle.png' }
  const spoon = { name: 'Wooden spoon', type: 'item', img: 'spoon.png', flags: { [scope]: { source: 'market' } } }
  const items = [own, cup, spoon]
  expect(stackOnto(items, { name: 'Tin cup', type: 'item', img: 'cup.png' }, { scope })).toBe(cup)
  // Case and outer spaces aside
  expect(stackOnto(items, { name: '  tin CUP ', type: 'item', img: 'cup.png' }, { scope })).toBe(cup)
  expect(stackOnto(items, { name: 'Copper kettle', type: 'item', img: 'kettle.png' }, { scope })).toBe(own)
  expect(stackOnto(items, { name: 'Wooden spoon', type: 'item', img: 'spoon.png' }, { scope })).toBe(spoon)
  expect(stackOnto(items, { name: 'Pepper mill', type: 'item', img: 'mill.png' }, { scope })).toBeNull()
  expect(stackOnto([], { name: 'Tin cup', type: 'item', img: 'cup.png' }, { scope })).toBeNull()
  expect(stackOnto(null, { name: 'Tin cup', type: 'item', img: 'cup.png' }, { scope })).toBeNull()
  expect(stackOnto(items, null, { scope })).toBeNull()
})

test('nothing stacks across a picture or a kind, onto the coins or a creation step\'s, with uses on either side, or as a goodie', () => {
  const scope = 'pumpkin-coach'
  const incoming = { name: 'Tin cup', type: 'item', img: 'cup.png' }
  const one = item => stackOnto([{ name: 'Tin cup', type: 'item', img: 'cup.png', ...item }], incoming, { scope })
  expect(one({})).not.toBeNull()
  expect(one({ img: 'mug.png' })).toBeNull()
  expect(one({ type: 'feature' })).toBeNull()
  expect(one({ flags: { [scope]: { coins: true } } })).toBeNull()
  for (const source of ['kit', 'purse', 'gift']) expect(one({ flags: { [scope]: { source } } }), source).toBeNull()
  // A consumable on her side, or arriving: each one is a thing of its own
  expect(one({ flags: { [scope]: { uses: { value: 1, max: 3 } } } })).toBeNull()
  const withUses = { ...incoming, flags: { [scope]: { uses: { value: 2, max: 3 } } } }
  expect(stackOnto([{ name: 'Tin cup', type: 'item', img: 'cup.png' }], withUses, { scope })).toBeNull()
  // A goodie arriving keeps its own roll
  const goodie = { ...incoming, system: { goodie: { dice: 2, sum: 7 } } }
  expect(stackOnto([{ name: 'Tin cup', type: 'item', img: 'cup.png' }], goodie, { scope })).toBeNull()
})

test('a thing lands as a copy flagged with its source: no id or place in a list, never the coins flag or a "where" note, its equipped tick as it was', () => {
  const scope = 'pumpkin-coach'
  const linked = { _id: 'w1', name: 'Copper ladle', type: 'item', img: 'ladle.png', sort: 900, system: { quantity: 3, equipped: true }, flags: { [scope]: { source: 'kit', coins: true, droppedAt: 'by the oven', extra: 1 }, core: { x: 1 } } }
  expect(landingData(linked, { scope, source: 'market' })).toEqual({ name: 'Copper ladle', type: 'item', img: 'ladle.png', sort: 0, system: { quantity: 3, equipped: true }, flags: { [scope]: { source: 'market', extra: 1 }, core: { x: 1 } } })
  expect(linked).toMatchObject({ _id: 'w1', sort: 900, flags: { [scope]: { source: 'kit', coins: true, droppedAt: 'by the oven' } } })
  // Given or moved unless told otherwise; all items are always equipped, so the tick is never changed.
  expect(landingData({ name: 'Whisk', system: { equipped: false } }, { scope })).toEqual({ name: 'Whisk', sort: 0, system: { equipped: false }, flags: { [scope]: { source: 'given' } } })
})

test('the giver judges an answer: in order, the author, the state, a busy offer, the target, the sender, the item', () => {
  const o = offer()
  const ok = { authorOwnsGiver: true, targetExists: true, senderIsGM: false, senderOwnsTarget: true, inFlightBy: null, itemExists: true }
  expect(judgeAnswer(o, 'u2', ok)).toEqual({ ok: true })
  expect(judgeAnswer(o, 'u2', { ...ok, senderOwnsTarget: false, senderIsGM: true })).toEqual({ ok: true })
  expect(judgeAnswer(o, 'u2', { ...ok, authorOwnsGiver: false })).toEqual({ refusal: 'notYours' })
  expect(judgeAnswer(accepted(o, 'u3'), 'u2', ok)).toEqual({ refusal: 'answered' })
  expect(judgeAnswer(settled(o), 'u2', ok)).toEqual({ refusal: 'answered' })
  expect(judgeAnswer(o, 'u2', { ...ok, inFlightBy: 'u3' })).toEqual({ refusal: 'busy' })
  expect(judgeAnswer(o, 'u2', { ...ok, inFlightBy: 'u2' })).toEqual({ ok: true })
  expect(judgeAnswer(o, 'u2', { ...ok, targetExists: false })).toEqual({ refusal: 'targetGone' })
  expect(judgeAnswer(o, 'u2', { ...ok, senderOwnsTarget: false })).toEqual({ refusal: 'notYours' })
  expect(judgeAnswer(o, 'u2', { ...ok, itemExists: false })).toEqual({ refusal: 'lapsed' })
  expect(judgeAnswer(null, 'u2', ok)).toEqual({ refusal: 'notYours' })
})

test('only the user whose acceptance is in hand may say it is done', () => {
  const o = offer()
  expect(judgeDone(accepted(o, 'u2'), 'u2')).toEqual({ ok: true })
  expect(judgeDone(accepted(o, 'u2'), 'u3')).toEqual({ refusal: 'notYours' })
  expect(judgeDone(o, 'u2')).toEqual({ refusal: 'answered' })
  expect(judgeDone(settled(accepted(o, 'u2')), 'u2')).toEqual({ refusal: 'answered' })
  expect(judgeDone(null, 'u2')).toEqual({ refusal: 'answered' })
})

test('the targets: the Princesses with a player first, each group by name', () => {
  const sorted = orderTargets([
    { name: 'Zia', hasPlayerOwner: false }, { name: 'Bea', hasPlayerOwner: true }, { name: 'Ann', hasPlayerOwner: false }, { name: 'Cal', hasPlayerOwner: true }
  ])
  expect(sorted.map(t => t.name)).toEqual(['Bea', 'Cal', 'Ann', 'Zia'])
  expect(orderTargets(null)).toEqual([])
})

test('the gift is one of the item, without its id, flagged as given, never the coins', () => {
  const raw = { _id: 'abc', name: 'Tin cup', type: 'item', sort: 500, system: { quantity: 4, weight: 1 }, flags: { 'pumpkin-coach': { source: 'kit', coins: true }, other: { x: 1 } } }
  const gift = giftData(raw, { scope: 'pumpkin-coach', type: 'item' })
  expect(gift).toEqual({ name: 'Tin cup', type: 'item', sort: 0, system: { quantity: 1, weight: 1 }, flags: { 'pumpkin-coach': { source: 'given' }, other: { x: 1 } } })
  expect(raw.system.quantity).toBe(4)
  expect(giftData({ name: 'x', type: 'feature' }, { scope: 'pumpkin-coach', type: 'item' })).toBeNull()
  expect(giftData(null, { scope: 'pumpkin-coach', type: 'item' })).toBeNull()
  expect(giftData({ name: 'Bare', type: 'item' }, { scope: 'pumpkin-coach', type: 'item' })).toEqual({ name: 'Bare', type: 'item', sort: 0, system: { quantity: 1 }, flags: { 'pumpkin-coach': { source: 'given' } } })
})
