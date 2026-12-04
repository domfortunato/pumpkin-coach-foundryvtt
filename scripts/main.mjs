/* global CONFIG, CONST, Hooks, foundry, game, ui, HTMLElement, document */
// Pumpkin Coach: the system's entry point. Registers its documents, data models and sheets, the
// settings, the import window's menu, the buttons at the foot of the Rollable Tables and Actors
// sidebars, and a small API at game.pumpkinCoach.
import { SYSTEM_ID, SETTINGS } from './constants.mjs'
import { ARMOR_VALUES, shieldLacksArmor } from './system-fields.mjs'
import { canGenerate, createBlankPrincess, createPrincess } from './chargen/create.mjs'
import { GeneratorApp } from './chargen/generator-app.mjs'
import { SOURCES } from './rulebook/catalogue.mjs'
import { ImportApp } from './rulebook/import-app.mjs'
import { readRulebookTables } from './rulebook/reader.mjs'
import { noticeStaleRich, worldTable, worldTableByKey } from './rulebook/world-tables.mjs'
import { worldCharacters } from './rulebook/world-actors.mjs'
import { worldItems } from './rulebook/world-items.mjs'
import { registerShowPageQuery, showRulebookPage, upgradeRulebookShown, worldRulebook } from './rulebook/world-journal.mjs'
import { registerRulebookSheet } from './rulebook/rulebook-sheet.mjs'
import { applyField, changeGift, pickField, recordOf, rollRest, setMode } from './sheet/chargen-mode.mjs'
import { POPOUT } from './sheet/popout.mjs'
import { PrincessSheet } from './sheet/princess-sheet.mjs'
import { NpcSheet } from './sheet/npc-sheet.mjs'
import { PileSheet } from './sheet/pile-sheet.mjs'
import { handlePileDrop, onCanvasDropPile, stripPlantedPileFlags } from './piles/pile.mjs'
import { QUERIES, registerQueries } from './give/relay.mjs'
import { PumpkinItemSheet } from './sheet/item-sheet.mjs'
import { PumpkinActor, PumpkinItem } from './documents.mjs'
import { ACTOR_DATA_MODELS, ITEM_DATA_MODELS } from './data/models.mjs'
import { DEFAULT_RAIL_SIDE, RAIL, placeEveryRail } from './sheet/tab-rail.mjs'
import { buildPrintPage, printPrincess } from './sheet/print.mjs'
import { bindChatCard } from './sheet/rolls.mjs'
import { syncTooltips } from './sheet/tooltips.mjs'
import { bindOfferCard, offerItem, onCanvasDrop, redrawOfferCards, registerOfferQueries } from './give/offer.mjs'
import { MARKET_ID, MarketApp, registerMarketHooks } from './market/market-app.mjs'
import { bindRollCard, loadRollCards } from './sheet/roll-cards.mjs'
import { bindHeartHelp, registerHeartHelpQuery } from './sheet/heart-help-card.mjs'
import { bindDamageCard } from './sheet/damage.mjs'
import { bindMishapCard } from './sheet/mishap-card.mjs'
import { loadCursePartial } from './sheet/curses.mjs'
import { bindRaiseButton, levelApi, postRaise } from './sheet/level-up.mjs'
import { bindChangeLog, registerChangeLog } from './changelog/changelog.mjs'
import { registerCoreCreate } from './chargen/core-create.mjs'
import { registerEncumbrance } from './encumbrance-hooks.mjs'
import { registerTabMarks } from './tab-mark.mjs'
import { registerRandomMonster } from './monsters/random-monster.mjs'
import { mayShop } from './market/market.mjs'
import { GuideApp } from './welcome/guide-app.mjs'
import { launcher } from './menu-launcher.mjs'
import { WelcomeApp, welcomeDue } from './welcome/welcome-app.mjs'
import { upgradeArmor, upgradeShields } from './data/armor-upgrade.mjs'
import { attackFromMacro, onHotbarDrop } from './sheet/attack-macro.mjs'
import { registerPortraitSettings, scanOnReady } from './portraits/folder.mjs'
import { themeChatCard } from './sheet/theme.mjs'
import { closeDashboard, dashboardEnabled, openDashboard, placeDashboardButton, refreshDamagePage, refreshParty, registerDashboard } from './dashboard/dashboard-app.mjs'
import { bindDrawCard, registerShowQuery } from './dashboard/tables.mjs'
import { bindUndo, registerUndoHooks } from './chat/undo.mjs'

