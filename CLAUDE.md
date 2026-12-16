# Pumpkin Coach — working notes

A Foundry VTT **v14** game **system** (id `pumpkin-coach`, repository `pumpkin-coach-foundryvtt`) for
playing with the Perils & Princesses books: Princess creation from the tables in the Game Master's
own rulebook, a Princess sheet, a marketplace, giving, a change log and a Game Master's dashboard.
Started 2026-11-29 as a module for helloshyann's Perils & Princesses system; **a system of its own
since 2026-12-01** (below). Two of the maintainer's projects are its models: Base Knavery's rulebook
import (the GM's PDF read in the browser, a review before any write, tables into the world) and Air
Bladder (the sheet's layout, the rails, the portrait picker, the change log, the dashboard).

## Where the rest is written

- **`docs/design.md` holds every design decision with its reason**, and the notes on each part
  (layout, the parser, the import, the generator, the sheet, the marketplace, giving, releasing).
  Before changing a feature, read its entry there (search it: it is long); record a new decision
  there, not here. Code comments cite it as "docs/design.md, <entry>". A Foundry review reads it
  as the recorded intent.
- This file keeps only what holds for every change: the rulings below and the content policy.

## A system of its own (2026-12-01)

The maintainer's ruling: Pumpkin Coach stands alone, wholly ApplicationV2, with no code or data
structure that would break on Foundry 15; the module repository is discontinued. What that means here:

- **Nothing is taken from the former host but its field names.** Its MIT licence (Asacolips'
  boilerplate) covers code only; its font, its art and the Gift text typed into its sheet carried no
  licence and are not here. `scripts/data/models.mjs` keeps its data paths (`virtues.<v>.value`,
  `hp`, `giftChoice.value`, `heartDice`, an item's `weight`, `roll` and so on), fixing its slips
  (`pronouns.value` declared, the level a number, an item's `description` declared, a new item with
  no die). No file makes any claim about documents from that system (the maintainer's ruling,
  2026-12-01: nobody needs it). `LICENSE.txt` and the README
  credit that heritage and reproduce its notice. Never copy a file from that system.
- **Data: TypeDataModels and `documentTypes`, no `template.json`** (deprecated; gone in v16). One
  model per type (Actor `character`, `npc`, `pile`; Item `item`, `feature`, `spell`), strict schemas, nothing derived
  stored. Every `HTMLField` is also listed in `system.json` `htmlFields`: the server cleans only what
  the manifest names (`tests/unit/models.test.mjs` holds the two lists together).
- **Four sheets, all `HandlebarsApplicationMixin(…SheetV2)`** (the NPC, item and pile sheets through
  `PlainSheetMixin`, `sheet/plain-sheet.mjs`, an anonymous class, so the hook names stay the sheets'
  own), registered with `foundry.documents.collections.Actors/Items.registerSheet` as each type's
  default. Core has no v14 sheet to unregister, and naming the old ones would break when they are
  removed. The Princess sheet (`sheet/princess-sheet.mjs`); `sheet/npc-sheet.mjs`, one plain page
  for anyone who is not a Princess (the SAVE to test, Heart Points, armor, level, Ailments, curses,
  the Gift Dice the GM gives them, things and spells with the Purse's magic, features, notes);
  `sheet/item-sheet.mjs` for items and features (a consumable's uses stay on its Purse row);
  `sheet/pile-sheet.mjs` for an Item Pile (what it holds and its notes). The
  plain sheets are themed windows (`pc-themed`), an item's in its Princess's theme, so they are
  registered with `themes: null` (core's light/dark choice would do nothing on them). Their notes and
  description are `<prose-mirror toggled>` for every viewer: an untoggled editor opens on the raw
  stored text, secret blocks included (review #3). An NPC's rows are `draggable` (core's DragDrop),
  so they can be re-sorted or dropped onto a Princess. The item sheet's die select offers d4 to d20
  and, besides, the stored die when it is another (a d3 from a table): the form submits whole, so a
  die missing from the list would be wiped by any edit (`dieOptions` in `system-fields.mjs`).
- **Foundry 15 readiness.** The shipped client is the authority: its `logCompatibilityWarning`
  calls carry `{since, until}`. No ApplicationV1, no jQuery, no global aliases (`foundry.*`
  namespaces only), `messageMode` not `rollMode`, `renderChatMessageHTML`, `render({ force: true })`.
  A probe run must log no deprecation warning naming this system: `lib.mjs finish()` checks
  `systemWarnings` for every probe and every page (review #3; it had been one probe's check).
- **The look is the system's own.** `--pc-*` variables only; two bundled faces under the SIL Open
  Font License (`fonts/`, with their licences and a `CREDITS.md`), declared as "PC Body" and
  "PC Display". **Roboto Flex is the text face, always** (the maintainer, 2026-12-02). **Headings are
  Fondamento** (the maintainer's pick, 2026-12-02, from a mock-up of sixteen open faces, for its
  fantasy feel; Grenze Gotisch, picked the day before, was disliked once lived with, and Fraunces
  was passed over). Its licence reserves its name, so `display.ttf` is the published file,
  unchanged: never subset or convert it (a modified copy may not be called Fondamento). It has one
  weight, declared for 100 to 900 so no heading is drawn in a faked bold. **Pentacle Gothic**, the
  books' own heading face, is out of the stack until its foundry answers the maintainer's request
  for a written grant (asked 2026-12-01): its licences forbid an extractable copy, and naming it
  first gave only readers who own it a different sheet. Nothing is fetched from another host. The dice are Font Awesome's (`fa-dice-d20`,
  `-d6`, `-d4`) and the paper Foundry's own parchment (`ui/parchment.jpg`, core's file, nothing
  shipped; the user's ask, 2026-12-02, so the sheet matches the welcome and core's light windows,
  where the cool plain colour clashed): the former host's dice pictures, paper and heading font had no
  licence. The parchment is `--pc-paper`, on the sheet's panels and rails, the themed windows' content,
  the dashboard's sticky head and the chat cards; fields, boxes and buttons on it wear `--pc-field`, a
  white wash it shows through; the light marks that must stay opaque (the HP hearts, the roll badge,
  the armor reset, native options) keep `--pc-paper-color`. On the parchment the ink is `#332828` (soft `#463c39`) and the accents a step
  deeper (pink `#bf7e8b`, purple `#9d8fcc`, green `#9cc2ab`): the plain paper's ink and pastels read
  washed out on it (the user, 2026-12-02); the chat cards take the ink from the variables, not literals. Type sizes recorded in `docs/design.md` were tuned for the old heading face; check them against
  the new one.
- **The game-icons.net icons are the one other art** (the maintainer's ruling with Part 2's plan,
  2026-12-02): the pictures of the characters built from the books' stat blocks, and the Item
  Pile's `stack.svg` (allowed by the maintainer, 2026-12-04), in
  `art/game-icons/` (CC BY 3.0, human-made, credited per file in its `CREDITS.md`, the project's
  licence file beside it, `LICENSE.txt` section E and the README), each recoloured to the ink on a
  transparent ground. They are matched by plain words (`icons.json`). **Words on the maintainer's
  private-names list may not appear** unless allowed: four creature words are host names there; two
  of them were allowed by the maintainer (2026-12-02, by hash in `tools/dev/private-check.allow`) so
  their icons came back, and the other two stay out of the word lists. The portrait picker's gallery
  (the maintainer's ask, 2026-12-14) adds Base Knavery's selection, 2011 icons in 39 category folders
  restyled the same way by `tools/dev/import-game-icons.mjs` and listed in `manifest.json`, offered
  for a character's portrait (a Princess's, and since 2026-12-15 anyone else's), while the GM's
  setting is on; two more such words were allowed then
  for its file names (an armor piece and one of the two creatures; a hash lets its word through
  anywhere in the repository), and stay out of the word lists too. A first cut used such silhouettes for the Purse's kinds and was rejected
  (`docs/design.md`); the icons are the characters' portraits, the pile's picture and the picker's
  gallery, never drawn for the Purse.
- **The only art is Lydia Comer's** (the maintainer's ruling, 2026-12-01; the icons above now beside it): thirty-six characters, each
  a portrait and its round token (`art/lydia-comer/`, CC BY-NC-SA 4.0, with her licence file and a
  `CREDITS.md`), the portrait picker's default gallery (`scripts/portraits/gallery.mjs`), shown above
  the GM's own folder with her name and the licence; a gallery portrait sets its paired token, and
  the die rolls within the gallery; a Princess made at random gets one of these alone, never the GM's
  folder's (the user's ask, 2026-12-15). Non-commercial and share-alike: it is not under the MIT licence.
- **The logo is Lydia Comer's too, and not under that licence** (2026-12-16): drawn for Pumpkin Coach and
  given to the maintainer with sole permission to use and alter it as its logo and to ship it with the
  system. It is under none of the licences here and no fork may take it. `assets/logo/` (what was done to the
  drawing is in its `CREDITS.md`) and `docs/logo/`, the foundryvtt.com page's copy. A change to it starts from the
  artist's drawing and changes as little as it can; nothing is drawn anew.
- **The statement** (the maintainer's words, 2026-12-01), explicit in the README, `LICENSE.txt` and
  the welcome: no art or game text from Perils & Princesses is distributed with the system, other
  than the publisher's compatibility logo; Game Masters must provide their own purchased PDFs; the
  only art included is Lydia Comer's, the portraits and the logo, and the icons above.
- **The publisher's Creation Guide is followed always** (the maintainer's ruling, 2026-12-01;
  <https://perilsandprincesses.notion.site/>, the Perils & Princesses 3rd party license): the game's
  mechanics may be built on; its text and art may not be reused; its own logo is never used, only
  the "Compatible" logos, unaltered; nothing may suggest an official or endorsed product; and the
  independence notice (`Sheet.Notice`, the README's head) shows where the system is published.
- **The name is the maintainer's mark** (2026-12-01): "Pumpkin Coach™" in the README's title and
  the welcome's, unregistered, so never ®; `LICENSE.txt` and the README say no licence here covers
  the name. The manifest's title stays plain.
- **Old worlds start fresh** (the maintainer's pick): a world cannot change its system, and no
  migration tool is built. Tables are built again from the books.

**Never put private infrastructure in this repository**: no IP addresses, hostnames, box or VM
numbers, SSH or fleet commands, private URLs or local paths. The repository is public. Those details
live in the maintainer's notes outside it. **Commit and tag messages count**: they are as public as
the files (2026-11-30: a probe fix's message named a server and two probe-run ids, and the history
was reworded; review #6: an annotated release tag's message was read by no check). **A check
enforces it**: `tools/dev/private-check.py` runs beside the book check from the same git hooks
(staged changes, the message, every commit a push sends, messages included, and the message of
every annotated tag it sends), which `npm run hooks` installs; `npm run check:private` audits the
tree, every commit message on HEAD, every annotated tag's message and every ref's name. It reads
what else a push publishes too (review #8): each commit's author and committer, each annotated
tag's tagger, and the name of every ref pushed. The part of an email before the @ is read for the
patterns only, since the maintainer's own address holds a private name; the part after it is read
in full. It reads the lockfile except its integrity hashes, the allow lists' comments (a line that is not a hash is read whole), and itself,
where a line spelling out a pattern carries `# private-check: own pattern`, which spares that line
the patterns but not the names. Both checks run git with fixed options, whatever the local git
config says, and stop with an error on a diff they cannot read rather than pass it. The private check matches patterns that
name nothing themselves (private IPv4 addresses, container and VM numbers, probe-run ids, user and
server paths, SSH and Proxmox commands, the maintainer's ops scripts, private host suffixes) and the
maintainer's private names from a list kept outside the repository, not even hashed here. Exceptions
go in `tools/dev/private-check.allow` by hash, only with the maintainer's say-so. Describe a failure
by what failed ("a probe timed out on a click"), never by where. **Compiled files are never tracked** (review #4: a `.pyc` committed in
2026-12 carried the workstation's absolute path into the public history, which was rewritten):
the check refuses any `__pycache__/` or `.pyc` path and reads every binary's printable runs for
the same patterns and names; `.gitignore` ignores them.

## Content policy (non-negotiable)

Perils & Princesses is © Outrider Creative LLC. The system's MIT licence covers its code only.

- **No rulebook content in this repository, its packs, its releases, its tests or its probe output.**
  No table rows, no rules text, no art, no PDF. Not as fixtures, not as examples, not in a comment.
- The catalogue (`scripts/rulebook/catalogue.mjs`) holds **structure only**: table names, printed
  page numbers, which part of the page, the dice, and how a row is shaped. It is read from the
  book's layout, never from its words.
- The book is read in the GM's browser, from the GM's own copy, with the pdf.js build Foundry serves.
  Results are written only into the GM's world. Nothing is read on a server, and nothing is written
  until the GM has reviewed it and pressed Build.
- Reference PDFs live in `reference/`, which is gitignored along with every `*.pdf`. A tool that
  prints what it read from a PDF prints for the maintainer's eyes; its output is never committed.
- Tests use invented fixture text in the book's *shape*, never its words.
- The system's own identifiers (its gift keys, field names, item types) are code and may be used.
- **The publisher's Perils & Princesses Compatible logos are shipped, at the maintainer's direction**
  (2026-12-01): two of the files the publisher issues to compatible products, copied as they are
  into `assets/compatible/` (the full-colour logo for light grounds, and the one-colour ink logo).
  They are a licensed mark, not book art, so the no-art rule above does not cover them. They are
  never recoloured or redrawn, and no other of the publisher's art comes with them.
- **No AI-made art, ever** (the maintainer's ruling, 2026-12-01: a drawing made for the foot was
  AI art and was taken out of the repository and its history). A picture in the module is the
  publisher's licensed logos above, Lydia Comer's logo for the system, a Font Awesome glyph from the set Foundry ships, or human-made
  art under a licence that allows it, credited where it shows.
- **A check enforces it** (2026-11-30, after book text had to be scrubbed from the public history):
  `tools/dev/book-check.py` compares what a commit or push adds with the maintainer's PDFs in
  `reference/` and refuses book text: five words in a row, a quoted phrase of two words or more, or
  an entry name the books set. It reads every file but a binary one (a picture's, a font's or an
  archive's; a file of a text kind that git judges binary, UTF-16 for one, is read whole, and one
  holding a NUL byte is refused) and every file's path, and a phrase wrapped across
  lines counts too: each hunk's added lines, each message and, in an audit, each whole file are
  also read as one text (review #8). Git hooks run it before every commit (staged changes and the
  message) and every push (its commits, their messages, and the message of every annotated tag it
  sends: a rebase, a cherry-pick or a clone without the hooks makes commits the commit hook never
  read; review #6); install them on a clone with `npm run hooks`, and audit the whole tree, every
  commit message on HEAD and every annotated tag's message with `npm run check:book`. Matches the
  policy allows (headings the catalogue anchors on, the system's labels, the books' titles, rules
  terms) are listed in `tools/dev/book-check.allow` by a hash, never by their text; add to it only with the maintainer's say-so. Without the PDFs the check
  passes and says why. Examples in code, comments and tests are invented (kitchen things), never
  taken from the books.
