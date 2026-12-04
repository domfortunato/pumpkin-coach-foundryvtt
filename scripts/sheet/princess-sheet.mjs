/* global CONFIG, foundry, game */
/**
 * The Princess sheet: the ApplicationV2 sheet of the system's `character` actors (docs/design.md,
 * Design decisions). Five pages (Virtues, Gifts, Purse, Story, Special) on a thumb rail, the Virtues
 * page under a head with the portrait, name, level and pronouns, and every page over a foot with the
 * theme, the system's notice and a pumpkin; her dice on a rail of their own. It writes the
 * system's own fields (system-fields.mjs) through the form, and shows a Gift's text from the GM's
 * tables (gift-view.mjs), never from the system itself. Its tooltips (tooltips.mjs) and its pop-out
 * into a browser window of its own (popout.mjs, on core's detach) are each user's own preference;
 * its print button (print.mjs) puts the Princess on one page through the browser's print dialog.
 * Its creation mode (chargen-mode.mjs) adds a Creation page where each step of the rulebook's
 * character creation is rolled again, picked by hand or taken away.
 */
import { FLAG_SCOPE, SYSTEM_PATH } from '../constants.mjs'
import { bySortThenName, canHaveUses, itemKind, usesOf } from '../chargen/order.mjs'
import { plainText, worldServices } from '../chargen/create.mjs'
import { ImportApp } from '../rulebook/import-app.mjs'
import { AILMENTS, BONUS_HEART, CARE_HEART, EQUIP_TOGGLE, GIFT_DICE, ITEM_TYPES, MAX_SELF_CARE, STORY, THEMES, TRAUMA, VIRTUES, extraFromGift, hasBonus, hasExtra, levelOf, rollFormula, selfCareOf, slotsOf } from '../system-fields.mjs'
import { arrivalData, canGive, giveEnabled, moveItem, offerFromDrop, offerItem, refuseCoins } from '../give/offer.mjs'
import { MarketApp } from '../market/market-app.mjs'
import { canDrop, confirmDrop, pileName, pilesEnabled, refuseNoSource } from '../piles/pile.mjs'
import { WelcomeApp } from '../welcome/welcome-app.mjs'
import { canShopFor } from '../market/market.mjs'
import { applyField, canUseMode, changeGift, chargenView, inMode, pickField, rollRest, setMode } from './chargen-mode.mjs'
import { canLevel, clearLevelStep, finishLevel, levelView, pendingText, rollLevelStep } from './level-up.mjs'
import { MAX_LEVEL } from '../chargen/level-fields.mjs'
import { giftRows, giftView } from './gift-view.mjs'
import { dialogBesideOf, renderSheetFrom } from './host-window.mjs'
import { popOutOnOpen } from './popout.mjs'
import { RAILED, placeRail, placeRailSoon } from './tab-rail.mjs'
import { diceBoxes } from './print-layout.mjs'
import { printPrincess } from './print.mjs'
import { giftKeys, heartSources, postAbility, postItem, rollD20, rollGiftDice, rollHeartDice, rollItem, rollPool, selfCareOpen, selfCareSettable, trackDice, virtueTest, weaponAttack } from './rolls.mjs'
import { picnicPrincess, restPrincess } from './rest.mjs'
import { damageOn, firstAid } from './damage.mjs'
import { goodieOf } from './goodie-rules.mjs'
import { applyTooltips } from './tooltips.mjs'
import { watchName } from './fit-name.mjs'
import { watchMore } from './more-below.mjs'
import { askCount } from './count-dialog.mjs'
import { formNumbers, submitRestoring } from './form-numbers.mjs'
import { serial } from '../serial.mjs'
import { encumbranceOn } from '../encumbrance-hooks.mjs'
import { VIRTUE_TABLE, virtueTexts } from './virtue-view.mjs'
import { AILMENT_TABLE, ailmentTexts, ailmentTip } from './ailment-view.mjs'
import { HP_TABLE, hpTip } from './hp-view.mjs'
import { TRAUMA_TABLE, traumaTexts } from './trauma-view.mjs'
import { isRanged } from './attack.mjs'
import { bindCurseTicks, cursesView, rollCurse } from './curses.mjs'
import { castFrom, grimoiresOf, intoGrimoire, recharge, writeIn } from './magic.mjs'
import { castSource, ownDiceOf, ownKeys, pagesOf } from './magic-rules.mjs'
import { unspentOf } from './dice-track.mjs'
import { toggleEquip } from './equip.mjs'
import { pickPortrait, portraitStrip, randomPortrait } from '../portraits/picker.mjs'
import { stripScroll } from '../portraits/paths.mjs'
import { setPortrait } from '../portraits/set-portrait.mjs'
import { plural } from '../i18n.mjs'
import { dialogClasses } from './theme.mjs'