/** A button at the foot of a sidebar directory, replacing an earlier one of the same class. */
const footerButton = (html, className, icon, label, onClick) => {
  const root = html instanceof HTMLElement ? html : null
  if (!root) return
  root.querySelector(`.${className}`)?.remove()
  let footer = root.querySelector('.directory-footer')
  if (!footer) {
    footer = document.createElement('footer')
    footer.classList.add('directory-footer')
    root.appendChild(footer)
  }
  const button = document.createElement('button')
  button.type = 'button'
  button.classList.add(className)
  const i = document.createElement('i')
  i.className = `fa-solid ${icon}`
  i.inert = true
  button.append(i, document.createTextNode(` ${game.i18n.localize(label)}`))
  button.addEventListener('click', onClick)
  footer.appendChild(button)
}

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

Hooks.once('init', () => {
  // The system's documents and their data (documents.mjs, data/models.mjs).
  CONFIG.Actor.documentClass = PumpkinActor
  CONFIG.Item.documentClass = PumpkinItem
  CONFIG.Actor.dataModels = ACTOR_DATA_MODELS
  CONFIG.Item.dataModels = ITEM_DATA_MODELS
  // A pile and a random monster track nothing. Their entries must be there and empty: a type with no
  // entry is offered every other type's choices put together (core's _getConfiguredTrackedAttributes).
  CONFIG.Actor.trackableAttributes = {
    character: { bar: ['hp'], value: ['armor.value', 'level.value'] },
    npc: { bar: ['hp'], value: ['armor.value', 'level.value', 'save.value'] },
    pile: { bar: [], value: [] },
    randomMonster: { bar: [], value: [] }
  }
  // Only the formula: the rest of core's initiative settings stay core's.
  CONFIG.Combat.initiative.formula = '1d20'
  // The sheets. Core has no sheet of its own for these documents to unregister.
  const { Actors, Items } = foundry.documents.collections
  Actors.registerSheet(SYSTEM_ID, PrincessSheet, { types: ['character'], makeDefault: true, label: 'PUMPKINCOACH.Sheet.Label' })
  // The NPC and item sheets wear the theme of the Princess or the first one (sheet/theme.mjs), not core's light or dark.
  Actors.registerSheet(SYSTEM_ID, NpcSheet, { types: ['npc'], makeDefault: true, label: 'PUMPKINCOACH.Npc.Label', themes: null })
  // An Item Pile's sheet (sheet/pile-sheet.mjs), themed as the NPC sheet is.
  Actors.registerSheet(SYSTEM_ID, PileSheet, { types: ['pile'], makeDefault: true, label: 'PUMPKINCOACH.Pile.Label', themes: null })
  Items.registerSheet(SYSTEM_ID, PumpkinItemSheet, { makeDefault: true, label: 'PUMPKINCOACH.Item.Label', themes: null })
  // The Rulebook compendium's pages open at their page (rulebook/rulebook-sheet.mjs); no default.
  registerRulebookSheet()
  // The roll cards' templates, so each client can draw a card again in its own language (sheet/roll-cards.mjs).
  loadRollCards()
  // The curses fold, a partial both actor sheets draw (sheet/curses.mjs).
  loadCursePartial()
  // The generator (chargen/create.mjs): its switch, and whether players may use it.
  game.settings.register(SYSTEM_ID, SETTINGS.chargen, {
    name: 'PUMPKINCOACH.Settings.Chargen',
    hint: 'PUMPKINCOACH.Settings.ChargenHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    onChange: redrawFeature
  })
  game.settings.register(SYSTEM_ID, SETTINGS.playerChargen, {
    name: 'PUMPKINCOACH.Settings.PlayerChargen',
    hint: 'PUMPKINCOACH.Settings.PlayerChargenHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false,
    onChange: redrawFeature
  })
  // The GM's own books (rulebook/reader.mjs): a path and a page offset each. Only paths are stored.
  for (const source of Object.values(SOURCES)) {
    game.settings.register(SYSTEM_ID, source.settings.pdf, {
      name: `PUMPKINCOACH.Settings.${source.lang}Pdf`,
      hint: `PUMPKINCOACH.Settings.${source.lang}PdfHint`,
      scope: 'world',
      config: true,
      type: String,
      filePicker: 'text',
      default: ''
    })
    game.settings.register(SYSTEM_ID, source.settings.offset, {
      name: `PUMPKINCOACH.Settings.${source.lang}Offset`,
      hint: 'PUMPKINCOACH.Settings.OffsetHint',
      scope: 'world',
      config: true,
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
  // The book's optional Abundant Gifts (core page 45): a level-up may take another Gift's next ability.
  game.settings.register(SYSTEM_ID, SETTINGS.abundantGifts, {
    name: 'PUMPKINCOACH.Settings.AbundantGifts',
    hint: 'PUMPKINCOACH.Settings.AbundantGiftsHint',
    scope: 'world',
    config: true,
    restricted: true,
    type: Boolean,
    default: false,
    onChange: () => {
      redrawSheets()
    }
  })
  // The GM's Self-Care award (the maintainer's ruling, 2026-12-04): switched on the dashboard's Party
  // page, not in the settings menu. While on, players set their Princesses' Self-Care Heart Dice.
  game.settings.register(SYSTEM_ID, SETTINGS.selfCareAward, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false,
    onChange: () => {
      redrawSheets()
      refreshParty()
    }
  })
  // Spent dice kept track of (the maintainer's ask, 2026-12-02): a Gift Dice roll ticks the dice that
  // showed 4 to 6, a Heart Dice roll the dice rolled, and the sheet gains Rest and Picnic.
  game.settings.register(SYSTEM_ID, SETTINGS.trackDice, {
    name: 'PUMPKINCOACH.Settings.TrackDice',
    hint: 'PUMPKINCOACH.Settings.TrackDiceHint',
    scope: 'world',
    config: true,
    restricted: true,
    type: Boolean,
    default: true,
    onChange: () => {
      redrawSheets()
    }
  })
  // Encumbrance (the maintainer's ask, 2026-12-04; encumbrance.mjs): the Purse's note and count against
  // her RESOLVE, the Encumbered chip, and Weary ticked and unticked by her load.
  game.settings.register(SYSTEM_ID, SETTINGS.encumbrance, {
    name: 'PUMPKINCOACH.Settings.Encumbrance',
    hint: 'PUMPKINCOACH.Settings.EncumbranceHint',
    scope: 'world',
    config: true,
    restricted: true,
    type: Boolean,
    default: true,
    onChange: () => {
      redrawSheets()
    }
  })
  // Damage and Wounds (the maintainer's ask, 2026-12-04; sheet/damage.mjs): the Game Master applies a
  // damage card to Princesses, a fall to 0 rolls on the Wounded table, healing and first aid change
  // Heart Points, and an Ailment sets its Virtue's tests to disadvantage.
  game.settings.register(SYSTEM_ID, SETTINGS.damage, {
    name: 'PUMPKINCOACH.Settings.Damage',
    hint: 'PUMPKINCOACH.Settings.DamageHint',
    scope: 'world',
    config: true,
    restricted: true,
    type: Boolean,
    default: true,
    onChange: () => {
      redrawSheets()
      ui.chat?.render()
      // An open dashboard gains or loses its Damage page (dashboard/dashboard-app.mjs).
      refreshDamagePage()
    }
  })
  // Before any hook that asks which tab made a change (the change log, encumbrance).
  registerTabMarks()
  registerEncumbrance()
  game.settings.registerMenu(SYSTEM_ID, 'import', {
    name: 'PUMPKINCOACH.Import.MenuName',
    label: 'PUMPKINCOACH.Import.MenuLabel',
    hint: 'PUMPKINCOACH.Import.MenuHint',
    icon: 'fa-solid fa-table-list',
    type: launcher(ImportApp),
    restricted: true
  })
  // The marketplace (market/market.mjs): its switch, whether players may shop, and the GM's prices by item.
  game.settings.register(SYSTEM_ID, SETTINGS.market, {
    name: 'PUMPKINCOACH.Settings.Market',
    hint: 'PUMPKINCOACH.Settings.MarketHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    onChange: redrawFeature
  })
  game.settings.register(SYSTEM_ID, SETTINGS.playerMarket, {
    name: 'PUMPKINCOACH.Settings.PlayerMarket',
    hint: 'PUMPKINCOACH.Settings.PlayerMarketHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    onChange: redrawFeature
  })
  game.settings.register(SYSTEM_ID, SETTINGS.marketPrices, {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
    // Every client's open shop shows the GM's new price, the GM's own included.
    onChange: () => foundry.applications.instances.get(MARKET_ID)?.render()
  })
  // An open shop follows her coins, who may shop for whom, and the tables its stock is read from.
  registerMarketHooks()
  // Giving items (give/offer.mjs): its switch, and the questions one client asks another.
  game.settings.register(SYSTEM_ID, SETTINGS.give, {
    name: 'PUMPKINCOACH.Settings.Give',
    hint: 'PUMPKINCOACH.Settings.GiveHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    // Cards already posted show or lose their Accept and Decline on every client.
    onChange: () => redrawOfferCards()
  })
  registerOfferQueries()
  // Item Piles and Drop (piles/pile.mjs): one switch, and the drop the active GM's client does.
  game.settings.register(SYSTEM_ID, SETTINGS.piles, {
    name: 'PUMPKINCOACH.Settings.Piles',
    hint: 'PUMPKINCOACH.Settings.PilesHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    onChange: () => redrawFeature()
  })
  registerQueries({ [QUERIES.pileDrop]: handlePileDrop })
  // A friend's Heart Die written onto a failed Virtue test's card by its author's client (sheet/heart-help-card.mjs).
  registerHeartHelpQuery()
  // What a Princess's own card did, recorded on it for the Game Master's Undo (chat/undo.mjs).
  registerUndoHooks()
  // The change log (changelog/): its switch, and the hooks that tell a user's changes to a Princess.
  game.settings.register(SYSTEM_ID, SETTINGS.changeLog, {
    name: 'PUMPKINCOACH.Settings.ChangeLog',
    hint: 'PUMPKINCOACH.Settings.ChangeLogHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true
  })
  registerChangeLog()
  // Core's Create Actor asks how to make a Princess (chargen/core-create.mjs).
  registerCoreCreate()
  registerRandomMonster()
  // The Game Master's dashboard (dashboard/): its switch, the party's marching order, and the query
  // that shows a table on a player's screen.
  game.settings.register(SYSTEM_ID, SETTINGS.dashboard, {
    name: 'PUMPKINCOACH.Settings.Dashboard',
    hint: 'PUMPKINCOACH.Settings.DashboardHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    // Off, the button goes and an open dashboard closes with it.
    onChange: () => {
      placeDashboardButton()
      if (!dashboardEnabled()) closeDashboard()
    }
  })
  game.settings.register(SYSTEM_ID, SETTINGS.marchingOrder, {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
    onChange: () => refreshParty()
  })
  registerShowQuery()
  registerShowPageQuery()
  registerDashboard()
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
  game.settings.register(SYSTEM_ID, SETTINGS.welcomeOnStart, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: true
  })
  // A record, not configuration: the Party folder was made once (dashboard/party.mjs).
  game.settings.register(SYSTEM_ID, SETTINGS.partyFolderMade, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false
  })
  // A record, not configuration: the one-time armor upgrade has run (data/armor-upgrade.mjs).
  game.settings.register(SYSTEM_ID, SETTINGS.armorUpgraded, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false
  })
  // A record too: the one-time shield upgrade has run (data/armor-upgrade.mjs upgradeShields).
  game.settings.register(SYSTEM_ID, SETTINGS.shieldsUpgraded, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false
  })
  // A record: the Rulebook pack shows players its pages page by page (rulebook/world-journal.mjs).
  game.settings.register(SYSTEM_ID, SETTINGS.rulebookShown, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false
  })
})

