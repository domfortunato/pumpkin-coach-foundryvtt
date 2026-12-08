/* global game, ui */
/**
 * Draw again the system's cards that the chat log shows, so their buttons follow a change (a
 * switch turned, a roll owed made). Only cards drawn in the log (Foundry review #8): core's
 * `ChatLog#updateMessage` takes a visible message with no element in the log for one newly made
 * visible and posts it, at the log's foot when its neighbour is not drawn either, and the log
 * draws only its last batch. In a long chat, an old prompt or offer redrawn that way jumped down to
 * the log's foot, its buttons live. A card not drawn yet is bound when its batch is drawn; core's
 * updateMessage draws the chat popout's copy itself.
 */

/**
 * The messages of those drawn in `root` that pass `test`, each once, in the log's order. Pure but
 * for the element's own query: `messages` is anything with `get(id)`.
 * @param {Element|null} root  the chat log's element
 * @param {{get: (id: string) => object|undefined}} messages
 * @param {(message: object) => boolean} test
 */
export const drawnMessages = (root, messages, test) => {
  const out = []
  const seen = new Set()
  for (const li of root?.querySelectorAll?.('.message[data-message-id]') ?? []) {
    const id = li.dataset?.messageId
    if (!id || seen.has(id)) continue
    seen.add(id)
    const message = messages?.get(id)
    if (message && test(message)) out.push(message)
  }
  return out
}

/** Draw again every message the chat log shows that passes `test`. */
export const redrawDrawn = test => {
  for (const message of drawnMessages(ui.chat?.element, game.messages, test)) ui.chat.updateMessage(message)
}
