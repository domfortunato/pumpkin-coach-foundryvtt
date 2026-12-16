/* global CONFIG, Hooks, foundry, game, HTMLElement, document */
// Pumpkin Coach: the system's entry point. Registers its documents, data models and sheets, the
// settings and their menus (settings.mjs, settings-menus.mjs), the features' hooks, the buttons at the
// top of the Rollable Tables and Actors sidebars, and a small API at game.pumpkinCoach.
import { FLAG_SCOPE, SYSTEM_ID } from './constants.mjs'
import { canGenerate, createBlankPrincess, createPrincess, serveCreate } from './chargen/create.mjs'
import { GeneratorApp } from './chargen/generator-app.mjs'
import { ImportApp } from './rulebook/import-app.mjs'
import { readRulebookTables } from './rulebook/reader.mjs'
import { noticeStaleRich, worldTable, worldTableByKey } from './rulebook/world-tables.mjs'
import { worldCharacters } from './rulebook/world-actors.mjs'
import { worldItems } from './rulebook/world-items.mjs'
import { registerShowPageQuery, showRulebookPage, upgradeRulebookShown, worldRulebook } from './rulebook/world-journal.mjs'
import { registerPortraitShow } from './portraits/show.mjs'
import { registerRulebookSheet } from './rulebook/rulebook-sheet.mjs'
import { applyField, changeGift, pickField, recordOf, rollRest, setMode } from './sheet/chargen-mode.mjs'
import { PrincessSheet } from './sheet/princess-sheet.mjs'
import { NpcSheet } from './sheet/npc-sheet.mjs'
import { PileSheet } from './sheet/pile-sheet.mjs'
import { handlePileDrop, onCanvasDropPile, stripPlantedPileFlags } from './piles/pile.mjs'
import { QUERIES, registerQueries } from './give/relay.mjs'
import { PumpkinItemSheet } from './sheet/item-sheet.mjs'
import { PumpkinActor, PumpkinItem, PumpkinJournalEntryPage } from './documents.mjs'
import { ACTOR_DATA_MODELS, ITEM_DATA_MODELS } from './data/models.mjs'
import { buildPrintPage, printPrincess } from './sheet/print.mjs'
import { bindChatCard } from './sheet/rolls.mjs'
import { bindOfferCard, offerItem, onCanvasDrop, registerOfferQueries } from './give/offer.mjs'
import { MarketApp, registerMarketHooks } from './market/market-app.mjs'
import { bindRollCard, loadRollCards } from './sheet/roll-cards.mjs'
import { bindHeartHelp, registerHeartHelpQuery } from './sheet/heart-help-card.mjs'
import { bindDamageCard, bindWoundPrompt, promptWounded, redrawWoundPrompts, registerDamageQueries } from './sheet/damage.mjs'
import { bindDefendCard, onDefendTest, onDefendTestGone, registerDefendQuery } from './sheet/defend.mjs'
import { bindMishapCard, registerMishapQuery } from './sheet/mishap-card.mjs'
import { bindAreaCard, registerAreaQuery } from './sheet/area-damage.mjs'
import { loadSheetPartials } from './sheet/curses.mjs'
import { bindRaiseButton, levelApi, postRaise } from './sheet/level-up.mjs'
import { bindChangeLog, registerChangeLog } from './changelog/changelog.mjs'
import { registerCoreCreate } from './chargen/core-create.mjs'
import { upgradeVirtueDice } from './chargen/gift-switch.mjs'
import { registerEncumbrance } from './encumbrance-hooks.mjs'
import { fromThisTab, registerTabMarks } from './tab-mark.mjs'
import { registerOwnedStars } from './owned-star.mjs'
import { registerRandomMonster } from './monsters/random-monster.mjs'
import { mayShop } from './market/market.mjs'
import { GuideApp } from './welcome/guide-app.mjs'
import { WelcomeApp, registerWelcome, welcomeDue } from './welcome/welcome-app.mjs'
import { registerSettingsTools } from './welcome/settings-tab.mjs'
import { upgradeArmor, upgradeShields } from './data/armor-upgrade.mjs'
import { attackFromMacro, onHotbarDrop } from './sheet/attack-macro.mjs'
import { scanOnReady } from './portraits/folder.mjs'
import { themeChatCard } from './sheet/theme.mjs'
import { dashboardEnabled, openDashboard, registerDashboard } from './dashboard/dashboard-app.mjs'
import { bindDrawCard, registerShowQuery } from './dashboard/tables.mjs'
import { bindUndo, registerUndoHooks } from './chat/undo.mjs'
import { bindPluck, servePluckUndo } from './chat/pluck-undo.mjs'
import { registerSettings } from './settings.mjs'
import { clearOldTurns } from './turn.mjs'
import { registerCombat, registerCombatOrderGuard } from './combat/combat.mjs'
import { registerInitiativePrompt } from './combat/initiative-prompt.mjs'
import { registerTokenClass } from './canvas/token.mjs'

