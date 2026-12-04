/* global game */
/**
 * Setting a Princess's portrait, shared by the sheet, its Creation page and the generator (Air
 * Bladder's _setPortrait, moved out of the sheet 2026-12-04). And a portrait for a Princess made at
 * random (the maintainer's ask, 2026-12-04): the system's gallery, or the GM's folder, picks one.
 */
import { SYSTEM_PATH } from '../constants.mjs'
import { galleryToken } from './gallery.mjs'
import { randomPortrait } from './picker.mjs'

/** Whether a picture is no one's choice: none, or one of Foundry's own icons (the default mystery figure). */
export const isDefaultPortrait = img => !img || String(img).startsWith('icons/svg/')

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

/** A random portrait's data for a new Princess (her picture and her token's), or {} with none to pick. */
export const randomPortraitData = () => {
  const img = randomPortrait(null)
  return img ? { img, prototypeToken: { texture: { src: tokenFor(img) } } } : {}
}

/** Give a Princess made at random a portrait while hers is still the default; the picture set, or null. */
export const portraitIfDefault = async actor => {
  if (!actor || !isDefaultPortrait(actor.img)) return null
  const img = randomPortrait(null)
  if (img) await setPortrait(actor, img)
  return img ?? null
}
