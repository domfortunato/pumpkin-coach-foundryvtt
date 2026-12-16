/* global foundry, game, ui, Hooks */
/**
 * The system's settings and its settings menus, registered at init (main.mjs): the world's switches,
 * one per feature (docs/design.md, One on/off setting per feature), the GM's books, each user's own
 * preferences for the sheet, and the records the system keeps for itself. A switch's onChange draws
 * again what reads it. The world's settings sit behind six submenus (SETTING_GROUPS below,
 * settings-menus.mjs; docs/design.md, Settings in submenus), so each is registered `config: false`;
 * each user's own preferences stay on core's list, where a player, who may open no submenu, finds them.
 */
import { FLAG_SCOPE, SYSTEM_ID, SETTINGS } from './constants.mjs'
import { redrawDrawn } from './chat/redraw.mjs'
import { SOURCES } from './rulebook/catalogue.mjs'
import { ImportApp } from './rulebook/import-app.mjs'
import { POPOUT } from './sheet/popout.mjs'
import { PrincessSheet } from './sheet/princess-sheet.mjs'
import { DEFAULT_RAIL_SIDE, RAIL, placeEveryRail } from './sheet/tab-rail.mjs'
import { syncTooltips } from './sheet/tooltips.mjs'
import { redrawOfferCards } from './give/offer.mjs'
import { MARKET_ID } from './market/market-app.mjs'
import { GENERATOR_ID } from './chargen/generator-app.mjs'
import { mayShop } from './market/market.mjs'
import { GuideApp } from './welcome/guide-app.mjs'
import { launcher } from './menu-launcher.mjs'
import { registerPortraitSettings } from './portraits/folder.mjs'
import { registerIconSetting } from './portraits/icons.mjs'
import { closeDashboard, dashboardEnabled, placeDashboardButton, refreshChargenPage, refreshDamagePage, refreshDashboardTheme, refreshParty } from './dashboard/dashboard-app.mjs'
import { levelChoices } from './chargen/level-fields.mjs'
import { THEMES } from './system-fields.mjs'
import { VIRTUE_DICE } from './chargen/rules.mjs'
import { godmotherChoices } from './chargen/gift-switch.mjs'
import { indexSettingMenus, registerSettingMenus } from './settings-menus.mjs'
import { openActorsForPlayer } from './dashboard/party-tools.mjs'

/**
 * The dashboard's settings among a group's rows, while the dashboard is switched off and nothing else
 * shows them (Foundry review #12: with it off they had no control anywhere); with it on, none.
 */
const whileNoDashboard = keys => (dashboardEnabled() ? [] : keys)

/**
 * The submenus of Configure Settings, in the order of their buttons, each with its settings in the
 * order of their rows (settings-menus.mjs SettingGroup; Air Bladder's SETTING_GROUPS). Every world
 * setting the Game Master configures is in exactly one group or on the dashboard (DASHBOARD_SETTINGS;
 * dev:settings checks it); the records kept by the system and each user's own preferences are in none.
 * The dashboard's settings are rows of the group they belong to while the dashboard is off, under
 * their master as sub-options, greyed while it is off as their dashboard controls are.
 */
