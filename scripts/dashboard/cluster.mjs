/**
 * Where the Party page's Place button puts each token (party-tools.mjs placeParty): Air Bladder's
 * encounter cluster (encounters.js clusterOffset), ported. Pure, so it is tested in Node.
 */

/** The first sixteen cells, in grid steps from the middle: the middle, then round it, then a second ring. */
export const CLUSTER_OFFSETS = Object.freeze([
  [0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1], [-1, 1], [1, -1], [-1, -1],
  [2, 0], [0, 2], [2, 1], [1, 2], [-2, 0], [0, -2], [2, 2]
])

/**
 * The cell for the n-th token: the sixteen above first, then every other cell of ring 2, ring 3 and
 * outward, each cell once (Air Bladder's review #34: scaling the sixteen by a ring number put the
 * seventeenth token on the first).
 */
export const clusterOffset = (() => {
  const cells = [...CLUSTER_OFFSETS]
  const used = new Set(cells.map(([x, y]) => `${x},${y}`))
  let ring = 2
  return n => {
    while (cells.length <= n) {
      for (let y = -ring; y <= ring; y++) {
        for (let x = -ring; x <= ring; x++) {
          if (Math.max(Math.abs(x), Math.abs(y)) !== ring || used.has(`${x},${y}`)) continue
          used.add(`${x},${y}`)
          cells.push([x, y])
        }
      }
      ring += 1
    }
    return cells[n]
  }
})()

/**
 * The first `count` cells of the cluster that `taken` does not refuse (a cell another token stands on),
 * in the cluster's order: one change from Air Bladder's, whose encounters land on whatever is there.
 * Gives up looking past `limit` cells, keeping what it found.
 * @param {number} count
 * @param {(offset: number[]) => boolean} taken
 * @returns {number[][]}
 */
export const freeCells = (count, taken = () => false, limit = 2000) => {
  const out = []
  for (let n = 0; out.length < count && n < limit; n++) {
    const cell = clusterOffset(n)
    if (!taken(cell)) out.push(cell)
  }
  return out
}

/**
 * Who the Place button puts down: the Princesses in marching order, then the folder's others by name,
 * leaving out anyone with a token on the scene already.
 * @param {{id: string}[]} ordered   everyone in the Party folder, in the order they are placed
 * @param {Iterable<string>} onScene  the actor ids of the scene's tokens
 */
export const toPlace = (ordered, onScene) => {
  const there = new Set(onScene)
  return ordered.filter(a => !there.has(a.id))
}