const { HandlebarsApplicationMixin } = foundry.applications.api
const { ActorSheetV2 } = foundry.applications.sheets
const L = k => game.i18n.localize(k)
const F = (k, d) => game.i18n.format(k, d)
const T = `${SYSTEM_PATH}/templates/sheet`

/** The pages, in the user's order (2026-12-01): Virtues, Gifts, Purse, Story, Special. A sheet opens on Virtues. */
const TAB_IDS = ['virtues', 'gifts', 'purse', 'story', 'special']
/** The pages a viewer with Limited permission does not see. */
const OWNER_TABS = ['virtues', 'gifts', 'purse', 'special']
const ROMAN = ['I', 'II', 'III', 'IV']
/** Each kind of thing's Font Awesome glyph on its row (the set and style of the row's other icons). */
const KIND_ICONS = {
  weapon: 'fa-sword',
  ranged: 'fa-bow-arrow',
  armor: 'fa-helmet-battle',
  light: 'fa-candle-holder',
  food: 'fa-apple-whole',
  coins: 'fa-coins',
  other: 'fa-sack',
  feature: 'fa-star',
  grimoire: 'fa-book-sparkles',
  scroll: 'fa-scroll',
  spell: 'fa-sparkles',
  magic: 'fa-wand-sparkles'
}
/** Air Bladder's prefixes before a scroll's and a spell's name on the row (its `spellbookPrefix`), unless the name has one. */
const PREFIX_KEYS = { scroll: 'PUMPKINCOACH.Magic.ScrollPrefix', spell: 'PUMPKINCOACH.Magic.SpellPrefix' }
/** Foundry's own pictures (its white default bag among them): unreadable on the sheet, so the kind's icon stands in. */
const isCoreIcon = img => !img || String(img).startsWith('icons/svg/')

/** A row's dice as marks: one per die, true while it is left (the dice left first, as the rows keep them). */
const diceMarks = (left, max, { own, sapped }) => {
  const n = Math.max(0, Number(max) || 0)
  const l = Math.max(0, Math.min(n, Number(left) || 0))
  return n ? { left: l, max: n, own, sapped, marks: Array.from({ length: n }, (_, k) => k < l) } : null
}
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

/** A guard: the action needs the sheet to be editable by this user. */
const editable = fn => function (event, target) {
  if (!this.isEditable) return undefined
  return fn.call(this, event, target)
}

/**
 * The Purse's encumbrance note as HTML: the language's sentence, escaped, with her RESOLVE and its
 * number set bold in it (the maintainer's ask, 2026-12-04). The sentence names the place as
 * {resolve}, so a translation keeps its own word order.
 */
