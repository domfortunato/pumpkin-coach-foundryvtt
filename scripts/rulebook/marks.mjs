/**
 * The marked text a `rich` table's rows carry, and how it is drawn. Pure and importing nothing, so
 * the parser that sets the marks (tables.mjs), the build that stores them (world-tables.mjs) and the
 * sheet that reads them back (gift-view.mjs, gift-lookup.mjs) share one contract, in the browser and
 * in Node alike.
 */

/**
 * The marks a `rich` table's text carries (docs/design.md, Bold and paragraphs in Gift text): a run
 * the book sets in a bold face stands between two BOLD marks, and PARA stands where a paragraph
 * begins. One row stays one line, so the review's text box and parseRows read it as any other.
 */
export const BOLD = '**'
export const PARA = ' // '

/**
 * Text escaped by Foundry's own escapeHTML table (an apostrophe as &#x27;), for the pure modules
 * that cannot reach foundry.utils: a table's rows (markedToHtml) and a created Princess's paragraphs
 * (chargen/fields.mjs). It must stay this table: world-tables.mjs hashes the rows' stored HTML. Not
 * the builders' four-character escape (digest.mjs escapeBuilt), whose output is hashed too.
 */
export const escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')

/**
 * Marked text as paragraphs of runs: [[{ text, bold }]]. A BOLD mark with no partner is plain text.
 * @param {string} marked
 */
export const markedBlocks = marked => String(marked ?? '').split(/\s+\/\/\s+/).map(part => {
  const runs = []
  const pieces = part.trim().split(BOLD)
  // An odd count of pieces is balanced marks: every second piece is bold.
  const balanced = pieces.length % 2 === 1
  if (!balanced) return part.trim() ? [{ text: part.trim(), bold: false }] : []
  pieces.forEach((text, i) => { if (text) runs.push({ text, bold: i % 2 === 1 }) })
  return runs
}).filter(runs => runs.length)

/** Marked text as the HTML a table's row stores: a <p> for each paragraph, <strong> for each bold run. */
export const markedToHtml = marked => markedBlocks(marked)
  .map(runs => `<p>${runs.map(r => (r.bold ? `<strong>${escapeHtml(r.text)}</strong>` : escapeHtml(r.text))).join('')}</p>`)
  .join('')
