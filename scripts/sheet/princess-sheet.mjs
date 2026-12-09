/* global foundry, game */
/**
 * The Princess sheet: the ApplicationV2 sheet of the system's `character` actors (docs/design.md,
 * Design decisions). Five pages (Virtues, Gifts, Purse, Story, Special) on a thumb rail, the Virtues
 * page under a head with the portrait, name, level and pronouns, and every page over a foot with the
 * theme, the system's notice and a pumpkin; her dice on a rail of their own. It writes the
 * system's own fields (system-fields.mjs) through the form, and shows a Gift's text from the GM's
 * tables (gift-view.mjs), never from the system itself. Its tooltips (tooltips.mjs) and its pop-out
 * into a browser window of its own (popout.mjs, on core's detach) are each user's own preference;
 * its print button (print.mjs) puts the Princess on two pages through the browser's print dialog.
 * Its creation mode (chargen-mode.mjs) adds a Creation page where each step of the rulebook's
 * character creation is rolled again, picked by hand or taken away.
 */
import { FLAG_SCOPE, SYSTEM_PATH } from '../constants.mjs'
import { bySortThenName } from '../chargen/order.mjs'
import { canHaveUses, usesOf } from './uses-rules.mjs'
import { plainText, worldServices } from '../rulebook/world-rows.mjs'
import { AILMENTS, BONUS_HEART, CARE_HEART, EQUIP_TOGGLE, GIFT_DICE, ITEM_TYPES, MAX_SELF_CARE, PROSE_FIELDS, STORY, THEMES, TRAUMA, VIRTUES, hasBonus, hasExtra, levelOf, rollFormula, selfCareOf, slotsOf } from '../system-fields.mjs'
import { arrivalData, canGive, giveEnabled, moveItem, offerFromDrop, refuseCoins } from '../give/offer.mjs'
import { MarketApp } from '../market/market-app.mjs'
import { canDrop, confirmDrop, pileName, pilesEnabled, refuseNoSource } from '../piles/pile.mjs'
import { WelcomeApp } from '../welcome/welcome-app.mjs'
import { canShopFor } from '../market/market.mjs'
import { applyField, canUseMode, chargenView, inMode, pickField, pickGift, rollRest, setMode } from './chargen-mode.mjs'
import { canLevel, clearLevelStep, finishLevel, levelView, pendingText, rollLevelStep } from './level-up.mjs'
import { levelChoices } from '../chargen/level-fields.mjs'
import { giftView } from './gift-view.mjs'
import { abilityToShare } from './gift-lookup.mjs'
import { popOutOnOpen } from './popout.mjs'
import { RAILED, placeRail, placeRailSoon } from './tab-rail.mjs'
import { ROMAN, diceBoxes, heartBoxes } from './print-layout.mjs'
import { printPrincess } from './print.mjs'
import { postAbility, rollGiftDice, rollHeartDice, rollPool, selfCareOpen, trackDice, virtueTest, weaponAttack } from './rolls.mjs'
import { picnicPrincess, restPrincess } from './rest.mjs'
import { damageOn, firstAid, removeWound, rollWounded, woundOwed, woundsView } from './damage.mjs'
import { goodieOf } from './goodie-rules.mjs'
import { applyTooltips } from './tooltips.mjs'
import { watchName } from './fit-name.mjs'
import { watchMore } from './more-below.mjs'
import { askCount } from './count-dialog.mjs'
import { countPlan, extraTogglePatch, giftKeys, heartSources, selfCareOn } from './dice-track.mjs'
import { formNumbers, submitRestoring } from './form-numbers.mjs'
import { proseView } from './plain-sheet.mjs'
import { movesWindow, saveProseDrafts, watchProse } from './prose-drafts.mjs'
import { encumbranceOn } from '../encumbrance-hooks.mjs'
import { VIRTUE_TABLE, virtueTexts } from './virtue-view.mjs'
import { AILMENT_TABLE, ailmentTexts, ailmentTip } from './ailment-view.mjs'
import { HP_TABLE, hpTip } from './hp-view.mjs'
import { TRAUMA_TABLE, traumaTexts } from './trauma-view.mjs'
import { bindCurseTicks, cursesView } from './curses.mjs'
import { bindArmorBox, resetArmor, stepArmor, stepHp } from './number-steps.mjs'
import { grimoiresOf, writeIn } from './magic.mjs'
import { takesPages } from './magic-rules.mjs'
import { curseRoll, curseShare, editable, itemCast, itemCreateOf, itemDelete, itemEdit, itemGive, itemInto, itemPost, itemRecharge, itemRoll, openImport, rollD20, rowItem } from './sheet-actions.mjs'
import { magicRow, ownerDiceMarks, rowKind } from './item-rows.mjs'
import { toggleEquip } from './equip.mjs'
import { pickPortrait, portraitStrip, randomPortrait } from '../portraits/picker.mjs'
import { stripScroll } from '../portraits/paths.mjs'
import { setPortrait } from '../portraits/set-portrait.mjs'
import { plural } from '../i18n.mjs'
import { themeOf } from './theme.mjs'
import { extraRows, giftTitle, loadNote, talentsLine } from './princess-view.mjs'

const { HandlebarsApplicationMixin } = foundry.applications.api
const { ActorSheetV2 } = foundry.applications.sheets
const L = k => game.i18n.localize(k)
const T = `${SYSTEM_PATH}/templates/sheet`

/** The pages, in the user's order (2026-12-01): Virtues, Gifts, Purse, Story, Special. A sheet opens on Virtues. */
const TAB_IDS = ['virtues', 'gifts', 'purse', 'story', 'special']
/** The pages a viewer with Limited permission does not see. */
const OWNER_TABS = ['virtues', 'gifts', 'purse', 'special']
/**
 * The Heart Dice nobody gives back by hand while Self-Care Dice are locked: her Self-Care dice, for
 * the GM too (the user's ruling, 2026-12-05), and her Bonus Die, for a player (the GM gives it; the
 * maintainer's ruling, 2026-12-04). Spent, they are drawn disabled (#heartGroups), and a crafted
 * form's untick is refused (#guardHeartDice).
 */
const heldHeart = () => game.user.isGM ? CARE_HEART : [BONUS_HEART, ...CARE_HEART]
/**
 * Whether heldHeart holds: while Self-Care Dice are locked, and always while the world plays without
 * them (the self-care setting), when the Party page has no lock to open (Foundry review #8: a world
 * left unlocked as the setting went off let a player give back a spent Bonus Die by hand).
 */
