/* global game */
/**
 * Setting a character's portrait, shared by the Princess sheet, its Creation page, the generator and the
 * plain sheet of anyone else (Air Bladder's _setPortrait, moved out of the sheet 2026-12-04). And a portrait
 * for a Princess made at random (the maintainer's ask, 2026-12-04): one of the system's gallery, never the
 * GM's folder (the user's ask, 2026-12-15).
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { galleryToken } from './gallery.mjs'
import { isDefaultPicture } from './paths.mjs'
import { randomPortrait } from './picker.mjs'

/** A picture's token: a drawing of the system's gallery brings its own round token; any other picture is its own token. */
export const tokenFor = img => galleryToken(img, SYSTEM_PATH) ?? img

/**
 * Set the portrait and the token's picture together. A token's own sheet writes its one token;
 * otherwise the prototype token follows, and so do her placed tokens still wearing the old picture,
 * one batched write per scene the user may change.
 */
export const setPortrait = async (actor, img) => {
  if (!actor || !img) return
  const token = tokenFor(img)
  if (actor.isToken) {
    await actor.update({ img })
    await actor.token?.update({ 'texture.src': token })
    return
  }
  const old = actor.prototypeToken?.texture?.src
  await actor.update({ img, 'prototypeToken.texture.src': token })
  for (const scene of game.scenes) {
    const updates = scene.tokens.filter(t => t.actorId === actor.id && t.actorLink && t.texture.src === old && t.canUserModify(game.user, 'update'))
      .map(t => ({ _id: t.id, 'texture.src': token }))
    if (updates.length) await scene.updateEmbeddedDocuments('Token', updates).catch(err => console.warn(err))
  }
}

/**
 * A random portrait's data for a new Princess (her picture and her token's), or {} with none to pick.
 * `taken`: the pictures the party's other Princesses have (One-Shot Character Mode; chargen/party-taken.mjs), skipped
 * while any other is left.
 */
export const randomPortraitData = (taken = null) => {
  const img = randomPortrait(null, taken)
  return img ? { img, prototypeToken: { texture: { src: tokenFor(img) } } } : {}
}

/** Give a Princess made at random a portrait while hers is still the default (`taken` as randomPortraitData's); the picture set, or null. */
export const portraitIfDefault = async (actor, taken = null) => {
  if (!actor || !isDefaultPicture(actor.img)) return null
  const img = randomPortrait(null, taken)
  if (img) await setPortrait(actor, img)
  return img ?? null
}