/**
 * The system's row of buttons at the top of a sidebar directory, above core's own Create and folder
 * buttons (Air Bladder's `directoryActions`, its take-over.js; the maintainer's ask, 2026-12-09:
 * docs/design.md, Buttons at the top of the sidebar). A header of its own before the directory's
 * header, wearing core's header classes so its buttons look like core's. It is no part of core's
 * template, so a render leaves it: each render takes the old row away and builds it again, so a
 * button whose setting has turned off goes. Scoped to this render's root, so a popped-out directory
 * gets its own. Null when the directory has no header to stand above.
 */
const directoryActions = html => {
  const root = html instanceof HTMLElement ? html : null
  root?.querySelector('header.pc-directory-actions')?.remove()
  const header = root?.querySelector('.directory-header')
  if (!header) return null
  const section = document.createElement('header')
  section.classList.add('pc-directory-actions', 'directory-header')
  const row = document.createElement('div')
  row.classList.add('header-actions', 'action-buttons', 'flexrow')
  section.append(row)
  header.before(section)
  return row
}

/** One button in the system's row (directoryActions). */
const directoryButton = (row, className, icon, label, onClick) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.classList.add(className)
  const i = document.createElement('i')
  i.className = `fa-solid ${icon}`
  i.inert = true
  const span = document.createElement('span')
  span.textContent = game.i18n.localize(label)
  button.append(i, span)
  button.addEventListener('click', onClick)
  row.append(button)
}

/** The system's buttons at the top of a directory, those given (each `[class, icon, label, onClick]`); none, no row. */
const topButtons = (html, buttons) => {
  const row = directoryActions(html)
  if (!row) return
  for (const b of buttons) directoryButton(row, ...b)
  if (!row.children.length) row.closest('header')?.remove()
}

Hooks.once('init', () => {
  // The system's documents and their data (documents.mjs, data/models.mjs).
  CONFIG.Actor.documentClass = PumpkinActor
  CONFIG.Item.documentClass = PumpkinItem
  CONFIG.JournalEntryPage.documentClass = PumpkinJournalEntryPage
  // A token's long name wraps onto more lines (canvas/token.mjs).
  registerTokenClass()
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
  // Initiative as the book has it, and the tracker that shows its sides (combat/combat.mjs).
  registerCombat()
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
  // The partials the actor sheets draw: the curses fold and the shared pieces of a thing's row (sheet/curses.mjs).
  loadSheetPartials()
  // The settings and the two settings menus (settings.mjs), in the order the settings window lists them.
  registerSettings()
  // Before any hook that asks which tab made a change (the change log, encumbrance, core's Create Actor).
  registerTabMarks()
  registerEncumbrance()
  // A star on the Princesses a player owns, in the Actors sidebar (owned-star.mjs).
  registerOwnedStars()
  // An open shop follows her coins, who may shop for whom, and the tables its stock is read from.
  registerMarketHooks()
  // Giving items (give/offer.mjs): the questions one client asks another.
  registerOfferQueries()
  // Item Piles and Drop (piles/pile.mjs): the drop the active GM's client does; and a player's Princess
  // the active GM's client makes for a player core lets create no actor (chargen/create.mjs).
  registerQueries({ [QUERIES.pileDrop]: handlePileDrop, [QUERIES.createPrincess]: serveCreate, [QUERIES.pluckUndo]: servePluckUndo })
  // A friend's Heart Die written onto a failed Virtue test's card by its author's client (sheet/heart-help-card.mjs).
  registerHeartHelpQuery()
  // Another GM's Apply on a defend card, run by the active GM's client, the card's one writer (sheet/defend.mjs).
  registerDefendQuery()
  // Likewise a damage card's Apply and a Gift ability's or spell's, and a healing card's Heal by its own
  // writer (sheet/damage.mjs, sheet/area-damage.mjs).
  registerDamageQueries()
  registerAreaQuery()
  // A Mishap's follow-up, run by its card's one writer (sheet/mishap-card.mjs).
  registerMishapQuery()
  // What a Princess's own card did, recorded on it for the Game Master's Undo (chat/undo.mjs).
  registerUndoHooks()
  // The change log (changelog/): the hooks that tell a user's changes to a Princess.
  registerChangeLog()
  // Core's Create Actor asks how to make a Princess (chargen/core-create.mjs).
  registerCoreCreate()
  registerRandomMonster()
  // The Game Master's dashboard (dashboard/): the query that shows a table on a player's screen.
  registerShowQuery()
  registerShowPageQuery()
  // Show to all: the query that opens a character's portrait on another user's screen (portraits/show.mjs).
  registerPortraitShow()
  registerDashboard()
  // The welcome's status marks follow the core book's path and the built tables (welcome/welcome-app.mjs).
  registerWelcome()
  // The welcome, the guide and the Rulebook from Foundry's Settings tab, for anyone (welcome/settings-tab.mjs).
  registerSettingsTools()
})

