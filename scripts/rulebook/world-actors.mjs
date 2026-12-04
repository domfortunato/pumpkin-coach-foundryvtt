/* global CONFIG, foundry, game */
/**
 * The books' stat blocks as world characters: one `npc` actor each, in the Actors folder Other
 * Characters with one subfolder per adventure (the maintainer's ruling, 2026-12-02; the catalogue's
 * MONSTER_SPECS). A subfolder is named the adventure's title as read from the GM's own PDF, so no
 * title is written here; a folder the GM has renamed keeps its name.
 *
 * The promises are the tables' (world-tables.mjs):
 *   - A rebuild never overwrites the GM's work. Each character built here carries
 *     flags.pumpkin-coach.rulebook.hash, a digest of what was written; a rebuild replaces a character
 *     only when that flag is there and still matches. One edited since, or made by hand with the same
 *     key, is kept and reported; a build cut off before its digest was written is finished.
 *   - Nothing is written until the GM presses Build in the review.
 *
 * Each character also carries flags.pumpkin-coach.key ("<adventure>:<slug of its name>", a second
 * of the same name "-2"), and `adventure`, the spec's key. Its HP, SAVE and Armor are the block's;
 * its notes are the attack line and the description; each attack is a weapon item with its die,
 * which the NPC sheet's row rolls (a monster makes no attack roll: the Princess tests GRACE). Its
 * prototype token is unlinked, since a monster is often many; placed tokens are never touched. Its
 * picture is a game-icons.net icon matched by plain words (monster-icons.mjs).
 */
import { FLAG_SCOPE, SYSTEM_PATH } from '../constants.mjs'
import { ITEM_TYPES } from '../system-fields.mjs'
import { changedFrom, hashText, noDefaults, sameData, stable, systemDefaults } from './digest.mjs'
import { iconFor } from './monster-icons.mjs'
import { attackParts, keyOf } from './tables.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** Where the icons are, as an actor's `img` stores a path (from the data root, no route prefix). */
export const ICON_DIR = `${SYSTEM_PATH}/art/game-icons`

const escape = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

let iconList = null
/** art/game-icons/icons.json, fetched once. */
export const loadIcons = async () => {
  iconList ??= await foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`${ICON_DIR}/icons.json`))
  return iconList
}

/**
 * The keys of an adventure's characters, in order: "<adventure>:<slug>", and "-2", "-3" for a second
 * and third of the same name.
 */
export const characterKeys = (adventure, rows) => {
  const seen = new Map()
  return rows.map(r => {
    const slug = keyOf(r.name) || 'character'
    const n = (seen.get(slug) ?? 0) + 1
    seen.set(slug, n)
    return `${adventure}:${slug}${n > 1 ? `-${n}` : ''}`
  })
}

/**
 * A stat block as Actor data, Foundry-free (tests/unit/world-actors.test.mjs). `words` are the labels
 * in the user's language: { attack: 'Attack', damage: n => 'Damage n', unnamed: 'Attack' }.
 */
export const characterData = (row, { img, words }) => {
  const paragraphs = String(row.description ?? '').split('\n').map(s => s.trim()).filter(Boolean)
  const notes = [
    row.attack ? `<p><strong>${escape(words.attack)}:</strong> ${escape(row.attack)}</p>` : '',
    ...paragraphs.map(p => `<p>${escape(p)}</p>`)
  ].join('')
  const items = attackParts(row.attack).map(a => {
    const die = /^d\d+$/.test(a.die) ? a.die : ''
    const text = [die ? '' : words.damage(a.die), a.note].filter(Boolean).join('. ')
    return {
      name: a.name || words.unnamed,
      type: ITEM_TYPES.gear,
      system: { description: text ? `<p>${escape(text)}</p>` : '', equipped: true, roll: { diceNum: 1, diceSize: die, diceBonus: '' } }
    }
  })
  return {
    name: row.name,
    type: 'npc',
    img,
    system: { hp: { value: row.hp, max: row.hp }, save: { value: row.save }, armor: { value: row.armor }, notes },
    prototypeToken: { name: row.name, actorLink: false, texture: { src: img } },
    items
  }
}

/**
 * A digest of a character, to tell whether the GM has changed it since it was built: its name,
 * picture and system data, and each item's name, type, picture and system data. The stored data,
 * not the prepared, less every value still at its model's initial (`initial(documentName, type)`,
 * digest.mjs), so a field a later version adds changes nothing.
 */
export const actorDigest = (source, initial = noDefaults) => {
  const items = (source.items ?? []).map(i => JSON.stringify(stable([i.name, i.type, i.img ?? '', changedFrom(i.system ?? {}, initial('Item', i.type)) ?? {}]))).sort()
  return hashText([JSON.stringify(stable([source.name, source.img ?? '', changedFrom(source.system ?? {}, initial('Actor', source.type)) ?? {}])), ...items].join('\n'))
}

