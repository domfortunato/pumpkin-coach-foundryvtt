/**
 * The rules of a turn over a user's tabs (turn.mjs), pure. A user's lines are kept by id, each
 * `{ key, at }`: what it is a turn at, and when its tab last refreshed it.
 */

/** The lines ahead of `id` under `key`, each `{ id, at }`: every other one there when its own write was answered. */
export const linesAhead = (lines, id, key) => Object.entries(lines ?? {})
  .filter(([other, line]) => other !== id && line?.key === key)
  .map(([other, line]) => ({ id: other, at: line.at }))

/**
 * Of the lines waited for, each `{ id, at, since }` (`since` when this tab last saw it change, by this tab's own
 * clock: two tabs' clocks need not agree), those still to wait for (`left`) and the ids of those whose tab
 * is gone (`gone`): unchanged for `goneMs`.
 */
export const linesLeft = (ahead, lines, now, goneMs) => {
  const left = []
  const gone = []
  for (const line of ahead) {
    const there = lines?.[line.id]
    if (!there) continue
    if (there.at !== line.at) left.push({ ...line, at: there.at, since: now })
    else if (now - line.since >= goneMs) gone.push(line.id)
    else left.push(line)
  }
  return { left, gone }
}