export const SETTING_GROUPS = [
  {
    id: 'character-creation',
    title: 'PUMPKINCOACH.Settings.Groups.creation.Title',
    button: 'PUMPKINCOACH.Settings.Groups.creation.Button',
    hint: 'PUMPKINCOACH.Settings.Groups.creation.Hint',
    icon: 'fa-solid fa-wand-magic-sparkles',
    keys: () => [SETTINGS.chargen, ...whileNoDashboard([SETTINGS.playerChargen, SETTINGS.oneShot, SETTINGS.startLevel, SETTINGS.oneGodmother]), SETTINGS.portraitFolder, SETTINGS.portraitIcons, SETTINGS.virtueDice, SETTINGS.virtueReroll],
    subOptions: { master: SETTINGS.chargen, keys: [SETTINGS.playerChargen, SETTINGS.oneShot, SETTINGS.startLevel, SETTINGS.oneGodmother] }
  },
  {
    id: 'rulebooks',
    title: 'PUMPKINCOACH.Settings.Groups.rulebooks.Title',
    button: 'PUMPKINCOACH.Settings.Groups.rulebooks.Button',
    hint: 'PUMPKINCOACH.Settings.Groups.rulebooks.Hint',
    icon: 'fa-solid fa-book',
    keys: Object.values(SOURCES).flatMap(source => [source.settings.pdf, source.settings.offset])
  },
  {
    id: 'rules-play',
    title: 'PUMPKINCOACH.Settings.Groups.rules.Title',
    button: 'PUMPKINCOACH.Settings.Groups.rules.Button',
    hint: 'PUMPKINCOACH.Settings.Groups.rules.Hint',
    icon: 'fa-solid fa-dice',
    keys: [SETTINGS.trackDice, SETTINGS.encumbrance, SETTINGS.damage, SETTINGS.initiativePrompt, SETTINGS.abundantGifts]
  },
  // The table's own rules, not the books' (the user's ask, 2026-12-15): Pluck Points alone, off at first.
  {
    id: 'homebrew',
    title: 'PUMPKINCOACH.Settings.Groups.homebrew.Title',
    button: 'PUMPKINCOACH.Settings.Groups.homebrew.Button',
    hint: 'PUMPKINCOACH.Settings.Groups.homebrew.Hint',
    icon: 'fa-solid fa-cauldron',
    keys: [SETTINGS.pluck]
  },
  {
    id: 'items-sharing',
    title: 'PUMPKINCOACH.Settings.Groups.items.Title',
    button: 'PUMPKINCOACH.Settings.Groups.items.Button',
    hint: 'PUMPKINCOACH.Settings.Groups.items.Hint',
    icon: 'fa-solid fa-store',
    keys: () => [SETTINGS.market, ...whileNoDashboard([SETTINGS.playerMarket]), SETTINGS.give, SETTINGS.piles],
    subOptions: { master: SETTINGS.market, keys: [SETTINGS.playerMarket] }
  },
  {
    id: 'gm-tools',
    title: 'PUMPKINCOACH.Settings.Groups.tools.Title',
    button: 'PUMPKINCOACH.Settings.Groups.tools.Button',
    hint: 'PUMPKINCOACH.Settings.Groups.tools.Hint',
    icon: 'fa-solid fa-crown',
    keys: [SETTINGS.dashboard, SETTINGS.changeLog]
  }
]

/**
 * The world settings the Game Master sets on the dashboard, so in no group while it is on; dev:settings
 * counts them as placed: the CharGen page's four (dashboard/chargen-page.mjs; the user's ask,
 * 2026-12-09: in the dashboard, not hidden in the settings; the Fairy Godmother, the user's pick of
 * mock-ups, 2026-12-14), and the Party page's Players may shop
 * (dashboard/party.mjs togglePlayerMarket; the user's ask, 2026-12-10, on the Party page only). With
 * the dashboard off they are rows of their groups (whileNoDashboard).
 */
export const DASHBOARD_SETTINGS = [SETTINGS.playerChargen, SETTINGS.oneShot, SETTINGS.startLevel, SETTINGS.oneGodmother, SETTINGS.playerMarket]

// Core's settings search finds a setting behind its submenu's button (settings-menus.mjs indexSettingMenus).
Hooks.on('renderSettingsConfig', (_app, element) => indexSettingMenus(element, SYSTEM_ID, SETTING_GROUPS))

// The giving switch's hint names core's permission in the user's language, once the languages are loaded.
Hooks.once('i18nInit', () => {
  for (const key of [SETTINGS.give, SETTINGS.piles]) {
    const setting = game.settings.settings.get(`${SYSTEM_ID}.${key}`)
    if (setting) setting.hint = game.i18n.format(setting.hint, { permission: game.i18n.localize('PERMISSION.QueryUser') })
  }
})

/** Open Princess sheets draw again: a switch they read has changed. */
const redrawSheets = () => {
  for (const app of foundry.applications.instances.values()) if (app instanceof PrincessSheet) app.render()
}

/**
 * A switch the sheets' buttons, the Actors sidebar and the shop read has changed: all draw again, and an
 * open shop that this user may no longer use closes (review #5: open sheets kept a dead wand or shop
 * button until something else drew them).
 */
const redrawFeature = () => {
  ui.actors?.render()
  redrawSheets()
  const market = foundry.applications.instances.get(MARKET_ID)
  if (market && mayShop()) market.render()
  else market?.close()
}

/**
 * A world switch, under its name and hint (each key written out whole, so tests/unit/lang.test.mjs
 * checks it), drawn in its group's submenu rather than core's list. Core keeps the object as given,
 * so a key a switch does not have is left out rather than set to undefined.
 */