Hooks.once('ready', () => {
  // The active GM gives the armor of Princesses made before 2026-12-02 its Armor, once (data/armor-upgrade.mjs).
  upgradeArmor()
    .then(() => upgradeShields())
    .catch(err => console.warn('Pumpkin Coach | the armor upgrade failed', err))
  // The active GM opens a Rulebook pack built before players could see it, page by page, once.
  upgradeRulebookShown().catch(err => console.warn('Pumpkin Coach | the Rulebook upgrade failed', err))
  // The active GM makes sure of the portrait folder and scans it (portraits/folder.mjs).
  scanOnReady()
  // The active GM is told of Gift ability tables an older version built flat (rulebook/world-tables.mjs).
  try { noticeStaleRich() } catch (err) { console.warn('Pumpkin Coach | the table format check failed', err) }
  const mod = game.system
  game.pumpkinCoach = {
    version: mod.version,
    openImport: () => ImportApp.open(),
    readRulebookTables,
    worldTable,
    worldTableByKey,
    /** The characters built from the books' stat blocks (rulebook/world-actors.mjs): api.worldCharacters() */
    worldCharacters,
    /** The items built from the books' magic tables (rulebook/world-items.mjs): api.worldItems() */
    worldItems,
    /** The Rulebook compendium's pages (rulebook/world-journal.mjs): await api.worldRulebook() */
    worldRulebook,
    /** Show the players a book's page (GM): await api.showRulebookPage({ source, section, page }) */
    showRulebookPage,
    /** The Create a Princess window: api.openGenerator() */
    openGenerator: () => GeneratorApp.open(),
    /** Roll and create a Princess without the window: await api.createPrincess({ name, honorific, pronouns, gift, sheet }) */
    createPrincess,
    /** A Princess with nothing rolled, in the sheet's creation mode: await api.createBlankPrincess({ name, honorific, pronouns, sheet }) */
    createBlankPrincess,
    /** The sheet's creation mode (sheet/chargen-mode.mjs): setMode(actor, on), applyField(actor, key, { value, offer, clear }), pickField, rollRest, changeGift, recordOf. */
    chargen: { setMode, applyField, pickField, rollRest, changeGift, recordOf },
    /** The sheet's Level up page (sheet/level-up.mjs): levelState, pendingLevel, levelView, abilityOptions, rollLevelStep(actor, key), clearLevelStep, finishLevel. */
    level: levelApi,
    /** The Princess sheet class (sheet/princess-sheet.mjs). */
    PrincessSheet,
    /** Print a Princess (sheet/print.mjs): api.printPrincess(actor); buildPrintPage(win, actor) fills a window without printing. */
    printPrincess,
    buildPrintPage,
    /** The guide and the welcome (welcome/): api.openGuide(), api.openWelcome(), api.welcomeDue() */
    openGuide: () => GuideApp.open(),
    openWelcome: () => WelcomeApp.open(),
    welcomeDue,
    /** A weapon's attack, as its d20 on the Purse makes it (the hotbar macro's call; sheet/attack-macro.mjs). */
    attack: (uuid, options) => attackFromMacro(uuid, options),
    /** The marketplace (market/): api.openMarket(actor?) */
    openMarket: actor => MarketApp.open(actor),
    /** Giving (give/offer.mjs): await api.offerItem(item) asks whom to give it to and posts the offer. */
    offerItem,
    /** The Game Master's dashboard (dashboard/): api.openDashboard({ page: 'party' | 'tables' }) */
    openDashboard: options => dashboardEnabled() ? openDashboard(options) : null
  }
  console.log(`${mod.title} | ${mod.version} ready`)
  // The welcome at each Game Master's login, unless the box in its foot was unticked.
  WelcomeApp.openIfDue()
})