const loadNote = ({ limit, max }) => {
  const esc = foundry.utils.escapeHTML
  const mark = '@@pc-resolve@@'
  const resolve = `<strong>${esc(game.i18n.format('PUMPKINCOACH.Load.Resolve', { limit }))}</strong>`
  return esc(game.i18n.format('PUMPKINCOACH.Load.Note', { resolve: mark, max })).replace(mark, resolve)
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
      rollVirtue: editable(PrincessSheet.#onRollVirtue),
      rollD20: editable(PrincessSheet.#onRollD20),
      rollPool: editable(PrincessSheet.#onRollPool),
      rollGiftDice: editable(PrincessSheet.#onRollGiftDice),
      rollHeartDice: editable(PrincessSheet.#onRollHeartDice),
      rest: editable(PrincessSheet.#onRest),
      firstAid: editable(PrincessSheet.#onFirstAid),
      extraToggle: editable(PrincessSheet.#onExtraToggle),
      picnic: editable(PrincessSheet.#onPicnic),
      hpStep: editable(PrincessSheet.#onHpStep),
      armorReset: editable(PrincessSheet.#onArmorReset),
      armorStep: editable(PrincessSheet.#onArmorStep),
      itemEquip: editable(PrincessSheet.#onItemEquip),
      itemCreate: editable(PrincessSheet.#onItemCreate),
      itemEdit: PrincessSheet.#onItemEdit,
      itemDelete: editable(PrincessSheet.#onItemDelete),
      itemPost: editable(PrincessSheet.#onItemPost),
      // The hover icon that shows a thing or a Gift ability in the chat (the maintainer's ask, 2026-12-04).
      itemShare: editable(PrincessSheet.#onItemPost),
      abilityShare: editable(PrincessSheet.#onAbilityShare),
      // A thing's description, opened and closed on the line under its row: anyone who can see her may read it.
      itemDescribe: PrincessSheet.#onItemDescribe,
      itemRoll: editable(PrincessSheet.#onItemRoll),
      itemAttack: editable(PrincessSheet.#onItemAttack),
      itemUse: editable(PrincessSheet.#onItemUse),
      itemCount: editable(PrincessSheet.#onItemCount),
      itemGive: PrincessSheet.#onItemGive,
      itemDrop: editable(PrincessSheet.#onItemDrop),
      // Magic (magic.mjs): cast, a thing's recharge, a spell written into a grimoire.
      itemCast: editable(PrincessSheet.#onItemCast),
      itemRecharge: editable(PrincessSheet.#onItemRecharge),
      itemInto: editable(PrincessSheet.#onItemInto),
      openImport: PrincessSheet.#onOpenImport,
      openMarket: PrincessSheet.#onOpenMarket,
      openWelcome: PrincessSheet.#onOpenWelcome,
      openGifts: PrincessSheet.#onOpenGifts,
      // The Virtues page's Cursed chip opens the Special page, where her curses are (curses.mjs).
      openSpecial: PrincessSheet.#onOpenSpecial,
      // Its Encumbered chip opens the Purse, where her things are (encumbrance.mjs).
      openPurse: PrincessSheet.#onOpenPurse,
      curseRoll: editable(PrincessSheet.#onCurseRoll),
      // The portrait picker and its die (portraits/; Air Bladder's, ported).
      editPortrait: editable(PrincessSheet.#onEditPortrait),
      rollPortrait: editable(PrincessSheet.#onRollPortrait),
      stripPortrait: editable(PrincessSheet.#onStripPortrait),
      print: PrincessSheet.#onPrint,
      toggleChargen: PrincessSheet.#onToggleChargen,
      chargenRoll: PrincessSheet.#onChargenRoll,
      chargenPick: PrincessSheet.#onChargenPick,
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

  /** Whether this user sees the Level up page: a level is pending and the user owns her (level-up.mjs). */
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
    // The Level up page opens as a level comes pending, and when the sheet opens with one.
    const leveling = !limited && this.#leveling
    if (leveling && !this.#wasLeveling && !creating) this.tabGroups.primary = 'levelup'
    this.#wasCreating = creating
    this.#wasLeveling = leveling
    const level = levelOf(source)
    const theme = THEMES.includes(source.princessTheme?.value) ? source.princessTheme.value : THEMES[0]
    const prose = {}
    for (const key of [...STORY.map(s => s.key), 'otherTalents', 'appearance']) prose[key] = await this.#prose(source[key])
    const gift = limited ? null : giftView(actor)
    const dice = { numerals: ROMAN, extraLabel: L('PUMPKINCOACH.Sheet.Extra') }
    const gear = this.#items(ITEM_TYPES.gear, ITEM_TYPES.spell)
    // A thing with a description glows on hover, and its name opens the description on the line under it.
    for (const row of gear) {
      const html = this.actor.items.get(row.id)?.system.description
      if (!plainText(html)) continue
      row.description = (await this.#prose(html)).enriched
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
      chargen: this.#creating ? chargenView(actor) : null,
      // The Creation page's strip of portraits (the maintainer's ask, 2026-12-04): the gallery, then
      // the GM's folder's loose pictures; the current one ringed.
      portraitStrip: this.#creating && this.isEditable ? portraitStrip(actor.img) : null,
      levelup: leveling ? levelView(actor) : null,
      // Only a Game Master sets her level: 1 to 4, and the level she stands at when it is above that.
      levelOptions: Object.fromEntries([...Array(Math.max(MAX_LEVEL, level)).keys()].map(i => i + 1).filter(n => n <= MAX_LEVEL || n === level).map(n => [n, String(n)])),
      levelPending: limited ? '' : pendingText(actor),
      // The Gift is chosen in creation mode only (the user's ask, 2026-12-01): the Gifts page's select.
      creating: this.#creating,
      canCreate: canUseMode(actor),
      canShop: canShopFor(actor),
      canGive: giveEnabled() && actor.isOwner,
      // Drop, beside Give (piles/pile.mjs): an owner's, in the world; the tip names the pile as it stands.
      canDrop: pilesEnabled() && actor.isOwner && !actor.pack,
      pileName: pileName(),
      tabs: this._prepareTabs('primary'),
      theme,
      themeOptions: THEMES.map(value => ({ value, label: L(`PUMPKINCOACH.Sheet.Themes.${value}`), selected: value === theme })),
      giftOptions: this.#giftOptions(source.giftChoice?.value ?? ''),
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
      // Her Self-Care dice: set by her player while the GM's award is on, then locked; a GM always.
      selfCare: {
        count: selfCareOf(source),
        max: MAX_SELF_CARE,
        locked: !selfCareSettable(),
        show: !limited && (selfCareOf(source) > 0 || selfCareOpen() || game.user.isGM)
      },
      // The extra die of each row: hers by her Gift (locked), by Robes & Hats while she wears no armor
      // (locked: the prepared system's, CharacterData), or by a grant (the toggle on the box).
      extra: Object.fromEntries(['heart', 'gift'].map(row => [row, {
        has: hasExtra(actor.system, row),
        fromGift: extraFromGift(source, row),
        fromItem: row === 'gift' && !extraFromGift(source, row) && !source.extraDice?.gift && Boolean(actor.system.extraDice?.fromItem),
        // Not drawn until granted: a "+" after the row grants it. The Heart Dice's extra is her Gift's alone.
        give: row === 'gift' && !hasExtra(actor.system, row)
      }])),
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
      giftTitle: gift?.name ?? gift?.key ?? '',
      // The die on the portrait shows while the GM's folder has pictures to roll.
      // The die on the portrait: the system's gallery is always there to roll from.
      hasPortraits: true,
      lockedFold: this.#lockedFold(gift?.specialLocked?.length ?? 0),
      giftTalentsLine: gift?.talents.length ? game.i18n.getListFormatter({ type: 'conjunction' }).format(gift.talents) : '',
      gear,
      slots: gear.reduce((n, i) => n + i.slots, 0),
      // Her load against her RESOLVE while the GM's encumbrance setting is on (encumbrance.mjs): the
      // Purse's note and count, and the Virtues page's Encumbered chip.
      load: !limited && encumbranceOn() ? (actor.system.load ?? null) : null,
      loadNote: !limited && encumbranceOn() && actor.system.load ? loadNote(actor.system.load) : '',
      features: this.#items(ITEM_TYPES.feature),
      // Her curses (curses.mjs): the Special page's fold, and the Virtues page's Cursed chip.
      curses: limited ? null : cursesView(actor, { editable: this.isEditable })
    })
  }

  async _preparePartContext (partId, context, options) {
    context = await super._preparePartContext(partId, context, options)
    if (partId in context.tabs) context.tab = context.tabs[partId]
    // The thumb rail: each page an icon, its name the tooltip and the accessible label. A copy, as the
    // part context is shared with the pages.
    if (partId === 'rail') {
      const tabs = Object.values(context.tabs).map(t => ({ ...t, icon: TAB_ICONS[t.id] ?? 'fa-solid fa-circle', tip: L(t.label) }))
      return { ...context, tabs, railShown: tabs.length > 1 }
    }
    return context
  }

  async _onRender (context, options) {
    await super._onRender(context, options)
    const el = this.element
    el.dataset.theme = context.theme
    this._dragDrop.bind(el)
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
    // The shield's number is no form field: typing one sets it by hand (`armor.override`), and an
    // empty box gives it back to what she wears (Air Bladder's armor input).
    el.querySelector('input.pc-armor-input')?.addEventListener('change', event => {
      event.stopPropagation()
      if (!this.isEditable) return
      const raw = event.currentTarget.value.trim()
      const n = Math.max(0, Math.trunc(Number(raw)) || 0)
      this.actor.update({ 'system.armor.override': raw === '' ? null : n })
    })
    // Her curses' ticks have no name: they write through their own handler, never the form.
    bindCurseTicks(this)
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
   * In creation mode, a Gift chosen on the Gifts page takes the Gifts row's items and talents with
   * it, once the form's own update has gone through. Her Self-Care count is held to 0 to 5 and set
   * only while the GM's award is on (a GM always); while it is off, a player may not give back a
   * spent Bonus or Self-Care die by hand (the maintainer's ruling, 2026-12-04: only the award's next
   * turn on resets them). A change dropped here or in _processFormData is drawn back when no update
   * redraws the sheet (form-numbers.mjs submitRestoring), so a refused tick shows spent again.
   */
  async _processSubmitData (event, form, submitData, options) {
    const refused = this.#guardHeartDice(submitData)
    const before = this.actor._source.system.giftChoice?.value ?? ''
    const result = await submitRestoring(this, () => super._processSubmitData(event, form, submitData, options), refused)
    const after = foundry.utils.getProperty(submitData, 'system.giftChoice.value')
    if (after !== undefined && after !== before && this.#creating) await changeGift(this.actor, after)
    return result
  }

  /** The fold's label over the Special Abilities above her level, in the language's plural form. */
  #lockedFold (n) {
    return n ? plural('PUMPKINCOACH.Sheet.LockedFold', n) : ''
  }

  /** A prose field as its stored HTML and its enriched view. */
  async #prose (value) {
    const html = String(value ?? '')
    const enriched = await foundry.applications.ux.TextEditor.implementation.enrichHTML(html, {
      secrets: this.actor.isOwner, relativeTo: this.actor, rollData: this.actor.getRollData()
    })
    return { value: html, enriched }
  }

  /** The actor's items of the types given, in their stored order (then by name), as the lists show them. */
  /**
   * Her Heart Dice boxes in their three groups (rolls.mjs heartSources): each `{ key, checked, label }`,
   * her Gift's extra Level die marked `fromGift` (drawn with a lock).
   */
  #heartGroups (source) {
    const groups = heartSources(source)
    const box = (key, label) => ({ key, label, checked: Boolean(source.heartDice?.[key]), fromGift: key === 'extraHeart' })
    return {
      level: groups.level.map((key, i) => box(key, key === 'extraHeart' ? L('PUMPKINCOACH.Sheet.Extra') : ROMAN[i])),
      bonus: groups.bonus.map(key => box(key, L('PUMPKINCOACH.Sheet.HeartBonus'))),
      care: groups.care.map((key, i) => box(key, String(i + 1)))
    }
  }

  /**
   * The Heart Dice's rules on a submit (the maintainer's ruling, 2026-12-04). The count box is in every
   * submit of the form, so only a count that differs from hers is a change; a player's while the GM's
   * award is off is dropped (a crafted form included). A count lowered takes the ticks past it with
   * it. While the award is off, a player may not untick a spent Bonus or Self-Care die. Returns
   * whether it dropped a change the user made, so the control is drawn back (review #6): a count left
   * out that differs from hers, or a refused untick.
   */
  #guardHeartDice (submitData) {
    const stored = this.actor._source.system
    let refused = false
    const sent = foundry.utils.getProperty(submitData, 'system.selfCare')
    if (sent !== undefined) {
      const n = Math.max(0, Math.min(MAX_SELF_CARE, Math.round(Number(sent) || 0)))
      if (n === selfCareOf(stored) || !selfCareSettable()) {
        foundry.utils.deleteProperty(submitData, 'system.selfCare')
        refused = Number(sent) !== selfCareOf(stored)
      } else {
        foundry.utils.setProperty(submitData, 'system.selfCare', n)
        for (const k of CARE_HEART.slice(n)) foundry.utils.setProperty(submitData, `system.heartDice.${k}`, false)
      }
    }
    if (game.user.isGM || selfCareOpen()) return refused
    for (const k of [BONUS_HEART, ...CARE_HEART]) {
      const path = `system.heartDice.${k}`
      if (foundry.utils.getProperty(submitData, path) === false && stored.heartDice?.[k]) {
        foundry.utils.deleteProperty(submitData, path)
        refused = true
      }
    }
    return refused
  }

  #items (...types) {
    const keys = giftKeys(this.actor)
    const herDice = diceMarks(unspentOf(this.actor.system.giftDice, keys), keys.length, { own: false, sapped: Boolean(this.actor.system.sapped) })
    return this.actor.items.filter(i => types.includes(i.type)).sort(bySortThenName(game.i18n.lang)).map(i => this.#itemView(i, i.type, herDice))
  }

  /**
   * One row of a list. A weapon (a gear item with a damage die) gets the attack's d20; a consumable
   * (order.mjs usesOf) shows its uses as marks in place of a quantity, Air Bladder's filled and
   * hollow circles, ten at most, else as "value/max".
   */
  #itemView (i, type, herDice = null) {
    const kind = type === ITEM_TYPES.feature ? 'feature' : itemKind(i)
    const formula = rollFormula(i.system.roll)
    const uses = type === ITEM_TYPES.gear ? usesOf(i) : null
    const spell = type === ITEM_TYPES.spell
    // A scroll cast is used up (core page 55): faded, Spent, and thrown away, never restored.
    const scrollSpent = spell && i.system.scroll && !(Number(i.system.uses?.value) > 0)
    const own = ownDiceOf(i)
    const prefix = PREFIX_KEYS[kind] ? L(PREFIX_KEYS[kind]) : ''
    return {
      attack: kind === 'weapon' && Boolean(formula),
      uses,
      // Spent: every use gone. The row fades and offers to throw it away; + still restores one.
      spent: (Boolean(uses) && uses.value === 0) || scrollSpent,
      scrollSpent,
      // Magic (magic.mjs): how it casts, its own dice left of its most, and its pages under it.
      cast: !scrollSpent && Boolean(castSource(i)),
      // Its dice as marks, filled for each left and hollow for each spent, then "n of m" (the
      // maintainer's ask, 2026-12-04: the "1/2 GD" chip said too little). A thing's own dice; a
      // grimoire's, her own Gift Dice, since it casts with hers. A sapped Princess's magic things are
      // sapped too (the user's ask, 2026-12-03).
      ownDice: own ? diceMarks(own - ownKeys(i).filter(k => i.system.relicDice?.[k]).length, own, { own: true, sapped: Boolean(this.actor.system.sapped) }) : (castSource(i) === 'grimoire' ? herDice : null),
      recharge: own > 0 && ownKeys(i).some(k => i.system.relicDice?.[k]),
      into: spell && !i.system.scroll && grimoiresOf(this.actor).length > 0,
      // A goodie's [SUM], as a chip beside its name (goodie-rules.mjs).
      goodieSum: goodieOf(i)?.sum ?? null,
      pages: type === ITEM_TYPES.gear ? pagesOf(i).map(p => ({ key: p.key, name: p.name, range: p.range, save: p.save, text: p.text })) : [],
      // A scroll the import built carries its word in its name already, in the language of the GM who
      // built it, which need not be this reader's: it gets no second one.
      prefix: prefix && !i.name.startsWith(prefix) && !(kind === 'scroll' && i.getFlag(FLAG_SCOPE, 'rulebook')) ? prefix : '',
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
      custom: !isCoreIcon(i.img),
      kind,
      // A ranged weapon (its name or description says so in plain words, attack.mjs) is a bow, not a sword (the user's ask, 2026-12-02).
      icon: KIND_ICONS[kind === 'weapon' && isRanged({ name: i.name, description: i.system.description }) ? 'ranged' : kind] ?? KIND_ICONS.other,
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

  /**
   * The Gift select: the GM's Gifts table rows that match a system key, under the GM's names, plus
   * the stored key by itself when it is not among them (the table not built, or named otherwise).
   */
  #giftOptions (current) {
    const options = giftRows().filter(r => r.key).map(r => ({ value: r.key, label: r.name }))
    if (current && !options.some(o => o.value === current)) options.push({ value: current, label: current })
    return [{ value: '', label: L('PUMPKINCOACH.Sheet.NoGift') }, ...options]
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
    const item = this.#itemOf(event.currentTarget)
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
    const onto = this.#itemOf(event.target)
    if (item.type === ITEM_TYPES.spell && onto && onto.type === ITEM_TYPES.gear && ['grimoire', 'own'].includes(castSource(onto))) return writeIn(onto, item)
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

  /**
   * The item of a row, or of one of its pages (a page fold names its thing by `data-page-of`, not
   * `data-item-id`, so core's sorting counts each thing once).
   */
  #itemOf (target) {
    const el = target?.closest?.('[data-item-id], [data-page-of]')
    const id = el?.dataset.itemId ?? el?.dataset.pageOf
    return id ? this.actor.items.get(id) ?? null : null
  }

  static #onRollVirtue (_event, target) {
    if (!VIRTUES.includes(target.dataset.virtue)) return
    return virtueTest(this.actor, target.dataset.virtue, { from: this })
  }

  static #onRollD20 () {
    return rollD20(this.actor, { from: this })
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
   * Die (row "heart": the GM's alone). Given unspent; taken away, its tick goes with it.
   */
  static #onExtraToggle (_event, target) {
    const row = target.dataset.row
    if (!['heart', 'gift'].includes(row)) return
    if (row === 'heart' && !game.user.isGM) return
    const on = !this.actor.system.extraDice?.[row]
    return this.actor.update({ [`system.extraDice.${row}`]: on, ...(row === 'heart' ? { [`system.heartDice.${BONUS_HEART}`]: false } : {}) })
  }

  /** Rest and Picnic, while spent dice are kept track of (rest.mjs). */
  static #onRest () {
    return restPrincess(this.actor, { from: this })
  }

  /** First aid for her at 0 Heart Points (damage.mjs). */
  static #onFirstAid () {
    return firstAid(this.actor, { from: this })
  }

  static #onPicnic () {
    return picnicPrincess(this.actor, { from: this })
  }

  /**
   * The Heart Points bar's steps: one up or down, never below 0 nor above her maximum when she has
   * one. Queued per Princess and read inside the job, so two quick presses move her by two.
   */
  static #onHpStep (_event, target) {
    const step = Number(target.dataset.step) || 0
    const actor = this.actor
    return serial(`hp:${actor.uuid}`, () => {
      const max = Number(actor.system.hp?.max) || 0
      const next = (Number(actor.system.hp?.value) || 0) + step
      return actor.update({ 'system.hp.value': Math.max(0, max > 0 ? Math.min(max, next) : next) })
    })
  }

  /**
   * The shield's steps: her Armor one up or down, never below 0, set by hand over what she has
   * equipped; a step that lands on what she wears gives it back to it (no circular arrow).
   * Queued per Princess and read inside the job, as the Heart Points steps are.
   */
  static #onArmorStep (_event, target) {
    const step = Number(target.dataset.step) || 0
    const actor = this.actor
    return serial(`armor:${actor.uuid}`, () => {
      const next = Math.max(0, (Number(actor.system.armor?.value) || 0) + step)
      if (next === (Number(actor.system.armor?.value) || 0) && actor.system.armor?.override == null) return
      return actor.update({ 'system.armor.override': next === (Number(actor.system.armor?.worn) || 0) ? null : next })
    })
  }

  /** The circular arrow on the shield: her Armor goes back to what she wears. */
  static #onArmorReset () {
    return this.actor.update({ 'system.armor.override': null })
  }

  /** The hand on an armor or shield's row: equipped or not, and her Armor follows. */
  static #onItemEquip (_event, target) {
    // Putting on armor or a shield takes off the one it replaces (equip.mjs; the maintainer's ruling, 2026-12-04).
    return toggleEquip(this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId))
  }

  static async #onItemCreate (_event, target) {
    const type = Object.values(ITEM_TYPES).includes(target.dataset.type) ? target.dataset.type : ITEM_TYPES.gear
    const name = F('DOCUMENT.New', { type: L(CONFIG.Item.typeLabels?.[type] ?? type) })
    const [item] = await this.actor.createEmbeddedDocuments('Item', [{ name, type }])
    if (item) renderSheetFrom(item, this)
  }

  /** A Gift ability, or the Gift's own words, to the chat: from the GM's tables as they stand now. */
  static #onAbilityShare (_event, target) {
    const view = giftView(this.actor)
    if (!view) return null
    const [group, at] = String(target.dataset.ability ?? '').split(':')
    if (group === 'intro') return postAbility(this.actor, { name: view.name ?? '', text: view.intro, kind: L('PUMPKINCOACH.Sheet.Gift') })
    const row = (group === 'innate' ? view.innate : group === 'special' ? view.special : [])[Number(at)]
    if (!row || (group === 'special' && !row.unlocked)) return null
    const kind = L(group === 'innate' ? 'PUMPKINCOACH.Sheet.Innate' : 'PUMPKINCOACH.Sheet.SpecialAbilities')
    return postAbility(this.actor, { name: row.name || row.text, text: row.name ? (row.marked ?? row.text) : '', kind })
  }

  static #onItemEdit (_event, target) {
    const item = this.#itemOf(target)
    if (item) renderSheetFrom(item, this)
  }

  static #onItemDelete (_event, target) {
    const item = this.#itemOf(target)
    return item?.deleteDialog({ classes: dialogClasses(this.actor), ...dialogBesideOf(this) })
  }

  static #onItemPost (_event, target) {
    const item = this.#itemOf(target)
    if (item) return postItem(this.actor, item)
  }

  /** A thing's description opened or closed under its row, in place: no render. */
  static #onItemDescribe (_event, target) {
    const id = this.#itemOf(target)?.id
    const box = id && this.element.querySelector(`.pc-item-desc[data-page-of="${id}"]`)
    if (!box) return
    const open = box.hidden
    box.hidden = !open
    target.setAttribute('aria-expanded', String(open))
    if (open) this.#openDesc.add(id)
    else this.#openDesc.delete(id)
  }

  static #onItemRoll (_event, target) {
    const item = this.#itemOf(target)
    if (item) return rollItem(item)
  }

  /** A weapon's attack: the Virtue test, and on a hit its damage (rolls.mjs weaponAttack). */
  static #onItemAttack (_event, target) {
    const item = this.#itemOf(target)
    if (item) return weaponAttack(this.actor, item, { from: this })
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
    const item = this.#itemOf(target)
    const patch = item ? await askCount(item, { from: this }) : null
    if (!patch) return
    const id = item.id
    this.#useQueue = this.#useQueue.then(() => this.actor.items.get(id)?.update(patch)).catch(err => console.error(err))
    return this.#useQueue
  }

  /** Cast from a thing: a grimoire's page, a scroll, a spell she knows, a thing's own power (magic.mjs). */
  static #onItemCast (_event, target) {
    const item = this.#itemOf(target)
    if (item) return castFrom(this.actor, item, { from: this })
  }

  /** A thing's own Gift Dice back, by its own recharge (core page 59), never a Rest. */
  static #onItemRecharge (_event, target) {
    const item = this.#itemOf(target)
    if (item) return recharge(item)
  }

  /** A spell of hers written into her grimoire (Air Bladder's Transmute; asks which when she carries more). */
  static #onItemInto (_event, target) {
    const item = this.#itemOf(target)
    if (item) return intoGrimoire(this.actor, item, { from: this })
  }

  /** Give the item to another Princess (give/offer.mjs). */
  static #onItemGive (_event, target) {
    const item = this.#itemOf(target)
    if (item) return offerItem(item, { from: this })
  }

  /** Drop the item into the party's Dropped Item Pile, for the GM to hand back (piles/pile.mjs). */
  static #onItemDrop (_event, target) {
    const item = this.#itemOf(target)
    if (item) return confirmDrop(item, { from: this })
  }

  static #onOpenImport () {
    ImportApp.open({ from: this })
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

  /** A random curse on the GM's Curses table, ticked and told (curses.mjs). */
  static #onCurseRoll () {
    return rollCurse(this.actor)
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
