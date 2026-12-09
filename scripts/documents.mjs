/* global CONST, Hooks, foundry, game */
import { RANDOM_MONSTER, folderIdOf, makeRandomMonster, monsterTablesReady } from './monsters/random-monster.mjs'
import { PILE_ICON, isDroppedPile } from './piles/pile.mjs'
import { plural } from './i18n.mjs'
import { ARMOR_VALUES, armorOverrideFor, ownershipDefault, princessTokenDefaults, shieldLacksArmor, tokenRenames } from './system-fields.mjs'
import { appendSorts } from './chargen/order.mjs'
import { PACK_ID } from './rulebook/world-journal.mjs'
import { FLAG_SCOPE } from './constants.mjs'
import { fromThisTab, markTab } from './tab-mark.mjs'
import { isDefaultName } from './chargen/fields.mjs'
import { MADE_AS_FLAG, defaultNames } from './sheet/chargen-mode.mjs'
/**
 * The system's Actor and Item. Little is theirs: the data is the models' (data/models.mjs), the
 * acts are the sheets'. A roll formula reads the document's system data as prepared (a Princess's
 * Armor is worked out from what she wears, never stored: review #5), an item's also its owner's as
 * `@actor`. Their creation defaults are theirs too: an actor's token and who may see her, a
 * Princess's default name kept and a pile's picture, an item's shield Armor and its place at the
 * bottom of a Princess's list. So is a rename's reach: an actor's tokens follow her name. A journal
 * page's is who reads a page of the Rulebook compendium.
 */
/** Where `_preUpdate` leaves an actor's former name for `_onUpdate`, by id: a batch shares its options. */
const FORMER_NAMES = 'pcFormerNames'

export class PumpkinActor extends foundry.documents.Actor {
  /**
   * A Princess's token is her own: linked, so a change on the canvas is a change to her, Friendly,
   * her name shown to everyone and able to see, each unless the creation data or the GM's Prototype
   * Token Overrides say otherwise (system-fields.mjs princessTokenDefaults). Every player may see her
   * (Observer) unless the creation data names a default; her maker, or the player she is made for, is
   * her owner (the maintainer's ask, 2026-12-09). A Princess made under a default name (core's
   * "Princess" from Create Actor), as the client making her reads one in its own language, keeps that
   * name in a flag, so creation mode on a client in another language knows she has none yet
   * (sheet/chargen-mode.mjs MADE_AS_FLAG; Foundry review #10).
   */
  async _preCreate (data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false
    if (this.type === 'character') {
      const token = princessTokenDefaults(data, game.settings.get('core', 'prototypeTokenOverrides'), {
        actorLink: true,
        disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
        displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS,
        'sight.enabled': true
      })
      if (Object.keys(token).length) this.updateSource(token)
    }
    if (this.type === 'character' && isDefaultName(this.name, defaultNames())) {
      this.updateSource({ [`flags.${FLAG_SCOPE}.${MADE_AS_FLAG}`]: this.name })
    }
    // An Item Pile (piles/pile.mjs; docs/design.md, Item piles and Drop): the stack picture, and every
    // player may see what it holds unless the maker says otherwise (Limited; the Dropped Item Pile is
    // made Observer).
    if (this.type === 'pile' && !data.img) this.updateSource({ img: PILE_ICON })
    const level = { character: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER, pile: CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED }[this.type]
    if (level !== undefined) this.#defaultOwnership(data, level)
  }