/**
 * The fields each item model has gained since version 0.1.0, whose characters were sealed with a
 * digest of the whole system data (`firstDigest`). Every later field is left out by `actorDigest`,
 * but each item or actor field added later must be named here, or 0.1.0's seals stop matching (found
 * by the fleet, 2026-12-03, when `curses` was added).
 */
const ADDED_SINCE_FIRST = { [ITEM_TYPES.gear]: ['grimoire', 'giftDie', 'magic', 'spells'] }
const ACTOR_ADDED_SINCE_FIRST = { npc: ['curses'] }

/** The system data less the fields named, while each is still at its initial value. */
const withoutAdded = (system, added, start = {}) => {
  const out = { ...(system ?? {}) }
  for (const key of added ?? []) if (key in out && key in start && sameData(out[key], start[key])) delete out[key]
  return out
}

/** Version 0.1.0's digest: the whole system data, keys in a stable order. */
const firstDigest = source => {
  const items = (source.items ?? []).map(i => JSON.stringify(stable([i.name, i.type, i.img ?? '', i.system ?? {}]))).sort()
  return hashText([JSON.stringify(stable([source.name, source.img ?? '', source.system ?? {}])), ...items].join('\n'))
}

/**
 * Version 0.1.0's digest of a character as she would have been stored then: each item without the
 * fields added since, while they are still at their initial values (one set since is a change).
 */
export const firstActorDigest = (source, initial = noDefaults) => firstDigest({
  ...source,
  system: ACTOR_ADDED_SINCE_FIRST[source.type] ? withoutAdded(source.system, ACTOR_ADDED_SINCE_FIRST[source.type], initial('Actor', source.type) ?? {}) : source.system,
  items: (source.items ?? []).map(item => {
    const added = ADDED_SINCE_FIRST[item.type]
    if (!added) return item
    return { ...item, system: withoutAdded(item.system, added, initial('Item', item.type) ?? {}) }
  })
})

/** Whether a built character's digest still matches her: unchanged since her build, in either form. */
export const characterSealed = actor => {
  const hash = actor.getFlag(FLAG_SCOPE, 'rulebook')?.hash
  if (!hash) return false
  const source = actor.toObject()
  return hash === actorDigest(source, systemDefaults) || hash === firstActorDigest(source, systemDefaults)
}

/** The world character built for this key, or null (the oldest, should a copy carry it too). */
export const worldCharacter = key => (game.actors ?? []).filter(a => a.getFlag(FLAG_SCOPE, 'key') === key)
  .sort((a, b) => (a._stats?.createdTime ?? 0) - (b._stats?.createdTime ?? 0))[0] ?? null

/**
 * What a build would do to the character of this key: new (none), replace (built from the book and
 * unchanged since, or a build cut off) or keep (made by hand, or changed since).
 */
export const characterStatus = key => {
  const actor = worldCharacter(key)
  if (!actor) return 'new'
  const flag = actor.getFlag(FLAG_SCOPE, 'rulebook')
  if (!flag?.hash) return flag?.built ? 'replace' : 'keep'
  return characterSealed(actor) ? 'replace' : 'keep'
}

/** Every character built from the books, for probes: { name, key, adventure, folder }. */
export const worldCharacters = () => (game.actors ?? []).filter(a => a.getFlag(FLAG_SCOPE, 'rulebook'))
  .map(a => ({ name: a.name, key: a.getFlag(FLAG_SCOPE, 'key'), adventure: a.getFlag(FLAG_SCOPE, 'adventure'), folder: a.folder?.name ?? null }))

const actorFolder = async (flags, name, parent = null) => {
  const [flag, value] = Object.entries(flags)[0]
  const existing = game.folders.find(f => f.type === 'Actor' && f.getFlag(FLAG_SCOPE, flag) === value)
  if (existing) return existing
  return CONFIG.Folder.documentClass.create({ name, type: 'Actor', folder: parent?.id ?? null, flags: { [FLAG_SCOPE]: flags } })
}

/** Core's operator that sets a field whole, without merging into what it held. */
const replaceWhole = value => new foundry.data.operators.ForcedReplacement(value)

/**
 * Her things made again in place: each built attack updates one she has (by name first, then in
 * order), so its id, and a hotbar macro made from it, stays; only the difference is created or
 * deleted.
 */
