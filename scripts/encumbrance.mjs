/**
 * Encumbrance (core printed page 34; the maintainer's ask, 2026-12-04), as pure rules with no Foundry:
 * her RESOLVE is how many things she may carry; carrying more makes her Weary while she travels, and
 * she may never carry more than double her RESOLVE. What a thing counts is its `weight` times its
 * quantity (system-fields.mjs slotsOf), over her things and her spells; her features count nothing.
 *
 * The maintainer's rulings (2026-12-04): the load ticks the stored Weary, and unticks it again only
 * when the load ticked it (a flag says so), so a Weary from anything else stays; past double her
 * RESOLVE the sheet and the writing client warn, and nothing is ever refused.
 */
import { ITEM_TYPES, slotsOf } from './system-fields.mjs'

/** The flag that says the load ticked her Weary. */
export const WEARY_FLAG = 'wearyFromLoad'

const CARRIED = [ITEM_TYPES.gear, ITEM_TYPES.spell]

/** What she carries: the count of every thing and spell of hers (anything with `type` and `system`). */
export const loadOf = items => [...(items ?? [])].reduce((n, i) => n + (CARRIED.includes(i?.type) ? slotsOf(i.system) : 0), 0)

/**
 * Her load against her RESOLVE: `limit` her RESOLVE, `max` double it, `over` past the limit (Weary
 * while she travels), `overloaded` past double; `tone` 'alert' when overloaded, 'warn' when over.
 */
export const loadState = (load, resolve) => {
  const n = Number(load) || 0
  const limit = Math.max(0, Math.trunc(Number(resolve) || 0))
  const max = 2 * limit
  const over = n > limit
  const overloaded = n > max
  return { load: n, limit, max, over, overloaded, tone: overloaded ? 'alert' : over ? 'warn' : '' }
}

/**
 * Whether a change made her carry more against her RESOLVE: her load went up or her limit down. With
 * no load from before (a Princess just made), it did.
 */
export const heavier = (before, after) => !before || after.load > before.load || after.limit < before.limit

/**
 * What a change of her load does to her Weary: `{ weary, fromLoad }` to write (a `fromLoad` of null
 * clears the flag), or null when nothing changes.
 * - Over her limit and not Weary, and the change made her `heavier`: Weary, marked as the load's. A
 *   Weary cleared by hand, Rest or Picnic while she is over stays cleared through a change that adds
 *   no weight (a weightless thing, or one put down): the maintainer's pick, 2026-12-04.
 * - Back within it, Weary by the load: no longer Weary, the mark cleared.
 * - Not Weary but still marked (cleared by hand, by Rest, or by Picnic): the mark cleared.
 * A Weary ticked by hand while she is over carries no mark, so getting lighter never unticks it.
 */
export const wearyChange = ({ over, weary, fromLoad, heavier = true }) => {
  if (over && !weary && heavier) return { weary: true, fromLoad: true }
  if (!over && weary && fromLoad) return { weary: false, fromLoad: null }
  if (!weary && fromLoad) return { fromLoad: null }
  return null
}

/** Whether a change made her overloaded where she was not before, or more so. */
export const newlyOverloaded = (before, after) => Boolean(after?.overloaded && (!before || after.load > before.load || after.max < before.max))
