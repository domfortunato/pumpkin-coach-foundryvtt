/* global CONST, foundry, game, ui, window */
/**
 * The printable sheet: one fixed 186 × 261 mm page, the A4 and US Letter intersection, written into
 * a browser window of its own and handed to the browser's print dialog, so a Princess prints on one
 * page on either paper (user decision: a browser print page; docs/design.md, Design decisions). The page
 * is self-contained HTML (templates/print/princess-print.hbs): styles inline, every URL absolute,
 * ink on white. Every zone has a fixed height in px, so the page count never depends on the
 * machine's fonts; a zone whose text was cut is marked and the foot says so. The page is one to play
 * from on paper, not a record of her state now (the user, 2026-12-07): her dice, Ailments and Trauma
 * print unticked, her Heart Points and her things' uses full. Nothing secret prints,
 * the Gift's text is the GM's tables' as on the sheet, and a viewer with Limited permission is
 * refused (the sheet shows them no print button either).
 *
 * The window is opened SYNCHRONOUSLY in the click, before any await: a popup blocker allows
 * window.open only inside the user's gesture. It is opened from the sheet's own browser window, so
 * a popped-out sheet prints from where it is.
 */
import { bySortThenName } from '../chargen/order.mjs'
import { usesOf } from './uses-rules.mjs'
import { SYSTEM_ID, SYSTEM_PATH } from '../constants.mjs'
import { AILMENTS, GIFT_DICE, ITEM_TYPES, STORY, TRAUMA, VIRTUES, hasExtra, levelOf, rollFormula, slotsOf } from '../system-fields.mjs'
import { giftView } from './gift-view.mjs'
import { pagesOf } from './magic-rules.mjs'
import { FEATURE_ROWS, GIFT_FIT, PURSE_COLUMN_ROWS, PURSE_ROWS, ROMAN, STORY_FIT, absoluteUrl, capRows, diceBoxes, fitLine, fitZone, flatText, fullUses, heartBoxes, portraitOf, splitColumns } from './print-layout.mjs'
import { giftTitle, talentsLine } from './princess-view.mjs'
import { heartSources } from './dice-track.mjs'

const L = k => game.i18n.localize(k)

/**
 * Her Heart Dice as the print page's tick boxes, the three sources in order (print-layout.mjs
 * heartBoxes): Level I to IV and her Gift's extra (+), the Bonus Die (B), Self-Care 1 to 5. None
 * ticked: the paper starts fresh.
 */
const heartPrintBoxes = system => Object.values(heartBoxes(heartSources(system), {}, { extraLabel: '+', bonusLabel: 'B' })).flat()
const F = (k, d) => game.i18n.format(k, d)
const TEMPLATE = `${SYSTEM_PATH}/templates/print/princess-print.hbs`
/** The sheet's two faces (fonts/), by URL: the print page is a document of its own. */
const HEADING_FONT = `${SYSTEM_PATH}/fonts/display.ttf`
const BODY_FONT = `${SYSTEM_PATH}/fonts/body.woff2`
/** How long the page waits for its portrait and fonts before printing anyway. */
const SETTLE_MS = 3000
const abs = path => absoluteUrl(path, { route: p => foundry.utils.getRoute(p), origin: `${window.location.origin}/` })
const bySort = (a, b) => bySortThenName(game.i18n.lang)(a, b)

/** The browser window a sheet lives in: its own when popped out, else the game's. */
const viewOf = app => app?.element?.ownerDocument?.defaultView ?? window

/**
 * Print a Princess: open the window in the click, fill it, print. The window, or null when the
 * browser refused it (said in a notice). A Limited viewer is refused.
 */
export const printPrincess = (actor, { from } = {}) => {
  if (!actor || actor.limited) return null
  const win = viewOf(from).open('', '_blank')
  if (!win) {
    ui.notifications.warn('PUMPKINCOACH.Print.Blocked', { localize: true })
    return null
  }
  buildPrintPage(win, actor).then(() => {
    win.focus()
    win.print()
  }).catch(err => {
    console.error(`${SYSTEM_ID} | print`, err)
    win.close()
  })
  return win
}

/**
 * Write the page into an open window and settle it: fonts and the portrait loaded (three seconds
 * at most), the Gift and the Story given as many lines as their boxes hold, then the clipped marks. Apart from printing, so a check can measure the page.
 */
export const buildPrintPage = async (win, actor) => {
  const html = await foundry.applications.handlebars.renderTemplate(TEMPLATE, await printContext(actor))
  win.document.open()
  win.document.write(html)
  win.document.close()
  const settle = new Promise(resolve => setTimeout(resolve, SETTLE_MS))
  const img = win.document.querySelector('.portrait img')
  const loaded = img && !img.complete
    ? new Promise(resolve => {
      img.addEventListener('load', resolve, { once: true })
      img.addEventListener('error', resolve, { once: true })
    })
    : Promise.resolve()
  await Promise.race([Promise.all([loaded, win.document.fonts?.ready ?? Promise.resolve()]), settle])
  fitLine(win.document.querySelector('h1'))
  fitZone(win.document.querySelector('.gift'), GIFT_FIT)
  fitZone(win.document.querySelector('.story'), STORY_FIT)
  markClipped(win.document)
  return win.document
}

