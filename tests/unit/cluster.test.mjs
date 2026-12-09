// Where the Party page's Place button puts tokens (dashboard/cluster.mjs; Air Bladder's encounter cluster).
import { expect, test } from 'vitest'
import { CLUSTER_OFFSETS, clusterOffset, freeCells, toPlace } from '../../scripts/dashboard/cluster.mjs'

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

test('anyone with a token on the scene already is left out, the order kept', () => {
  const party = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  expect(toPlace(party, ['b', 'x'])).toEqual([{ id: 'a' }, { id: 'c' }])
  expect(toPlace(party, [])).toEqual(party)
  expect(toPlace(party, new Set(['a', 'b', 'c']))).toEqual([])
})