const holdingHeart = () => !selfCareOpen() || !selfCareOn()
/**
 * Whether her Heart Dice change for this user only by rolling them: a player's, while spent dice are
 * kept track of (the user's ask, 2026-12-09: a player spends them with the Roll, or a Picnic, never by
 * clicking a die; a Rest gives back the Level dice, the GM the others). Drawn disabled
 * (#heartGroups), and a crafted form's tick or untick is dropped (#guardHeartDice). With tracking off
 * the boxes are a player's own marks, so they stay hers to click. The GM clicks them as before.
 */
const heartByRollOnly = () => !game.user.isGM && trackDice()
/** Each page's icon on the thumb rail (tab-rail.mjs); its name is the icon's tooltip and label. */
const TAB_ICONS = {
  chargen: 'fa-solid fa-wand-magic-sparkles',
  levelup: 'fa-solid fa-arrow-up',
  story: 'fa-solid fa-book-heart',
  virtues: 'fa-solid fa-heart',
  gifts: 'fa-solid fa-gift',
  purse: 'fa-solid fa-bag-shopping',
  special: 'fa-solid fa-star'
}

export class PrincessSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ['pumpkin-coach', 'pc-sheet', RAILED],
    // 860 tall: the Virtues page fits whole, with a little air, with the free Heart Dice option's count row in the head
    // (it needed 22px more than 800; the maintainer saw it squashed, 2026-12-02). Widen, never shrink.
    position: { width: 700, height: 860 },
    window: { resizable: true, contentClasses: ['pc-sheet-content'] },
    form: { submitOnChange: true },
    actions: {
      // The actions named without PrincessSheet.# come from sheet-actions.mjs, which the NPC and pile sheets wire too.
      rollVirtue: editable(PrincessSheet.#onRollVirtue),
      rollD20: editable(rollD20),
      rollPool: editable(PrincessSheet.#onRollPool),
      // The dice rail's red burst: the Attack window (attack-window.mjs), on the weapon she last attacked with.
      attack: editable(PrincessSheet.#onAttack),
      rollGiftDice: editable(PrincessSheet.#onRollGiftDice),
      rollHeartDice: editable(PrincessSheet.#onRollHeartDice),
      rest: editable(PrincessSheet.#onRest),
      firstAid: editable(PrincessSheet.#onFirstAid),
      rollWound: editable(PrincessSheet.#onRollWound),
      removeWound: editable(PrincessSheet.#onRemoveWound),
      extraToggle: editable(PrincessSheet.#onExtraToggle),
      picnic: editable(PrincessSheet.#onPicnic),
      hpStep: editable(PrincessSheet.#onHpStep),
      armorReset: editable(PrincessSheet.#onArmorReset),
      armorStep: editable(PrincessSheet.#onArmorStep),
      itemEquip: editable(PrincessSheet.#onItemEquip),
      itemCreate: editable(itemCreateOf(Object.values(ITEM_TYPES))),
      itemEdit,
      itemDelete: editable(itemDelete),
      itemPost: editable(itemPost),
      // The hover icon that shows a thing or a Gift ability in the chat (the maintainer's ask, 2026-12-04).
      itemShare: editable(itemPost),
      abilityShare: editable(PrincessSheet.#onAbilityShare),
      // A thing's description, opened and closed on the line under its row: anyone who can see her may read it.
      itemDescribe: PrincessSheet.#onItemDescribe,
      itemRoll: editable(itemRoll),
      itemAttack: editable(PrincessSheet.#onItemAttack),
      itemUse: editable(PrincessSheet.#onItemUse),
      itemCount: editable(PrincessSheet.#onItemCount),
      itemGive,
      itemDrop: editable(PrincessSheet.#onItemDrop),
      // Magic (magic.mjs): cast, a thing's recharge, a spell written into a grimoire.
      itemCast: editable(itemCast),
      itemRecharge: editable(itemRecharge),
      itemInto: editable(itemInto),
      openImport,
      openMarket: PrincessSheet.#onOpenMarket,
      openWelcome: PrincessSheet.#onOpenWelcome,
      openGifts: PrincessSheet.#onOpenGifts,
      // The Virtues page's Cursed chip opens the Special page, where her curses are (curses.mjs).
      openSpecial: PrincessSheet.#onOpenSpecial,
      // Its Encumbered chip opens the Purse, where her things are (encumbrance.mjs).
      openPurse: PrincessSheet.#onOpenPurse,
      curseRoll: editable(curseRoll),
      curseShare: editable(curseShare),
      // The portrait picker and its die (portraits/; Air Bladder's, ported).
      editPortrait: editable(PrincessSheet.#onEditPortrait),
      rollPortrait: editable(PrincessSheet.#onRollPortrait),
      stripPortrait: editable(PrincessSheet.#onStripPortrait),
      print: PrincessSheet.#onPrint,
      toggleChargen: PrincessSheet.#onToggleChargen,
      chargenRoll: PrincessSheet.#onChargenRoll,
      chargenPick: PrincessSheet.#onChargenPick,
      // Her Gift chosen in the Gift picker (gift-picker.mjs): the Gifts page's name box and list icon.
      giftPick: PrincessSheet.#onGiftPick,
      chargenClear: PrincessSheet.#onChargenClear,
      chargenRest: PrincessSheet.#onChargenRest,
      levelRoll: PrincessSheet.#onLevelRoll,
      levelClear: PrincessSheet.#onLevelClear,
      levelDone: PrincessSheet.#onLevelDone
    }
  }

  static PARTS = {
    // The rails (the pages, and her dice beneath them), a part of its own drawn first, straight inside
    // .window-content where core's changeTab looks for the tabs; it takes no room there, hanging
    // outside the frame (tab-rail.mjs).
    rail: { template: `${T}/tab-rail.hbs` },
    header: { template: `${T}/header.hbs` },
    // The strip of portraits keeps its place across renders too (a pick redraws the sheet).
    chargen: { template: `${T}/chargen.hbs`, scrollable: ['', '.pc-strip-row'] },
    levelup: { template: `${T}/levelup.hbs`, scrollable: [''] },
    story: { template: `${T}/story.hbs`, scrollable: [''] },
    virtues: { template: `${T}/virtues.hbs`, scrollable: [''] },
    gifts: { template: `${T}/gifts.hbs`, scrollable: [''] },
    purse: { template: `${T}/purse.hbs`, scrollable: [''] },
    special: { template: `${T}/special.hbs`, scrollable: [''] },
    // The foot of every page: the theme, the notice and the pumpkin, outside the pages.
    footer: { template: `${T}/footer.hbs` }
  }

  static TABS = {
    primary: { tabs: TAB_IDS.map(id => ({ id })), initial: 'virtues', labelPrefix: 'PUMPKINCOACH.Sheet.Tab' }
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  /** Whether this user sees the Creation page: the Princess is in creation mode, and the user may use it. */
  get #creating () {
    return inMode(this.actor) && canUseMode(this.actor)
  }

  /** Whether the last render showed the Creation page, so the page is opened as the mode comes on. */
  #wasCreating = false

  /** Whether this user sees the Level up page: a level is pending, the user owns her, and she is not in creation mode (level-up.mjs). */
  get #leveling () {
    return canLevel(this.actor)
  }

  /** Whether the last render showed the Level up page, so the page opens as a level comes pending. */
  #wasLeveling = false

  /** The things whose description is open under their row, by id: kept across renders, this window's own. */
  #openDesc = new Set()

  /** The parts this render has, as _configureRenderParts left them. */
  #partIds = new Set()

  /** The observer keeping her name fitted to its bar (fit-name.mjs), one per render. */
  #nameWatch = null
  /** The "more below" cue on the open page (more-below.mjs). */
  #more = null

  /**
   * A viewer with Limited permission sees the head and the Story page only; the Creation page is
   * there only in creation mode.
   */
  _configureRenderParts (options) {
    const parts = super._configureRenderParts(options)
    if (this.document.limited) for (const id of OWNER_TABS) delete parts[id]
    if (!this.#creating) delete parts.chargen
    if (!this.#leveling) delete parts.levelup
    this.#partIds = new Set(Object.keys(parts))
    return parts
  }

  /**
   * A part left out of a render keeps its old element, so a page this render no longer has (the
   * Creation page as the mode goes off, the owner's pages for a viewer lowered to Limited) is taken out.
   * A part with no element yet is appended by core after the foot (the Creation or Level up page
   * coming on in an open window, the owner's pages for a viewer raised from Limited), so the parts
   * are put back in PARTS order (review #6). Only a part out of place moves: a moved page would lose
   * its scroll, and the parts already drawn keep their order.
   */
  _replaceHTML (result, content, options) {
    super._replaceHTML(result, content, options)
    for (const el of content.querySelectorAll(':scope > [data-application-part]')) {
      if (!this.#partIds.has(el.dataset.applicationPart)) el.remove()
    }
    let prev = null
    for (const id of Object.keys(this.constructor.PARTS)) {
      const el = content.querySelector(`:scope > [data-application-part="${id}"]`)
      if (!el) continue
      if (prev && el.previousElementSibling !== prev) prev.after(el)
      else if (!prev && el !== content.firstElementChild) content.prepend(el)
      prev = el
    }
  }

  _getTabsConfig (group) {
    const base = super._getTabsConfig(group)
    if (group !== 'primary' || !base) return base
    if (this.document.limited) return { ...base, tabs: base.tabs.filter(t => !OWNER_TABS.includes(t.id)), initial: 'story' }
    const extra = [...(this.#creating ? [{ id: 'chargen' }] : []), ...(this.#leveling ? [{ id: 'levelup' }] : [])]
    if (!this.#creating && this.tabGroups.primary === 'chargen') this.tabGroups.primary = base.initial
    if (!this.#leveling && this.tabGroups.primary === 'levelup') this.tabGroups.primary = base.initial
    return extra.length ? { ...base, tabs: [...extra, ...base.tabs] } : base
  }

  async _prepareContext (options) {
    const context = await super._prepareContext(options)
    const actor = this.actor
    const source = actor._source.system
    const limited = this.document.limited
    const creating = this.#creating
    if (limited) this.tabGroups.primary = 'story'
    // The Creation page opens as the mode comes on, however it was turned on, and when the sheet opens in it.
    else if (creating && !this.#wasCreating) this.tabGroups.primary = 'chargen'
    // The Level up page opens as a level comes pending, when the sheet opens with one, and as creation
    // mode ends on a Princess with one (she started above level 1).
    const leveling = !limited && this.#leveling
    if (leveling && !this.#wasLeveling && !creating) this.tabGroups.primary = 'levelup'
    this.#wasCreating = creating
    this.#wasLeveling = leveling
    const level = levelOf(source)
    const theme = themeOf({ system: source })
    const prose = {}
    for (const key of PROSE_FIELDS) prose[key] = await proseView(actor, source[key])
    const gift = limited ? null : giftView(actor)
    const dice = { numerals: ROMAN, extraLabel: L('PUMPKINCOACH.Sheet.Extra') }
    const gear = this.#items(ITEM_TYPES.gear, ITEM_TYPES.spell)
    // A thing with a description glows on hover, and its name opens the description on the line under it.
    for (const row of gear) {
      const html = this.actor.items.get(row.id)?.system.description
      if (!plainText(html)) continue
      row.description = (await proseView(actor, html)).enriched
      row.descOpen = this.#openDesc.has(row.id)
    }
    const tests = limited ? {} : virtueTexts(worldServices().rows(VIRTUE_TABLE))
    const ills = limited ? {} : ailmentTexts(worldServices().rows(AILMENT_TABLE))
    const steps = limited ? {} : traumaTexts(worldServices().rows(TRAUMA_TABLE))
    const hp = Number(source.hp?.value) || 0
    const hpMax = Number(source.hp?.max) || 0
    return Object.assign(context, {
      actor,
      source,
      isGM: game.user.isGM,
      limited,
      chargen: creating ? chargenView(actor) : null,
      // The Creation page's strip of portraits (the maintainer's ask, 2026-12-04): the gallery, then
      // the GM's folder's loose pictures; the current one ringed.
      portraitStrip: creating && this.isEditable ? portraitStrip(actor.img) : null,
      levelup: leveling ? levelView(actor) : null,
      // Only a Game Master sets her level: 1 to 4, and the level she stands at when it is above that.
      levelOptions: levelChoices(level),
      levelPending: limited ? '' : pendingText(actor),
      // The Gift is chosen in creation mode only (the user's ask, 2026-12-01): the Gifts page's select.
      creating,
      canCreate: canUseMode(actor),
      canShop: canShopFor(actor),
      canGive: giveEnabled() && actor.isOwner,
      // Drop, beside Give (piles/pile.mjs): an owner's, in the world; the tip names the pile as it stands.
      canDrop: pilesEnabled() && actor.isOwner && !actor.pack,
      pileName: pileName(),
      tabs: this._prepareTabs('primary'),
      theme,
      themeOptions: THEMES.map(value => ({ value, label: L(`PUMPKINCOACH.Sheet.Themes.${value}`), selected: value === theme })),
      // The GM's Gifts rows that match a system key, and a stored key not among them as itself (princess-view.mjs).
      level,
      // What each Virtue is tested for, from the GM's Virtue Examples table (virtue-view.mjs): the tip and the examples.
      virtues: VIRTUES.map(key => {
        const label = L(`PUMPKINCOACH.Sheet.Virtue.${key}`)
        const value = Number(source.virtues?.[key]?.value) || 0
        const examples = tests[key]?.examples ?? []
        return { key, label, value, about: tests[key]?.about ?? '', examples, examplesLine: examples.join(' ') }
      }),
      virtueTestsBuilt: Object.keys(tests).length > 0,
      // The Heart Points bar's fill (Air Bladder's HP bar): what she has of her maximum.
      hpPercent: hpMax > 0 ? Math.max(0, Math.min(100, Math.round(hp / hpMax * 100))) : 0,
      hpZero: hp <= 0,
      // First aid is offered while she is at 0 (damage.mjs).
      firstAid: damageOn() && hp <= 0 && hpMax > 0,
      // A Wounded roll owed since her fall to 0, and her wounds as reminders (damage.mjs).
      woundOwed: !limited && damageOn() && woundOwed(actor),
      wounds: limited ? [] : woundsView(actor),
      // What Heart Points are, from the GM's Heart Points table (hp-view.mjs), as the bar's tip.
      hpTip: limited ? '' : hpTip(worldServices().rows(HP_TABLE)),
      // Her Armor, worked out from what she wears unless a value was typed over it (armorFrom).
      armor: { value: Number(this.actor.system.armor?.value) || 0, worn: Number(this.actor.system.armor?.worn) || 0, overridden: Boolean(this.actor.system.armor?.overridden), fromGift: Boolean(this.actor.system.armor?.fromGift) },
      // Only the dice that are hers are drawn (the maintainer's ask, 2026-12-03: dice she has not got
      // were confusing), in three groups (the maintainer's ruling, 2026-12-04): her Level dice (her
      // Gift's extra one locked among them), the GM's Bonus Die, her Self-Care dice.
      heartDice: this.#heartGroups(source),
      // The GM gives or takes the Bonus Die; a player sees it only once given.
      bonus: { has: hasBonus(source), gm: game.user.isGM && this.isEditable },
      // Her Self-Care dice: set while the GM has them unlocked, then locked for everyone, the GM too;
      // none at all while the world plays without them (the self-care setting).
      selfCare: {
        // Whether the world plays with them: the Heart Dice's tip and a held Bonus Die's tip have words for each (Foundry review #8).
        on: selfCareOn(),
        count: selfCareOf(source),
        max: MAX_SELF_CARE,
        locked: !selfCareOpen(),
        show: !limited && selfCareOn() && (selfCareOf(source) > 0 || selfCareOpen() || game.user.isGM)
      },
      // The extra die of each row: hers by her Gift (locked), by Robes & Hats while she wears no armor
      // (locked: the prepared system's, CharacterData), or by a grant (the toggle on the box).
      extra: extraRows(source, actor.system),
      // Spent dice kept track of (the track-dice setting): Rest and Picnic on the Virtues page.
      trackDice: !limited && trackDice(),
      giftDice: diceBoxes(GIFT_DICE, source.giftDice, level, { ...dice, extra: hasExtra(actor.system, 'gift') }).filter(b => !b.beyond),
      sapped: Boolean(source.sapped),
      // What each Ailment does and how it ends, from the GM's Ailments table (ailment-view.mjs), as its tip.
      ailments: AILMENTS.map(key => ({ key, checked: Boolean(source.ailments?.[key]), label: L(`PUMPKINCOACH.Sheet.Ailment.${key}`), tip: ailmentTip(ills[key]) })),
      ailmentsBuilt: Object.keys(ills).length > 0,
      // What each step of Trauma means, from the GM's Trauma table (trauma-view.mjs), as its box's tip.
      trauma: TRAUMA.map((key, i) => ({ key, checked: Boolean(source.trauma?.[key]), label: ROMAN[i], step: i + 1, tip: steps[i + 1] ?? '' })),
      traumaBuilt: Object.keys(steps).length > 0,
      story: STORY.map(s => ({ key: s.key, label: L(`PUMPKINCOACH.Sheet.Story.${s.label}`), ...prose[s.key] })),
      talents: prose.otherTalents,
      appearance: prose.appearance,
      gift,
      giftTitle: giftTitle(gift),
      lockedFold: this.#lockedFold(gift?.specialLocked?.length ?? 0),
      giftTalentsLine: talentsLine(gift, list => game.i18n.getListFormatter({ type: 'conjunction' }).format(list)),
      gear,
      slots: gear.reduce((n, i) => n + i.slots, 0),
      // Her load against her RESOLVE while the GM's encumbrance setting is on (encumbrance.mjs): the
      // Purse's note and count, and the Virtues page's Encumbered chip.
      load: !limited && encumbranceOn() ? (actor.system.load ?? null) : null,
      // Drawn unescaped ({{{loadNote}}}): princess-view.mjs escapes it with core's escapeHTML.
      loadNote: !limited && encumbranceOn() && actor.system.load ? loadNote(actor.system.load, { format: (k, d) => game.i18n.format(k, d), esc: foundry.utils.escapeHTML }) : '',
      features: this.#items(ITEM_TYPES.feature),
      // Her curses (curses.mjs): the Special page's fold, and the Virtues page's Cursed chip.
      curses: limited ? null : cursesView(actor, { editable: this.isEditable })
    })
  }

  async _preparePartContext (partId, context, options) {
    context = await super._preparePartContext(partId, context, options)
    // A page's tab, with its rail glyph, which the Creation and New level pages' callouts wear too.
    if (partId in context.tabs) context.tab = { ...context.tabs[partId], icon: TAB_ICONS[partId] ?? null }
    // The thumb rail: each page an icon, its name the tooltip and the accessible label. A copy, as the
    // part context is shared with the pages.
    if (partId === 'rail') {
      const tabs = Object.values(context.tabs).map(t => ({ ...t, icon: TAB_ICONS[t.id] ?? 'fa-solid fa-circle', tip: L(t.label) }))
      return { ...context, tabs, railShown: tabs.length > 1 }
    }
    return context
  }

  /** Typing in an open editor is written before a redraw takes the editor away (prose-drafts.mjs; Foundry review #8). */
  async _preRender (context, options) {
    await super._preRender(context, options)
    saveProseDrafts(this)
  }

  /** And before the pop-out or Attach moves the window, which is no render (prose-drafts.mjs; Foundry review #10). */
  _configureRenderOptions (options) {
    super._configureRenderOptions(options)
    if (movesWindow(options)) saveProseDrafts(this)
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    const el = this.element
    el.dataset.theme = context.theme
    // A viewer who cannot edit her still opens her items' sheets, read-only; core disabled every button.
    // So does the rail: turning a page is reading.
    if (!this.isEditable) for (const b of el.querySelectorAll('[data-action="itemEdit"], [data-always-live]')) b.disabled = false
    applyTooltips(el)
    // Her appearance in the head shows two lines at rest; a click on them opens core's editor (a link
    // in it still follows), as the editor's own toggle does.
    const looks = el.querySelector('.pc-appearance-field prose-mirror')
    if (looks && this.isEditable) {
      looks.addEventListener('click', event => {
        if (!looks.open && !event.target.closest('a, button')) looks.open = true
      })
    }
    watchProse(this)
    // The shield's number is no form field: typing one sets her Armor by hand (number-steps.mjs).
    bindArmorBox(this)
    // Her curses' ticks have no name: they write through their own handler, never the form.
    bindCurseTicks(this)
    // The Gift's name box opens the picker on Enter and Space too, as Air Bladder's background box does;
    // a click is its data-action. Enter must not submit the sheet's form.
    el.querySelector('.pc-gift-name')?.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      pickGift(this.actor, { from: this })
    })
    this.#nameWatch?.disconnect()
    this.#nameWatch = watchName(el.querySelector('input.pc-name'))
    this.#more?.disconnect()
    this.#more = watchMore(this)
    // The portrait picked stands in view in the Creation page's strip, which alone scrolls (a die
    // roll can pick one far along it).
    const strip = el.querySelector('.pc-strip-row')
    const chosen = strip?.querySelector('.pc-strip-choice.pc-selected')
    if (chosen) strip.scrollLeft = stripScroll({ scrollLeft: strip.scrollLeft, width: strip.clientWidth }, { left: chosen.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft, size: chosen.offsetWidth })
    this.#syncFrameButtons()
    // Hang the rail on the side with room for it, once this render is laid out.
    placeRailSoon(this)
  }

  /**
   * The sheet opens on Virtues every time (the user's ask, 2026-11-30): a closed sheet forgets the
   * page it was on, so the next open takes the initial page again (Story for a Limited viewer, the
   * Creation page in creation mode, as _getTabsConfig and _prepareContext decide).
   */
  _onClose (options) {
    super._onClose(options)
    delete this.tabGroups.primary
    this.#nameWatch?.disconnect()
    this.#nameWatch = null
    this.#more?.disconnect()
    this.#more = null
    this.#wasCreating = false
    this.#wasLeveling = false
  }

  /** A page turn draws nothing: the "more below" cue looks at the new page. */
  changeTab (...args) {
    super.changeTab(...args)
    this.#more?.update()
  }

  /** The pop-out preference: a sheet that has just opened in the game window moves to one of its own. */
  async _onFirstRender (context, options) {
    await super._onFirstRender(context, options)
    popOutOnOpen(this)
  }

  /* -------------------------------------------- */
  /*  The window frame                            */
  /* -------------------------------------------- */

  /**
   * Three buttons in the title bar: creation mode (chargen-mode.mjs), print (print.mjs), and the
   * pop-out, which is core's own detach action.
   */
  _getFrameButtons (options) {
    return [
      ...super._getFrameButtons(options),
      { action: 'toggleChargen', icon: 'fa-solid fa-wand-magic-sparkles', label: 'PUMPKINCOACH.Chargen.ModeButton' },
      { action: 'print', icon: 'fa-solid fa-print', label: 'PUMPKINCOACH.Print.Button' },
      { action: 'detach', icon: 'fa-solid fa-arrow-up-right-from-square', label: 'PUMPKINCOACH.Sheet.PopOut' }
    ]
  }

  /** The title bar's menu: core's Detach entry goes (the button is that); its Attach stays, for a popped-out sheet. */
  _getHeaderControls () {
    return super._getHeaderControls().filter(c => c.action !== 'detach')
  }

  /**
   * Popped out, the sheet fills its window less the rail (tab-rail.mjs fitDetached); the size it had
   * in the game window is kept, since core maps only top and left back on Attach.
   */
  _onDetach (from, to) {
    super._onDetach(from, to)
    if (!this.minimized) this.#dockedSize = { width: this.position.width, height: this.position.height }
    this.#syncFrameButtons()
    placeRailSoon(this)
  }

  _onAttach (from, to) {
    super._onAttach(from, to)
    this.#syncFrameButtons()
    if (this.#dockedSize) this.setPosition({ ...this.#dockedSize })
    this.#dockedSize = null
    placeRailSoon(this)
  }

  /** The sheet's size in the game window while it is popped out (_onDetach). */
  #dockedSize = null

  /** Every move, a drag's every frame included, decides the rail's side again (tab-rail.mjs). */
  _onPosition (position) {
    super._onPosition(position)
    placeRail(this, position)
  }

  /**
   * The frame's buttons follow the sheet: the pop-out hides once the sheet is in a window of its own
   * and comes back when it returns; print is not for a viewer with Limited permission; creation
   * mode is for those who may use it, and lit while it is on.
   */
  #syncFrameButtons () {
    const header = this.element?.querySelector('.window-header')
    header?.querySelector('button[data-action="detach"]')?.toggleAttribute('hidden', !this._canDetach())
    header?.querySelector('button[data-action="print"]')?.toggleAttribute('hidden', this.document.limited)
    const chargen = header?.querySelector('button[data-action="toggleChargen"]')
    chargen?.toggleAttribute('hidden', !canUseMode(this.actor))
    chargen?.classList.toggle('pc-on', inMode(this.actor))
  }

  /** An emptied number box keeps what it held (form-numbers.mjs). */
  _processFormData (event, form, formData) {
    return formNumbers(this, super._processFormData(event, form, formData))
  }

  /**
   * Her Self-Care count is held to 0 to 5 and set
   * only while the GM's award is on (a GM always); while it is off, a player may not give back a
   * spent Bonus or Self-Care die by hand (the maintainer's ruling, 2026-12-04: only the award's next
   * turn on resets them); while spent dice are kept track of, a player changes no Heart Die by hand
   * (heartByRollOnly). A change dropped here or in _processFormData is drawn back when no update
   * redraws the sheet (form-numbers.mjs submitRestoring), so a refused tick shows spent again.
   */
  async _processSubmitData (event, form, submitData, options) {
    const refused = this.#guardHeartDice(submitData)
    return submitRestoring(this, () => super._processSubmitData(event, form, submitData, options), refused)
  }

  /** The fold's label over the Special Abilities above her level, in the language's plural form. */
  #lockedFold (n) {
    return n ? plural('PUMPKINCOACH.Sheet.LockedFold', n) : ''
  }

  /**
   * Her Heart Dice boxes in their three groups (print-layout.mjs heartBoxes, over dice-track.mjs
   * heartSources): each `{ key, label, checked }`, her Gift's extra Level die marked `fromGift` (drawn
   * with a lock), and a spent die of heldHeart's marked `held` while it holds (holdingHeart): drawn
   * disabled, greyed, with a tip saying why (the maintainer's ruling, 2026-12-04; the GM held too for
   * Self-Care dice, the user's, 2026-12-05). A held Self-Care die is marked `careHeld` too, for its own
   * tip: the GM's next unlock gives it back, where the Bonus Die's says the GM does. For a player
   * while spent dice are kept track of, every other die is marked `byRoll` (heartByRollOnly): drawn
   * disabled in its own look, full or spent, its tip saying what spends and gives back. A disabled box
   * is left out of the form's submit, so it can never send a tick or an untick; #guardHeartDice still
   * holds a crafted form.
   */
  #heartGroups (source) {
    const groups = heartBoxes(heartSources(source), source.heartDice, { extraLabel: L('PUMPKINCOACH.Sheet.Extra'), bonusLabel: L('PUMPKINCOACH.Sheet.HeartBonus') })
    const holding = holdingHeart() ? heldHeart() : []
    const byRoll = heartByRollOnly()
    const mark = b => {
      const held = b.checked && holding.includes(b.key)
      return { ...b, fromGift: b.key === 'extraHeart', held, careHeld: held && CARE_HEART.includes(b.key), byRoll: byRoll && !held }
    }
    return { level: groups.level.map(mark), bonus: groups.bonus.map(mark), care: groups.care.map(mark) }
  }

  /**
   * The Heart Dice's rules on a submit (the maintainer's ruling, 2026-12-04). The count box is in every
   * submit of the form, so only a count that differs from hers is a change; anyone's while Self-Care
   * Dice are locked is dropped, the GM's too (the user's ruling, 2026-12-05), a crafted form included.
   * A count lowered takes the ticks past it with it. While locked (holdingHeart: or while the world
   * plays without them), nobody unticks a spent Self-Care die, and a player not a spent Bonus Die
   * (heldHeart). A player's form, while spent dice are kept track of, changes no die at all
   * (heartByRollOnly): every tick or untick it sends is dropped before the count's rule, whose own
   * untick of the dice past a lowered count still stands. Returns
   * whether it dropped a change the user made, so the control is drawn back (review #6): a count left
   * out that differs from hers, or a refused untick. The count follows the rule both sheets share
   * (dice-track.mjs countPlan), compared as the submit sends it, already held to 0 to 5 by core's
   * clean, not as typed, as the NPC sheet compares it (docs/design.md, Heart Dice from three
   * sources); a count written redraws the sheet, so only a dropped count's refusal is kept.
   */
  #guardHeartDice (submitData) {
    const stored = this.actor._source.system
    let refused = false
    if (heartByRollOnly()) {
      const sent = foundry.utils.getProperty(submitData, 'system.heartDice')
      for (const [k, v] of Object.entries(sent && typeof sent === 'object' ? sent : {})) {
        if (Boolean(v) !== Boolean(stored.heartDice?.[k])) refused = true
        foundry.utils.deleteProperty(submitData, `system.heartDice.${k}`)
      }
      if (sent !== undefined && foundry.utils.isEmpty(foundry.utils.getProperty(submitData, 'system.heartDice') ?? {})) foundry.utils.deleteProperty(submitData, 'system.heartDice')
    }
    const plan = countPlan({
      sent: foundry.utils.getProperty(submitData, 'system.selfCare'),
      stored: selfCareOf(stored),
      max: MAX_SELF_CARE,
      // Never while the world plays without them: the box is not drawn, so only a crafted form sends it.
      allowed: selfCareOpen() && selfCareOn(),
      keys: CARE_HEART
    })
    if (plan?.drop) {
      foundry.utils.deleteProperty(submitData, 'system.selfCare')
      refused ||= plan.refused
    } else if (plan) {
      foundry.utils.setProperty(submitData, 'system.selfCare', plan.write)
      for (const k of plan.untick) foundry.utils.setProperty(submitData, `system.heartDice.${k}`, false)
    }
    if (!holdingHeart()) return refused
    for (const k of heldHeart()) {
      const path = `system.heartDice.${k}`
      if (foundry.utils.getProperty(submitData, path) === false && stored.heartDice?.[k]) {
        foundry.utils.deleteProperty(submitData, path)
        refused = true
      }
    }
    return refused
  }

  /** The actor's items of the types given, in their stored order (then by name), as the lists show them. */
  #items (...types) {
    const herDice = ownerDiceMarks(this.actor.system, giftKeys(this.actor))
    const facts = { herDice, sapped: Boolean(this.actor.system.sapped), grimoire: grimoiresOf(this.actor).length > 0, word: L }
    return this.actor.items.filter(i => types.includes(i.type)).sort(bySortThenName(game.i18n.lang)).map(i => this.#itemView(i, i.type, facts))
  }

  /**
   * One row of a list: the part the NPC sheet shares (item-rows.mjs magicRow: the kind's glyph, the
   * prefix, the magic), and the Purse's own. A weapon (a gear item with a damage die) gets the
   * attack's d20; a consumable (uses-rules.mjs usesOf) shows its uses as marks in place of a
   * quantity, Air Bladder's filled and hollow circles, ten at most, else as "value/max".
   */
  #itemView (i, type, facts = {}) {
    const kind = rowKind(i, type)
    const formula = rollFormula(i.system.roll)
    const uses = type === ITEM_TYPES.gear ? usesOf(i) : null
    const spell = type === ITEM_TYPES.spell
    const magic = magicRow(i, { ...facts, kind })
    return {
      ...magic,
      attack: kind === 'weapon' && Boolean(formula),
      uses,
      // Spent: every use gone. The row fades and offers to throw it away; + still restores one.
      spent: (Boolean(uses) && uses.value === 0) || magic.scrollSpent,
      // A goodie's [SUM], as a chip beside its name (goodie-rules.mjs).
      goodieSum: goodieOf(i)?.sum ?? null,
      noCount: spell,
      // Its quantity or uses are set from the row (count-dialog.mjs): not a weapon's, armor's or coins'.
      countable: type === ITEM_TYPES.gear && canHaveUses(i),
      // Weapons, armor and shields are equipped or not, with Air Bladder's hand (the user's ask, 2026-12-02),
      // and a thing that gives a Gift Die (Robes & Hats), which counts only while worn. Hidden while the
      // equip toggle is off: everything she carries counts as worn (EQUIP_TOGGLE, the maintainer's ruling, 2026-12-04).
      equippable: EQUIP_TOGGLE && type === ITEM_TYPES.gear && (kind === 'weapon' || kind === 'armor' || Boolean(i.system.giftDie)),
      equipped: EQUIP_TOGGLE && Boolean(i.system.equipped),
      marks: uses && uses.max <= 10 ? Array.from({ length: uses.max }, (_, k) => k < uses.value) : null,
      id: i.id,
      uuid: i.uuid,
      name: i.name,
      img: i.img,
      quantity: Number(i.system.quantity) || 0,
      slots: slotsOf(i.system),
      formula,
      source: i.getFlag(FLAG_SCOPE, 'source') ?? null,
      // A thing her Gift gave her wears a Gift chip (the user's ask, 2026-12-01).
      fromGift: i.getFlag(FLAG_SCOPE, 'source') === 'gift',
      coins: Boolean(i.getFlag(FLAG_SCOPE, 'coins')),
      // Drop (piles/pile.mjs canDrop): a thing, never her coins, one at least.
      drop: canDrop(i)
    }
  }

  /* -------------------------------------------- */
  /*  Drag and drop                               */
  /* -------------------------------------------- */

  _canDragStart () {
    return this.isEditable
  }

  /** A Princess the user does not own still takes a drop: an item dropped on her is offered (give/offer.mjs). */
  _canDragDrop () {
    return this.isEditable || (giveEnabled() && this.actor.type === 'character')
  }

  _onDragStart (event) {
    const item = rowItem(this.actor, event.currentTarget)
    if (!item) return
    event.dataTransfer.setData('text/plain', JSON.stringify(item.toDragData()))
  }

  /**
   * An item from another Princess: offered when this one is not the user's, moved when both are
   * the user's; her own is re-sorted as core does; anything else is copied as it arrives on her
   * (give/offer.mjs arrivalData), not as core copies it with its creation step and place kept.
   */
  async _onDropItem (event, item) {
    const from = item.actor
    if (!this.actor.isOwner) return canGive(item) ? offerFromDrop(this.actor, item, { from: this }) : null
    // A spell dropped onto a grimoire's or a magic thing's row is written into its pages (magic.mjs).
    const onto = rowItem(this.actor, event.target)
    if (item.type === ITEM_TYPES.spell && takesPages(onto)) return writeIn(onto, item)
    // From a sheet the user may not change (an NPC an Observer sees, a pile not yet theirs): refused, not
    // copied (Air Bladder's rule; it had made a second of the thing).
    if (from && from !== this.actor && !from.pack && !from.isOwner) return refuseNoSource()
    // From a pile of theirs, or another of their Princesses while giving is on: moved.
    if (from && from !== this.actor && from.isOwner && !from.pack && item.type === ITEM_TYPES.gear && (giveEnabled() || from.type === 'pile')) return moveItem(item, this.actor)
    // A scroll or a page from a pile of theirs: moved too (a pile holds spells as well as things).
    if (from && from !== this.actor && from.isOwner && from.type === 'pile' && item.type === ITEM_TYPES.spell) return moveItem(item, this.actor)
    if (from === this.actor) return super._onDropItem(event, item)
    const data = arrivalData(item)
    if (!data) return refuseCoins()
    const [created] = await this.actor.createEmbeddedDocuments('Item', [data])
    return created ?? null
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  static #onRollVirtue (_event, target) {
    if (!VIRTUES.includes(target.dataset.virtue)) return
    return virtueTest(this.actor, target.dataset.virtue, { from: this })
  }

  static #onRollPool (_event, target) {
    return rollPool(this.actor, target.dataset.die, { from: this })
  }

  static #onRollGiftDice () {
    return rollGiftDice(this.actor, { from: this })
  }

  static #onRollHeartDice () {
    return rollHeartDice(this.actor, { from: this })
  }

  /**
   * The toggle on a granted die: the extra Gift Die (a magic item, the GM's word) or the Bonus Heart
   * Die (row "heart": the GM's alone). Given unspent; taken away, its tick goes with it, unless Robes
   * & Hats still give her the extra Gift Die's box (dice-track.mjs extraTogglePatch, the NPC sheet's
   * toggle's too).
   */
  static #onExtraToggle (_event, target) {
    const row = target.dataset.row
    if (!['heart', 'gift'].includes(row)) return
    if (row === 'heart' && !game.user.isGM) return
    return this.actor.update(extraTogglePatch(this.actor.system.extraDice, row))
  }

  /** Rest and Picnic, while spent dice are kept track of (rest.mjs). */
  static #onRest () {
    return restPrincess(this.actor, { from: this })
  }

  /** First aid for her at 0 Heart Points (damage.mjs). */
  static #onFirstAid () {
    return firstAid(this.actor, { from: this })
  }

  /** The Wounded roll owed since her fall to 0 (damage.mjs). */
  static #onRollWound () {
    return rollWounded(this.actor)
  }

  /**
   * One of her wounds taken off her list: its place there and its row as the cross was drawn, so a
   * list changed since takes off that wound or none (damage.mjs removeWound; Foundry review #8).
   */
  static #onRemoveWound (_event, target) {
    return removeWound(this.actor, target.dataset.index, target.dataset.row)
  }

  static #onPicnic () {
    return picnicPrincess(this.actor, { from: this })
  }

  /** The Heart Points bar's steps, one up or down (number-steps.mjs stepHp). */
  static #onHpStep (_event, target) {
    return stepHp(this.actor, Number(target.dataset.step) || 0)
  }

  /** The shield's steps, her Armor one up or down (number-steps.mjs stepArmor). */
  static #onArmorStep (_event, target) {
    return stepArmor(this.actor, Number(target.dataset.step) || 0)
  }

  /** The circular arrow on the shield: back to what she wears (number-steps.mjs resetArmor). */
  static #onArmorReset () {
    return resetArmor(this.actor)
  }

  /** The hand on an armor or shield's row: equipped or not, and her Armor follows. */
  static #onItemEquip (_event, target) {
    // Putting on armor or a shield takes off the one it replaces (equip.mjs; the maintainer's ruling, 2026-12-04).
    return toggleEquip(this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId))
  }

  /** A Gift ability, or the Gift's own words, to the chat: from the GM's tables as they stand now (gift-lookup.mjs abilityToShare). */
  static #onAbilityShare (_event, target) {
    const share = abilityToShare(giftView(this.actor), target.dataset.ability)
    if (!share) return null
    // The kind's key, drawn in each reader's language (rolls.mjs postAbility; Foundry review #10).
    return postAbility(this.actor, { name: share.name, text: share.text, kindKey: share.kindKey })
  }

  /** A thing's description opened or closed under its row, in place: no render. */
  static #onItemDescribe (_event, target) {
    const id = rowItem(this.actor, target)?.id
    const box = id && this.element.querySelector(`.pc-item-desc[data-page-of="${id}"]`)
    if (!box) return
    const open = box.hidden
    box.hidden = !open
    target.setAttribute('aria-expanded', String(open))
    if (open) this.#openDesc.add(id)
    else this.#openDesc.delete(id)
  }

  /** A weapon's attack: the Attack window on that weapon (rolls.mjs weaponAttack). */
  static #onItemAttack (_event, target) {
    const item = rowItem(this.actor, target)
    if (item) return weaponAttack(this.actor, item, { from: this })
  }

  /** The dice rail's Attack: the Attack window, on the weapon she last attacked with, else her first. */
  static #onAttack () {
    return weaponAttack(this.actor, null, { from: this })
  }

  /** The presses on a consumable's - and +, one at a time, each reading the uses the last one left. */
  #useQueue = Promise.resolve()

  /** Spend or restore one use of a consumable (Air Bladder's - and +), never below 0 nor above its uses. */
  static #onItemUse (_event, target) {
    const id = target?.closest?.('[data-item-id]')?.dataset.itemId
    const step = Number(target.dataset.step) || 0
    this.#useQueue = this.#useQueue.then(async () => {
      const item = this.actor.items.get(id)
      const uses = usesOf(item)
      if (!uses || !step) return
      const value = Math.max(0, Math.min(uses.max, uses.value + step))
      if (value !== uses.value) await item.update({ [`flags.${FLAG_SCOPE}.uses`]: { value, max: uses.max } })
    }).catch(err => console.error(err))
    return this.#useQueue
  }

  /**
   * How many of a thing she has, from a click on its quantity or uses (count-dialog.mjs): its uses
   * left and most uses, or no uses and a quantity. Written in the same queue as the - and +.
   */
  static async #onItemCount (_event, target) {
    const item = rowItem(this.actor, target)
    const patch = item ? await askCount(item, { from: this }) : null
    if (!patch) return
    const id = item.id
    this.#useQueue = this.#useQueue.then(() => this.actor.items.get(id)?.update(patch)).catch(err => console.error(err))
    return this.#useQueue
  }

  /** Drop the item into the party's Dropped Item Pile, for the GM to hand back (piles/pile.mjs). */
  static #onItemDrop (_event, target) {
    const item = rowItem(this.actor, target)
    if (item) return confirmDrop(item, { from: this })
  }

  /** The marketplace (market/market-app.mjs), for this Princess, beside the sheet. */
  static #onOpenMarket () {
    MarketApp.open(this.actor, { from: this })
  }

  /** Her Gift under the portrait opens the Gifts page. */
  static #onOpenGifts () {
    this.changeTab('gifts', 'primary')
  }

  /** The Cursed chip opens the Special page, its curses' fold open. */
  static #onOpenSpecial () {
    this.changeTab('special', 'primary')
    const fold = this.element.querySelector('.pc-curses-fold')
    if (fold) fold.open = true
  }

  /** The Encumbered chip opens the Purse. */
  static #onOpenPurse () {
    this.changeTab('purse', 'primary')
  }

  /** The portrait, or its list button, opens the picker (portraits/picker.mjs). */
  static #onEditPortrait (event) {
    event.preventDefault()
    return pickPortrait({ current: this.actor.img, from: this, onPick: src => this.#setPortrait(src) })
  }

  /** The die on the portrait: another picture of the same gallery or folder, at random. */
  static async #onRollPortrait (event) {
    event.preventDefault()
    event.stopPropagation()
    const src = randomPortrait(this.actor.img)
    if (src) await this.#setPortrait(src)
  }

  /** Set the portrait and the token's picture together (portraits/set-portrait.mjs, Air Bladder's _setPortrait). */
  #setPortrait (img) {
    return setPortrait(this.actor, img)
  }

  /** A thumbnail of the Creation page's strip: that picture becomes her portrait. */
  static async #onStripPortrait (event, target) {
    event.preventDefault()
    if (target.dataset.src) await this.#setPortrait(target.dataset.src)
  }

  /** The foot's logo opens the system's welcome (welcome/welcome-app.mjs), for anyone who can see the sheet. */
  static #onOpenWelcome () {
    WelcomeApp.open({ from: this })
  }

  /** Print: the window opens in this click, from the sheet's own browser window (print.mjs). */
  static #onPrint () {
    if (this.document.limited) return
    printPrincess(this.actor, { from: this })
  }

  /* -------------------------------------------- */
  /*  Creation mode (chargen-mode.mjs)            */
  /* -------------------------------------------- */

  /** The title bar's wand, and the Creation page's Done: the mode on (the sheet opens its page) or off. */
  static async #onToggleChargen () {
    if (!canUseMode(this.actor)) return
    await setMode(this.actor, !inMode(this.actor))
  }

  static #onChargenRoll (_event, target) {
    return applyField(this.actor, target.dataset.field)
  }

  static #onChargenPick (_event, target) {
    return pickField(this.actor, target.dataset.field, { from: this })
  }

  static #onGiftPick () {
    return pickGift(this.actor, { from: this })
  }

  static #onChargenClear (_event, target) {
    return applyField(this.actor, target.dataset.field, { clear: true })
  }

  static #onChargenRest () {
    return rollRest(this.actor)
  }

  /* -------------------------------------------- */
  /*  Level up (level-up.mjs)                     */
  /* -------------------------------------------- */

  static #onLevelRoll (_event, target) {
    return rollLevelStep(this.actor, target.dataset.field, { from: this })
  }

  static #onLevelClear (_event, target) {
    return clearLevelStep(this.actor, target.dataset.field)
  }

  static #onLevelDone () {
    return finishLevel(this.actor)
  }
}
