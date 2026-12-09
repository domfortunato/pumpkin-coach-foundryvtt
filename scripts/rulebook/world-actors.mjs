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
 * which the NPC sheet's row rolls (a monster makes no attack roll: the Princess tests GRACE); a
 * caster has the Gift Dice its block gives and a copy of each world spell it names. Its prototype token is unlinked, since a monster is often many; placed tokens are never touched. Its
 * picture is a game-icons.net icon matched by plain words (monster-icons.mjs).
 */
import { FLAG_SCOPE, SYSTEM_PATH } from '../constants.mjs'
import { ITEM_TYPES, givenGiftOf } from '../system-fields.mjs'
import { buildStatus, changedFrom, escapeBuilt, hashText, htmlAsStored, noDefaults, sameData, sealedBy, stable, systemDefaults, withoutAdded } from './digest.mjs'
import { iconFor } from './monster-icons.mjs'
import { keyOf } from './row-shapes.mjs'
import { attackParts } from './tables.mjs'
import { flaggedFolder, replaceWhole } from './world-build.mjs'

const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)

/** Where the icons are, as an actor's `img` stores a path (from the data root, no route prefix). */
export const ICON_DIR = `${SYSTEM_PATH}/art/game-icons`

/** icons.json's own `fallback` (tests/unit/monsters.test.mjs holds the two together). */
export const FALLBACK_ICON = 'monster-grasp.svg'
/** The icon list when icons.json cannot be read: every character gets the fallback. */
const FALLBACK_ICONS = { fallback: FALLBACK_ICON, icons: [] }

let iconList = null
/**
 * art/game-icons/icons.json, fetched once. It never rejects: when the list cannot be read, the
 * fallback alone is returned and not kept, so a later build tries the fetch again.
 */
export const loadIcons = async () => {
  try {
    iconList ??= await foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`${ICON_DIR}/icons.json`))
    return iconList
  } catch (err) {
    console.warn('Pumpkin Coach | the icon list could not be read; the fallback icon is used', err)
    return FALLBACK_ICONS
  }
}

/** The labels characterData writes, in the user's language (the books' characters and the Random Monster). */
export const characterWords = () => ({ attack: L('PUMPKINCOACH.Import.Attack'), unnamed: L('PUMPKINCOACH.Import.Attack'), damage: n => F('PUMPKINCOACH.Import.Damage', { n }) })

/** A character's picture as its `img` stores it: the icon its words match, from loadIcons' list. */
export const characterImg = (row, icons) => `${ICON_DIR}/${iconFor(row, icons)}`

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

const COUNT_WORDS = { one: 1, two: 2, three: 3, four: 4 }

/**
 * A count and "GD" (or "Gift Dice") opening a sentence: at a paragraph's start, after a sentence's
 * end, or straight after a spell cast at will, whose full stop a block may leave out.
 */