  /**
   * Every player's level, set when the creation data names none, by replacing the ownership object
   * rather than writing into it (system-fields.mjs ownershipDefault): Air Bladder measured a write
   * through `updateSource` changing core's shared initial, so every actor made after it in the session
   * started at the level (its actor.js). 14.368 to 14.370 still share it and 14.371 does not
   * (dev:chargen notes it), so replacing is right on every build (docs/design.md, the Documents entry). Last, after every
   * `updateSource` of `_preCreate`. The server adds the maker's own Owner after this.
   */
  #defaultOwnership (data, level) {
    const ownership = ownershipDefault(data, this._source.ownership, level)
    if (ownership) this._source.ownership = ownership
  }

  /**
   * A rename takes the prototype token's name along while it still wore the former one, in the same
   * write, and leaves the former name for `_onUpdate`, which carries the placed tokens (Air Bladder's
   * rule, its actor.js; docs/design.md, the Documents entry). Core copies a name onto a token only
   * while the token has none. A transition, not a presence: the sheet sends the name with every
   * submit. An unlinked token's own actor reaches here too, before core turns the write into its
   * delta's, so the options carry the former name to its `_onUpdate`; the prototype is a base actor's
   * alone.
   */
  async _preUpdate (changed, options, user) {
    if ((await super._preUpdate(changed, options, user)) === false) return false
    if (typeof changed.name !== 'string' || changed.name === this.name) return
    markTab(options)
    ;(options[FORMER_NAMES] ??= {})[this.id] = this.name
    const proto = foundry.utils.getProperty(changed, 'prototypeToken.name')
    if (!this.isToken && proto === undefined && this.prototypeToken?.name === this.name) {
      foundry.utils.setProperty(changed, 'prototypeToken.name', changed.name)
    }
  }

  /** After a rename, from the very tab that made it, her placed tokens follow (`#renameTokens`). */
  _onUpdate (changed, options, userId) {
    super._onUpdate(changed, options, userId)
    const former = options?.[FORMER_NAMES]?.[this.id]
    if (former === undefined || former === this.name || !fromThisTab(options, userId)) return
    this.#renameTokens(former).catch(err => console.error('Pumpkin Coach | her tokens could not follow her new name', err))
  }

  /**
   * Every placed token still wearing the former name takes the new one, on every scene, linked or
   * unlinked, one write per scene; a token someone named on purpose keeps its name, and a token this
   * user may not change is left (system-fields.mjs tokenRenames). A token's permission is its actor's,
   * so a player renaming her renames her tokens with no Game Master. An unlinked token's own actor has
   * one token, its own. A compendium's actor has no placed tokens: one imported with its id kept shares
   * that id with the world's.
   */
  async #renameTokens (former) {
    if (this.isToken) {
      const token = this.token
      if (token?.name === former && token.isOwner) await token.update({ name: this.name })
      return
    }
    if (this.pack) return
    for (const scene of game.scenes) {
      const updates = tokenRenames(scene.tokens, this.id, former, this.name)
      if (updates.length) await scene.updateEmbeddedDocuments('Token', updates)
    }
  }

  /** Deleting the Dropped Item Pile says how many things go with it (Air Bladder's warning). */
  async deleteDialog (options = {}, operation = {}) {
    const n = isDroppedPile(this) ? this.items.size : 0
    if (!n) return super.deleteDialog(options, operation)
    const content = `<p>${game.i18n.format('SIDEBAR.DeleteWarning', { type: game.i18n.localize(this.constructor.metadata.label) })}</p>` +
      `<p><strong>${foundry.utils.escapeHTML(plural('PUMPKINCOACH.Pile.DeleteWarning', n))}</strong></p>`
    return super.deleteDialog({ ...options, content }, operation)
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

  /**
   * A Princess's Armor edited on a token (core's Token HUD, a token bar set to Armor): her Armor
   * is worked out from what she wears and the stored `armor.value` is never read (data/models.mjs),
   * so the number goes in as the value typed over it, `armor.override`, 0 included; the shield's
   * circular arrow gives it back. A number that lands on what she wears clears the override instead,
   * as the sheet's − and + steps do (armorOverrideFor; the maintainer's ruling, 2026-12-04;
   * docs/design.md, A Princess's Armor). A change of so many is counted from the Armor she shows.
   * Core's `modifyTokenAttribute` hook may still change or stop the write, as in core's own method.
   * Every other attribute is core's.
   */
  async modifyTokenAttribute (attribute, value, isDelta = false, isBar = true) {
    if (this.type !== 'character' || attribute !== 'armor.value') return super.modifyTokenAttribute(attribute, value, isDelta, isBar)
    const current = Number(this.system.armor?.value) || 0
    const raw = isDelta ? current + Number(value) : Number(value)
    if (!Number.isFinite(raw)) return this
    const write = armorOverrideFor(raw, this.system.armor)
    if (write === undefined) return this
    const updates = { 'system.armor.override': write }
    const allowed = Hooks.call('modifyTokenAttribute', { attribute, value, isDelta, isBar }, updates, this)
    return allowed !== false ? this.update(updates) : this
  }

  /** The prepared system data, as core's own: derived values included. */
  getRollData () {
    return { ...this.system }
  }
}