// The chat: the roll button on the sheet's item cards (sheet/rolls.mjs), and the offer cards' buttons (give/offer.mjs).
Hooks.on('renderChatMessageHTML', (message, html) => {
  // A roll card in this reader's language (sheet/roll-cards.mjs), before it is themed.
  bindRollCard(message, html)
  // A failed Virtue test's Add Heart Die, after the card is drawn again (sheet/heart-help-card.mjs).
  bindHeartHelp(message, html)
  // A damage card's Apply for the Game Master, a healing card's Heal (sheet/damage.mjs).
  bindDamageCard(message, html)
  // A Mishap's follow-ups on a Gift Dice or spell card (sheet/mishap-card.mjs).
  bindMishapCard(message, html)
  // A card of the system's wears the theme of the Princess who speaks it (sheet/theme.mjs).
  themeChatCard(message, html)
  bindChatCard(message, html)
  bindOfferCard(message, html)
  bindChangeLog(message, html)
  // A dashboard draw's flavor line in this reader's language (dashboard/tables.mjs).
  bindDrawCard(message, html)
  // A level raise's button to her sheet (sheet/level-up.mjs).
  bindRaiseButton(html)
  // The Game Master's Undo on a card that keeps a record, last (chat/undo.mjs).
  bindUndo(message, html)
})

