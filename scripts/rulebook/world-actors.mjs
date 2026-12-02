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

const hashText = text => {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/** Keys in a stable order, so a digest does not depend on the order a server stored them in. */
const stable = value => {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])]))
  return value
}

/**
 * A digest of a character, to tell whether the GM has changed it since it was built: its name,
 * picture and system data, and each item's name, type, picture and system data. The stored data,
 * not the prepared.
 */
export const actorDigest = source => {
  const items = (source.items ?? []).map(i => JSON.stringify(stable([i.name, i.type, i.img ?? '', i.system ?? {}]))).sort()
  return hashText([JSON.stringify(stable([source.name, source.img ?? '', source.system ?? {}])), ...items].join('\n'))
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
  return flag.hash === actorDigest(actor.toObject()) ? 'replace' : 'keep'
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

/**
 * Write adventures' characters into the world, honouring characterStatus.
 * @param {{key:string, title:string, source:string, rows:{name:string, hp:number, save:number, armor:number, attack:string, description:string, page?:number}[]}[]} adventures
 * @returns {Promise<{created:string[], replaced:string[], kept:string[]}>}
 */
export const writeCharacters = async adventures => {
  const report = { created: [], replaced: [], kept: [] }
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
        // The digest goes first, so a replace cut off part way reads as unfinished and is built again.
        await actor.unsetFlag(FLAG_SCOPE, 'rulebook.hash')
        const old = actor.items.map(it => it.id)
        await actor.createEmbeddedDocuments('Item', data.items)
        await actor.deleteEmbeddedDocuments('Item', old)
        await actor.update({ name: data.name, img: data.img, system: data.system, prototypeToken: data.prototypeToken, folder: actor.folder?.id ?? folder.id, flags })
        report.replaced.push(row.name)
      } else {
        actor = await CONFIG.Actor.documentClass.create({ ...data, folder: folder.id, flags })
        report.created.push(row.name)
      }
      await actor.setFlag(FLAG_SCOPE, 'rulebook.hash', actorDigest(actor.toObject()))
    }
  }
  return report
}
