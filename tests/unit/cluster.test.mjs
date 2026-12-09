// Where the Party page's Place button puts tokens (dashboard/cluster.mjs; Air Bladder's encounter cluster).
import { expect, test } from 'vitest'
import { CLUSTER_OFFSETS, clusterOffset, freeCells, overlapsToken, toPlace } from '../../scripts/dashboard/cluster.mjs'

test('the cluster opens with the sixteen cells, the middle first, then every cell of the outer rings once', () => {
  for (const [n, cell] of CLUSTER_OFFSETS.entries()) expect(clusterOffset(n)).toEqual(cell)
  const cells = Array.from({ length: 49 }, (_, n) => clusterOffset(n))
  // Seven by seven: rings 0 to 3, each cell once.
  expect(new Set(cells.map(c => c.join())).size).toBe(49)
  expect(cells.every(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) <= 3)).toBe(true)
  expect(clusterOffset(25)).toBeDefined()
})

test('a cell another token stands on is passed over, the order kept', () => {
  expect(freeCells(3)).toEqual([[0, 0], [1, 0], [0, 1]])
  const taken = new Set(['0,0', '0,1'])
  expect(freeCells(3, ([x, y]) => taken.has(`${x},${y}`))).toEqual([[1, 0], [1, 1], [-1, 0]])
  // Nothing free within the limit: what was found is kept.
  expect(freeCells(2, () => true, 10)).toEqual([])
})

// A gridless scene has no cells: a square is taken when it overlaps a token (Foundry review #10).
test('on a gridless scene, a square overlapping a token is taken; one beside it, edge to edge, is free', () => {
  const size = 100
  const tokens = [{ x: 1000, y: 1000, width: 1, height: 1 }, { x: 1300, y: 1000, width: 2, height: 2 }]
  // Off the grid's steps, half over the first token.
  expect(overlapsToken({ x: 1050, y: 1050 }, size, tokens)).toBe(true)
  // Edge to edge with it, to its right and below: free.
  expect(overlapsToken({ x: 1100, y: 1000 }, size, tokens)).toBe(false)
  expect(overlapsToken({ x: 1000, y: 1100 }, size, tokens)).toBe(false)
  // Under the far corner of the two-by-two token.
  expect(overlapsToken({ x: 1450, y: 1150 }, size, tokens)).toBe(true)
  expect(overlapsToken({ x: 1500, y: 1200 }, size, tokens)).toBe(false)
  expect(overlapsToken({ x: 0, y: 0 }, size, [])).toBe(false)
  // With freeCells: the middle and the cell to its right are under tokens, so the cluster goes on.
  const middle = { x: 1000, y: 1000 }
  const at = ([dx, dy]) => ({ x: middle.x + dx * size, y: middle.y + dy * size })
  const placed = [{ x: 1010, y: 990, width: 1, height: 1 }, { x: 1150, y: 1000, width: 1, height: 1 }]
  expect(freeCells(2, cell => overlapsToken(at(cell), size, placed))).toEqual([[0, 1], [1, 1]])
})

test('anyone with a token on the scene already is left out, the order kept', () => {
  const party = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  expect(toPlace(party, ['b', 'x'])).toEqual([{ id: 'a' }, { id: 'c' }])
  expect(toPlace(party, [])).toEqual(party)
  expect(toPlace(party, new Set(['a', 'b', 'c']))).toEqual([])
})