// A Game Master's raise of a Princess's level (data/models.mjs keeps the levels gained as pending):
// the card to her owners, posted once, by the client (the very tab) that raised her. The options are
// shared by a batch's documents, so each raise is keyed by its actor's id.
Hooks.on('updateActor', (actor, _changed, options, userId) => {
  const raise = options?.pcLevelRaise?.[actor.id]
  if (raise && userId === game.user.id) postRaise(actor, raise)
})

// A thing added to a Princess goes to the bottom of her list, as Air Bladder's do (chargen/order.mjs):
// without a sort it would arrive at 0, above everything. A batch counts on from the shared options.
Hooks.on('preCreateItem', (item, _data, options) => {
  // A thing named as a shield, made with no Armor and no die, takes a shield's Armor (system-fields.mjs).
  if (shieldLacksArmor(item._source)) item.updateSource({ 'system.armor': ARMOR_VALUES.shield })
  const actor = item.parent
  if (actor?.documentName !== 'Actor' || actor.type !== 'character' || item._source.sort) return
  options.pcNextSort ??= {}
  const last = options.pcNextSort[actor.id] ?? actor.items.reduce((max, i) => Math.max(max, i.sort ?? 0), 0)
  options.pcNextSort[actor.id] = last + CONST.SORT_INTEGER_DENSITY
  item.updateSource({ sort: options.pcNextSort[actor.id] })
})