const rebuildItems = async (actor, items) => {
  const free = [...actor.items.contents]
  const take = name => {
    const i = free.findIndex(it => it.name === name)
    return i >= 0 ? free.splice(i, 1)[0] : null
  }
  const pairs = items.map(data => [data, take(data.name)])
  const updates = []
  const creates = []
  for (const [data, item] of pairs) {
    if (!item) continue
    updates.push({ _id: item.id, name: data.name, system: replaceWhole(data.system) })
  }
  for (const [data, item] of pairs) {
    if (item) continue
    const spare = free.shift()
    if (spare) updates.push({ _id: spare.id, name: data.name, system: replaceWhole(data.system) })
    else creates.push(data)
  }
  if (updates.length) await actor.updateEmbeddedDocuments('Item', updates)
  if (creates.length) await actor.createEmbeddedDocuments('Item', creates)
  if (free.length) await actor.deleteEmbeddedDocuments('Item', free.map(it => it.id))
}

/** Whether one of her tokens stands on a scene. */
const placed = actor => (game.scenes ?? []).some(s => s.tokens.some(t => t.actorId === actor.id))

/**
 * Write adventures' characters into the world, honouring characterStatus. A character built and
 * unchanged whose book data is the same is left alone. Her token's name and picture follow a rebuild
 * only while they are still the built ones (the GM's token art and name stay). A character the
 * adventure's rows no longer make (a name corrected in the box) is deleted while she is unchanged
 * since her build and stands on no scene, and listed in `removed`.
 * @param {{key:string, title:string, source:string, rows:{name:string, hp:number, save:number, armor:number, attack:string, description:string, page?:number}[]}[]} adventures
 * @returns {Promise<{created:string[], replaced:string[], kept:string[], removed:string[]}>}
 */
export const writeCharacters = async adventures => {
  const report = { created: [], replaced: [], kept: [], removed: [] }
  const icons = await loadIcons().catch(err => {
    console.warn('Pumpkin Coach | the icon list could not be read; characters get the fallback', err)
    return { fallback: 'monster-grasp.svg', icons: [] }
  })
  const words = { attack: L('PUMPKINCOACH.Import.Attack'), unnamed: L('PUMPKINCOACH.Import.Attack'), damage: n => F('PUMPKINCOACH.Import.Damage', { n }) }
  let root = null
  for (const adv of adventures) {
    const rows = adv.rows.filter(r => r.name)
    if (!rows.length) continue
    root ??= await actorFolder({ charactersFolder: true }, L('PUMPKINCOACH.Import.CharactersFolder'))
    let folder = null
    const keys = characterKeys(adv.key, rows)
    for (const [i, row] of rows.entries()) {
      const key = keys[i]
      if (characterStatus(key) === 'keep') {
        report.kept.push(row.name)
        continue
      }
      folder ??= await actorFolder({ adventure: adv.key }, adv.title, root)
      const data = characterData(row, { img: `${ICON_DIR}/${iconFor(row, icons)}`, words })
      const flags = { [FLAG_SCOPE]: { key, adventure: adv.key, rulebook: { source: adv.source ?? null, page: row.page ?? null, kind: 'monsters', built: game.system?.version ?? null } } }
      let actor = worldCharacter(key)
      if (actor) {
        // Unchanged in the book and in the world: nothing to write.
        const { Actor: { documentClass: ActorClass }, Item: { documentClass: ItemClass } } = CONFIG
        const fresh = {
          ...new ActorClass({ ...data, items: [] }).toObject(),
          items: data.items.map(i => new ItemClass(i).toObject())
        }
        if (characterSealed(actor) && actorDigest(fresh, systemDefaults) === actorDigest(actor.toObject(), systemDefaults)) {
          report.replaced.push(row.name)
          continue
        }
        // The digest goes first, so a replace cut off part way reads as unfinished and is built again.
        await actor.unsetFlag(FLAG_SCOPE, 'rulebook.hash')
        await rebuildItems(actor, data.items)
        const token = actor.prototypeToken
        const tokenPatch = {}
        if (token.name === actor.name) tokenPatch.name = data.name
        if (token.texture?.src === actor.img) tokenPatch['texture.src'] = data.img
        await actor.update({ name: data.name, img: data.img, system: data.system, prototypeToken: tokenPatch, folder: actor.folder?.id ?? folder.id, flags })
        report.replaced.push(row.name)
      } else {
        actor = await CONFIG.Actor.documentClass.create({ ...data, folder: folder.id, flags })
        report.created.push(row.name)
      }
      await actor.setFlag(FLAG_SCOPE, 'rulebook.hash', actorDigest(actor.toObject(), systemDefaults))
    }
    // Who this adventure built before and its rows make no more: gone while unchanged and not placed.
    const made = new Set(keys)
    const stale = (game.actors ?? []).filter(a => a.getFlag(FLAG_SCOPE, 'adventure') === adv.key && a.getFlag(FLAG_SCOPE, 'rulebook') &&
      !made.has(a.getFlag(FLAG_SCOPE, 'key')) && characterSealed(a) && !placed(a))
    if (stale.length) {
      await CONFIG.Actor.documentClass.deleteDocuments(stale.map(a => a.id))
      report.removed.push(...stale.map(a => a.name))
    }
  }
  return report
}
