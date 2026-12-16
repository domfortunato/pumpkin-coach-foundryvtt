/* global CONST, foundry, game, ui, window */
/**
 * The printable sheet: two fixed 186 × 261 mm pages, the A4 and US Letter intersection, written into
 * a browser window of its own and handed to the browser's print dialog, so a Princess prints on two
 * pages on either paper (user decision: a browser print page; docs/design.md, Printing is a browser
 * print page). Two since the user's ruling of 2026-12-08: on one page her Mishaps were always cut
 * short, and Perils & Princesses needs a two-page sheet. Page 1 is her sheet; page 2 holds her Mishaps
 * whole, her curses, injuries and trauma, and a space for notes. The page is self-contained HTML
 * (templates/print/princess-print.hbs): styles inline, every URL absolute, ink on white. Every zone
 * has a fixed height, so the page count never depends on the machine's fonts; a zone whose text was
 * cut is marked and page 1's foot says so. The page is one to play from on paper, not a record of her
 * state now (the user, 2026-12-07): her dice, Ailments and Trauma print unticked, her things' uses
 * full, and her Heart Points as her maximum beside a blank Current to write in (2026-12-08). Only the
 * Special Abilities she has reached print (2026-12-08). Nothing secret prints, the Gift's text is the
 * GM's tables' as on the sheet, and a viewer with Limited permission is refused (the sheet shows them
 * no print button either).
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
import { FEATURE_ROWS, GIFT_FIT, HEAD2_FIT, LINE_FIT, NAME_FIT, PURSE_COLUMN_ROWS, PURSE_ROWS, ROMAN, STORY_FIT, VIRTUE_FIT, absoluteUrl, capRows, clampToBox, diceBoxes, fitLine, fitZone, flatText, fullUses, heartBoxes, nameFit, portraitOf, splitColumns, talentParts } from './print-layout.mjs'
import { realmJoiner } from '../canvas/name-lines.mjs'
import { giftTitle, talentsLine } from './princess-view.mjs'
import { heartSources } from './dice-track.mjs'
import { pluckOn } from './pluck.mjs'

const L = k => game.i18n.localize(k)

/**
 * Her Heart Dice as the print page's tick boxes, the two sources in order (print-layout.mjs
 * heartBoxes): Level I to IV and her Gift's extra (+), then the Bonus Die (B). None ticked: the paper
 * starts fresh.
 */
const heartPrintBoxes = system => Object.values(heartBoxes(heartSources(system), {}, { extraLabel: '+', bonusLabel: 'B' })).flat()
const F = (k, d) => game.i18n.format(k, d)
const TEMPLATE = `${SYSTEM_PATH}/templates/print/princess-print.hbs`
/** The sheet's two faces (fonts/), by URL: the print page is a document of its own. */
const HEADING_FONT = `${SYSTEM_PATH}/fonts/display.ttf`
const BODY_FONT = `${SYSTEM_PATH}/fonts/body.woff2`
/** How long the page waits for its portrait and fonts before printing anyway. */
const SETTLE_MS = 3000
/**
 * The Story field that prints on page 2, in a section of its own between the Mishaps and the notes
 * (the user, 2026-12-08), rather than in page 1's Story column.
 */
const CURSES_FIELD = 'cursesWounds'
/** Page 2's curses text: its line height in px (the template's `.curses .write`). */
const CURSES_LINE_PX = 15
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

/** The page's two faces, as the fits ask for them: the heading face at the name's size, the text face. */
const FACES = ['22pt "PC Heading"', '9pt "PC Body"']

/**
 * The page's faces loaded (the user's print, 2026-12-10): `document.fonts.ready` alone can answer
 * before a face is even asked for, and a fit measured on the fallback serif let the wider heading face
 * overflow the name's line when it came. A face that fails to load leaves the fallback, as before.
 */
const loadFaces = (doc, text) => Promise.all(FACES.map(font => Promise.resolve(doc.fonts?.load?.(font, text || undefined)).catch(() => null)))

/** Whether both faces are in (a check reads it off the page as `data-faces`). */
const facesIn = doc => FACES.every(font => doc.fonts?.check?.(font) ?? false)

/**
 * A hidden span in an element's face, measuring a line at a size in points (nameFit's `measureAt`),
 * in the print page itself, so the measure is the face the paper prints. `done()` takes it away.
 */
const measurer = el => {
  const doc = el.ownerDocument
  const cs = doc.defaultView.getComputedStyle(el)
  const span = doc.createElement('span')
  span.style.cssText = 'position: absolute; left: -9999px; top: 0; visibility: hidden; white-space: pre;'
  Object.assign(span.style, { fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, letterSpacing: cs.letterSpacing })
  doc.body.append(span)
  return {
    at: (text, pt) => {
      span.style.fontSize = `${pt}pt`
      span.textContent = text
      return span.getBoundingClientRect().width
    },
    done: () => span.remove()
  }
}

/**
 * Fit a name to its box on two lines at most (print-layout.mjs nameFit; the user, 2026-12-10): one line
 * when it fits, else two, broken after `joiner` or before `lead` (the name form's joining words, which
 * start a line and never end one), stepped down only when a line is still too wide. A joiner that is
 * no word (page 2's " · ") is left off the end, or the start, of a line it breaks. A second line
 * smaller than the first (page 1's name, `NAME_FIT.second`) makes each line a block (`.ln`) of its own
 * size; otherwise the lines are one text with its line break.
 */
