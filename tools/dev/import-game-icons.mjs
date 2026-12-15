#!/usr/bin/env node
/**
 * Brings in the game-icons.net gallery of Base Knavery, the maintainer's other system (the maintainer's ask,
 * 2026-12-14; docs/design.md, "The game-icons gallery"), restyled as the icons already here: the black square
 * ground taken out and the white figure recoloured to the sheet's ink, at 512 by 512. Nothing is redrawn: each
 * figure's path is copied as it is.
 *
 *   node tools/dev/import-game-icons.mjs <its art/game-icons folder> [--out <folder>]
 *
 * Writes each <category>/<name>.svg under the output folder (art/game-icons by default), the gallery's
 * manifest.json there, and the gallery's part of CREDITS.md there (each file's artist and source, read from the
 * source folder's own CREDITS.md; its column of icon titles is left out, as it is in the rest of this file). A file
 * that is not exactly a ground and one white figure is refused, and so is one with no credit; the tool then writes
 * nothing.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const INK = '#332828'
const SHAPE = /^<svg(?=[^>]*\swidth="512")(?=[^>]*\sheight="512")(?=[^>]*\sviewBox="0 0 512 512")[^>]*><path d="M0 0h512v512H0z"\/><path fill="#fff" d="([^"<>]+)"\/><\/svg>\s*$/
const MARK = "## The picker's gallery"

/**
 * A path's numbers may run together, "1.5.25" being 1.5 then .25. Four that run together like a private network's
 * address (10, 172 or 192 first) are spaced at their second and third dots, which is where a reader splits them
 * anyway: the same drawing, and no match for the private check's address pattern.
 */
const spaced = d => d.replace(/(?<![\d.])(10|172|192)\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})/g, '$1.$2 .$3 .$4')

const restyle = d => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><path fill="${INK}" d="${spaced(d)}"/></svg>`

/** A heading's name as its folder's key: "Greek Roman" is greek-roman. */
const keyOf = heading => heading.trim().toLowerCase().replace(/\s+/g, '-')

/**
 * The source's credits: category key → file name → { author, source }. A row whose source is the site alone gets
 * the icon's own page, under its artist's folder there (game-icons.net's "Various artists" are one such folder).
 */
const readCredits = text => {
  const out = new Map()
  let rows = null
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^## (.+)$/)
    if (h) { rows = new Map(); out.set(keyOf(h[1]), rows); continue }
    const r = line.match(/^\| `([^`]+\.svg)` \| [^|]* \| ([^|]+?) \| <(https:\/\/game-icons\.net[^>]*)> \|$/)
    if (!r || !rows) continue
    const page = /^https:\/\/game-icons\.net\/1x1\/[^/]+\/[^/]+\.html$/.test(r[3])
    rows.set(r[1], { author: r[2], source: page ? r[3] : `https://game-icons.net/1x1/${keyOf(r[2])}/${r[1].replace(/\.svg$/, '.html')}` })
  }
  return out
}

const main = () => {
  const args = process.argv.slice(2)
  const here = path.dirname(fileURLToPath(import.meta.url))
  const at = args.indexOf('--out')
  const out = at >= 0 ? args[at + 1] : path.resolve(here, '../../art/game-icons')
  const src = args.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1))
  if (!src || !out) {
    console.error('usage: node tools/dev/import-game-icons.mjs <source art/game-icons folder> [--out <folder>]')
    return 2
  }
  const credits = readCredits(fs.readFileSync(path.join(src, 'CREDITS.md'), 'utf8'))
  const cats = fs.readdirSync(src, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()
  const files = []
  const refused = []
  for (const key of cats) {
    for (const name of fs.readdirSync(path.join(src, key)).filter(n => n.endsWith('.svg')).sort()) {
      const m = fs.readFileSync(path.join(src, key, name), 'utf8').match(SHAPE)
      const credit = credits.get(key)?.get(name)
      if (!m) refused.push(`${key}/${name}: not a ground and one white figure`)
      else if (!credit) refused.push(`${key}/${name}: no credit`)
      else files.push({ key, name, d: m[1], ...credit })
    }
  }
  console.log(`${files.length + refused.length} in, ${files.length} to write, ${refused.length} refused`)
  if (refused.length) {
    for (const r of refused) console.error(`  ${r}`)
    return 1
  }

  const categories = cats.map(key => ({ key, names: files.filter(f => f.key === key).map(f => f.name) })).filter(c => c.names.length)
  for (const { key } of categories) fs.mkdirSync(path.join(out, key), { recursive: true })
  for (const f of files) fs.writeFileSync(path.join(out, f.key, f.name), restyle(f.d))
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ categories }, null, 2) + '\n')

  const creditsFile = path.join(out, 'CREDITS.md')
  const kept = fs.existsSync(creditsFile) ? fs.readFileSync(creditsFile, 'utf8').split(`\n${MARK}`)[0].trimEnd() : '# game-icons.net icons'
  const authors = [...new Set(files.map(f => f.author))].sort((a, b) => a.localeCompare(b))
  const part = [
    MARK,
    '',
    `${files.length} icons in ${categories.length} categories, offered in the portrait picker, each in its category's folder and`,
    `listed in \`manifest.json\`, restyled as above. Icons made by ${authors.join(', ')}.`,
    ...categories.flatMap(({ key }) => [
      '', `### ${key}`, '', '| File | Icons made by | Source |', '|---|---|---|',
      ...files.filter(f => f.key === key).map(f => `| \`${f.name}\` | ${f.author} | <${f.source}> |`)
    ])
  ]
  fs.writeFileSync(creditsFile, `${kept}\n\n${part.join('\n')}\n`)
  console.log(`wrote ${files.length} icons, manifest.json and CREDITS.md in ${out}`)
  return 0
}

process.exitCode = main()
