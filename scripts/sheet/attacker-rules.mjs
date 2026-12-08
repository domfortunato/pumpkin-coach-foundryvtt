/**
 * The Damage page's attacker picker, its pure part (the user's ask, 2026-12-08; docs/design.md, Damage and
 * Wounds: The attacker picker): who may be picked, in groups, and each one's attacks. Who: every character
 * who is no Princess, their tokens on the scene viewed first (the target list's rows, a copy numbered), then
 * the sidebar's characters by Actors folder, each once. Their attacks: the things and features that have a
 * damage die and are no thing of uses (chargen/order.mjs itemKind's weapons), in the sheet's order.
 */
import { itemKind } from '../chargen/order.mjs'
import { ITEM_TYPES, rollFormula } from '../system-fields.mjs'

/** The group of the tokens on the scene viewed, and of the sidebar's characters in no folder. */
export const ON_SCENE = 'scene'
export const IN_NO_FOLDER = 'none'

/**
 * The attackers in groups: `scene`, the tokens' rows ({ value, name }, value a target's: an unlinked token's
 * uuid or a linked one's actor id), then `npcs` ({ id, name, folder }) by folder path, those in no folder
 * last; anyone already listed (a linked token's actor) is not listed again. Each group's rows by name.
 * @returns {{key: string, scene: boolean, path: string|null, rows: {value: string, name: string}[]}[]}
 */
export const attackerGroups = ({ scene = [], npcs = [], folders = [], lang } = {}) => {
  const byName = (a, b) => String(a).localeCompare(String(b), lang, { numeric: true })
  const seen = new Set()
  const onScene = []
  for (const r of scene) {
    const value = String(r?.value ?? '')
    if (!value || seen.has(value)) continue
    seen.add(value)
    onScene.push({ value, name: String(r.name ?? '') })
  }
  const byId = new Map(folders.map(f => [f.id, f]))
  const pathOf = id => {
    const names = []
    const passed = new Set()
    for (let f = byId.get(id); f && !passed.has(f.id); f = byId.get(f.parent)) {
      passed.add(f.id)
      names.unshift(String(f.name ?? ''))
    }
    return names.join(' / ')
  }
  const groups = new Map()
  for (const a of npcs) {
    const value = String(a?.id ?? '')
    if (!value || seen.has(value)) continue
    seen.add(value)
    const key = a.folder && byId.has(a.folder) ? a.folder : IN_NO_FOLDER
    if (!groups.has(key)) groups.set(key, { key, scene: false, path: key === IN_NO_FOLDER ? null : pathOf(key), rows: [] })
    groups.get(key).rows.push({ value, name: String(a.name ?? '') })
  }
  onScene.sort((a, b) => byName(a.name, b.name))
  for (const g of groups.values()) g.rows.sort((a, b) => byName(a.name, b.name))
  const folds = [...groups.values()].sort((a, b) => (a.path === null) - (b.path === null) || byName(a.path ?? '', b.path ?? ''))
  return [...(onScene.length ? [{ key: ON_SCENE, scene: true, path: null, rows: onScene }] : []), ...folds]
}

/**
 * A character's attacks: their things and features with a damage die that are no thing of uses, in the
 * sheet's order (its sort, then the name), each { id, name, formula }.
 */
export const attacksOf = (items = []) => [...items]
  .filter(i => [ITEM_TYPES.gear, ITEM_TYPES.feature].includes(i?.type) && itemKind(i) === 'weapon' && rollFormula(i.system?.roll))
  .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.name ?? '').localeCompare(String(b.name ?? '')))
  .map(i => ({ id: String(i.id ?? ''), name: String(i.name ?? ''), formula: rollFormula(i.system.roll) }))