const toggle = (key, name, hint, { initial = true, restricted, onChange } = {}) => {
  const config = { name, hint, scope: 'world', config: false, type: Boolean, default: initial }
  if (restricted !== undefined) config.restricted = restricted
  if (onChange) config.onChange = onChange
  game.settings.register(SYSTEM_ID, key, config)
}

/** A world value kept out of the settings window, with an onChange only where it has one. */
const record = (key, type, initial, onChange) => {
  const config = { scope: 'world', config: false, type, default: initial }
  if (onChange) config.onChange = onChange
  game.settings.register(SYSTEM_ID, key, config)
}

export const registerSettings = () => {
  // The generator (chargen/create.mjs): its switch, and whether players may use it, the latter set on
  // the dashboard's CharGen page (dashboard/chargen-page.mjs), which draws again as either changes.
  toggle(SETTINGS.chargen, 'PUMPKINCOACH.Settings.Chargen', 'PUMPKINCOACH.Settings.ChargenHint', { onChange: () => { redrawFeature(); refreshChargenPage() } })
  // Turned on, each player's Foundry opens its Actors tab with the Party folder unfolded (dashboard/party-tools.mjs).
  toggle(SETTINGS.playerChargen, 'PUMPKINCOACH.Settings.PlayerChargen', 'PUMPKINCOACH.Settings.PlayerChargenHint', {
    initial: false,
    onChange: on => {
      redrawFeature()
      refreshChargenPage()
      openActorsForPlayer(on)
    }
  })
  // One-Shot Character Mode (chargen/create.mjs oneShotFor; the user's ask, 2026-12-09), on the CharGen page. It
  // makes the party unique (chargen/party-taken.mjs uniqueParty; the user's ruling, 2026-12-10), so the
  // sheets (their pickers and the Creation page's portraits) and the generator's Gift list draw again.
  toggle(SETTINGS.oneShot, 'PUMPKINCOACH.Settings.OneShot', 'PUMPKINCOACH.Settings.OneShotHint', {
    initial: false,
    restricted: true,
    onChange: () => {
      refreshChargenPage()
      redrawSheets()
      foundry.applications.instances.get(GENERATOR_ID)?.render()
    }
  })
  // The GM's own books (rulebook/reader.mjs): a path and a page offset each. Only paths are stored.
  for (const source of Object.values(SOURCES)) {
    game.settings.register(SYSTEM_ID, source.settings.pdf, {
      name: `PUMPKINCOACH.Settings.${source.lang}Pdf`,
      hint: `PUMPKINCOACH.Settings.${source.lang}PdfHint`,
      scope: 'world',
      config: false,
      type: String,
      filePicker: 'text',
      default: ''
    })
    game.settings.register(SYSTEM_ID, source.settings.offset, {
      name: `PUMPKINCOACH.Settings.${source.lang}Offset`,
      hint: 'PUMPKINCOACH.Settings.OffsetHint',
      scope: 'world',
      config: false,
      type: Number,
      range: { min: 0, max: 20, step: 1 },
      default: source.offset
    })
  }
  // Each user's own: the sheet's tooltips (sheet/tooltips.mjs), its pop-out (sheet/popout.mjs) and its rail's side (sheet/tab-rail.mjs).
  game.settings.register(SYSTEM_ID, SETTINGS.sheetTooltips, {
    name: 'PUMPKINCOACH.Settings.SheetTooltips',
    hint: 'PUMPKINCOACH.Settings.SheetTooltipsHint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: true,
    onChange: syncTooltips
  })
  game.settings.register(SYSTEM_ID, SETTINGS.sheetPopout, {
    name: 'PUMPKINCOACH.Settings.SheetPopout',
    hint: 'PUMPKINCOACH.Settings.SheetPopoutHint',
    scope: 'client',
    config: true,
    type: String,
    choices: Object.fromEntries(Object.values(POPOUT).map(v => [v, `PUMPKINCOACH.Settings.SheetPopoutChoice.${v}`])),
    default: POPOUT.never
  })
  game.settings.register(SYSTEM_ID, SETTINGS.sheetRail, {
    name: 'PUMPKINCOACH.Settings.SheetRail',
    hint: 'PUMPKINCOACH.Settings.SheetRailHint',
    scope: 'client',
    config: true,
    type: String,
    choices: Object.fromEntries(Object.values(RAIL).map(v => [v, `PUMPKINCOACH.Settings.SheetRailChoice.${v}`])),
    default: DEFAULT_RAIL_SIDE,
    // Nothing re-renders: the open rails move to the new side (a class on the frame).
    onChange: placeEveryRail
  })
  // The GM's portrait folder for the sheet's portrait picker (portraits/; Air Bladder's, ported).
  registerPortraitSettings()
  // Whether the picker shows the game-icons gallery (portraits/icons.mjs; Base Knavery's gallery switch, 2026-12-14).
  registerIconSetting()
  // The level new Princesses start at (the user's ask, 2026-12-06; core page 45): above 1, the
  // levels above it are pending, worked through as level-ups once her creation is done (data/models.mjs).
  // Set on the dashboard's CharGen page (the user's ask, 2026-12-09).
  game.settings.register(SYSTEM_ID, SETTINGS.startLevel, {
    name: 'PUMPKINCOACH.Settings.StartLevel',
    hint: 'PUMPKINCOACH.Settings.StartLevelHint',
    scope: 'world',
    config: false,
    restricted: true,
    type: Number,
    choices: levelChoices(1),
    default: 1,
    onChange: () => refreshChargenPage()
  })
  // The Fairy Godmother every new Princess gets (the user's ask, 2026-12-14; chargen/gift-switch.mjs
  // chosenGodmother): her number in the world's Fairy Godmothers table, 0 for the book's roll or pick, the
  // default. Set on the dashboard's CharGen page (the user's pick of mock-ups); its choices are the table's
  // rows, asked for each time they are drawn. The page, open sheets' Creation pages and the generator
  // draw again, and so does the Party page, which says when the party is full.
  game.settings.register(SYSTEM_ID, SETTINGS.oneGodmother, {
    name: 'PUMPKINCOACH.Settings.Godmother',
    hint: 'PUMPKINCOACH.Settings.GodmotherHint',
    scope: 'world',
    config: false,
    restricted: true,
    type: Number,
    choices: godmotherChoices,
    default: 0,
    onChange: () => {
      refreshChargenPage()
      refreshParty()
      redrawSheets()
      foundry.applications.instances.get(GENERATOR_ID)?.render()
    }
  })
  // The formula new Princesses' Virtues are rolled with (the user's ask, 2026-12-08): a dropdown over a
  // fixed list (chargen/rules.mjs VIRTUE_DICE), the book's 4d4 the default. Read as each Princess is
  // rolled, and by the Creation page's Roll buttons, which open sheets show when next drawn.
  game.settings.register(SYSTEM_ID, SETTINGS.virtueDice, {
    name: 'PUMPKINCOACH.Settings.VirtueDice',
    hint: 'PUMPKINCOACH.Settings.VirtueDiceHint',
    scope: 'world',
    config: false,
    type: String,
    choices: Object.fromEntries(Object.keys(VIRTUE_DICE).map(k => [k, `PUMPKINCOACH.Settings.VirtueDiceChoice.${k}`])),
    default: 'book',
    onChange: redrawSheets
  })
  // Three Virtues all 9 or less rolled again until one is 10 or more (the user's ask, 2026-12-08; until 2026-12-10, 11 or more; chargen/fields.mjs
  // rerollLowVirtues). Off by default: the book has no such rule. Read as each Princess is rolled.
  toggle(SETTINGS.virtueReroll, 'PUMPKINCOACH.Settings.VirtueReroll', 'PUMPKINCOACH.Settings.VirtueRerollHint', { initial: false })
  // The Gifts the GM has switched off in the Gift picker (chargen/gift-switch.mjs; Air Bladder's Warden
  // eye, the user's ruling, 2026-12-08): a record, set from the picker's eyes, not the settings menu. The
  // sheets and the generator draw again, so a Gift switched off leaves their lists at once.
  record(SETTINGS.disabledGifts, Array, [], () => {
    redrawSheets()
    foundry.applications.instances.get(GENERATOR_ID)?.render()
  })
  // The book's optional Abundant Gifts (core page 45): a level-up may take another Gift's next ability.
  toggle(SETTINGS.abundantGifts, 'PUMPKINCOACH.Settings.AbundantGifts', 'PUMPKINCOACH.Settings.AbundantGiftsHint', { initial: false, restricted: true, onChange: redrawSheets })
  // Pluck Points, Unlocked or Locked (the user's ask, 2026-12-10; sheet/pluck.mjs): switched on the
  // dashboard's Party page, not in the settings menu. The key is the Self-Care Dice award's it replaced.
  record(SETTINGS.pluckLock, Boolean, false, () => {
    redrawSheets()
    refreshParty()
  })
  // Whether the world plays with Pluck Points at all (off at first): off, Pluck leaves every sheet, and
  // the Party page loses its lock and its Pluck column (sheet/pluck.mjs pluckOn). The key is the
  // Self-Care Dice setting's it replaced, so a world keeps its choice.
  toggle(SETTINGS.pluck, 'PUMPKINCOACH.Settings.Pluck', 'PUMPKINCOACH.Settings.PluckHint', {
    initial: false,
    restricted: true,
    onChange: () => {
      redrawSheets()
      refreshParty()
      // The clover on each d20 roll's card follows the switch (chat/pluck-undo.mjs bindPluck; Foundry review #13).
      redrawDrawn(message => Boolean(message.getFlag(FLAG_SCOPE, 'card')))
    }
  })
  // Spent dice kept track of (the maintainer's ask, 2026-12-02): a Gift Dice roll ticks the dice that
  // showed 4 to 6, a Heart Dice roll the dice rolled, and the sheet gains Rest and Picnic.
  toggle(SETTINGS.trackDice, 'PUMPKINCOACH.Settings.TrackDice', 'PUMPKINCOACH.Settings.TrackDiceHint', { restricted: true, onChange: redrawSheets })
  // Encumbrance (the maintainer's ask, 2026-12-04; encumbrance.mjs): the Purse's note and count against
  // her RESOLVE, the Encumbered chip, and Weary ticked and unticked by her load.
  toggle(SETTINGS.encumbrance, 'PUMPKINCOACH.Settings.Encumbrance', 'PUMPKINCOACH.Settings.EncumbranceHint', { restricted: true, onChange: redrawSheets })
  // Damage and Wounds (the maintainer's ask, 2026-12-04; sheet/damage.mjs): the Game Master applies a
  // damage card to Princesses, a fall to 0 rolls on the Wounded table, healing and first aid change
  // Heart Points, and an Ailment sets its Virtue's tests to disadvantage.
  toggle(SETTINGS.damage, 'PUMPKINCOACH.Settings.Damage', 'PUMPKINCOACH.Settings.DamageHint', {
    restricted: true,
    onChange: () => {
      redrawSheets()
      // The system's cards the log shows draw again, so their Apply, Heal, Roll and follow-ups come and
      // go with it (Foundry review #8: the log's render redraws no message once it has rendered).
      redrawDrawn(message => Boolean(message.getFlag(FLAG_SCOPE, 'card')))
      // An open dashboard gains or loses its Damage page (dashboard/dashboard-app.mjs).
      refreshDamagePage()
    }
  })
  // A Princess added to a combat asks her player to roll initiative, or the active GM when none of her
  // players is on (the user's ask and answers, 2026-12-08; combat/initiative-prompt.mjs). Read when a
  // combatant is made, so nothing draws again.
  toggle(SETTINGS.initiativePrompt, 'PUMPKINCOACH.Settings.InitiativePrompt', 'PUMPKINCOACH.Settings.InitiativePromptHint', { restricted: true })
  // The submenus' buttons, with the import beside the Rulebooks and the guide last.
  const [creation, rulebooks, ...rest] = SETTING_GROUPS
  registerSettingMenus(SYSTEM_ID, [creation, rulebooks])
  game.settings.registerMenu(SYSTEM_ID, 'import', {
    name: 'PUMPKINCOACH.Import.MenuName',
    label: 'PUMPKINCOACH.Import.MenuLabel',
    hint: 'PUMPKINCOACH.Import.MenuHint',
    icon: 'fa-solid fa-table-list',
    type: launcher(ImportApp),
    restricted: true
  })
  registerSettingMenus(SYSTEM_ID, rest)
  // The marketplace (market/market.mjs): its switch, whether players may shop, and the GM's prices by item.
  // The Party page's switch for players shopping is live only while the Marketplace is on, so it draws again too.
  toggle(SETTINGS.market, 'PUMPKINCOACH.Settings.Market', 'PUMPKINCOACH.Settings.MarketHint', {
    onChange: () => {
      redrawFeature()
      refreshParty()
    }
  })
  // Set on the Party page's switch (dashboard/party.mjs togglePlayerMarket). Turned on, each player's
  // Foundry opens its Actors tab, where the Marketplace button is (dashboard/party-tools.mjs).
  toggle(SETTINGS.playerMarket, 'PUMPKINCOACH.Settings.PlayerMarket', 'PUMPKINCOACH.Settings.PlayerMarketHint', {
    onChange: on => {
      redrawFeature()
      refreshParty()
      openActorsForPlayer(on, SETTINGS.market)
    }
  })
  // Every client's open shop shows the GM's new price, the GM's own included: through the shop's queued
  // redraw, which waits while its user types in the search or a price box (Foundry review #9).
  record(SETTINGS.marketPrices, Object, {}, () => foundry.applications.instances.get(MARKET_ID)?.queueRender())
  // Giving items (give/offer.mjs): its switch. Cards already posted show or lose their Accept and
  // Decline on every client.
  toggle(SETTINGS.give, 'PUMPKINCOACH.Settings.Give', 'PUMPKINCOACH.Settings.GiveHint', { onChange: () => redrawOfferCards() })
  // Item Piles and Drop (piles/pile.mjs): one switch.
  toggle(SETTINGS.piles, 'PUMPKINCOACH.Settings.Piles', 'PUMPKINCOACH.Settings.PilesHint', { onChange: () => redrawFeature() })
  // The change log (changelog/): its switch.
  toggle(SETTINGS.changeLog, 'PUMPKINCOACH.Settings.ChangeLog', 'PUMPKINCOACH.Settings.ChangeLogHint')
  // The Game Master's dashboard (dashboard/): its switch, and the party's marching order.
  toggle(SETTINGS.dashboard, 'PUMPKINCOACH.Settings.Dashboard', 'PUMPKINCOACH.Settings.DashboardHint', {
    // Off, the button goes and an open dashboard closes with it.
    onChange: () => {
      placeDashboardButton()
      if (!dashboardEnabled()) closeDashboard()
    }
  })
  record(SETTINGS.marchingOrder, Array, [], () => refreshParty())
  // Each Game Master's own theme for the dashboard (the user's pick of a live trial, 2026-12-06): the
  // sheet's four, picked in the select at the dashboard's foot, so it is kept out of the settings
  // window. A user setting, so it follows the GM to another browser; an open dashboard and its select
  // take it without drawing again.
  game.settings.register(SYSTEM_ID, SETTINGS.dashboardTheme, {
    name: 'PUMPKINCOACH.Settings.DashboardTheme',
    hint: 'PUMPKINCOACH.Settings.DashboardThemeHint',
    scope: 'user',
    config: false,
    type: String,
    choices: Object.fromEntries(THEMES.map(t => [t, `PUMPKINCOACH.Sheet.Themes.${t}`])),
    default: THEMES[0],
    onChange: refreshDashboardTheme
  })
  // The guide (welcome/guide-app.mjs), for anyone; and whether the welcome opens at each GM's login.
  game.settings.registerMenu(SYSTEM_ID, 'guide', {
    name: 'PUMPKINCOACH.Guide.MenuName',
    label: 'PUMPKINCOACH.Guide.MenuLabel',
    hint: 'PUMPKINCOACH.Guide.MenuHint',
    icon: 'fa-solid fa-book-open',
    type: launcher(GuideApp),
    restricted: false
  })
  // Air Bladder's way (the maintainer's ask, 2026-12-01): on by default; its one switch is the box
  // in the welcome's own foot, so it sits in no settings group.
  record(SETTINGS.welcomeOnStart, Boolean, true)
  // A record, not configuration: the Party folder was made once (dashboard/party.mjs).
  record(SETTINGS.partyFolderMade, Boolean, false)
  // A record, not configuration: the one-time armor upgrade has run (data/armor-upgrade.mjs).
  record(SETTINGS.armorUpgraded, Boolean, false)
  // A record too: the one-time shield upgrade has run (data/armor-upgrade.mjs upgradeShields).
  record(SETTINGS.shieldsUpgraded, Boolean, false)
  // A record: the Rulebook pack shows players its pages page by page (rulebook/world-journal.mjs).
  record(SETTINGS.rulebookShown, Boolean, false)
}
