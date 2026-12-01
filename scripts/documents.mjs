/* global foundry */
/**
 * The system's Actor and Item. Little is theirs: the data is the models' (data/models.mjs), the
 * acts are the sheets'. A roll formula reads the document's system data, an item's also its
 * owner's as `@actor`.
 */
export class PumpkinActor extends foundry.documents.Actor {
  /** A Princess's token is her own: linked, so a change on the canvas is a change to her. */
  async _preCreate (data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false
    if (this.type === 'character' && data.prototypeToken?.actorLink === undefined) {
      this.updateSource({ 'prototypeToken.actorLink': true })
    }
  }

  getRollData () {
    return foundry.utils.deepClone(this.system.toObject?.() ?? this.system)
  }
}

export class PumpkinItem extends foundry.documents.Item {
  getRollData () {
    const data = foundry.utils.deepClone(this.system.toObject?.() ?? this.system)
    if (this.actor) data.actor = this.actor.getRollData()
    return data
  }
}
