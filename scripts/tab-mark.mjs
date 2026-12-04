/* global Hooks, game */
/**
 * Which tab asked for a change. A document hook's `userId` is the same in every tab its user has open,
 * and the operation's options reach each of them, so `userId === game.user.id` alone acts once per tab:
 * a user logged in twice posted every change log card twice (review #5). A pre-hook runs only on the
 * client that asks for the operation, so there this tab's mark is put in the options, and an after-hook
 * acts only on an operation carrying its own tab's mark. `chargen/core-create.mjs` and the level raise
 * (`chargen/level-fields.mjs`) keep marks of their own for the same reason.
 */
const TAB = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

/** Put this tab's mark in an operation's options (a batch shares them). */
export const markTab = options => {
  if (options && typeof options === 'object') options.pcTab ??= TAB
}

/** Whether this tab asked for the operation: its user, and its own mark. */
export const fromThisTab = (options, userId) => userId === game.user.id && options?.pcTab === TAB

/** The pre-hooks that mark this tab's Actor and Item operations. Called once, at init. */
export const registerTabMarks = () => {
  Hooks.on('preCreateActor', (_doc, _data, options) => markTab(options))
  Hooks.on('preUpdateActor', (_doc, _changed, options) => markTab(options))
  Hooks.on('preDeleteActor', (_doc, options) => markTab(options))
  Hooks.on('preCreateItem', (_doc, _data, options) => markTab(options))
  Hooks.on('preUpdateItem', (_doc, _changed, options) => markTab(options))
  Hooks.on('preDeleteItem', (_doc, options) => markTab(options))
}
