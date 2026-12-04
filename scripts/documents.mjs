/* global foundry */
import { RANDOM_MONSTER, folderIdOf, makeRandomMonster, monsterTablesReady } from './monsters/random-monster.mjs'
/**
 * The system's Actor and Item. Little is theirs: the data is the models' (data/models.mjs), the
 * acts are the sheets'. A roll formula reads the document's system data as prepared (a Princess's
 * Armor is worked out from what she wears, never stored: review #5), an item's also its owner's as
 * `@actor`.
 */
export class PumpkinActor extends foundry.documents.Actor {
  /** A Princess's token is her own: linked, so a change on the canvas is a change to her. */
  async _preCreate (data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false
    if (this.type === 'character' && data.prototypeToken?.actorLink === undefined) {
      this.updateSource({ 'prototypeToken.actorLink': true })
    }
  }

  /**
   * A Random Monster is never stored: one made for the world is an ordinary character, rolled and
   * returned here, so core's Create Actor dialog gets a document whose sheet it can render
   * (monsters/random-monster.mjs). Every other creation is core's.
   */
  static async create (data = {}, operation = {}) {
    if (!Array.isArray(data) && data?.type === RANDOM_MONSTER && !operation.pack && !operation.parent) {
      return makeRandomMonster({ name: data.name ?? '', folder: folderIdOf(data.folder), render: operation.renderSheet !== false })
    }
    return super.create(data, operation)
  }

  /** Create Actor offers a Random Monster only where one can be made: in the world, its tables built. */
  static async createDialog (data = {}, createOptions = {}, dialogOptions = {}, renderOptions = {}) {
    if (createOptions.pack || createOptions.parent || !monsterTablesReady()) {
      const types = (dialogOptions.types ?? this.TYPES).filter(t => t !== RANDOM_MONSTER)
      if (types.length) dialogOptions = { ...dialogOptions, types }
    }
    return super.createDialog(data, createOptions, dialogOptions, renderOptions)
  }

  /** The prepared system data, as core's own: derived values included. */
  getRollData () {
    return { ...this.system }
  }
}

export class PumpkinItem extends foundry.documents.Item {
  /** The prepared system data, as core's own, with the owner's as `@actor`; a copy, so `actor` is not added to the item. */
  getRollData () {
    const data = { ...this.system }
    if (this.actor) data.actor = this.actor.getRollData()
    return data
  }
}