// An item dropped on an Item Pile's token: moved onto it, or offered to its owner (piles/pile.mjs); first,
// so a drop it takes goes no further.
Hooks.on('dropCanvasData', onCanvasDropPile)
// An item dropped on a token: moved to a Princess of the user's, offered to another's (give/offer.mjs).
Hooks.on('dropCanvasData', onCanvasDrop)
// A Dropped Item Pile flag a player planted on an actor of their own is taken off by the active GM (piles/pile.mjs).
Hooks.on('createActor', (actor, _options, userId) => stripPlantedPileFlags(actor, userId))
Hooks.on('updateActor', (actor, _changes, _options, userId) => stripPlantedPileFlags(actor, userId))
Hooks.once('ready', () => stripPlantedPileFlags())
// A weapon dropped on the hotbar: a macro of its attack (sheet/attack-macro.mjs); any other drop is core's.
Hooks.on('hotbarDrop', onHotbarDrop)

// GM: the import window from the foot of the Rollable Tables sidebar.
Hooks.on('renderRollTableDirectory', (_app, html) => {
  if (!game.user.isGM) return
  footerButton(html, 'pumpkin-coach-import-open', 'fa-table-list', 'PUMPKINCOACH.Sidebar.Import', () => ImportApp.open())
})

// The generator and the marketplace from the foot of the Actors sidebar, for whoever may use them.
Hooks.on('renderActorDirectory', (_app, html) => {
  if (canGenerate()) footerButton(html, 'pumpkin-coach-chargen-open', 'fa-wand-magic-sparkles', 'PUMPKINCOACH.Sidebar.Chargen', () => GeneratorApp.open())
  if (mayShop()) footerButton(html, 'pumpkin-coach-market-open', 'fa-store', 'PUMPKINCOACH.Sidebar.Market', () => MarketApp.open())
})
