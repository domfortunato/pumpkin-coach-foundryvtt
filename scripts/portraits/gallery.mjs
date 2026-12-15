/**
 * The portraits that come with the system (art/lydia-comer/, by Lydia Comer, CC BY-NC-SA 4.0; its
 * CREDITS.md), the portrait picker's default gallery. Each drawing is a square portrait and the
 * round token cut from it, paired by file name, so picking a portrait sets its token. Pure.
 */
import { poolFor } from './paths.mjs'

export const GALLERY_DIR = 'art/lydia-comer'
/** The artist's own page, for the credit beside her drawings. */
export const ART_URL = 'https://linktr.ee/lydiadidmyink'

/** The drawings, by file stem (tests/unit/portraits.test.mjs holds the list to the folder). */
export const GALLERY = [
  'Banditleader',
  ...Array.from({ length: 23 }, (_, i) => `Femme${String(i + 1).padStart(2, '0')}`),
  ...['04', '05', '06', '09', '10', '11', '13'].map(n => `Knight${n}`),
  ...Array.from({ length: 5 }, (_, i) => `NB0${i + 1}`)
]

const portraitOf = (base, stem) => `${base}/${GALLERY_DIR}/portraits/${stem}.webp`
const tokenOf = (base, stem) => `${base}/${GALLERY_DIR}/tokens/${stem}.webp`

/** The gallery's portraits as paths under the system's own folder `base` ("systems/pumpkin-coach"). */
export const galleryPortraits = base => GALLERY.map(stem => portraitOf(base, stem))

/** The token paired with a gallery portrait, or null for any other picture. */
export const galleryToken = (src, base) => {
  const stem = GALLERY.find(s => portraitOf(base, s) === src)
  return stem ? tokenOf(base, stem) : null
}

/**
 * The pool the die on the portrait rolls from (the user's asks, 2026-12-15): while the current picture is
 * one of the GM's folder `own`, that picture's own subfolder (paths.mjs poolFor); else the gallery: so a
 * Princess made at random (no picture yet) always gets one of these drawings, as does one with the default
 * picture, a gallery portrait, an icon or an address.
 */
export const diePool = (current, base, own) => (current && own?.includes(current) ? poolFor(current, own) : galleryPortraits(base))
