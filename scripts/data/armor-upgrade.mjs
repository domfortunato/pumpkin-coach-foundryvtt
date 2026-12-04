/* global game */
/**
 * Once per world, by the active Game Master: Princesses made before her Armor was worked out from
 * what she has equipped (2026-12-02) have armor and shields with no Armor value, and weapons never
 * equipped. Each armor or shield the generator dealt (source 'armor') gets its class's Armor, the
 * book's (light 1, heavy 2, a shield 1), by the class word in its name; it and the weapon she was
 * dealt (source 'weapon') are marked equipped, as she was using them. A value typed over her Armor
 * that now equals what she wears (her Gift's own Armor counted) is let go. The world's record is set
 * once every Princess went through; one whose update failed is tried again at the next login. Things bought, given or made by hand are not touched.
 */
import { FLAG_SCOPE, SYSTEM_ID, SETTINGS, mayWriteWorld } from '../constants.mjs'
import { armorParts } from '../chargen/rules.mjs'
import { ARMOR_VALUES, armorFrom, shieldLacksArmor } from '../system-fields.mjs'

/** The Armor a dealt armor or shield gives, by the class word in its name; 0 when it names none. */
export const dealtArmorValue = name => {
  const parts = armorParts(name)
  return parts.armor ? ARMOR_VALUES[parts.armor] : parts.shield ? ARMOR_VALUES.shield : 0
}

/** The item updates for one Princess's things (item data or documents). Pure. */
export const upgradeUpdates = items => (items ?? []).flatMap(i => {
  if (i?.type !== 'item') return []
  const source = i.flags?.[FLAG_SCOPE]?.source
  if (source === 'armor' && !(Number(i.system?.armor) > 0)) {
    const armor = dealtArmorValue(i.name)
    return armor > 0 ? [{ _id: i._id ?? i.id, 'system.armor': armor, 'system.equipped': true }] : []
  }
  if (source === 'weapon' && !i.system?.equipped) return [{ _id: i._id ?? i.id, 'system.equipped': true }]
  return []
})

export const upgradeArmor = async () => {
  if (!mayWriteWorld() || (game.users.activeGM && game.users.activeGM !== game.user)) return
  if (game.settings.get(SYSTEM_ID, SETTINGS.armorUpgraded)) return
  // The record is set only once every Princess went through: one refused stays for the next login.
  let failed = 0
  for (const actor of game.actors.filter(a => a.type === 'character')) {
    const updates = upgradeUpdates(actor.items.contents.map(i => i.toObject()))
    if (!updates.length) continue
    try {
      await actor.updateEmbeddedDocuments('Item', updates, { pcSilent: true })
      const override = actor.system.armor?.override
      const worn = armorFrom(actor.items.contents, null, { gift: actor.system.giftChoice?.value ?? '', level: actor.system.level?.value }).worn
      if (override !== null && override !== undefined && worn === Number(override)) {
        await actor.update({ 'system.armor.override': null }, { pcSilent: true })
      }
    } catch (err) {
      failed++
      console.warn(`Pumpkin Coach | could not upgrade the armor of ${actor.name}`, err)
    }
  }
  if (!failed) await game.settings.set(SYSTEM_ID, SETTINGS.armorUpgraded, true)
}

/** The item updates that give each thing named as a shield, with no Armor and no die, a shield's Armor. Pure. */
export const shieldUpdates = items => (items ?? []).filter(shieldLacksArmor).map(i => ({ _id: i._id ?? i.id, 'system.armor': ARMOR_VALUES.shield }))

/**
 * Once per world, by the active Game Master (the maintainer's report, 2026-12-04): things named as a
 * shield that some Princess or character owns with no Armor (a Gift's shield came so) get a shield's
 * Armor, so they are armor with the hand to equip them. Names, and whether each is equipped, are
 * left alone. The record is set once every actor went through.
 */
export const upgradeShields = async () => {
  if (!mayWriteWorld() || (game.users.activeGM && game.users.activeGM !== game.user)) return
  if (game.settings.get(SYSTEM_ID, SETTINGS.shieldsUpgraded)) return
  let failed = 0
  for (const actor of game.actors) {
    const updates = shieldUpdates(actor.items.contents.map(i => i.toObject()))
    if (!updates.length) continue
    try {
      await actor.updateEmbeddedDocuments('Item', updates, { pcSilent: true })
    } catch (err) {
      failed++
      console.warn(`Pumpkin Coach | could not upgrade the shields of ${actor.name}`, err)
    }
  }
  if (!failed) await game.settings.set(SYSTEM_ID, SETTINGS.shieldsUpgraded, true)
}