const GD_OPENING = /(?:^|[.!?]["'”’)\]]*\s+|\bat\s+will[,;:]?\s+)(\d|one|two|three|four)\s*(?:GD|Gift\s+Di(?:ce|e))\b/i

/** The first sentence of a description that opens with its Gift Dice: their count and the words after them, or null. */
const giftSentence = text => {
  for (const line of String(text ?? '').split('\n')) {
    const trimmed = line.trim()
    const m = trimmed.match(GD_OPENING)
    if (m) return { count: COUNT_WORDS[m[1].toLowerCase()] ?? Number(m[1]), rest: trimmed.slice(m.index + m[0].length) }
  }
  return null
}

/**
 * The Gift Dice a stat block gives its caster (the user's ask, 2026-12-05): a sentence of its
 * description that opens with a count and "GD" (or "Gift Dice"), as "2 GD, can cast Whisk" would,
 * at a paragraph's start or after another sentence ("Hums. 1 GD, can cast Whisk"), held to the most
 * a GM gives (givenGiftOf); 0 when none does. A count inside a sentence is not read: it is as often a
 * thing the character carries. `text` is the description, a paragraph a line.
 */
export const giftDiceOfBlock = text => {
  const found = giftSentence(text)
  return found ? givenGiftOf({ giftDiceGiven: found.count }) : 0
}

const reEscape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The world's spells named in a stretch of words, in the order named, each once. Each of `spells`
 * ({ name } at least) is matched by its whole name, case aside, so a name with "!", "/" or "&" in it
 * reads as it is; a name the world has no spell for is passed over. Pure.
 */
const spellsNamedIn = (words, spells) => {
  let clause = String(words ?? '')
  if (!clause.trim()) return []
  const seen = new Set()
  const found = []
  // The longest names first, each blotting out the words it took, so a name inside a longer one is not read there.
  const longestFirst = [...(spells ?? [])].map(spell => ({ spell, name: String(spell?.name ?? '').trim() }))
    .sort((a, b) => b.name.length - a.name.length)
  for (const { spell, name } of longestFirst) {
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    const m = new RegExp(`(^|[\\s,;:—–-])(${reEscape(name)})(?=$|[\\s,.;:!?()])`, 'i').exec(clause)
    if (!m) continue
    const at = m.index + m[1].length
    clause = clause.slice(0, at) + '\u0001'.repeat(m[2].length) + clause.slice(at + m[2].length)
    seen.add(key)
    found.push({ at, spell })
  }
  return found.sort((a, b) => a.at - b.at).map(f => f.spell)
}

/**
 * The world's spells a caster's block names (the user's ask, 2026-12-05): those it is said to cast in
 * the sentence that gives its Gift Dice (giftDiceOfBlock), up to the next full stop (spellsNamedIn);
 * a name the world has no spell for is passed over (the notes keep the line). A spell it casts at
 * will is atWillOfBlock's. Pure.
 * @param {string} text  the description, a paragraph a line
 * @param {{name: string}[]} spells  the world's spells
 */
export const spellsOfBlock = (text, spells = []) => spellsNamedIn(giftSentence(text)?.rest.match(/\bcan\s+cast\b([^.]*)/i)?.[1], spells ?? [])

/**
 * The world's spells a block says its character casts at will (the user's ask, 2026-12-06): the
 * names between its can-cast words and the words at will, within one sentence, in any paragraph, in the order
 * named, each once (spellsNamedIn). Pure.
 * @param {string} text  the description, a paragraph a line
 * @param {{name: string}[]} spells  the world's spells
 */
export const atWillOfBlock = (text, spells = []) => {
  const words = [...String(text ?? '').matchAll(/\bcan\s+cast\s+([^.\n]*?)\s+at\s+will\b/gi)].map(m => m[1]).join(', ')
  return spellsNamedIn(words, spells ?? [])
}

/**
 * A stat block as Actor data, Foundry-free (tests/unit/monsters.test.mjs). `words` are the labels
 * in the user's language: { attack: 'Attack', damage: n => 'Damage n', unnamed: 'Attack' }. A caster
 * gets the Gift Dice the block gives (giftDiceOfBlock); every character's count is written, 0 when
 * none, so a later Build gives a caster built before the reader its dice (a 0 is the field's initial,
 * which a digest leaves out, so a character with none still reads as the book's). A caster also
 * carries a copy of each of `spells` its block names (spellsOfBlock; `spells` are the world's, as
 * { name, img, system }), after its attacks, and then of each it casts at will (atWillOfBlock), its
 * Cast at will box ticked; every other copy has it unticked, whatever the world's spell has.
 */
export const characterData = (row, { img, words, spells = [] }) => {
  const paragraphs = String(row.description ?? '').split('\n').map(s => s.trim()).filter(Boolean)
  const notes = [
    row.attack ? `<p><strong>${escapeBuilt(words.attack)}:</strong> ${escapeBuilt(row.attack)}</p>` : '',
    ...paragraphs.map(p => `<p>${escapeBuilt(p)}</p>`)
  ].join('')
  const items = attackParts(row.attack).map(a => {
    const die = /^d\d+$/.test(a.die) ? a.die : ''
    const text = [die ? '' : words.damage(a.die), a.note].filter(Boolean).join('. ')
    return {
      name: a.name || words.unnamed,
      type: ITEM_TYPES.gear,
      system: { description: text ? `<p>${escapeBuilt(text)}</p>` : '', equipped: true, roll: { diceNum: 1, diceSize: die, diceBonus: '' } }
    }
  })
  // At will first: a spell named both ways is given once, at will, which costs no die.
  const atWill = atWillOfBlock(row.description, spells)
  const free = new Set(atWill.map(s => String(s.name).trim().toLowerCase()))
  const copy = (s, extra = {}) => ({
    name: s.name,
    type: ITEM_TYPES.spell,
    ...(s.img ? { img: s.img } : {}),
    system: { ...structuredClone(s.system ?? {}), ...extra }
  })
  const known = [
    ...spellsOfBlock(row.description, spells).filter(s => !free.has(String(s.name).trim().toLowerCase())).map(s => copy(s, { atWill: false })),
    ...atWill.map(s => copy(s, { atWill: true }))
  ]
  return {
    name: row.name,
    type: 'npc',
    img,
    system: { hp: { value: row.hp, max: row.hp }, save: { value: row.save }, armor: { value: row.armor }, giftDiceGiven: giftDiceOfBlock(row.description), notes },
    prototypeToken: { name: row.name, actorLink: false, texture: { src: img } },
    items: [...items, ...known]
  }
}

/**
 * The world's spells as characterData takes them ({ name, img, system }): every spell item but a
 * scroll, the ones the import built first, so a spell the GM made by hand under a built one's name
 * is not the one copied.
 */
export const worldSpellData = () => (game.items ?? []).filter(i => i.type === ITEM_TYPES.spell && !i.system.scroll)
  .sort((a, b) => Number(Boolean(b.getFlag(FLAG_SCOPE, 'rulebook'))) - Number(Boolean(a.getFlag(FLAG_SCOPE, 'rulebook'))))
  .map(i => {
    const o = i.toObject()
    return { name: o.name, img: o.img, system: o.system }
  })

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
 * by the fleet, 2026-12-03, when `curses` was added). tests/unit/models.test.mjs holds both lists to
 * the models.
 */
export const ADDED_SINCE_FIRST = { [ITEM_TYPES.gear]: ['grimoire', 'giftDie', 'magic', 'spells', 'goodie'] }
export const ACTOR_ADDED_SINCE_FIRST = { npc: ['curses', 'giftDiceGiven', 'giftDice', 'extraDice', 'sapped'] }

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

/**
 * What play changes on a character, which is no change to what the book built (the user's ruling,
 * 2026-12-08: a Gift Die spent on a built caster had made her the GM's own, so no Build would touch her
 * again): her Ailments, Trauma and curses, the Gift Dice spent, the extra Gift Die the GM grants, and
 * Sapped; and the Heart Points she has left (`hp.value`). Her things carry nothing play changes.
 */
export const PLAY_STATE = ['ailments', 'trauma', 'curses', 'giftDice', 'extraDice', 'sapped']

/**
 * A character's stored data as a Build leaves it: her Heart Points at their most and each field of
 * PLAY_STATE at the model's initial (`initial(documentName, type)`, digest.mjs; a field with none is
 * left out). Read before every digest of a character, so a seal taken at her Build still matches her
 * once played, and only a change to what the book gives (her most Heart Points, her SAVE, her notes,
 * her things) makes her the GM's own. Pure.
 */
export const asBuilt = (source, initial = noDefaults) => {
  if (!source?.system) return source
  const start = initial('Actor', source.type) ?? {}
  const system = { ...source.system }
  if (system.hp) system.hp = { ...system.hp, value: system.hp.max }
  for (const key of PLAY_STATE) {
    if (!(key in system)) continue
    if (key in start) system[key] = structuredClone(start[key])
    else delete system[key]
  }
  return { ...source, system }
}

/**
 * Whether a character carries play: her Heart Points below her most, or a field of PLAY_STATE off the
 * model's initial (her stored data differs from asBuilt's on those fields). A character the rows no
 * longer make is deleted only when she carries none, since her play is in no seal (Foundry review #10).
 * Pure.
 */
export const carriesPlay = (source, initial = noDefaults) => {
  const built = asBuilt(source, initial)
  return ['hp', ...PLAY_STATE].some(key => !sameData(source?.system?.[key], built?.system?.[key]))
}

/** A character's data with her notes and her things' descriptions read as the server stores them (digest.mjs storedHtml). */
const asStored = source => ({ ...htmlAsStored(source, ['notes']), items: (source?.items ?? []).map(i => htmlAsStored(i, ['description'])) })

/**
 * Whether a built character already holds what a rebuild would write: the same digest, her play aside
 * (asBuilt), her notes and her things' descriptions read on both sides as the server stores them. The fresh HTML writes a quote
 * as `&quot;`, which the server stores as the character, so a character whose text held one was
 * written again on every Build (Foundry review #9). Pure: both are stored data, the fresh one made by
 * the models from the build's data (`toObject`).
 */
export const sameCharacter = (stored, fresh, initial = noDefaults) => actorDigest(asStored(asBuilt(stored, initial)), initial) === actorDigest(asStored(asBuilt(fresh, initial)), initial)

/**
 * Whether a built character's digest still matches her: unchanged since her build, in either form,
 * her play aside (asBuilt).
 * One argument only: probes pass it to Array.filter.
 */
export const characterSealed = actor => sealedBy(actor, s => actorDigest(asBuilt(s, systemDefaults), systemDefaults), s => firstActorDigest(asBuilt(s, systemDefaults), systemDefaults))

/** The world character built for this key, or null (the oldest, should a copy carry it too). */
export const worldCharacter = key => (game.actors ?? []).filter(a => a.getFlag(FLAG_SCOPE, 'key') === key)
  .sort((a, b) => (a._stats?.createdTime ?? 0) - (b._stats?.createdTime ?? 0))[0] ?? null

/**
 * What a build would do to the character of this key: new (none), replace (built from the book and
 * unchanged since, or a build cut off) or keep (made by hand, or changed since).
 */
export const characterStatus = key => buildStatus(worldCharacter(key), characterSealed)

/** Every character built from the books, for probes: { name, key, adventure, folder }. */
export const worldCharacters = () => (game.actors ?? []).filter(a => a.getFlag(FLAG_SCOPE, 'rulebook'))
  .map(a => ({ name: a.name, key: a.getFlag(FLAG_SCOPE, 'key'), adventure: a.getFlag(FLAG_SCOPE, 'adventure'), folder: a.folder?.name ?? null }))

/**
 * Her things made again in place: each built attack or spell updates one of its type she has (by
 * name first, then in order), so its id, and a hotbar macro made from it, stays; only the
 * difference is created or deleted. A thing never becomes a spell, nor a spell a thing.
 */
const rebuildItems = async (actor, items) => {
  const free = [...actor.items.contents]
  const takeWhere = test => {
    const i = free.findIndex(test)
    return i >= 0 ? free.splice(i, 1)[0] : null
  }
  const take = data => takeWhere(it => it.name === data.name && it.type === data.type)
  const pairs = items.map(data => [data, take(data)])
  const updates = []
  const creates = []
  // A spell copy's picture is the world spell's and counts in the digest, so it is written too, or
  // a picture changed since would keep the character rebuilt at every Build (Foundry review #7).
  const patch = (id, data) => ({ _id: id, name: data.name, ...(data.img ? { img: data.img } : {}), system: replaceWhole(data.system) })
  for (const [data, item] of pairs) {
    if (!item) continue
    updates.push(patch(item.id, data))
  }
  for (const [data, item] of pairs) {
    if (item) continue
    const spare = takeWhere(it => it.type === data.type)
    if (spare) updates.push(patch(spare.id, data))
    else creates.push(data)
  }
  if (updates.length) await actor.updateEmbeddedDocuments('Item', updates)
  if (creates.length) await actor.createEmbeddedDocuments('Item', creates)
  if (free.length) await actor.deleteEmbeddedDocuments('Item', free.map(it => it.id))
}

/** Whether one of her tokens stands on a scene. */
const placed = actor => (game.scenes ?? []).some(s => s.tokens.some(t => t.actorId === actor.id))

/** A character's data as the models store it (`toObject`), her things too: the fresh side of sameCharacter. */
const freshCharacter = data => {
  const { Actor: { documentClass: ActorClass }, Item: { documentClass: ItemClass } } = CONFIG
  return { ...new ActorClass({ ...data, items: [] }).toObject(), items: data.items.map(i => new ItemClass(i).toObject()) }
}

/**
 * What a Build would do to each character the adventures' rows make, worked out before anything is
 * written, so the import window counts what writeCharacters then does (docs/design.md, the import's
 * counts). For each adventure with rows: its keys, and each character's row, key, world character,
 * the data a rebuild writes, and her fate: `new`, `keep` (characterStatus), `same` (built, unchanged,
 * and holding what a rebuild would write: nothing is written) or `change`. `spells` are the world's
 * (worldSpellData), `icons` loadIcons', `words` characterWords'.
 */
export const planCharacters = (adventures, { icons, words, spells = [] }) => (adventures ?? []).flatMap(adv => {
  const rows = (adv.rows ?? []).filter(r => r.name)
  if (!rows.length) return []
  const keys = characterKeys(adv.key, rows)
  const people = rows.map((row, i) => {
    const key = keys[i]
    const actor = worldCharacter(key)
    // Sealed worked out once: a build cut off reads replace unsealed, and must still be written and sealed.
    const sealed = Boolean(actor) && characterSealed(actor)
    let fate = buildStatus(actor, () => sealed)
    const data = fate === 'keep' ? null : characterData(row, { img: characterImg(row, icons), words, spells })
    if (fate === 'replace') fate = sealed && sameCharacter(actor.toObject(), freshCharacter(data), systemDefaults) ? 'same' : 'change'
    return { row, key, actor, sealed, data, fate }
  })
  return [{ adv, keys, people }]
})

/**
 * Write adventures' characters into the world, following their plan (planCharacters). A character
 * built and unchanged whose book data is the same is left alone. Her token's name and picture follow a rebuild
 * only while they are still the built ones (the GM's token art and name stay). A character the
 * adventure's rows no longer make (a name corrected in the box) is deleted while she is unchanged
 * since her build, carries no play (carriesPlay) and stands on no scene, and listed in `removed`; one
 * otherwise so but played is listed in `kept`.
 * @param {{key:string, title:string, source:string, rows:{name:string, hp:number, save:number, armor:number, attack:string, description:string, page?:number}[]}[]} adventures
 * @returns {Promise<{created:string[], replaced:string[], kept:string[], removed:string[]}>}
 */
export const writeCharacters = async adventures => {
  const report = { created: [], replaced: [], kept: [], removed: [] }
  // The world's spells as they stand: the items, built first (import-app.mjs), are already written.
  const plan = planCharacters(adventures, { icons: await loadIcons(), words: characterWords(), spells: worldSpellData() })
  let root = null
  for (const { adv, keys, people } of plan) {
    root ??= await flaggedFolder('Actor', { charactersFolder: true }, L('PUMPKINCOACH.Import.CharactersFolder'))
    let folder = null
    for (const { row, key, actor: found, data, fate } of people) {
      let actor = found
      if (fate === 'keep') {
        report.kept.push(row.name)
        continue
      }
      // Unchanged in the book and in the world: nothing to write.
      if (fate === 'same') {
        report.replaced.push(row.name)
        continue
      }
      folder ??= await flaggedFolder('Actor', { adventure: adv.key }, adv.title, root)
      const flags = { [FLAG_SCOPE]: { key, adventure: adv.key, rulebook: { source: adv.source ?? null, page: row.page ?? null, kind: 'monsters', built: game.system?.version ?? null } } }
      if (actor) {
        // The digest goes first, so a replace cut off part way reads as unfinished and is built again.
        await actor.unsetFlag(FLAG_SCOPE, 'rulebook.hash')
        await rebuildItems(actor, data.items)
        const token = actor.prototypeToken
        const tokenPatch = {}
        if (token.name === actor.name) tokenPatch.name = data.name
        if (token.texture?.src === actor.img) tokenPatch['texture.src'] = data.img
        // Her play stays (the update drops every PLAY_STATE field): Heart Points she has lost stay
        // lost, within her new most; at her most, she takes the new most.
        const hp = actor._source.system.hp
        const value = hp.value >= hp.max ? data.system.hp.max : Math.min(hp.value, data.system.hp.max)
        const system = { ...data.system, hp: { ...data.system.hp, value } }
        for (const key of PLAY_STATE) delete system[key]
        await actor.update({ name: data.name, img: data.img, system, prototypeToken: tokenPatch, folder: actor.folder?.id ?? folder.id, flags })
        report.replaced.push(row.name)
      } else {
        actor = await CONFIG.Actor.documentClass.create({ ...data, folder: folder.id, flags })
        report.created.push(row.name)
      }
      await actor.setFlag(FLAG_SCOPE, 'rulebook.hash', actorDigest(asBuilt(actor.toObject(), systemDefaults), systemDefaults))
    }
    // Who this adventure built before and its rows make no more: gone while unchanged, unplayed and not
    // placed. Her seal reads her play aside, so one played is kept and named (Foundry review #10).
    const made = new Set(keys)
    const unmade = (game.actors ?? []).filter(a => a.getFlag(FLAG_SCOPE, 'adventure') === adv.key && a.getFlag(FLAG_SCOPE, 'rulebook') &&
      !made.has(a.getFlag(FLAG_SCOPE, 'key')) && characterSealed(a) && !placed(a))
    const played = unmade.filter(a => carriesPlay(a.toObject(), systemDefaults))
    report.kept.push(...played.map(a => a.name))
    const stale = unmade.filter(a => !played.includes(a))
    if (stale.length) {
      await CONFIG.Actor.documentClass.deleteDocuments(stale.map(a => a.id))
      report.removed.push(...stale.map(a => a.name))
    }
  }
  return report
}