export class PumpkinItem extends foundry.documents.Item {
  /**
   * A thing named as a shield, made with no Armor and no damage die, takes a shield's Armor
   * (system-fields.mjs shieldLacksArmor; docs/design.md, A Princess's Armor). Per document, before
   * any preCreateItem hook.
   */
  async _preCreate (data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false
    if (shieldLacksArmor(this._source)) this.updateSource({ 'system.armor': ARMOR_VALUES.shield })
  }

  /**
   * A thing added to a Princess goes to the bottom of her list, as Air Bladder's do (its
   * module/item/item.js _preCreateOperation and #appendSort; chargen/order.mjs appendSorts;
   * docs/design.md, A Princess's things are in Air Bladder's order): without a sort it would arrive
   * at 0, above everything. The whole batch at once, after every preCreateItem hook, so a batch
   * counts on in its own order. Only on a Princess, never an NPC or an Item Pile: Pumpkin Coach's own
   * choice, where Air Bladder places them on any actor.
   */
  static async _preCreateOperation (documents, operation, user) {
    if ((await super._preCreateOperation(documents, operation, user)) === false) return false
    const parent = operation.parent
    if (parent?.documentName !== 'Actor' || parent.type !== 'character') return
    for (const { item, sort } of appendSorts(parent.items, documents, CONST.SORT_INTEGER_DENSITY)) item.updateSource({ sort })
  }

  /** The prepared system data, as core's own, with the owner's as `@actor`; a copy, so `actor` is not added to the item. */
  getRollData () {
    const data = { ...this.system }
    if (this.actor) data.actor = this.actor.getRollData()
    return data
  }
}

/**
 * A journal page. One thing is its own: a page of the Rulebook compendium is read at its own level
 * capped by the pack's (docs/design.md, The Rulebook compendium), as core reads every embedded
 * compendium page from 14.370 (the base Document#getUserLevel). Before that, 14.368 and 14.369 read
 * the pack's level alone, so a page the GM hid was still read by every player of the pack, which they
 * all see. From 14.370 the answer is core's own, unread here (Foundry review #7): core caps the page
 * itself, and a page shown with force is read through its `_temporaryObserver` flag, which only core's
 * class reads, so this would hide it again. Below that the force show writes the reader's own Observer
 * into the page's ownership, which this reads. A page that inherits, a Gamemaster and every other page
 * are core's.
 */
export class PumpkinJournalEntryPage extends foundry.documents.JournalEntryPage {
  getUserLevel (user) {
    user ||= game.user
    if (this.pack !== PACK_ID || !user || '_temporaryObserver' in this) return super.getUserLevel(user)
    const { INHERIT, NONE } = CONST.DOCUMENT_OWNERSHIP_LEVELS
    const own = this.ownership?.[user.id] ?? this.ownership?.default ?? NONE
    if (own === INHERIT) return super.getUserLevel(user)
    return Math.min(own, this.compendium?.getUserLevel(user) ?? NONE)
  }
}
