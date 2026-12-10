// Where the Party page's Place button puts tokens (dashboard/cluster.mjs; Air Bladder's encounter cluster).
import { expect, test } from 'vitest'
import { CLUSTER_OFFSETS, clusterOffset, cornerAnchor, cornerOffset, freeCells, insideRect, overlapsToken, toPlace } from '../../scripts/dashboard/cluster.mjs'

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

// The Place button near the top right of the screen (the user's ask, 2026-12-10): the party grows from a corner.
test('from a corner: the corner first, then ring by ring left of it and below it, each cell once', () => {
  expect(Array.from({ length: 9 }, (_, n) => cornerOffset(n))).toEqual([
    [0, 0], [-1, 0], [-1, 1], [0, 1], [-2, 0], [-2, 1], [-2, 2], [-1, 2], [0, 2]
  ])
  // Six rings: a seven by seven square, every cell left of the corner's column and below its row.
  const cells = Array.from({ length: 49 }, (_, n) => cornerOffset(n))
  expect(new Set(cells.map(c => c.join())).size).toBe(49)
  expect(cells.every(([x, y]) => x <= 0 && x >= -6 && y >= 0 && y <= 6)).toBe(true)
  // Ring by ring: no cell comes before one of a ring nearer the corner.
  const rings = cells.map(([x, y]) => Math.max(-x, y))
  expect(rings.every((r, i) => i === 0 || r >= rings[i - 1])).toBe(true)
})

test('from a corner, a cell another token stands on is passed over too', () => {
  expect(freeCells(3, () => false, 2000, cornerOffset)).toEqual([[0, 0], [-1, 0], [-1, 1]])
  const taken = new Set(['0,0', '-1,1'])
  expect(freeCells(3, ([x, y]) => taken.has(`${x},${y}`), 2000, cornerOffset)).toEqual([[-1, 0], [0, 1], [-2, 0]])
})

test("the corner's first token stands with its top right at the view's corner, held inside the scene", () => {
  const rect = { x: 500, y: 400, width: 2000, height: 1500 }
  const size = 100
  // The view's corner inside the scene: on a grid, a point in the cell whose token's top-right corner is
  // at the view's corner or within a cell left of and below it; gridless, the token's own top left.
  expect(cornerAnchor({ corner: { x: 1830, y: 650 }, size, rect })).toEqual({ x: 1730, y: 749 })
  expect(cornerAnchor({ corner: { x: 1830, y: 650 }, size, rect, gridless: true })).toEqual({ x: 1730, y: 650 })
  // Zoomed out past the scene's top right: its own top-right cell.
  expect(cornerAnchor({ corner: { x: 4000, y: -300 }, size, rect })).toEqual({ x: 2400, y: 400 })
  // A view far left of and below the scene (panned off it): its bottom-left cell, never outside.
  expect(cornerAnchor({ corner: { x: 0, y: 9000 }, size, rect })).toEqual({ x: 500, y: 1800 })
})

// Foundry review #12: only the first token was held inside, and the party could grow off the scene.
test("the corner is held far enough from the scene's left and bottom edges for the whole party", () => {
  const rect = { x: 500, y: 400, width: 2000, height: 1500 }
  const size = 100
  // Five tokens fill rings 0 to 2 at most (nine cells): two cells of room to the left, three rows down.
  expect(cornerAnchor({ corner: { x: 0, y: 9000 }, size, rect, count: 5 })).toEqual({ x: 700, y: 1600 })
  expect(cornerAnchor({ corner: { x: 0, y: 9000 }, size, rect, count: 9 })).toEqual({ x: 700, y: 1600 })
  expect(cornerAnchor({ corner: { x: 0, y: 9000 }, size, rect, count: 10 })).toEqual({ x: 800, y: 1500 })
  // A corner with room already is where it was.
  expect(cornerAnchor({ corner: { x: 1830, y: 650 }, size, rect, count: 9 })).toEqual({ x: 1730, y: 749 })
  // Every cell of those rings, from the held corner, inside the scene.
  const at = cornerAnchor({ corner: { x: 0, y: 9000 }, size, rect, count: 9 })
  const cells = freeCells(9, () => false, 2000, cornerOffset)
  expect(cells.every(([dx, dy]) => insideRect({ x: at.x + dx * size, y: at.y + dy * size }, size, rect))).toBe(true)
  // A scene narrower and shorter than the party: held at its right and top edges, never past them.
  const small = { x: 0, y: 0, width: 200, height: 200 }
  expect(cornerAnchor({ corner: { x: 5000, y: -50 }, size, rect: small, count: 16 })).toEqual({ x: 100, y: 0 })
})

test('a square is inside the scene only when it lies wholly within it', () => {
  const rect = { x: 500, y: 400, width: 2000, height: 1500 }
  expect(insideRect({ x: 500, y: 400 }, 100, rect)).toBe(true)
  expect(insideRect({ x: 2400, y: 1800 }, 100, rect)).toBe(true)
  expect(insideRect({ x: 2401, y: 1800 }, 100, rect)).toBe(false)
  expect(insideRect({ x: 499, y: 400 }, 100, rect)).toBe(false)
  expect(insideRect({ x: 500, y: 1801 }, 100, rect)).toBe(false)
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
