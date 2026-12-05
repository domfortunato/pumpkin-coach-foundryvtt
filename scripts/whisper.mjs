/* global game */
/**
 * Whom a card may be whispered to. Core refuses a whispered message from a user whose role lacks
 * MESSAGE_WHISPER unless every recipient is a GM or the user (BaseChatMessage's whisper rule), so
 * such a user's cards go to the GMs and the user alone; other owners do not see them.
 * The user is always a recipient: an empty list would make the card public.
 */

/** The pure rule: the recipients kept, the user first among them. */
export const whisperable = (ids, { selfId, isGM, mayWhisper }) => {
  const out = new Set([selfId])
  for (const id of ids) if (mayWhisper || isGM(id)) out.add(id)
  return [...out]
}

/** The recipients this user may whisper to, of `ids`. */
export const whisperTo = ids => whisperable(ids, {
  selfId: game.user.id,
  isGM: id => Boolean(game.users.get(id)?.isGM),
  mayWhisper: game.user.can('MESSAGE_WHISPER')
})

/** The GMs and her owners, within core's whisper rule. */
export const whisperToOwners = actor => whisperTo(game.users.filter(u => u.isGM || actor.testUserPermission(u, 'OWNER')).map(u => u.id))
