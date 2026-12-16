/* global game */
export const SYSTEM_ID = 'pumpkin-coach'
export const SYSTEM_PATH = `systems/${SYSTEM_ID}`

/** The system's logo, drawn by Lydia Comer (assets/logo/CREDITS.md): with its name, and the coach alone for small sizes. */
export const LOGO = { full: `${SYSTEM_PATH}/assets/logo/logo.svg`, small: `${SYSTEM_PATH}/assets/logo/coach-small.svg` }
/** The scope of the system's document flags. */
export const FLAG_SCOPE = SYSTEM_ID
/** Where a PDF chosen from the GM's computer is uploaded: a folder at the user data root. */
export const RULEBOOK_DIR = 'pumpkin-coach'
/** The world, client and user setting keys. Each book's path and page offset keys are in rulebook/catalogue.mjs, SOURCES[id].settings. */
export const SETTINGS = {
  /** The generator's own switch, and whether players may use it (docs/design.md: one setting per feature). */
  chargen: 'chargen',
  playerChargen: 'player-chargen',
  /** One-Shot Character Mode (chargen/create.mjs oneShotFor): a player's Princess rolled whole, one each; on the dashboard's CharGen page. */
  oneShot: 'one-shot',
  /** The sheet's client preferences: its tooltips (sheet/tooltips.mjs) and its pop-out (sheet/popout.mjs). */
  sheetTooltips: 'sheet-tooltips',
  sheetPopout: 'sheet-popout',
  /** Which side of the sheet its thumb rail of pages stands on (sheet/tab-rail.mjs), each user's own. */
  sheetRail: 'sheet-rail',
  /** Whether the welcome opens at each Game Master's login (welcome/welcome-app.mjs; its box is its one switch). */
  welcomeOnStart: 'welcome-on-start',
  /** Whether the Princesses made before Armor came from equipped things have had their armor upgraded (data/armor-upgrade.mjs). */
  armorUpgraded: 'armor-upgraded',
  /** Whether owned things named as shields with no Armor have had a shield's Armor given (data/armor-upgrade.mjs). */
  shieldsUpgraded: 'shields-upgraded',
  /** Whether the Rulebook pack shows players its pages by each page's own ownership (rulebook/world-journal.mjs). */
  rulebookShown: 'rulebook-shown',
  /** A record: the Party folder was made for this world once (dashboard/party.mjs); one the GM deletes stays gone. */
  partyFolderMade: 'party-folder-made',
  /** The marketplace (market/): its switch, whether players may shop, and the GM's prices by item name. */
  market: 'market',
  playerMarket: 'player-market',
  marketPrices: 'market-prices',
  /** Giving items between Princesses (give/offer.mjs): its switch. */
  give: 'give',
  /** Item Piles and the Drop control (piles/pile.mjs): one switch for the feature. */
  piles: 'piles',
  /** The change log (changelog/): a user's changes to a Princess told in a whispered card. */
  changeLog: 'change-log',
  /** The level a new Princess starts at, 1 to 4, the levels above 1 pending as level-ups (data/models.mjs _preCreate). */
  startLevel: 'start-level',
  /** The formula new Princesses' Virtues are rolled with, by key (chargen/rules.mjs VIRTUE_DICE); the book's by default. */
  virtueDice: 'virtue-dice',
  /** Whether a Princess's three Virtues are rolled again until one is 10 or more (chargen/fields.mjs rerollLowVirtues); off by default. */
  virtueReroll: 'virtue-reroll',
  /** The Fairy Godmother every new Princess gets, by her number in the world's table; 0 for the book's roll or pick (chargen/gift-switch.mjs chosenGodmother). */
  oneGodmother: 'one-godmother',
  /** The book's optional rule Abundant Gifts: a level-up may take another Gift's next ability (sheet/level-up.mjs). */
  abundantGifts: 'abundant-gifts',
  /** The Gifts the GM has switched off in the Gift picker (chargen/gift-switch.mjs): their keys, or "#n" by number. */
  disabledGifts: 'disabled-gifts',
  /**
   * Pluck Points: Unlocked (true) or Locked (the dashboard's Party page; sheet/pluck.mjs pluckOpen).
   * Unlocked, her Pluck is set, 0 to 5, and what is set is her ceiling; locked, it moves only between 0
   * and that ceiling, the GM's too. The key keeps the name of the Self-Care Dice it replaced.
   */
  pluckLock: 'self-care-award',
  /**
   * Whether the world plays with Pluck Points at all (off by default; sheet/pluck.mjs pluckOn). Off,
   * no sheet shows Pluck and the Party page has neither the lock nor the Pluck column. The key keeps
   * the name of the Self-Care Dice setting it replaced, so a world keeps its choice.
   */
  pluck: 'self-care',
  /** Spent dice kept track of: a roll ticks what it spends, Rest and Picnic give back and spend (sheet/dice-track.mjs). */
  trackDice: 'track-dice',
  /** Encumbrance (encumbrance.mjs): the Purse's note and count, the Encumbered chip, and Weary by her load. */
  encumbrance: 'encumbrance',
  /** The GM's portrait folder and the cached list of its pictures (portraits/folder.mjs). */
  portraitFolder: 'portrait-folder',
  portraitList: 'portrait-list',
  portraitIcons: 'portrait-icons',
  /** The Game Master's dashboard (dashboard/): its switch, and the party's marching order (actor ids, leader first). */
  dashboard: 'dashboard',
  marchingOrder: 'party-marching-order',
  /** Each Game Master's own theme for the dashboard, picked at its foot (sheet/theme.mjs dashboardTheme). */
  dashboardTheme: 'dashboard-theme',
  /** Damage and Wounds (sheet/damage.mjs): damage applied from its card, the Wounded roll, healing, first aid, the Ailments' disadvantage. */
  damage: 'damage',
  /** A Princess added to a combat asks her player to roll initiative (combat/initiative-prompt.mjs). */
  initiativePrompt: 'initiative-prompt'
}

/**
 * Who may write the world's settings: a GM whose role has core's SETTINGS_MODIFY, which the server
 * asks of every world setting written; an Assistant's role may lack it (review #2, #3).
 */
export const mayWriteWorld = () => Boolean(game.user?.isGM && game.user.can('SETTINGS_MODIFY'))

/**
 * The one client that writes the world's records: a GM who may write settings (mayWriteWorld) and is
 * the active GM, or any such GM when none is active; two GMs writing at once would race the setting
 * (review #2, #3).
 */
export const isWorldWriter = () => mayWriteWorld() && (!game.users.activeGM || game.users.activeGM === game.user)
