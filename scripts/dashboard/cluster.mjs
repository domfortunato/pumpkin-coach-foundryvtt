/**
 * Where the Party page's Place button puts each token (party-tools.mjs placeParty): Air Bladder's
 * encounter cluster (encounters.js clusterOffset), ported, and the corner the party grows from near the
 * top right of the Game Master's view (the user's ask, 2026-12-10). Pure, so it is tested in Node.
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
 * The cell for the n-th token of a party grown from a corner (the user's ask, 2026-12-10: the Place
 * button near the top right of the screen): the corner first, then ring by ring the cells that lie left
 * of it and below it, so the party stays on the screen. Each ring is walked down its left side, from the
 * corner's row, then along its foot towards the corner's column; each cell once.
 */
export const cornerOffset = (() => {
  const cells = [[0, 0]]
  let ring = 1
  return n => {
    while (cells.length <= n) {
      for (let y = 0; y <= ring; y++) cells.push([-ring, y])
      for (let x = 1 - ring; x <= 0; x++) cells.push([x, ring])
      ring += 1
    }
    return cells[n]
  }
})()

/**
 * Where the party grown from a corner starts (cornerOffset): the top-left point of the first token's
 * square, its top-right corner at `corner` (the top right of the Game Master's view, in canvas pixels)
 * or just inside it, held inside `rect` (the scene's rectangle), so a view zoomed out past the scene's
 * edge keeps the party on the scene. On a grid it is a point in the cell the token takes, whose
 * top-left lies at most a cell left of and below the corner; gridless, it is the token's top-left.
 * Held far enough from the scene's left and bottom edges for the rings `count` tokens fill (Foundry
 * review #12: only the first token was held inside, and the rest could grow off the scene), as far as
 * the scene is wide and tall enough.
 * @param {{ corner: {x: number, y: number}, size: number, rect: {x: number, y: number, width: number, height: number}, gridless?: boolean, count?: number }} at
 * @returns {{x: number, y: number}}
 */
export const cornerAnchor = ({ corner, size, rect, gridless = false, count = 1 }) => {
  // n tokens fill the corner's rings 0 to R, (R + 1)² cells, when nothing is in the way.
  const rings = Math.max(0, Math.ceil(Math.sqrt(Math.max(1, count))) - 1)
  const top = gridless ? corner.y : corner.y + size - 1
  const right = rect.x + rect.width - size
  const left = Math.min(right, rect.x + rings * size)
  const bottom = Math.max(rect.y, rect.y + rect.height - (rings + 1) * size)
  return {
    x: Math.max(left, Math.min(right, corner.x - size)),
    y: Math.max(rect.y, Math.min(bottom, top))
  }
}

/** Whether the square of `size` pixels at `point` (its top-left corner) lies wholly inside `rect`. */
export const insideRect = (point, size, rect) =>
  point.x >= rect.x && point.y >= rect.y && point.x + size <= rect.x + rect.width && point.y + size <= rect.y + rect.height

/**
 * The first `count` cells that `taken` does not refuse (a cell another token stands on), in the order
 * `offset` gives (the ring cluster round a middle by default, cornerOffset for a corner): one change
 * from Air Bladder's, whose encounters land on whatever is there. Gives up looking past `limit` cells,
 * keeping what it found.
 * @param {number} count
 * @param {(offset: number[]) => boolean} taken
 * @param {number} [limit]
 * @param {(n: number) => number[]} [offset]
 * @returns {number[][]}
 */
export const freeCells = (count, taken = () => false, limit = 2000, offset = clusterOffset) => {
  const out = []
  for (let n = 0; out.length < count && n < limit; n++) {
    const cell = offset(n)
    if (!taken(cell)) out.push(cell)
  }
  return out
}

/**
 * On a gridless scene, whether the square of `size` pixels at `point` (its top-left corner) overlaps a
 * token already there: `tokens` their top-left corners in pixels and their sizes in grid units, as a
 * TokenDocument has them. A gridless scene has no cells to compare (Foundry review #10).
 * @param {{x: number, y: number}} point
 * @param {number} size
 * @param {Iterable<{x: number, y: number, width: number, height: number}>} tokens
 */
export const overlapsToken = (point, size, tokens) => {
  for (const t of tokens) {
    const w = (Number(t.width) || 1) * size
    const h = (Number(t.height) || 1) * size
    if (point.x < t.x + w && t.x < point.x + size && point.y < t.y + h && t.y < point.y + size) return true
  }
  return false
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
