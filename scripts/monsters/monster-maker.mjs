/**
 * A random monster from the core book's Monster Maker (the maintainer's ask, 2026-12-03; printed page
 * 78, its seven small tables catalogued as "Monster Maker 1" to "7"), Foundry-free so it is tested
 * without Foundry (tests/unit/random-monster.test.mjs). The words are the rows of the GM's own world
 * tables; nothing of the book is written here.
 *
 * The page leaves its numbers blank, so the system rolls its own (the maintainer's ruling,
 * 2026-12-03), fitted to the spread of the book's own monsters: HP 2d6, SAVE 2d6+3, Armor d4-1 (0 to
 * 3, the book's range for a monster's Armor), and a damage die rolled on a d6 over d4, d6, d6, d8,
 * d10, d12. The GM edits them after.
 */

/** The tables, in the order the page reads: two for the name, two for the lair, then want, attack, lore. */
export const MAKER_TABLES = [1, 2, 3, 4, 5, 6, 7].map(n => `Monster Maker ${n}`)

/** The system's own dice for what the page leaves blank. */
export const MONSTER_DICE = {
  hp: '2d6',
  save: '2d6+3',
  armor: '1d4-1',
  damage: { formula: '1d6', dice: ['d4', 'd6', 'd6', 'd8', 'd10', 'd12'] }
}

/** The damage die a d6 result picks. */
export const damageDie = n => {
  const dice = MONSTER_DICE.damage.dice
  return dice[Math.max(1, Math.min(dice.length, Math.round(Number(n) || 1))) - 1]
}

const text = v => String(v ?? '').replace(/\s+/g, ' ').trim()

/**
 * The monster as a stat block row, the shape world-actors.mjs characterData() takes.
 * @param {(string|null)[]} drawn  each table's row text, in MAKER_TABLES order
 * @param {{hp:number, save:number, armor:number, damage:number}} stats  the rolls (damage: the d6)
 * @param {{lair: (t:string) => string, wants: (t:string) => string, lore: (t:string) => string}} words
 *   the labelled lines, in the reader's language
 * @returns {{name:string, hp:number, save:number, armor:number, attack:string, description:string}}
 */
export const monsterRow = (drawn, stats, words) => {
  const [first, second, place1, place2, want, attack, lore] = MAKER_TABLES.map((_, i) => text(drawn?.[i]))
  const lair = [place1, place2].filter(Boolean).join(' ')
  return {
    name: [first, second].filter(Boolean).join(' '),
    hp: Math.max(1, Math.round(Number(stats?.hp) || 1)),
    save: Math.max(1, Math.round(Number(stats?.save) || 1)),
    armor: Math.max(0, Math.min(3, Math.round(Number(stats?.armor) || 0))),
    attack: attack ? `${attack} (${damageDie(stats?.damage)})` : '',
    description: [
      lair ? words.lair(lair) : '',
      want ? words.wants(want) : '',
      lore ? words.lore(lore) : ''
    ].filter(Boolean).join('\n')
  }
}