Hooks.once('ready', () => {
  // After Dice So Nice's own tracker hook, registered at init, so the tracker's order has the last word (combat/combat.mjs).
  registerCombatOrderGuard()
  // A Princess added to a combat asks her player, or the active GM, to roll initiative (combat/initiative-prompt.mjs).
  registerInitiativePrompt()
  // A turn a closed tab of this user left standing (turn.mjs).
  clearOldTurns().catch(err => console.warn('Pumpkin Coach | an old turn could not be cleared', err))
  // The active GM gives the armor of Princesses made before 2026-12-02 its Armor, once (data/armor-upgrade.mjs).
  upgradeArmor()
    .then(() => upgradeShields())
    .catch(err => console.warn('Pumpkin Coach | the armor upgrade failed', err))
  // The active GM opens a Rulebook pack built before players could see it, page by page, once.
  upgradeRulebookShown().catch(err => console.warn('Pumpkin Coach | the Rulebook upgrade failed', err))
  // The active GM moves a world that picked 3d4 + 4 for the Virtues to 3d4 + 3, once (chargen/gift-switch.mjs).
  upgradeVirtueDice().catch(err => console.warn('Pumpkin Coach | the Virtues formula upgrade failed', err))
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
    /** The Game Master's dashboard (dashboard/): api.openDashboard({ page: 'party' | 'chargen' | 'tables' }) */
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
  // A failed Virtue test's or attack's Use Heart Die to help!, after the card is drawn again (sheet/heart-help-card.mjs).
  bindHeartHelp(message, html)
  // A damage card's Apply for the Game Master, a healing card's Heal (sheet/damage.mjs).
  bindDamageCard(message, html)
  // A Wounded prompt's Roll for her owner or a GM, while the roll is owed (sheet/damage.mjs).
  bindWoundPrompt(message, html)
  // A defend card's Test buttons, and the GM's Roll the SAVEs and Apply damage (sheet/defend.mjs).
  bindDefendCard(message, html)
  // A Mishap's follow-ups on a Gift Dice or spell card (sheet/mishap-card.mjs).
  bindMishapCard(message, html)
  // The GM's Apply on a Gift ability's or a spell's card whose words mention damage (sheet/area-damage.mjs).
  bindAreaCard(message, html)
  // A card of the system's wears the theme of the Princess who speaks it (sheet/theme.mjs).
  themeChatCard(message, html)
  bindChatCard(message, html)
  bindOfferCard(message, html)
  bindChangeLog(message, html)
  // A dashboard draw's flavor line in this reader's language (dashboard/tables.mjs).
  bindDrawCard(message, html)
  // A level raise's button to her sheet (sheet/level-up.mjs).
  bindRaiseButton(html)
  // A player's clover on a d20 roll's card, to spend Pluck and take it back (chat/pluck-undo.mjs).
  bindPluck(message, html)
  // The Game Master's Undo on a card that keeps a record, last (chat/undo.mjs).
  bindUndo(message, html)
})

// A test asked for by a defend card, read onto its row by the active GM's client (sheet/defend.mjs).
Hooks.on('createChatMessage', message => onDefendTest(message))
// Such a test a GM took away (an Undo, or by hand): its row waits again (sheet/defend.mjs).
Hooks.on('deleteChatMessage', (message, _options, userId) => onDefendTestGone(message, userId))

// A Game Master's raise of a Princess's level (data/models.mjs keeps the levels gained as pending):
// the card to her owners, posted once, by the very tab that raised her (tab-mark.mjs; the model marks
// the raise's options itself). The options are shared by a batch's documents, so each raise is keyed by
// its actor's id.
Hooks.on('updateActor', (actor, _changed, options, userId) => {
  const raise = options?.pcLevelRaise?.[actor.id]
  if (raise && fromThisTab(options, userId)) postRaise(actor, raise)
})

// A Princess's fall to 0 (data/models.mjs marks it, in the fall's own write): the Wounded prompt, posted
// once, by the very tab that wrote it, as the raise's card is. And on every client, once the roll owed
// changes (rolled, or an Undo), her prompts are drawn again, so no stale Roll button stays.
Hooks.on('updateActor', (actor, changed, options, userId) => {
  if (options?.pcWoundOwed?.[actor.id] && fromThisTab(options, userId)) promptWounded(actor)
  if (foundry.utils.hasProperty(changed, `flags.${FLAG_SCOPE}.wound`)) redrawWoundPrompts(actor)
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

// GM: the import window from the top of the Rollable Tables sidebar.
Hooks.on('renderRollTableDirectory', (_app, html) => {
  topButtons(html, game.user.isGM ? [['pumpkin-coach-import-open', 'fa-table-list', 'PUMPKINCOACH.Sidebar.Import', () => ImportApp.open()]] : [])
})

// The generator and the marketplace from the top of the Actors sidebar, for whoever may use them.
Hooks.on('renderActorDirectory', (_app, html) => {
  topButtons(html, [
    canGenerate() && ['pumpkin-coach-chargen-open', 'fa-wand-magic-sparkles', 'PUMPKINCOACH.Sidebar.Chargen', () => GeneratorApp.open()],
    mayShop() && ['pumpkin-coach-market-open', 'fa-store', 'PUMPKINCOACH.Sidebar.Market', () => MarketApp.open()]
  ].filter(Boolean))
})