const fitName = (el, fit, { joiner = null, lead = null } = {}) => {
  if (!el) return null
  const m = measurer(el)
  try {
    const out = nameFit(el.textContent, m.at, el.clientWidth, { ...fit, joiner, lead })
    const mark = joiner?.trim()
    const bare = mark && !/\p{L}/u.test(mark)
    const trim = l => {
      const end = l.endsWith(mark) ? l.slice(0, -mark.length).trimEnd() : l
      return end.startsWith(mark) ? end.slice(mark.length).trimStart() : end
    }
    const rows = out.text.split('\n').map(l => (bare && out.lines > 1 ? trim(l) : l))
    el.style.fontSize = `${out.size}pt`
    if (rows.length > 1 && out.second !== out.size) {
      // A second line of its own size: each line a block, marked if cut as the name is.
      el.replaceChildren(...rows.map((row, i) => {
        const line = el.ownerDocument.createElement('span')
        line.className = 'ln'
        line.dataset.elastic = ''
        line.textContent = row
        if (i) line.style.fontSize = `${out.second}pt`
        return line
      }))
    } else {
      el.textContent = rows.join('\n')
    }
    el.classList.toggle('two', out.lines > 1)
    return out
  } finally {
    m.done()
  }
}

/**
 * Write the pages into an open window and settle them: the faces and the portrait loaded (three
 * seconds at most); the name, and page 2's running head, on one line or two (fitName), the level line
 * and the Virtue names fitted to their widths; the Gift and the Story given as many lines as their
 * boxes hold; page 2's curses text clamped to its share of the page; then the clipped marks. Apart
 * from printing, so a check can measure the pages.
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
  const doc = win.document
  await Promise.race([Promise.all([loaded, loadFaces(doc, actor.name), doc.fonts?.ready ?? Promise.resolve()]), settle])
  doc.documentElement.dataset.faces = String(facesIn(doc))
  const lead = realmJoiner(L('PUMPKINCOACH.Chargen.NameForm'))
  fitName(doc.querySelector('h1'), NAME_FIT, { lead })
  fitName(doc.querySelector('.head2'), HEAD2_FIT, { joiner: ' · ', lead })
  fitLine(doc.querySelector('.who .line'), LINE_FIT)
  for (const el of doc.querySelectorAll('.virtue .vk')) fitLine(el, VIRTUE_FIT)
  fitZone(doc.querySelector('.gift'), GIFT_FIT)
  fitZone(doc.querySelector('.story'), STORY_FIT)
  clampToBox(doc.querySelector('.curses .write'), CURSES_LINE_PX)
  markClipped(doc)
  return doc
}

/**
 * Mark every zone whose text was cut, on either page, so the paper says so (and a check can see it);
 * whether any was. The word in the foot is page 1's only.
 */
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
  // Page 1's Story column: every field but her curses, which print on page 2.
  const story = []
  let curses = null
  for (const s of STORY) {
    const field = { label: L(`PUMPKINCOACH.Sheet.Story.${s.label}`), text: await prose(s.key) }
    if (s.key === CURSES_FIELD) curses = field
    else story.push(field)
  }
  const gift = giftView(actor)
  const giftName = giftTitle(gift)
  const list = names => game.i18n.getListFormatter({ type: 'conjunction' }).format(names)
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
    virtues: VIRTUES.map(key => ({ label: L(`PUMPKINCOACH.Sheet.Virtue.${key}`), value: Number(system.virtues?.[key]?.value) || 0 })),
    // Her maximum only: Current prints blank, to be written in (the user, 2026-12-08).
    hpMax: Number(system.hp?.max) || 0,
    armor: Number(system.armor?.value) || 0,
    // A box for her Pluck after the Armor, blank to be written in as her Heart Points are, while the world
    // plays with Pluck Points (pluck.mjs; docs/design.md, Pluck Points).
    pluck: pluckOn(),
    heartDice: heartPrintBoxes(system),
    giftDice: diceBoxes(GIFT_DICE, {}, level, { extra: hasExtra(system, 'gift') }).filter(b => !b.beyond),
    ailments: AILMENTS.map(key => ({ label: L(`PUMPKINCOACH.Sheet.Ailment.${key}`), checked: false })),
    trauma: TRAUMA.map((key, i) => ({ label: ROMAN[i] ?? '', checked: false })),
    story,
    appearance: await prose('appearance'),
    // One Talents section, each part naming where its talents came from (the user, 2026-12-08): her
    // Gift's, from the GM's Gift Talents table as the sheet shows them, and her own other talents.
    talents: talentParts({ gift: talentsLine(gift, list), other: await prose('otherTalents') }, {
      gift: F('PUMPKINCOACH.Print.TalentsFromGift', { gift: giftName }),
      other: L('PUMPKINCOACH.Print.TalentsOther')
    }),
    curses,
    // Only the Special Abilities she has reached (the user, 2026-12-08); `specialBuilt` keeps the
    // "not built" note for a Gift whose table is missing, not for one with none reached yet.
    gift: gift
      ? { name: giftName, intro: gift.intro, items: gift.items, innate: gift.innate, special: gift.special.filter(s => s.unlocked), specialBuilt: gift.special.length > 0, mishaps: gift.mishaps }
      : null,
    purseColumns: splitColumns(purse.rows, PURSE_COLUMN_ROWS),
    purseMore: purse.more ? F('PUMPKINCOACH.Print.More', { n: purse.more }) : '',
    slots: F('PUMPKINCOACH.Sheet.Purse.Slots', { n: items.reduce((n, i) => n + (Number(i.slots) || 0), 0) }),
    features: feats.rows,
    featuresMore: feats.more ? F('PUMPKINCOACH.Print.More', { n: feats.more }) : '',
    footer: F('PUMPKINCOACH.Print.Footer', { system: mod?.title ?? 'Pumpkin Coach', version: mod?.version ?? '' })
  }
}