/** Mark every zone whose text was cut, so the paper says so (and a check can see it); whether any was. */
export const markClipped = doc => {
  let any = false
  for (const el of doc.querySelectorAll('[data-elastic]')) {
    const clipped = el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
    el.classList.toggle('clipped', clipped)
    any = any || clipped
  }
  doc.querySelector('.sheet')?.classList.toggle('clipped', any)
  return any
}

/** Everything the template prints, from the system's fields and the GM's tables. */
export const printContext = async actor => {
  const system = actor.system
  const level = levelOf(system)
  const enrich = html => foundry.applications.ux.TextEditor.implementation.enrichHTML(String(html ?? ''), {
    secrets: false, relativeTo: actor, rollData: actor.getRollData()
  })
  const prose = async key => flatText(await enrich(system[key]))
  const story = []
  for (const s of STORY) story.push({ label: L(`PUMPKINCOACH.Sheet.Story.${s.label}`), text: await prose(s.key) })
  const gift = giftView(actor)
  const giftName = giftTitle(gift)
  // Her things and spells; a grimoire's or relic's pages each a row under it (Air Bladder's print groups
  // pages under their book), so the purse keeps its fixed rows and counts them in its "+N more".
  const items = actor.items.filter(i => i.type === ITEM_TYPES.gear || i.type === ITEM_TYPES.spell).sort(bySort).flatMap(i => [
    i.type === ITEM_TYPES.spell
      ? { name: i.name, slots: slotsOf(i.system), quantity: '', uses: i.system.scroll ? { value: 1, max: 1 } : null, formula: '' }
      : { name: i.name, slots: slotsOf(i.system), quantity: Number(i.system.quantity) || 0, uses: fullUses(usesOf(i)), formula: rollFormula(i.system.roll) ?? '' },
    ...pagesOf(i).map(p => ({ name: p.name, page: true }))
  ])
  const features = actor.items.filter(i => i.type === ITEM_TYPES.feature).sort(bySort).map(i => ({ name: i.name, formula: rollFormula(i.system.roll) ?? '' }))
  const purse = capRows(items, PURSE_ROWS)
  const feats = capRows(features, FEATURE_ROWS)
  const mod = game.system
  return {
    lang: game.i18n.lang,
    name: actor.name,
    portrait: abs(portraitOf({ img: actor.img, tokenImg: actor.prototypeToken?.texture?.src, blank: CONST.DEFAULT_TOKEN })),
    headingFont: abs(HEADING_FONT),
    bodyFont: abs(BODY_FONT),
    levelLine: [F('PUMPKINCOACH.Sheet.LevelN', { n: level }), String(system.pronouns?.value ?? '').trim(), giftName || L('PUMPKINCOACH.Sheet.NoGift')].filter(Boolean).join(' · '),
    giftTalents: talentsLine(gift, list => game.i18n.getListFormatter({ type: 'conjunction' }).format(list)),
    virtues: VIRTUES.map(key => ({ label: L(`PUMPKINCOACH.Sheet.Virtue.${key}`), value: Number(system.virtues?.[key]?.value) || 0 })),
    hp: { value: Number(system.hp?.max) || 0, max: Number(system.hp?.max) || 0 },
    armor: Number(system.armor?.value) || 0,
    heartDice: heartPrintBoxes(system),
    giftDice: diceBoxes(GIFT_DICE, {}, level, { extra: hasExtra(system, 'gift') }).filter(b => !b.beyond),
    ailments: AILMENTS.map(key => ({ label: L(`PUMPKINCOACH.Sheet.Ailment.${key}`), checked: false })),
    trauma: TRAUMA.map((key, i) => ({ label: ROMAN[i] ?? '', checked: false })),
    story,
    appearance: await prose('appearance'),
    otherTalents: await prose('otherTalents'),
    gift: gift ? { name: giftName, intro: gift.intro, items: gift.items, innate: gift.innate, special: gift.special, mishaps: gift.mishaps } : null,
    purseColumns: splitColumns(purse.rows, PURSE_COLUMN_ROWS),
    purseMore: purse.more ? F('PUMPKINCOACH.Print.More', { n: purse.more }) : '',
    slots: F('PUMPKINCOACH.Sheet.Purse.Slots', { n: items.reduce((n, i) => n + i.slots, 0) }),
    features: feats.rows,
    featuresMore: feats.more ? F('PUMPKINCOACH.Print.More', { n: feats.more }) : '',
    footer: F('PUMPKINCOACH.Print.Footer', { system: mod?.title ?? 'Pumpkin Coach', version: mod?.version ?? '' })
  }
}
