// The cards drawn again are only those the chat log shows (chat/redraw.mjs; Foundry review #8).
import { expect, test } from 'vitest'
import { drawnMessages } from '../../scripts/chat/redraw.mjs'

/** A stand-in log: its message elements' ids, in order, answered to the one query the rule asks. */
const logOf = ids => ({
  querySelectorAll: selector => selector === '.message[data-message-id]' ? ids.map(id => ({ dataset: { messageId: id } })) : []
})
const messagesOf = list => new Map(list.map(m => [m.id, m]))

test('only the messages drawn in the log are drawn again, each once, in its order, and only those that pass', () => {
  const all = messagesOf([{ id: 'teapot', offer: true }, { id: 'kettle', offer: true }, { id: 'ladle', offer: false }, { id: 'whisk', offer: true }])
  // The kettle's card is too old for the log's batch: it is not drawn, so it is left to its batch.
  const shown = drawnMessages(logOf(['ladle', 'teapot', 'whisk', 'teapot']), all, m => m.offer)
  expect(shown.map(m => m.id)).toEqual(['teapot', 'whisk'])
})

test('a log not drawn yet, an element with no id, or one whose message is gone draws nothing again', () => {
  const all = messagesOf([{ id: 'teapot' }])
  expect(drawnMessages(null, all, () => true)).toEqual([])
  expect(drawnMessages(logOf(['', 'saucer']), all, () => true)).toEqual([])
})
