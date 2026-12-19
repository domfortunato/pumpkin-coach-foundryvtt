# Pumpkin Coach — design notes

The decisions behind each part of the system, with their reasons, and the notes on how each part
works. Moved here from `CLAUDE.md` on 2026-12-04; that file keeps the rulings that hold for every
change and the content policy, which every note here assumes ("see Content policy" means there).

- **Read this file with its history in mind.** Sections here were written while Pumpkin
  Coach was a module. Where they say "the module" they mean Pumpkin Coach, and where they say "the
  system", "the system's sheet", "the system's fonts, colours or art" or "upstream" they mean the
  former host, helloshyann's `perilsandprincesses`. Every such dependency is gone: there is no host,
  no second Princess sheet to fall back to, no `sheet` or `sheet-default` setting, and nothing is
  loaded from another package. The reasons recorded for each design choice still stand.

## A system of its own: the details (2026-12-01)

- **A character who is no Princess has one SAVE and no Virtues** (the maintainer's ruling,
  2026-12-01, checked against the core book's Monsters page: monsters are pared down to Heart
  Points, a SAVE, Armor and an attack, and test the SAVE to resist spells and Gift abilities). The
  `npc` model has no `virtues`; the sheet's SAVE is a test as a Virtue is (`saveTest` in
  `rolls.mjs`, the Virtue test's card). A monster's weapon makes core's own hotbar macro, not the
  attack macro: monsters do not roll to attack (the Princess tests GRACE), and have no Virtue to
  test. Its sheet takes every one of the system's Item types (`NPC_TYPES` in `npc-sheet.mjs`: a
  thing, a feature, a spell), named one by one so a type added later is not taken unseen. Review #6
  had refused a dropped spell with a warning, since no row showed one; the maintainer's ruling on
  NPC magic (next entry) withdrew that refusal, and the things list now shows spells. Its add buttons
  make a thing or a feature, as the Purse's make a thing and no spell. **A thing's roll is a
  bordered pill** holding the die of its size and its formula (`.pc-roll-pill`, `dieGlyph` in
  `system-fields.mjs`; the plain pair of dice for a size Font Awesome has no die for): the user
  found no roll button by the weapon, where the formula stood as plain text, and picked this from a
  live trial (2026-12-06) over the Purse's dotted link, with or without a die. A reader who may not
  edit sees the formula as text, as before.
- **Magic for anyone who is no Princess** (the maintainer's ruling, 2026-12-04: "monsters and NPCs
  should DEFINITELY hold spells and even relics and magic items. As far as magic is concerned they
  work just like princesses do"; and, asked what a monster rolls for a grimoire's page or a spell it
  knows, since a Princess uses her own Gift Dice: "GM should be able to just assign gift dice to a
  character (non Princess)"). What that means here:
  - **Gift Dice the GM gives, never by level.** `NpcData.giftDiceGiven` (0 to 4, `MAX_GIVEN_GIFT`,
    initial 0), their spent ticks `giftDice` (her five boxes, so `dice-track.mjs`, `magic.mjs` and
    the cast card serve both) and `sapped`. `giftKeysOf(type, system)` (pure, `dice-track.mjs`;
    `giftKeys` beside it calls it) gives a Princess her boxes by level and anyone else the first
    `giftDiceGiven` boxes, none at 0 (her `usableKeys` never goes below one die, which a monster
    with no magic must not get). The four fields (with `extraDice`, below) are named in the legacy
    seals (`ACTOR_ADDED_SINCE_FIRST`, below), so a book character built before them still reads as
    unchanged. **A caster built from the books gets the Gift Dice its block gives** (the user's ask,
    2026-12-05): a sentence of its description opening with a count and "GD" sets `giftDiceGiven`
    (`giftDiceOfBlock` in `rulebook/world-actors.mjs`, held to four), at a paragraph's start or after
    another sentence (a block may name a spell cast at will first, then its dice, in one paragraph);
    a count inside a sentence is not read, being as often a thing it carries. Every character's count
    is written, 0 when none; a 0 is the field's initial, which the digest leaves out, so only a
    caster's digest changes, and a caster built before the reader, still the book's, gets its dice at
    the next Build (one the GM edited is kept, as ever).
  - **And a copy of each spell it can cast** (the user's ask, 2026-12-05: a caster "should have
    spells that she can cast"; core page 64 has such characters cast with their own Gift Dice). The
    spells named in the sentence that gives its dice, up to its full stop, are matched whole against the
    world's spell items (`spellsOfBlock`, `worldSpellData`; scrolls aside, the import's own first),
    longest name first so a name inside a longer one is not read there; each found is copied onto
    the character after its attacks, as a spell it knows, cast from its row with its Gift Dice. The
    world's items, not the Spells rows, are the source: the items are built before the characters in
    the same Build, and a GM's edit to a spell reaches the casters at the next one. A name the world
    has no spell for is passed over, the notes keep the line. **A spell it casts at will** is given
    too (the user's ask, 2026-12-06), its Cast at will box ticked (Spells cast at will, below): the names
    between its can-cast words and the words at will, within one sentence of any paragraph
    (`atWillOfBlock`); one named both ways is given once, at will. Every other copy has the box
    unticked, whatever the world's spell has, since the block says how it casts. The dice may follow
    a spell cast at will with no full stop between (one adventure prints it so), so `GD_OPENING`
    takes that too. A rebuild remakes a thing as
    a thing and a spell as a spell (`rebuildItems` matches by type, and writes a copy's picture with
    its name and data: the picture is in the digest, so a world spell's picture changed since would
    otherwise rebuild the caster at every Build; Foundry review #7), and the spells are in the digest,
    so a caster built before them, still the book's, gets them at the next Build; one the GM edited
    (a spell dropped on it counts) is kept, and gets them only if the GM deletes it and builds again.
  - **Robes & Hats count on them**, her rule: a thing that gives a Gift Die, carried while they wear
    no body armor but that thing (a shield is none), gives the extra box. `NpcData.prepareDerivedData` works it out
    as `extraDice.fromItem`, derived only, the place `hasExtra` reads hers, so one rule serves both.
    An NPC's Armor number is no body armor: only things with Armor count, as for her.
  - **The GM's grant of the extra die** (the maintainer's ruling, 2026-12-04, asked whether the GM
    may give an NPC the fifth die by hand: yes, the GM's alone, the same round toggle as hers; it
    overrules the first build, where her "+" was not offered and the GM's number did that work).
    `NpcData.extraDice.gift` is stored, initial false, with only `gift`: they have no Heart Dice, so
    no Bonus Die. `prepareDerivedData` adds `fromItem` beside it rather than replacing the object,
    so `hasExtra` and `giftKeysOf` read both as hers, and `extraDice` is named in the legacy seals.
    Her sheet's toggle is ported (`extraToggle`; `pc-extra-add`, and `pc-extra-on` inside
    `.pc-extra-die`, NPC-scoped rules beside hers). A Game Master who may edit them gets a round "+"
    after the last die while they have no extra, and the "−" on the granted box's corner. Robes &
    Hats with no grant keep the lock and get no toggle; a grant over them shows the "−", as on her
    sheet, and taking it away leaves the item's box and its tick. The "+" shows at 0 given too: the
    extra stands apart from the number as hers does from her level, Robes & Hats already give a lone
    extra at 0, and the block always shows to a GM. The die comes unspent, and taken away its tick
    goes with it unless Robes & Hats still give the box (the lowering rule: a die given again comes
    unspent). Her own toggle had left her extra Gift Die's tick behind though its comment said
    otherwise (found by this change's review); it now unticks it the same way. The action does
    nothing for anyone but a GM, even from a forged button, and a submit from anyone else carrying
    `system.extraDice` is dropped and drawn back; the model does not refuse it, as for the number. A
    player who owns them sees the box once given, with a tip that the GM gave it, and no toggle.
    Tips: `Npc.ExtraGive`, `Npc.ExtraTake`, `Npc.ExtraGiven`. The change log still covers only
    Princesses.
  - **The GM's number is a GM's alone**: the input shows only to a Game Master, and the submit
    drops a crafted form's number from anyone else and holds a GM's to 0 to 4. Core's clean has
    already held a typed 9 to 4 when the guard reads the submit, so the guard compares the box's
    typed value: at 4, a 9 typed writes nothing and the box is drawn back. The model does not
    refuse it: whoever owns an NPC may already write every other number on its sheet. Lowered, the
    ticks of the boxes past it go with it, so a die given again later comes unspent.
  - **No Rest.** A spent die is given back by unticking its box, by the GM or the NPC's owner.
    Sapped is her rule (a 3 used up too, on their dice and their things' own; a Magic Mishap that
    saps ticks it; only a hand unticks it). A thing's own dice come back by its Recharge, as hers.
  - **Where the block sits**: above the Things list, under the curses. The head of the page stays
    the book's stat block as it was (SAVE, Heart Points, Armor, level, Ailments, curses), and the
    dice sit by the list whose cast buttons spend them. It shows to anyone who sees the page's body
    while they have Gift Dice or are Sapped (Sapped saps a relic's own dice too, so it must show with
    no Gift Dice of their own), and always to a Game Master, who sets the number. It is plain: the
    GM's number as the fields above it, Sapped as the Ailments' ticks, and the dice her sheet's own
    faces, the numeral under each (I to IV, and "Extra" with a lock and a tip while Robes & Hats give
    it, or the GM's "−" while the GM gave it). **The faces were ported 2026-12-06** (the user's ask,
    "so it is consistent"): the dice had been plain ticks, a ticked box darker, which read as the
    opposite of her sheet, where the solid die is the one still to roll. Now a solid d6 is unspent and
    a faded outline spent on both sheets; the box stays real and unseen over the face, so its name
    and the probes that tick it are unchanged.
  - **The things list is her Purse's**, ported, not invented: things and spells together in their
    stored order, each row's kind glyph (or the GM's own picture), Air Bladder's "Scroll — " and
    "Spell — " prefixes, a thing's own dice as a chip (a grimoire's, their own Gift Dice), the cast,
    the recharge, Into the grimoire, a scroll used up faded with its Spent chip and Throw away, and
    the pages folded under their thing (Page chip, range, save, text). The row's shared part is one
    pure module both sheets import, `sheet/item-rows.mjs` (`magicRow`, `KIND_ICONS`, `PREFIX_KEYS`,
    `diceMarks`), so a magic thing shows alike on both; the Purse renders as before. Its markup is
    shared too (refactor, 2026-12-05): partials in `templates/parts/` draw the magic controls
    (`row-magic.hbs`), Edit and Delete (`row-edit.hbs`, the Special page's and the pile's too), the
    own-dice chip (`own-dice-chip.hbs`) and the page folds (`item-pages.hbs`). A `btn` parameter
    gives the Purse's buttons their `pc-icon` class and leaves the NPC page's and the pile's plain;
    `npc=true` picks the chip's NPC tips. Foundry compiles templates with `preventIndent`, so a
    partial of several lines carries its own indent, and the page folds are called from the start
    of their line: a row with no pages then draws nothing, as before. The NPC page
    keeps its own look and columns (name, quantity, die, controls): the name stays its chat button
    and gets no description toggle, which the page never had; the controls column widens to 112px
    only while a row casts, so a monster with no magic looks as before. A spent scroll's tip is its
    own (the Purse's speaks of a + a scroll has not got). The chips' tips speak of the character, not
    of her. A spell dropped onto a grimoire's or a magic thing's row is written in (`writeIn`, with
    its rules on where the spell may come from), as on her Purse; which rows take one is one pure
    rule, `takesPages` (`magic-rules.mjs`), which the cast's page picker reads too. Both sheets name
    the same action handlers (`sheet/sheet-actions.mjs`, refactor, 2026-12-05: the row's Create,
    Edit, Delete, Post, Roll, cast, recharge and Into the grimoire, the d20, the curse roll and the
    import), each with the guard it had; her extra-die toggle and the NPC's stay each sheet's own.
  - **Casting is hers** (`castFrom`, unchanged in its rules): their Gift Dice, Sapped and the
    `track-dice` setting read as hers; a relic's own dice, a scroll's one die and a goodie behave
    the same. Three differences: **no Undo record** (`withUndoFor`, for the cast and a goodie eaten:
    the Undo's ruled scope is a Princess's own cards, and the judge would refuse a record on anyone
    else, leaving a button that does nothing); **no Mishap follow-ups** (they damage, mark and curse
    the roller, and damage to anyone but a Princess is not built: `castFrom` keeps `follow` only for
    a Princess, and `mishap-card.mjs` draws and runs none on a card that speaks for anyone else,
    even should its flag carry some; the card still names the Magic Mishap and its words); and
    **their words**: the card's flag carries `npc: true` (a fact, not words), and each reader's card
    says their dice are used up until the GM gives them back, not until a Rest, and that they are
    Sapped now; the cast dialog's Sapped line and the warning with no dice left are theirs too, and
    one the GM has given none is told the GM sets the number, not that their dice are spent
    (`castRefusal`, pure, in `sheet/magic-rules.mjs`, with `castDiceLeft` beside it).
  - **Their spell cards are whispered to the Game Masters** (the user's ask, 2026-12-06: their spell
    rolls "should whisper to the GM in the chat not be seen by everyone"): `castMessageMode` gives
    core's `gm` mode for anyone who is no Princess, passed to `postRollCard` for a cast and to
    `postCardMessage` for a goodie eaten (the same spell card), whatever the user's own chat mode;
    a Princess's keeps the user's mode. Core whispers it to every GM and shows it to its author, so
    a player who owns such a character sees their own cast; other players see core's line for a
    private roll, its card hidden (`bindRollCard` draws only what Foundry shows). Only spell cards:
    their other rolls (a thing's die, the SAVE) keep the user's mode, as not asked.
  - **Not built, and ruled so**: no Gift Dice roll on their sheet. Hers is for her Gift's abilities
    and reads her Gift's Mishaps table; they have no Gift, so their dice are spent by casting. Asked
    whether a plain roll (or a GM-only one) should be added, the maintainer kept casting only
    (2026-12-04): a GM who wants a free roll types it in the chat.
  - **Unchanged around it**: the change log tells a Princess's changes only, the dashboard lists
    Princesses only, a spell is not given and an NPC neither gives nor shops, and the load is a
    Princess's alone (`NpcData` works out no load). The item sheet writes and takes pages on any
    parent, an NPC's included, and a loose spell on the book's own actor is used up by it there too.
- **Everything she carries counts as worn; the equip toggle is hidden** (the maintainer's ruling,
  2026-12-04: the toggle was overthinking for this system, hidden "until such time we revisit the
  discussion"). One switch, `EQUIP_TOGGLE = false` in `system-fields.mjs`, and `worn(i)` beside it:
  `armorFrom` and `giftDieFromItems` read `worn`, not `system.equipped`. Hidden, not deleted: the
  Purse row's hand (`equippable` false), the item sheet's Equipped tick and its take-off of what it
  replaces, and "bold means equipped" (no row gets `pc-is-equipped`). The stored `equipped` field,
  its model, creation's and the armor upgrade's writes, `equipSwaps`, `sheet/equip.mjs` and the
  `itemEquip` action all stay, unread, so the text below is the state to return to by turning the
  switch back on, except how a thing arrives (the end of this entry). **Her Armor is her best
  body armor plus her best shield** of all she carries, at most `ARMOR_MAX` 3: a plain sum would
  let a spare armor in her bag stack, against the ruling that light and heavy are never worn
  together and she wields one shield. A Gift's own Armor applies
  while she carries no body armor (a shield counts toward it, as before); Robes & Hats give their
  Gift Die while she carries no body armor but theirs (a shield does not stop it; below). The change log never sees an
  equip change, since nothing can make one. NPCs are untouched (a plain Armor number). **All items
  are always equipped** (the maintainer's ruling later the same day, asked how a thing given or
  bought should land: "I am trying to make this simple"): no path sets or clears the tick for
  arriving, so a thing given, moved or bought keeps the tick it had, unread. Turning the switch
  back on would light a worn armor given beside the one she wears, with no swap: how an arriving
  thing lands is to be decided again then.
- **A Princess's Armor is worked out from what she has equipped, Air Bladder's way** (the
  maintainer's ask, 2026-12-02, choosing a worn tick over counting all she carries; superseded by
  the entry above while `EQUIP_TOGGLE` is off). A thing has an
  `armor` value and an `equipped` tick (item sheet; the Purse row's hand, Air Bladder's, faded until
  equipped, on every weapon, armor and shield, as Air Bladder's equips weapons and armor; an equipped
  thing's name is bold, Air Bladder's "bold means equipped"); her Armor is the sum of the equipped (`armorFrom` in
  `system-fields.mjs`, set in `CharacterData.prepareDerivedData`; the stored `armor.value` is not
  read), **at most 3 (`ARMOR_MAX`)**: heavy armor and a shield, the book's most (the maintainer's
  ruling, 2026-12-04; only the worn value is capped: a value set by hand, the − and + steps or a
  typed one, may go higher). **Light and heavy armor are never worn together** (the same ruling):
  putting on body armor takes off any other, and a second shield the first (`equipSwaps`;
  `sheet/equip.mjs`, used by the row's hand in one write and by the item sheet's Equipped tick
  after its own), and a notice names what came off. **A thing named as a shield with no damage die is
  armor** (`itemKind`), so it always has the hand: a Gift's shield came with Armor 0 and none (the
  maintainer's report, 2026-12-04); one made with no Armor takes a shield's (`shieldLacksArmor`,
  `PumpkinItem._preCreate` in `documents.mjs`), and once per world the active GM gives owned ones
  theirs (`upgradeShields`, the `shields-upgraded` record; names left alone). **Every shield the
  system makes takes one name** (the maintainer's ask, 2026-12-04: the market said one word, the
  Gift another): the first shield among the GM's Gift Items rows, title-cased, else the Armor
  table's own word (`shieldName` in `chargen/rules.mjs`), chosen as the game runs, never written in
  code; the market's Armor aisle, creation's dealt shield, the built world Item (key `armor:shield`,
  so a rebuild renames an unchanged one) and the Gift's own shield (`giftItems`) all take it. Owned
  shields keep their names. The values are the book's (Armor &
  Shields): light 1, heavy 2, a shield 1 while properly wielded (`ARMOR_VALUES`). Typing in the shield
  sets `armor.override`, which wins; the shield goes dashed and a circular arrow (`fa-rotate-left`)
  gives it back, as an empty box does. Creation deals its armor, shield and weapon equipped (the
  armor with its values) and clears an override; the market's armor carries its class and no
  tick; a thing given or moved keeps the tick it had (it arrived unequipped until the ruling in the
  entry above). A Princess from before keeps her Armor as an override
  (`CharacterData.migrateData`), and once per world the active GM's login gives her dealt armor and
  shield their class's Armor and marks them and her dealt weapon equipped, letting go of an override
  that then equals what she wears (`data/armor-upgrade.mjs`, the `armor-upgraded` world record;
  found 2026-12-02: a Princess whose arrow was pressed showed Armor 0 in light armor, its item having
  no value). The change log tells a
  typed Armor ("Armor set by hand") and a thing equipped or unequipped. Core migrates every update's
  changes as well as whole sources, so `CharacterData.migrateData` turns a stored Armor into an
  override only for a whole source (`options.partial` false). Review #6 found that a write of
  `system.armor.value` alone, as from the Token HUD, had pinned an override for any number above 0
  and lost a 0. A token bar set to Armor is deliberate instead: the system's Actor's
  `modifyTokenAttribute` writes the number, 0 included, as `armor.override`, as the sheet's box pins one
  (a change of so many is counted from the Armor she shows). A number that lands on what she wears
  clears the override instead (the maintainer's ruling, 2026-12-04, asked after review #6), as the
  − and + steps do: one rule for both, `armorOverrideFor` in `system-fields.mjs`, pure and tested,
  which also writes nothing when nothing would change. It honours core's `modifyTokenAttribute`
  hook as core's own method does, with the write it will make (null when it clears), and the
  shield's arrow gives the value back. **A number typed in the shield's box follows the same rule**
  (the maintainer's ruling, 2026-12-04, asked whether typing her worn Armor into the box should
  clear the override: yes, as the token does; until then a typed number was kept as typed, even one
  equal to what she wears). A number equal to what she wears clears the override, any other is kept
  as typed, and an emptied box counts as what she wears: it clears an override, even one equal to
  it, and writes nothing when there is none (`armorOverrideTyped`, pure and tested). The box's write,
  the − and + steps and the arrow share one queue for her (`serial`, keyed `armor:` and her uuid)
  and read her inside the job, so they land in the order made (the review of 2026-12-04 found the
  arrow outside it). A number that changes nothing writes nothing; no update then draws the sheet
  again, so the handler sets the box back to the Armor she shows (a typed fraction or a leading
  zero would stay in it, and an emptied box with nothing set by hand had stayed blank). The change
  log tells a typed clear as it tells the arrow's: both write null to `armor.override`. NPCs keep a plain Armor number: the book gives monsters Armor as a
  stat. The shield sits right of the word Armor, **between its own − and + steps** (the
  maintainer's ask, 2026-12-04; `armorStep`): neither sibling steps Armor (Air Bladder's is a bare
  input, Base Knavery steps HP and wounds), so they copy the in-house Heart Points steps, a sign on
  a paper-coloured Font Awesome shield, 32px so the row still fits beside Rest and Picnic. A step
  writes `armor.override` one up or down, never below 0; a step that lands on what she has equipped
  writes null, back to automatic (the circular arrow goes; `armorOverrideFor`, the token's rule
  too). Owners only.
- **An emptied number box keeps what it held** (review #3; `sheet/form-numbers.mjs`): the browser
  sends null, and a number field that may not be null cleans null to its initial (Heart Points 5, a
  Virtue 8). All four sheets (the Princess's, an NPC's, a thing's, a pile's) leave such a null out
  of the update in `_processFormData` (`formNumbers`). Core skips an update that changes nothing, so
  no render would put the box back. Each sheet's `_processSubmitData` therefore runs through
  `submitRestoring`, which draws the sheet again when the submit dropped something and no update
  went through. When another field of the same submit did change, the update's own render puts the
  box back, so the sheet never draws twice (review #6). The mark is taken before the update awaits,
  so a submit that starts meanwhile keeps its own. The three plain sheets share both through
  `PlainSheetMixin` (`sheet/plain-sheet.mjs`); the Princess sheet runs them itself. A plain sheet
  reports a change its own rules dropped only through `_refusedSubmit`, asked before the update
  (the NPC's two Gift Dice guards both run, then combine), and never runs `submitRestoring` itself,
  which would draw twice; the item sheet folds a scroll's Unused box in after `formNumbers`.
- **Documents** (`scripts/documents.mjs`): `getRollData` is the system data as prepared, as core's is
  (review #5: it was the stored source, so `@armor.value` read a Princess's stale stored Armor, not what
  she wears), an item's a copy with its owner's as `@actor`. **A new Princess's token** is linked,
  Friendly where core's default is Hostile (the maintainer's ask, 2026-12-09: a module's disposition
  dots showed every Princess as an enemy), her name shown always to everyone (core shows none) and
  able to see (the maintainer's asks, 2026-12-09). The sight is Air Bladder's ruling of 2026-08-02:
  core's `sight.enabled` starts as `range > 0`, the range starts at 0, so every Princess was blind and a
  player controlling her on a scene with Token Vision saw nothing; the range stays 0, which sees what
  is lit. Each is set only when the creation data leaves it out, so a duplicate or an import keeps its
  own, and each token value only while the GM's Prototype Token Overrides set none for her type or for
  every type, since core applies those whenever her token loads (`princessTokenDefaults` in
  `system-fields.mjs`). NPCs keep core's defaults. **Every player is Observer on a new Princess** (the
  maintainer's ask, 2026-12-09) unless the creation data names a default; the player she is made for,
  or her maker, is her owner, so the generator's player Princess names only her owner. Observer opens
  her sheet's read-only view (no dice, tests or posting, secret blocks hidden) and core's shared
  vision (a player controlling no token sees through every Princess's); every act stays her owner's,
  and the change log still tells only GMs and owners. A hand-made Item Pile is Limited the same way.
  **The default is written by replacing `_source.ownership`, never through `updateSource`** (Air
  Bladder's measurement, its actor.js): core's `DocumentOwnershipField` hands every document made
  without ownership one shared object, its initial, and a write through it (the dotted path, a whole
  object, `ForcedReplacement`) changed the starting ownership of every actor made after it in the
  session. It still does on 14.368 to 14.370 and no longer does on 14.371 (dev:chargen measures it
  each run, in memory, and notes the answer; the fleet, 2026-12-09), so replacing is right on every
  build. The pile's Limited was written through `updateSource` until 2026-12-09, so on the older
  builds a hand-made pile left every later actor of the session Limited (`ownershipDefault` in
  `system-fields.mjs`). **A rename carries its tokens** (Air Bladder's rule, ported whole, for every
  actor; the maintainer's ask, 2026-12-09): core copies an actor's name onto a token only while the
  token has none, so a rename left every token on its old name, and a Princess named in creation
  mode after core's Create Actor kept a prototype token called "Princess". `_preUpdate`, on a name's
  transition, takes the prototype's name along while it still wore the former one, in the same
  write, and leaves the former name in the options by id; `_onUpdate`, from the very tab that made the
  change (`tab-mark.mjs`, not Air Bladder's user test: a user logged in twice would write twice),
  carries every placed token still on the former name, every scene, linked or unlinked, one write per
  scene, only tokens the user may change (`tokenRenames`). A token someone named on purpose keeps its
  name. An unlinked token's own actor renames only its token; a compendium's actor renames none.
  **A long name wraps under its token** (the maintainer's ask, 2026-12-09; `scripts/canvas/token.mjs`):
  the system's Token class, extending whatever `CONFIG.Token.objectClass` was, puts its own lines into
  the nameplate's text as line breaks, within the wrap width core's `_getTextStyle` sets (two and a half
  token widths) but leaves off. Core's style keeps its wrapping off: the elevation tooltip draws from it
  too, and turned on there it broke a tiny token's elevation onto two lines (Foundry review #11).
  Every token, a Princess's or not. **The lines are the system's** (the maintainer's ask the same day,
  from a Princess whose realm's last word stood alone; `canvas/name-lines.mjs`, from
  `_refreshNameplate`): a name too wide for one line breaks before the words the name form puts
  between her name and her realm (`PUMPKINCOACH.Chargen.NameForm` in the reader's language, its spaces
  read as the name's; a name made in a language whose words differ finds none and is only balanced),
  her title and name on top and "of" and her realm below (the maintainer, 2026-12-10, after the print
  did so: it had broken after them, "of" ending the first line); those words are bound to the word
  after them (`bindJoiner`, a word joiner while breaking), so no line ends in them; a joiner that is no
  word (", ") closes the first line instead; a part still too wide, or a name with no realm, is
  broken into as many lines as filling them would take, but evenly, so no last word stands alone.
  Measured in the nameplate's own style with wrapping off. An
  item's creation defaults are the Item class's too, as Air Bladder keeps them in its own (refactor,
  2026-12-05; they were a `preCreateItem` hook in `main.mjs`): a shield's Armor in `_preCreate`, per
  document, before the hooks; the place at the bottom of a Princess's list in `_preCreateOperation`,
  for the whole batch at once, after every `preCreateItem` hook (Air Bladder's `#appendSort`; the
  pure `appendSorts` in `chargen/order.mjs`), so no counter rides in the batch's options. Initiative
  sets the formula only (`1d20`): the books' own order of play is not automated.
- **The API is `game.pumpkinCoach`** (it was the module's `api`); a weapon's hotbar macro calls
  `game.pumpkinCoach.attack(...)`. Any other item dropped on the hotbar is core's own macro.
- **A posted item card never stores a secret block** (review #3; `sheet/rolls.mjs`): its text is
  enriched with `secrets: false`, since core only hides a secret on screen and the message's source
  would still carry it to every reader.
- **A page never holds a secret block** (2026-12-04; found by the refactor survey and seen live: a
  spell's secret, written into a grimoire, showed on the public cast card). A page is plain text,
  shown to whoever sees the thing and cast onto a card for everyone, so nothing later could hide a
  secret in it: `plainOf` (`sheet/magic-rules.mjs`, `withoutSecrets`) drops the secret blocks not
  yet revealed, and any section inside one, before it flattens a spell's description, as core's
  `enrichHTML` does with secrets off (`section.secret:not(.revealed)`); a secret left open hides the
  rest. It serves a spell written in and a goodie's spell from the world's spell items. Pages
  written before keep their text: taking the page out and writing the spell in again clears it. A
  cast card from a spell item itself (`plainCardText`, `sheet/magic.mjs`) drops every secret block,
  revealed or not, as before.
- **A generated thing with no damage has no `roll` written** (review #3; `chargen/fields.mjs`): the
  model's own (one die, no size) applies, so a die chosen later on its sheet rolls at once. The old
  `diceNum: 0` dated from the module's host, which gave every item a d4.
- **Plural strings pick among the language's own forms** (review #3; `i18n.mjs plural`; a card's
  view takes it as `P`). **One is a Heart Die, or a Gift Die** (the maintainer's ruling,
  2026-12-03): every count of dice goes through it with a singular form: when a
  translation gives a key, only its forms count, so English's `one` cannot win over a translation
  that gives only `other`. Strings that name a core permission take it from core's own key
  (`PERMISSION.FilesUpload`, `PERMISSION.QueryUser`; the giving switch's hint is filled at
  `i18nInit`), and per-Gift table names take the family's words from `Import.Family.*`.

## Design decisions

- **A module, not a fork** (user, 2026-11-29). Upstream is quiet and would not take a generator, and
  a fork would carry it forever. The module writes actor data the system already has and adds its
  own UI.
- **Never reach into the system's sheet.** Its sheets are ApplicationV1, scheduled for removal. The
  module writes through the Document API only, and its own apps are ApplicationV2. (Until
  2026-11-30 its entry points were the sidebars and its own windows alone; the module's own sheet,
  below, supersedes that.)
- **The module ships its own Princess sheet** (user, 2026-11-30; `scripts/sheet/`): an
  ApplicationV2 `ActorSheetV2` for the system's `character` type, registered beside the system's
  sheet (the `sheet` setting, default on, is its switch) and by default in its place (`sheet-default`;
  a GM's own Default Sheets choice still wins, and any Princess can be switched back in her sheet's
  configuration). It is the home of the sheet-side features the system's V1 sheet cannot carry:
  pop-out, print, tooltips, character-generation mode, the marketplace and giving. It shows the same
  fields as the system's sheet, in the system's five pages, and writes nothing the system does not
  have (`scripts/system-fields.mjs` is the one field map, with a shape test). The system's item
  sheet stays the system's. Its stylesheet uses the module's own `pc-` classes only, no `rem` (the
  system sets a global root font size), the system's fonts and colours through the variables its
  stylesheet puts on `:root`, and the system's art (paper, dice) by URL at render.
  It does style core's `<prose-mirror>` editor by the classes core gives its inner elements
  (`.editor`, `.editor-content`, `button.toggle`, `.active`): no documented hook exists for the
  editor's look, so a rename in a later build would only lose padding and ink colour (review #1,
  2026-11-30). The rail of pages and the title bar buttons are selected by `[data-tab]` and
  `[data-action]`, not by core's tag or class names.
- **The pages are a thumb-tab rail hung off the window's edge, Air Bladder's and Base Knavery's,
  and the sheet opens on Virtues** (user, 2026-11-30; a first cut drew core's vertical tab
  navigation inside the page and the user rejected it: "look at how we have deployed thumb rails in
  the Air Bladder and Knave modules"). `scripts/sheet/tab-rail.mjs` is Air Bladder's
  `module/actor/tab-rail.js` ported: the rails are one render part
  (`templates/sheet/tab-rail.hbs`, drawn first, straight inside `.window-content` where core's
  `changeTab` looks), a wrapper absolutely placed against the frame, which wears `pc-railed` and
  stops clipping, holding the rail of pages and, 24px beneath it (the user asked for more room,
  2026-12-01), **a second rail of her dice** (d20,
  d6s, d4s; the user's ask, 2026-12-01: "icons in their own separate thumb rail", which neither
  Air Bladder nor Base Knavery has, so it is the same box again, the dice taken off the name bar;
  drawn for a user who can edit her, as the dice always were); the page buttons with
  `data-action="tab"`, the icon `inert`, `data-always-live` so a viewer who cannot edit still turns
  pages. Each page is an icon whose name is its tooltip and accessible label (the user's pick: icons
  only), on **40px squares with 22px icons** and the dice art at 34px (the user asked for bigger
  icons, 2026-12-01); the pages run **Virtues, Gifts, Purse, Story, Special** (the user's order,
  2026-12-01; the system's sheet puts Story first). The Story page draws five of the six story fields,
  the Fairy Godmother heading the Gifts page since 2026-12-15. The Story page is the book with a heart
  (`fa-book-heart`; the user asked for a better book than `fa-book-open`, 2026-12-01). The Purse is the shopping bag
  (`fa-bag-shopping`): a sack of coins tried in its place was rejected the same day as a money
  bag, not a purse. Each user's `sheet-rail` client setting picks
  the side (left by default); a side with no room between the frame and the screen's edge hands
  the rails to the other (`railHangsLeft`, measured on every move in `_onPosition`); a change of
  setting moves open rails without a render (`placeEveryRail`). Popped out, the sheet fills its
  window less the rails (`fitDetached`) and comes home at its old size. A Limited viewer's one page
  draws the page rail hidden. A closed sheet forgets its page (`_onClose`), so it always opens on
  Virtues (Story for a Limited viewer, Creation in creation mode).
- **A Gift's text on the module's sheet comes only from the GM's built tables** (2026-11-30): the
  Gifts row for the name and introduction, the two shared tables for items and talents, and the
  three per-Gift tables, found by flags. An unbuilt Gift shows one sentence pointing the GM at the
  import (a player is told to ask), never the system's hard-coded text. The Gift Dice roll detects
  doubles and reads the Mishap from the Gift's Mishaps table, with `[SUM]` and `[DICE]` filled in.
- **The sheet's tooltips are the module's own words** (2026-11-30; `scripts/sheet/tooltips.mjs`): what
  a heading or a control is for on this sheet, never what the rulebook says a thing does (an
  Ailment's tip sends the reader to the book). Each user turns them off with the `sheet-tooltips`
  client setting; the icon buttons' labels are not tips and stay. **One exception, the Virtues**
  (user, 2026-11-30): what each Virtue is tested for, and its examples, come from the GM's own
  "Virtue Examples" table (page 30 of the core book, read by the import like every table;
  `scripts/sheet/virtue-view.mjs`), the text before its examples as the Virtue's tip
  (`data-pc-tip-text`, which takes the place of the module's words and follows the same
  preference) and the examples listed beside the Virtue. Unbuilt, the Virtue keeps the module's
  tip, shows no examples, and the GM sees one line pointing at the import. Each Virtue's name
  carries the system's d20 art to say it rolls. **The Ailments are the second exception** (user,
  2026-12-01: hovering an Ailment should say what it does and how it is cured): the GM's own
  "Ailments" table, the core book's page on them (page 44) read by the import as one block
  (catalogue kind `blocks`, under its heading to the foot of the page), split by
  `scripts/sheet/ailment-view.mjs` into the sentence that names each Ailment (by the system's key)
  and the text after the last of them, which says how they end; the two are the Ailment's tip
  (`data-pc-tip-text`). Unbuilt, each Ailment's tip is the module's own, pointing at the book and
  the import, and the GM sees a line under the Ailments with the import's button. **Heart Points are
  the third** (the user's ask, 2026-12-02: the bar's tip need not explain current and most, but say
  what they are for, from the book): the GM's own "Heart Points" table, the passage under that heading
  on the Virtues' page to its foot, read as one block (`sheet/hp-view.mjs`), is the bar's tip; unbuilt,
  the system's tip points at the book and the import. The import lists
  the tables the sheet reads (`group: 'sheet'` in the catalogue) in a group of their own, "For
  the Princess sheet", after character creation (2026-12-01: filed among the creation tables, the
  user took the Ailments table for missing).
- **A Princess's things are in Air Bladder's order** (user, 2026-11-30, "Air Bladder's way
  exactly", its lights and rations added the same day; `scripts/chargen/order.mjs`): creation
  writes `sort` in bands (weapons, meaning the weapon step or anything with a damage die, then
  armor and shields, then the rest in the order rolled, then the lights with each oil straight
  under the lantern or lamp it feeds, then the food), spaced by core's sort density. Lights and
  food are read from plain English words in the name (Air Bladder's `LIGHT_SOURCE_RE` and
  `RATIONS_RE`, food widened to meals and provisions), never from a list of the book's things;
  source and die come first; a step rolled again in creation mode bands her things
  once more (`reorderInventory`); a thing added later (bought, given, dropped, made) goes to the
  bottom, a batch in its own order (`appendSorts`, from `PumpkinItem._preCreateOperation` in
  `documents.mjs`: Air Bladder's `_preCreateOperation` and `#appendSort`; a sort of 0 counts as
  none; only on a Princess, where Air Bladder's places them on any actor); the lists read `sort`,
  then the name; a drag moves anything anywhere, and both lists say so under them. It is not a
  display sort: the player's own order wins after creation; Princesses made before it keep their
  order (the user's call).
- **A row's picture is its kind's icon** (user, 2026-11-30: Foundry's white default bag could not
  be read on the sheet): where an item's picture is one of Foundry's own (`icons/svg/…`), the Purse
  shows the icon of its kind (`itemKind` in `order.mjs`: weapon, armor, light, food, coins, other;
  a ranged weapon, by `isRanged`'s plain words, is a bow, `fa-bow-arrow`, the user's ask, 2026-12-02)
  and the Special page a star, in the ink of the row's other icons; a picture someone chose still
  shows. The icons are Font Awesome glyphs from the set Foundry ships (the Pro set: `fa-sword`,
  `fa-helmet-battle`, `fa-candle-holder` for a light, since it has no lantern or torch,
  `fa-apple-whole`, `fa-coins`, `fa-sack`), the same style as the row's other icons: a first cut
  used game-icons.net silhouettes as masks and the user said they did not look right
  (2026-12-01).
- **The sheet is laid out after Air Bladder's character sheet, in P&P's colours** (user,
  2026-11-30, after rejecting a "compact" pass of my own: "model the Pumpkin Coach sheets after
  the airbladder sheets while keeping the color schemes"; and 2026-12-01, at Air Bladder's own
  480px and 13px: "i like the layout but the text is too small. We may have to go with wider
  sheets and fonts the same size that they were originally"; and again the same day, at 14px
  text under 20px small-caps labels: "The font is still too small. I thought I asked you to set
  it back to the default size?"). So Air Bladder's structure, read from its `css/cairn.css` and
  templates, at the sheet's original width and the system's own type: a **700px frame, 860 tall
  by default** (800 until 2026-12-02, when the Heart Dice count row of the time made the Virtues
  page scroll and cut off the Ailments; the Virtues page fits it with a little air, the longer pages scroll as Air
  Bladder's do); the head, **shown with the Virtues page only** (the user's ask, 2026-12-01: a
  page turn is no render, so the stylesheet hides it by the open page with `:has()`, and a Limited
  viewer's sheet, Story alone, keeps it by `pc-head-always`), a grid of a **140px portrait**
  (rounded square; the user asked for it much larger, 2026-12-01, 180px; made 140px in layout A',
  2026-12-04, below), **her Gift under it** (the
  user's ask, 2026-12-01: the word Gift small above the GM's name for it, in the display font at
  22px over two lines when it needs them (28px until layout A'), always glowing in the
  theme's colour and brighter under the pointer; a click opens the Gifts page, `openGifts`, live
  for an Observer too; not for a Limited viewer), beside two rows (52px name bar
  in the theme colour, its name at 40px (the user asked for it a little larger, 2026-12-01); a long name shrinks to fit the bar, down to 18px, the bar keeping its height (`fit-name.mjs`, measured on a canvas in the display font; the user's choice of shrinking over wrapping, 2026-12-01), then Pronouns and Level, the level's number at the label's 20px, bold in the text face, a player's text and the GM's select alike (the user's ask, 2026-12-09: it was the sheet's 15px)), then **her appearance** (the
  system's `appearance`, her clothes; the user moved it from the Purse page, 2026-12-01): core's
  toggled editor beside its label as Pronouns has, two lines at most at rest, a click on the text
  opening it (`open`), not for a Limited viewer; the head kept its height by moving the Heart Dice
  hint into their title's tooltip (`heartDice`), and the Heart Dice are the title and a short Roll
  button (its full name its accessible label) over the dice in their two groups (Heart Dice from
  two sources, below); her Pluck follows her Level on its line while the world plays with it (Pluck Points, below);
  **a foot on every page**
  (`footer.hbs`, a part after the pages; the user's ask, 2026-12-01) with the Theme select, **the
  module's notice** (the user's words, 11px so the foot stays one row no taller than the logo; it matches
  the books' own notice wording, so its matches are in `book-check.allow` with the user's say-so, 2026-12-01),
  and **the system's logo** (the user's pick of a mock-up, 2026-12-16, over the drawing as it is and a 40px one),
  the coach alone at 56px, `assets/logo/coach-small.svg`: its lines are thicker, every one by the same amount,
  since the drawing's own turn faint below about 64px, and it keeps its black and white in every theme. The foot is
  16px taller for it. It took the place of a Font Awesome pumpkin with "PC" on it, which had taken the
  publisher's Compatible logo's. It is a button that opens the
  module's welcome for anyone (`openWelcome`, `data-always-live`; the user's ask, 2026-12-01); **the Gifts page** (the user's
  asks, 2026-12-01): **her Fairy Godmother heads it** (the user's ask, 2026-12-15: moved from the Story
  page, drawn as there, a ruled block with its toggled editor, the user's pick of a mock-up, A, over a card
  like the Innate cards), above everything, in creation mode too; `STORY` keeps all six fields, so the
  print page and the data are unchanged, and a Limited viewer, who sees the Story page alone, no longer
  sees her (the user: fine). Then the Gift's chooser **in creation mode only** (the Gift is chosen
  while she is made; outside the mode one line says how: the wand, or ask the GM): since 2026-12-08
  Air Bladder's background box, a name box that opens the Gift picker, a die that rolls the Gift and
  a list icon that opens the picker (see "The Gift picker"), in place of a select, then her
  Gift's name, **"<her name>'s Gift:" small above it** (the user's ask, 2026-12-15, and pick of a mock-up,
  A of three: 13px in the body face and the soft ink, not a `.pc-label`, so the page's 24px heads rule
  leaves it; `Sheet.GiftOf`), and her Gift's introduction, the Gift Dice right under them, then **the Innate Abilities as
  cards side by side** (`.pc-innate-cards`, two columns, each name at 28px), so a player sees what the dice are for,
  then the Special Abilities (each "Level N" and name at 28px, as the cards'), then **the Mishaps, always open** (the user's ask, 2026-12-10; a closed fold from 2026-12-01 until then; `.pc-mishaps-head`, its
  heading as large as the other heads), then the talents and items as two cards side by side too (`.pc-gift-kit`;
  the user's ask, 2026-12-01) and the other talents;
  the select never the page's width; each select as wide as its longest choice, so none is cut short;
  **the Heart Dice in the head, under Pronouns and Level** (below); the Virtues page **in the
  first sheet's shape** (the user, 2026-12-01: "three columns for the virtues, everything else
  underneath that"): the three Virtues side by side, each a column of the name at 34px with its
  32px d20 (both glow brightly under the pointer or the keyboard: stacked `text-shadow` on the
  name, stacked `drop-shadow` on the d20; the user asked for both larger and glowing,
  2026-12-01), an 88px circle with its 54px number and the GM's examples as the 14px italic
  hint beneath; then, under a rule, Air Bladder's widgets: the 56px Heart Points bar with ±
  steps (`hpStep`, 40px: an ink sign floating on a paper-coloured 38px Font Awesome heart, stacked in one grid cell so the sign is centred, the user's asks, 2026-12-02; at the label's two edges) and a fill, its words spelled out at 24px,
  weight 700, and stacked, centred on each other between the steps
  (`width: min-content`; the user's asks, 2026-12-01; the slots line it had beside it went the
  same day: the Purse sums the slots), beside the Armor shield 52×58, level with the bar (not the heading above it; the user's ask, 2026-12-01); then **one line across of
  the Ailments and, after them, the Trauma** (`.pc-states`), each group in a panel washed in the theme's colour with its heading at 24px and each box's name at 20px in the display face, as large as the Heart Points' words (the user's ask, 2026-12-02; 26px boxes; the word Armor is 24px too), each
  Ailment's tip from the GM's table (above); **one paper panel per page with ruled blocks**,
  no cards and no h-tags (an AppV2 heading renders at 28px): the text is **15px, the system's own
  root size** (core's 14px read small beside the system's sheet); the label face is the old
  heading face, 20px in the system's display font **with no small caps** (Air Bladder's small
  capitals shrank Pentacle to the eye, the second time the type read small); column heads 12px small capitals
  in the body font; hints 14px italic; inputs 28px; the lists are Air Bladder's rows (28px line +
  1px hairline, hover wash, controls at 70%, the reorder hint in the foot). Never shrink the type
  again to gain room: widen the frame instead. The colour scheme is the system's: the theme accent on the frame, rules, name bar,
  circles and fills; the paper texture on the window; Pentacle and Roboto Flex; the dice art.
- **The Heart Dice and the Gift Dice are drawn as dice, made prominent** (the user,
  2026-12-01; the Gift Dice keep their level rule). The Heart Dice sit in the head, under Pronouns
  and Level (the user moved them there from the top of the Virtues page the same day, so the
  Virtues page fits the frame); the Gift Dice under the Gift's name on the Gifts page. Each
  is a panel washed in the theme's colour (`.pc-dice-panel`): the title at 28px, the five boxes
  drawn as Font Awesome's own dice (the user's ask, 2026-12-01: Heart Dice should look like d4s,
  Gift Dice like d6s): plain `fa-dice-d4` and `fa-dice-d6`, with one heart or gift before the title
  (`.pc-dice-emblem`; a mark on every die was tried, then one at the row's end, and the user moved
  it before the title, 2026-12-01) (`.pc-face-die`; each keeps its real
  checkbox, unseen over the face, so the form, the keyboard and the change log are as before; a
  spent die is the die in outline, faded), and a 40px roll button in the theme's colour. The dice
  titles and the Gifts page's section heads glow in the theme's colour, the section heads at 24px,
  left-aligned over their left-aligned text (the user's ask, 2026-12-01). Heart Dice:
  and a 40px **Roll Heart Dice** button in the theme's colour, its icon a hand holding a heart (`fa-hand-holding-heart`; the Gift Dice's roll is a sparkling hand, `fa-hand-sparkles`: the user asked for icons other than core's two dice, 2026-12-02) (`rollHeartDice` in `rolls.mjs`:
  **d4s**, the count dialog offering the unspent dice, a card of its own). **Heart Dice are d4s**:
  the core book's rule on page 43, its quick reference and its character sheet all say so; round
  7 (2026-12-01) wrongly made them d6s from the user's wish for six-sided dice with hearts, and
  the user corrected it the same day. **The Heart Dice are one pool** since 2026-12-04, from two sources since
  2026-12-10 (the entry Heart Dice from two sources, below); it replaced the GM's free Heart Dice
  option (a count of 1 to 5 set once a session) and its New session.
- **Spent dice are kept track of** (the maintainer's ask, 2026-12-02; `track-dice`, a restricted
  world setting, on by default; `sheet/dice-track.mjs` pure, `sheet/rest.mjs`). The rules are the
  core book's (Heart Dice and Recovering Heart Points, pages 29 and 30): Gift Dice that show 4 to 6
  are used up until a Rest and those showing 1 to 3 stay; a spent Heart Die is gone until a Rest;
  Heart Dice are spent at a Picnic and heal their sum, up to her most; a Rest fills her Heart Points
  and gives back every spent Gift Die and Heart Die; each eats a meal. So a Gift Dice roll ticks
  as many boxes as faces of 4 to 6 and a Heart Dice roll the dice rolled, **from the end of the row**
  (the maintainer's ask, 2026-12-02: spent dice come off the end, not the front; a Rest gives them
  back from the start, so the dice left always sit together at the row's start) among the boxes she has (`usableKeys`: her level's numbered boxes then the extra, or the free count), and
  the card says how many (and how many she lacked). Two buttons closing the Armor row, Rest
  (a bed, `fa-bed`, the user's ask, 2026-12-02, in place of Air Bladder's campfire) and Picnic (`fa-sandwich`), stacked at 30px and 17px (the user asked for them larger, the same day), ask in her theme, then write once.
  The maintainer's answers: **a Picnic gives back no dice** (by the book); **each eats a meal and
  warns when she has none**, going ahead anyway (her first food in list order: a use, else one of
  its quantity; never deleted); the setting covers **both rows of dice and the buttons**; and
  **a Rest gives back only her Level Heart Dice** (Heart Dice from two sources, below). The book leaves the
  Ailments to the GM, so both dialogs offer an unticked "End her Ailments too" while she has one.
  The Picnic offers at first the dice an average roll needs to fill her up. Their writes pass
  `pcSilent`: the cards (`rest`, `picnic`, in each reader's language) tell all of it. Rest's
  once-a-day limit is not kept: nothing here knows the time of day. One Rest or Picnic dialog is open
  per Princess on a client (review #5: a double click opened two, each eating a meal). **A roll offers no more dice
  than she has left** (the maintainer's ask, 2026-12-02): the count dialog's most is her unspent
  dice among the boxes she has, and with none left nothing is asked or rolled, and she is told.
- **A page with more below says so** (the maintainer's ask, 2026-12-02, about a Gifts page cut off at
  the window's foot; `sheet/more-below.mjs`): while the open page can scroll further, its foot fades
  out (a mask on the page) and a round down-arrow in the theme's colour bobs over it, above the
  sheet's foot (still under `prefers-reduced-motion`); a click scrolls down most of a page; at the
  bottom both go. It is watched on render, page turn (`changeTab`), scroll, a fold opened and resize.
  **Every one-page sheet has it too** (the maintainer's ask, 2026-12-04):
  `watchMore(app, { page, foot })` defaults to the Princess sheet's `.pc-tab` pages and foot; the
  NPC, item and pile sheets pass their `.pc-doc` and no foot, their `PlainSheetMixin`
  (`sheet/plain-sheet.mjs`) connecting it in `_onRender` and letting it go in `_onClose`. Those
  sheets **scroll as a whole**: their window content is core's `overflow: hidden`, and the part root
  (`.pc-doc`, `scrollable: ['']`) had no scroll of its own, so content was squeezed and only the
  100px notes editor scrolled. The part root now scrolls, and the notes or description fill the room
  left but grow with their text (core's toggled editor sets its content absolutely in a fixed box:
  it is made static), so the wheel scrolls the whole sheet wherever it is.
  **The Game Master's dashboard has it too** (the user's ask, 2026-12-10: "If it can't open that way
  for some reason, it should have the animated down arrow"), over its foot (`.pc-dashboard-foot`),
  connected in `_onRender` and let go in `_onClose`. Its Party and Tables pages scroll a box inside
  the page (`.pc-party-scroll`, `.pc-tables-body`), which `watchMore`'s `scroller` option names: that
  box is what is read, faded and scrolled, and the arrow sits over its own foot, measured on screen
  (the Party page's reminder line stands under its table, and a fade on the page would have dimmed
  the line instead). A page that scrolls itself, as every sheet's does, places the arrow as before.
- **The extra die (each row's fifth box) is hers only when granted** (the maintainer's ruling,
  2026-12-02, after a Princess's extra Gift Die looked already hers: it was drawn solid at every
  level). The core book grants an extra Heart Die by one Gift's Innate Ability and an extra Gift Die
  by a magic item; so `extraDice.gift` (a grant, owner or GM) or, for the Heart Die, her Gift by
  system key (`EXTRA_HEART_GIFTS`, locked on) make it hers (`hasExtra` in `system-fields.mjs`).
  Until then it is never offered, counted or spent: `usableKeys` and the dashboard read the same
  rule. Since 2026-12-04 the Heart Die's grant on her sheet is the GM's Bonus Die, a box of its own
  (Heart Dice from two sources, below). The change log tells a grant given or taken away.
  **Only her dice are drawn** (the maintainer's ask, 2026-12-03: dice drawn dimmed that she has not
  got were confusing; until then the boxes past her level and an ungranted extra were dimmed): the
  sheet and the print page leave out `diceBoxes`' `beyond` boxes. An ungranted extra die is not
  drawn; a round "+" after the row's last die (`pc-extra-add`) grants it, and a granted one wears the
  "−" on its corner, a lock when her Gift or Robes & Hats give it. A box not drawn is not in the form,
  so a submit leaves its tick alone.
- **Heart Dice help on a failed Virtue test** (the maintainer's ask, 2026-12-04; core page 29;
  `sheet/heart-help.mjs` pure, `sheet/heart-help-card.mjs` the card): a Princess's Virtue test keeps
  `total`, `actorId` and `helps: []` in its card flag (a SAVE and a card from before get no help).
  While the test still fails, and was no natural 20, the card gains **Use Heart Die to help!** (the
  user's words, 2026-12-10; added by JS after `bindRollCard` redraws the card) for **every user who may
  help it, whatever Heart Dice anyone has left** (the user's bug, 2026-12-10: it had been drawn only for
  a user with a Princess holding a die, and a setting of the day that took dice out of the pool made it
  vanish; `candidatesFor(..., { anyDice: true })`; the dice left are counted at the click, `NoneLeft`). **An attack takes help too** (the user's ask, 2026-12-10: every failed
  Virtue test, an attack's included): its card keeps `total`, `natural`, `actorId`, `helps: []` and the
  weapon's die (`weaponFormula`) from the roll (`helpableTest` reads either card); a miss that was no
  natural 20 takes help the same way, and a help that makes it a hit has the writer roll the damage
  from that die (with its thing's roll data) as the card's second roll and set the `roll` flag's
  `success`, which is what the card and the GM's Apply read (`helpedAttack`; a help never makes a
  critical). That damage is new, so it is seen and heard (Foundry review #12: the repost's Dice So Nice
  skip and no sound hid it): Dice So Nice's `showForRoll` throws that roll alone for those who may see
  the card, else the repost carries core's dice sound (`throwDamage`). The GM's Undo of that help makes it a miss again and takes the damage roll off. **Every
  click asks first** (the user's ask, 2026-12-10, the GM too): "Check with GM first!" as the
  window's callout, the Princess who spends the die (named, or picked when there are several), then
  Roll it! or Cancel; nothing is rolled or spent until Roll it! (`askHelper`). The card is read again
  once the window closes: changed meanwhile (another help put it up again, settled it, or spent that
  Princess's die), Roll it! rolls nothing and says so (`HeartHelp.Changed`; Foundry review #12: it did
  nothing at all). **The maintainer's
  rulings:** the book's way, only on a failed test; a player spends a Heart Die of a Princess **they
  own, other than the roller**; **each player adds at most one die to a roll, and none to a roll of a
  Princess they own** (2026-12-04, by the book's printed page 29: each person gives one die a roll;
  it had been one per Princess, so a player with two could help twice or help her own roll; each help
  keeps its `userId`, `helperCandidates` and `judgeHelp` read it); **the GM helps once with each
  Princess but the roller** (the maintainer's ask, 2026-12-04: the GM stands in for the players of the
  Princesses they run; it had been one person, held to one die, so a GM running every Princess could
  help only once) and owns no roll as a player does; each Princess helps a roll once; a player with several picks one (in the asking window); the GM may pick any Princess; **no button on
  a natural 20**, which stays failed. The
  click rolls her `1d4` as a small `heart-help` card of its own (spoken by the helper, flag
  `roll.kind: 'heartHelp'`, `of` the test), spends the die when dice are kept track of (`pcSilent`),
  and puts `{ actorId, name, face, messageId }` on the test's `helps`: **the test card is posted again
  with the help on it, after the help's card, and the old one deleted** (the maintainer's ask,
  2026-12-04: the outcome as it now stands is the newest line; the new card goes up first, so a failure
  leaves the old; same author, speaker, roll and visibility, no sound). Only the card's author or
  a GM may change or delete a message, so **one client writes every help on a card**: the author's while
  online, else the active GM's (`writerOf`), and every other client, a GM's too, asks it over the relay
  (`QUERIES.heartHelp`; review #5: a GM writing locally beside the author's client posted two cards,
  each with one help). Who writes, and whether this user may ask them (core's Query Users), is checked
  before the die is rolled, so a help nobody can write costs no die. A help the writer still refuses
  once its die is rolled (the test settled by a help just before, or helped already) gives the die
  back and its card is deleted (Foundry review #9); a writer that does not answer is no refusal. The
  button is drawn with the card; if nobody has a Heart Die left to help with when it is pressed, it
  says so (`NoneLeft`) and asks nothing. The writer trusts only the query
  context's user, reads the face off the help card's own roll, judges it (`judgeHelp`), and writes
  one card's helps one at a time (one queue for every card, over all the writer's tabs: `inTurn`,
  One turn over a user's tabs). The writer keeps which card it posted in place of which, so a help asked
  for an older card of the test is judged and written on its newest (Foundry review #9: it had been refused
  with its die spent). Every tab of the writer keeps it: the write that posts a card again names the card it
  replaces in its options (`pcReplaces`), which the server hands to every client with who made the write,
  and only the writer's own count, so no flag a player could set is trusted. Until 2026-12-15 two helps
  written by two tabs at once left two cards, one die on each. The card then shows "Rolled n", each Heart Die taken
  off, "Now n", and the outcome as it stands (`helpedOutcome`). **A failed Virtue test or SAVE says
  how many points it is short** (the maintainer's ask, 2026-12-04; `short` in the card's view): the
  roll less any help, over the Virtue; not on a natural 20, which no points mend; a SAVE's card keeps
  its `total` for it (still no help: `testOf` leaves a SAVE out). A writer who goes away or does not
  answer once the die is rolled: the user is told; the die stays spent and its card posted. The card
  posted again sets `sound: null`: core gives a roll message with no sound key the dice sound.
- **The Gift Dice dialog asks which ability the roll is for** (the maintainer's ask, 2026-12-04;
  `giftAbilities`, `askGiftDice` in `sheet/rolls.mjs`): her unlocked Special Abilities as the Gifts
  page shows them (the level-up's picks applied), then Other. **Never her Innate Abilities** (the
  maintainer's ruling, the same day): by the core book's Gift pages they need no dice, and only
  Special Abilities spend them. The ability picked heads the card, its words the GM's table's with
  each [SUM] and [DICE] filled from the roll, bold in brackets (`tokenSegments`).
  - **A choice before rolling** (the user's ask, 2026-12-10, from a screenshot): the label is Choose
    Special Ability; the list opens on Select before rolling…, a placeholder that cannot be picked
    again, and Other moved from first place and the default to the bottom; Roll is disabled until a
    choice is made, Other included (the direct reading of their words: a press with no choice cannot
    roll by accident). A disabled dialog button is greyed and does not light up.
  - **The warning below the choice**, the user's words with the grammar mended: Rolling two or more
    dice increases your Gift's power but risks a Mishap. In the dialogs' callout with the warning
    triangle (`dialogLead`), upright, before the Trauma hint and the dice (the user's pick of look W2
    over a plain line, 2026-12-10).
  - **No Target fold** (the same ask): the dice are aimed at her Foundry targets, read as Roll is
    pressed (`targetFold(actor).ticked`), as a roll asked for without the dialog already was, so the
    GM's Apply on an ability that deals damage still pre-ticks them.
- **A filled placeholder keeps its name** (the user's ask, 2026-12-08): every card writes a [SUM] or a
  [DICE] as `[SUM: 7]` or `[DICE: 2]` (`gift-lookup.mjs filledToken`), the Gift Dice ability's bold
  and a spell's, a goodie's or a Mishap's plain (`fillTokens`), so the number is read as what it
  counts. A no-break space follows the colon, so a narrow chat log never wraps the name away from
  the number. They had shown the number alone: bold in brackets on the ability, bare in a spell.
  A goodie's own [SUM] is written the same way (the user's word, the same day): the chip on her
  Purse row (`Goodie.Sum`), the Gift Dice card's line that bakes it (`Goodie.Baked`) and the
  eaten goodie's card (`Goodie.From`), which had read a [SUM] of 4.
- **A Gift's own Armor while she wears no armor counts** (the maintainer's report, 2026-12-02: a
  Princess of the agile Gift showed Armor 0): `GIFT_ARMOR` by system key and level (1, then 2 from
  level 4, the core book's Innate Ability), in `armorFrom`, when nothing equipped is armor but a
  shield (a shield, by the plain word, is no armor worn; it counts toward the Gift's value, not on
  top). The shield's tooltip says the Gift gives it; a typed value still wins.
- **Encumbrance** (the maintainer's ask, 2026-12-04; core printed page 34; `encumbrance.mjs` pure,
  `encumbrance-hooks.mjs` the hooks; setting `encumbrance`, world, on by default): her RESOLVE is how
  many things she may carry, past it she is Weary while she travels, and double it is the most. Her
  load is `slotsOf` (quantity × weight) over her `item` and `spell` items (a spell has no quantity:
  it counts its weight once; features count nothing), derived as `system.load` in
  `CharacterData.prepareDerivedData` (`{ load, limit, max, over, overloaded, tone }`), never stored.
  The Purse has a note on top in the system's own words (no book text) and its foot reads "Carried
  n of RESOLVE (at most double)", amber past RESOLVE and red past double; the Virtues page has an
  **Encumbered** chip after the Cursed chip (the Cursed chip's pill), **Overloaded** and red past
  double, which opens the Purse (`openPurse`). **The maintainer's rulings:** the load ticks the
  stored `system.ailments.weary` and marks it (`flags.pumpkin-coach.wearyFromLoad`); back within
  RESOLVE, Weary is unticked **only when the load ticked it**, so a Weary from a Mishap or a forced
  march stays (a hand-ticked Weary carries no mark); a mark whose Weary was cleared (by hand, by Rest
  or by Picnic) is dropped at the next change. **Past double: warn, never block**: buying, giving,
  drops and creation are never refused; the client that made the change is warned once per batch.
  Only that client acts (`userId === game.user.id`), on a thing created, deleted or changed in
  weight, quantity or type, a Princess created, or her RESOLVE changed; an Ailment change alone is
  never answered, so a hand unticking Weary is not fought. **Weary is ticked again only by a change
  that makes her heavier** (the maintainer's pick, 2026-12-04; `heavier`, her load up or her limit down,
  against the load kept before the change): a Weary cleared by hand, Rest or Picnic while she is over
  stays cleared through a weightless thing added or a thing put down (it had come back at any change of
  her things, a weightless ribbon included); getting back within RESOLVE still unticks the load's Weary. **No backfill** when the setting is first turned on: each Princess follows at her next
  load change. With it off: no note, no chip, no automatic Weary, the Purse's plain slot count.
- **Core's Create Actor asks how to make a Princess** (the maintainer's ask, 2026-12-02;
  `chargen/core-create.mjs`): on the creating client, for a Princess with no creation record, while
  the creation feature is on and the user may use it, a dialog offers **Randomly Generate**
  (`rollRest`: every step; **the default**, since she is brand new and nothing is lost) or **Choose
  results** (the mode on, `handBuilt`). Closing it (× or Escape) leaves her blank and marks her
  `chargen.left` (the maintainer's ask, 2026-12-04, which dropped the third button, Leave her as she
  is, and its default). Core draws the new sheet only after the creation, so the dialog waits for
  her sheet's first render (3 s at most: a creation that draws no sheet still asks), then opens beside
  it (its detached window too) and in front of it. A copy made by core's Duplicate or from a compendium (`_stats.duplicateSource`,
  `compendiumSource`) is never asked about, and only the tab that created her asks (a mark set in
  `preCreateActor`, kept by that tab alone, `scripts/tab-mark.mjs`). **A default name is no
  name** (`isDefaultName`): core's type name ("Princess", or "Princess (2)"), core's "New …" and the
  system's "New Princess" do not become her first name; she gets the honorific and a name to roll.
  It was "Princess" kept as her first name, so Roll the rest skipped the name. A Princess made under a
  default name, as the creating client reads one, keeps it in `flags.pumpkin-coach.madeAs` (documents.mjs
  `_preCreate`), and she is unnamed while her name is still that (`isUnnamed`): a GM reading another
  language took the player's default for a chosen name, and Roll the rest never named her (Foundry review
  #10). A name typed since differs from it, so nothing clears the flag; a Princess made before it is read by
  the reader's defaults alone.
- **Dice are counted on the dice** (the maintainer's ask, 2026-12-04; `sheet/dice-picker.mjs`):
  the Heart Dice, pool and Gift Dice dialogs, the cast dialog and the Picnic ask how many with a row
  of radio inputs drawn as the die they count (d4s for Heart Dice, d6s for Gift Dice), lit up to the
  one picked like a star rating (one CSS rule, `:has(:checked) ~`), **one picked at first** (they
  offered every unspent die; `defaultDiceCount` stays for callers that pass a count), as many as she
  has left (12 at most). The arrow keys move between dice and Enter submits (`bindDicePickers`, a
  DialogV2 `render` callback). The Picnic's starts on what an average roll needs, and a click on its
  only lit die clears it to spend none. While she is Sapped the cast dialog says so above the dice.
  **The rail's d6 and d4 show six dice and a dropdown up to twelve** (the user's ask, 2026-12-08:
  twelve dice in two rows was too much for a count that is rarely above a few): the dropdown sits at
  the row's end (`dicePicker`'s `more`), kept in step with the dice: a die picked sets it (on
  its click too, since a click on the lit sixth die fires no change; Foundry review #9), a count of
  six or fewer there picks its die, a larger one lights all six, and its count is the one rolled. The
  other pickers stay as they are, each held to the dice she has left.
  A magic thing's Purse row shows its own dice as marks, filled for each left and hollow for each
  spent, and "n of m"; a grimoire's row shows her Gift Dice the same way, since it casts with hers.
- **Show in the chat is a hover icon** (the maintainer's ask, 2026-12-04): a `fa-comment` at the end
  of each Purse and Special row's name and on each Gift ability card's corner and the Gift's title,
  unseen until the row or card is hovered or holds the keyboard's focus (it keeps its place, so
  nothing moves). Things post the item card (`postItem`, public); Gift abilities and the Gift's own
  words post a small card (`postAbility`, `templates/chat/ability.hbs`), the words the GM's tables'
  as they stand when posted, never stored in the repository. Owners only. The card keeps its facts and
  its kind's key in its flag (`CARDS.ability`), so each reader sees it in their own language (Foundry
  review #10).
- **A weapon attacks from its row** (user, 2026-12-01): a weapon in the Purse (a gear item with a
  damage die) wears the system's d20 beside its die. It opens a dialog to pick the Virtue the
  attack tests, RESOLVE at hand and GRACE ranged, the weapon's own checked: ranged when its name or
  description says so in plain words (the book's range note, a bow, a sling, a thing thrown;
  `scripts/sheet/attack.mjs isRanged`), since some weapons may test the other Virtue, the player
  can switch. Then it asks how the d20 is rolled. A roll at or under the Virtue hits and a 1 is a
  critical hit (the book's rule, core page 50); a hit rolls the damage at once, two of its dice on
  a critical (`critFormula`). One card carries both rolls (`templates/chat/attack.hbs`), made as
  core's `Roll#toMessage` makes a message (`applyMode` with the user's message mode), since
  `toMessage` keeps one roll only. The die itself still rolls the damage alone. **Dragged onto the
  hotbar** (user, 2026-12-01; `scripts/sheet/attack-macro.mjs`, the `hotbarDrop` hook in
  `main.mjs`, which answers only a weapon of an actor's and returns false so core makes no macro
  of its own), a weapon asks whether the macro is for attacks at hand or ranged (the weapon's own
  way first; the user's idea, so a dagger can have a macro for throwing it) and becomes a script
  macro calling `api.attack(uuid, { virtue })`, its picture the weapon's own or one of Foundry's
  core weapon pictures picked by plain words in its name (`weaponIcon`); the macro opens the same
  attack dialog with that Virtue chosen. A user's own macro for the same weapon and way is reused.
- **A natural 1 or 20 is a chip on the card** (the maintainer's ask, 2026-12-02; `d20Outcome` in
  `sheet/attack.mjs`, `critView` in `roll-cards.mjs`). The book's rule (core quick start, pages
  50-51): on a Virtue test a 1 always succeeds and a 20 always fails; **a SAVE is tested the same way**
  (the maintainer's ruling, 2026-12-02; the book states it for Virtue tests); an attack is a Virtue
  test, so a 1 is the critical hit and a 20 always misses. The total is the die kept, so advantage
  and disadvantage need nothing more. Virtue, SAVE, attack and plain d20 cards keep `natural` in their
  facts and wear "Critical success" or "Critical failure"; a card posted before has none. Two hints,
  in the system's words, follow the book's other natural rolls without automating them: a GRACE 20
  (a blow taken while defending ignores her Armor) and a WITS 1 (two Actions on her first turn at
  initiative), since the system cannot tell a defence from any other GRACE test, nor a WITS test made
  at the table from any other. Initiative rolled from the combat tracker is told apart: its own card
  says the two Actions outright (The combat tracker, below).
- **Magic, Air Bladder's cast flow in this book's rules** (the maintainer's ask, 2026-12-02; no
  setting gates it; `sheet/magic.mjs`, pure `sheet/magic-rules.mjs`, the `spell` card). The rules are
  the core book's (pages 54, 55 and 59): a spell rolls [DICE] Gift Dice and fills [SUM]; 4 to 6 are
  used up and 1 to 3 come back; doubles bring a Magic Mishap, read from the GM's own Magic Mishaps
  table by the doubled face (unbuilt, the card says to look it up); a [DICE] range is the book's near,
  middle or far range for one die, two, or three and more, in each reader's language. Four ways to cast (`castSource`):
  a **grimoire** (a thing ticked Grimoire) casts its pages with her own Gift Dice; a **thing with Gift
  Dice of its own** (a relic, an enchanted weapon: `magic.dice`, 0 to 4) casts its pages, or its own
  power when it has none, with those dice, ticked in the first system's `relicDice` and given back by
  its **Recharge** on the row (its own way, `magic.recharge` in words), never by a Rest; a **scroll**
  (a `spell` item ticked Scroll, a sigil) rolls its one die, which never comes back, and is used up
  (faded, Spent, Throw away, never restored); and a **spell she knows** (a `spell` item that is no
  scroll) casts with her own Gift Dice, since the book lets a Princess learn spells through her Gift
  (my reading, recorded so a review does not take it for a slip). Her Gift Dice and a thing's own are
  ticked only while spent dice are kept track of (`track-dice`); the scroll's use always goes, being
  its whole rule. **Sapped** (the user's ask, 2026-12-03; core page 54): `CharacterData.sapped`, a
  box beside her Gift Dice on the Gifts page. While it is ticked, `giftSpent(faces, { sapped })`
  counts a 3 as used up too, on every Gift Dice roll and every cast but a scroll's (whose die is
  spent anyway), her own dice and a thing's own alike: the user's ruling is one box for her and her
  magic things, so a thing's own-dice chip shows it too. The Mishaps that tick it are structure, not
  words: `saps: { face, now }` on the Magic Mishaps spec (`face: 3, now: true`, the cast that brings
  it is sapped too, as the book says) and on every Gift's spread in `rulebook/gifts.mjs`
  (2026-12-04, from a read of every Gift's Mishaps: all eleven have this Mishap on the same face,
  and it had been set for one). Seven of the core Gifts' say the roll that brings it counts too
  (`now: true`, Gifts 1 to 4 and 6 to 8); the other four do not, so those sap from the next roll
  (the user's ruling for Gift 10, 2026-12-03, kept for the three like it). The Gift Dice roll
  honours `now` as a cast does. Read by the pure `sapsFrom`, through `sapOutcome`
  (`sheet/dice-track.mjs`): one sap rule, which the Gift Dice roll and a cast share (a scroll's cast
  passes `immune`, never sapped and sapping no one). The box's tooltip no longer gives
  only the magic end: a Gift's own Mishap says what ends it. **Only a
  hand unticks it** (the user's ruling): a Rest and a thing's Recharge leave it, though the book ends
  it with time spent meditating or the thing recharging. The tick a roll makes is `pcSilent` (the
  card says so); a tick by hand is logged.
  **Robes & Hats** are a thing ticked "Gives a Gift Die": worn (carried, while the equip toggle is
  off) while she wears no body armor (a shield is none), it gives her the extra Gift Die. **A thing's own Armor never
  takes its own Gift Die away** (the maintainer's ruling, 2026-12-15, asked of a crown of Armor 1 that gives one: it had
  counted as the body armor that cancels it): any other body armor still does, a second such thing with Armor of its
  own too, and the thing's Armor still counts as her body armor for her Armor. One die however many things give it
  (`giftDieFromItems`, worked out in
  `CharacterData.prepareDerivedData` as `extraDice.fromItem`, so `hasExtra` must be given the prepared
  system, never `_source`; the extra box shows a lock with its own tip). **Pages are a list inside the
  thing** (`GearData.spells`, the maintainer's ruling, 2026-12-02), not Air Bladder's embedded spell
  items bound by key: a thing in the Items sidebar (a book's relic, built by the import) cannot hold
  items, and a list travels whole through giving, the market, the dashboard drop and core's copy.
  Each page is plain strings (name, range, save, text; no HTML field inside the list, which the
  server would not clean). A spell is written in by the row's **Into the grimoire** (Air Bladder's
  Transmute, `fa-book-medical`; asks which when she carries more; the loose spell is used up), by
  dropping it onto a grimoire's or magic thing's row, or onto the item sheet's pages, where a page is
  also taken out. Where a dropped spell comes from follows the piles' rule (review #6, in `writeIn`,
  so the row and the item sheet behave alike). One on a sheet the user may not change is refused,
  never copied. One on the book's own actor is used up, and so is one on a pile of the user's, which
  is moved as a drop elsewhere on her sheet moves it, once the page is written. A world or
  compendium spell is copied, and so, as it stands, is one on another of the user's Princesses: a
  spell is not given, so nothing moves one between them. A scroll dropped from a pile onto a
  grimoire's row is refused as any scroll is, and stays in the pile. Not ported, by the book: no
  page capacity and no one-grimoire limit (it sets neither), no Transmute of a scroll (a sigil is
  used up), no both-hands rule, no GLoG text conversion, no fatigue. Ported: the pages indented 18px
  under their thing with a Page chip (each a fold opening its range, save and text), Air Bladder's
  sparkling hand for the cast and its "Scroll — " and "Spell — " prefixes, its page and dice
  selects, and the scroll's single use spent and the item kept. The kinds (`itemKind`): `grimoire`
  (`fa-book-sparkles`), `magic` (`fa-wand-sparkles`), `scroll` (`fa-scroll`), `spell`
  (`fa-sparkles`), banded with the other things; an enchanted weapon stays a weapon. The Purse's
  controls column is 136px for the extra controls. A spell is not given (giving is for things); the
  change log tells a thing's own dice spent or back, a page written in or taken out, and a scroll's
  use; the print page lists each page as a purse row under its thing. Anyone who is no Princess
  holds and casts magic the same way, with the Gift Dice the GM gives them (the maintainer's ruling,
  2026-12-04; Magic for anyone who is no Princess, above).
- **Spells cast at will** (the user's ask, 2026-12-06: such spells "don't require available dice to
  cast but always roll two dice when cast that are never taken away by a high roll of 4, 5, or 6").
  `SpellData.atWill`, a Cast at will box on the spell's sheet beside Scroll, makes a fifth way to cast,
  `atWill` (`castSource`; a scroll ticked both stays a scroll, its one use being its whole rule):
  never refused, no dialog (as a scroll asks none), always `AT_WILL_DICE` (two) Gift Dice of no one's
  (`castDiceLeft`, `castMax`), none ticked whatever they show, and immune to Sapped as a scroll is
  (no 3 used up, and the Mishap that saps does not tick the box: the cast touches none of the
  caster's dice). The rest is a cast's: [DICE] is 2 and [SUM] their sum, and doubles still bring a
  Magic Mishap, read and followed up as on any cast (my call: the ask exempted the dice only). The
  card says no die is used up (`Magic.AtWillCast`) in place of the spent line, for a Princess and
  anyone else alike; a Princess's card keeps its Undo record as any cast's. The row's prefix reads
  "Spell at will — " for it (Air Bladder's prefixes, `AT_WILL_PREFIX` in `item-rows.mjs`), words
  only, no new mark. Written into a grimoire it becomes a plain page, cast with her dice. Build
  gives a caster its at-will spells so ticked (Magic for anyone who is no Princess, above). The
  field is named in `ADDED_SINCE_WHOLE`, so a spell sealed over its whole data still reads as built.
- **Levelling up, driven by the Game Master** (the maintainer's ask, 2026-12-02; core page 45;
  pure `chargen/level-fields.mjs`, the page `sheet/level-up.mjs`). Only a GM changes her level: the
  head's Level is a 1 to 4 select for a GM and plain text for anyone else, and
  `CharacterData._preUpdate` refuses anyone else's change on the writing client, caps a raise at 4
  (the maintainer's ruling: past 4 the book gives magic and training; a Princess already above it
  keeps her number; the model keeps `min 1`, no max), and keeps the levels gained in
  `flags.pumpkin-coach.levelUp.pending` (a lowering drops those above; nothing rolled is undone).
  The raising client posts a whispered card with a button to her sheet (`options.pcLevelRaise`,
  main.mjs `updateActor`). While a level is pending, her owners and the GM see a **New level** page
  (its own part and tab, opening as a level comes pending, beside creation mode rather than inside
  it: it is the book's advancement, not creation, whatever the creation settings say) with the
  lowest pending level's steps: Heart Points (d4 added to her most only), Virtues (d20 each in the
  book's order, over the Virtue raises it by one, each roll against the Virtue as it then stands),
  the new ability, and the dice (shown done: her dice follow her level already). Its intro is a
  callout under the page's rail glyph and nothing on it is in italics, as on the Creation page (the
  user's pick of a live trial, 2026-12-06; The Princess sheet, Creation mode). A step is rolled
  once; only a GM clears one, which takes away exactly what it added (each step keeps its gain), so
  it can be rolled again. Done takes the level off `pending`, posts the steps' card and opens the
  next. **A level she has worked through stays worked** (the maintainer's ruling, 2026-12-03, after
  review #4): Done adds it to `levelUp.done`, and a GM who lowers her and raises her again opens only
  levels not in it, so no Heart Points or Virtue rolls are gained twice; a raise that opens none
  posts no card. The raise card is keyed by actor in the update's options (shared by a batch) and
  posted only by the tab that wrote it (the tab's mark, `scripts/tab-mark.mjs`, which the model's
  `_preUpdate` also puts in beside the raise, so a raise sent with `noHook`, which runs no pre-hook,
  still posts its card). A rolled step is looked at again after its dice (the GM and the owner may
  both press Roll) and its patch worked out from her data as it then is. Keys are deleted with
  core's `ForcedDeletion` operator, never the `-=key` form (deprecated from 14 until 16). Writes
  pass `pcSilent`: the cards tell them. The ability taken is
  `flags.pumpkin-coach.abilities[level] = { key, row, n }` (a level with none is her own Gift's
  ability of that number); the Gifts page and the print page show each level's ability from it,
  one of another Gift with that Gift's name above it. The book's optional rule on page 45 is the
  world setting `abundant-gifts`, shown as "Abilities from other Gifts" (off by default): with it,
  the ability step is a pick of her own Gift's next or another Gift's next (starting at its first);
  her Innate Abilities stay her own Gift's. The dashboard's Party page shows a pending level as a
  badge in the level cell. **The Game Master's starting level** (the user's ask, 2026-12-06: set the
  level a new Princess starts at, and lock levels from players): the restricted world setting
  `start-level`, "New Princesses start at level", 1 to 4, 1 by default, set on the dashboard's CharGen
  page (in the Character Creation settings until the user's ask of 2026-12-09). The
  book's note under its levelling table suggests starting a single-session game at level 2, so a
  higher start is the book's own advancement: she is made at level 1 and each level above it is
  gained as a level-up, its d4, d20s and ability rolled on the New level page. `CharacterData._preCreate`
  writes it through the pure `startLevelData`, which raises her from 1 by `levelChange`, so the rule
  stays in one place. Players could already not change a level (the select is the GM's, `_preUpdate`
  refuses anyone else's); creation was the lock's one gap, so **a player's new Princess always takes
  the starting level**, whatever level her data names, and a GM's takes it unless her data names a
  level above 1. A GM's copy or import keeps hers, level 1 too, with its pending and worked levels: core
  stamps a Duplicate's and a compendium import's source, and an Adventure's import keeps her id
  (`keepId`; Foundry review #13: a level 1 Princess copied came back raised). An Adventure's Princess is
  put back, not new, so she is not filed in the Party folder, a full party does not refuse her, and the
  window that asks how to make her does not open. No raise card
  at creation: her creation card tells her. **The New level page waits for Creation**: while she is
  in creation mode (the creation feature on) `canLevel` is false, because a step rolled again on the
  Creation page writes her Heart Points and Virtues over a level-up already rolled; the page opens by
  itself as the mode ends (the sheet's `#wasLeveling`). **Made at random, every level is rolled at
  once** (the user's ruling, 2026-12-07, after a Princess made at level 2 had to roll her level by hand
  and ended below full Heart Points): the generator (`createPrincess`) and core's Create Actor's
  Randomly Generate (`core-create.mjs`, after `rollRest`) call `rollStartLevels`, which rolls each
  pending level, lowest first, through the pure `rollLevels`: its d4 onto her most, its d20s against
  her Virtues as they then stand, and her own Gift's next ability (with Abilities from other Gifts on
  too: a random Princess makes no pick); then **her Heart Points are set to her new most**, since she
  starts the game whole, not hurt by a level gained in play. One silent write, then one level card
  per level, as Done posts it. A Princess made by hand keeps her levels pending for the New level page.
- **Curses, on every character** (the user's asks, 2026-12-03; `sheet/curse-view.mjs` pure,
  `sheet/curses.mjs`, the partial `templates/sheet/curses.hbs`). The core book's Curses table (the
  d12 on printed page 79, catalogued since the Rollers) is the GM's world table, found by the
  import's key. A character keeps **row numbers only**: `system.curses`, a `SetField` of each row's
  first number, in `vitals()` so a Princess and an NPC share it; every word shown (a tick's label,
  its tip, the chip's tip, the card) is the GM's row's, and a ticked number the table no longer has
  shows as "Curse N" so it can be unticked. The fold (`details[data-sync="curses"]`, closed until
  opened; "Curses (N)" while any is ticked) heads the **Special page**, and sits **under the Ailments
  on the NPC sheet** (the user's pick; it has no pages). **Open, one curse a row, its whole text
  under its tick; a tick's tooltip is only what the curse does, never its cause or its cure; closed,
  the ticked curses alone follow the fold as chips** (the user's asks, 2026-12-03; the chips are a
  sibling after the `details`, hidden by the stylesheet while it is open, so a toggle needs no
  render). The book marks neither cause nor cure the same way on every row, so the user chose, row by
  row, which sentences say what each curse does: the Curses spec's `effects` in the catalogue
  (`row: { of, keep }`, numbers only, structure like `ROW_MARKS`), applied by the pure `curseEffect`
  while the row still has `of` sentences (`sentences`: a stop before a capital; a dash or a semicolon
  does not split); a row the GM edited, or another printing, keeps every sentence but those opening
  with the word Cure. Its ticks have no `name`: a change handler
  (`bindCurseTicks`, the armor input's pattern) stops the event and writes the set, since a set
  behind same-named checkboxes in the form would be fragile. **The Cursed chip** (the user's pick of
  a chip on the Virtues page over a badge on the rail): after the Trauma panel in `.pc-states`,
  the curse's glyph (below), its tooltip naming the curses, a click (`openSpecial`, `data-always-live`)
  turning to the Special page with the fold open; on the NPC sheet a plain chip in the head. **Small on
  the Virtues page** (the user's pick of a live trial, 2026-12-04, over the chip in the head or an opening
  height of 906): the chips wrap to a line of their own under the panels, and at full size (36px, 10px
  gap) that line made the page scroll 8px at the 860 opening height, so there they are 28px tall with
  16px words, 6px under the panels, which leaves the page a few pixels of air. **Roll a random
  curse** (the user's reading of "a table of curses": the roll table already existed): the table's
  formula, the row found by its range alone, none in a gap (`rollOnTable` in
  `rulebook/world-rows.mjs`: the generator's own roll on a world table, which keeps the Roll for the
  card, so a player needs no permission on the table; an unreadable formula falls back to one die
  over the rows without the GM's notice), the row ticked with `pcSilent` (already on her, nothing
  written), and a `curse` roll card with the roll. A tick by hand is in the change log (`curse`
  entries, the GM's name kept in the entry). Not on the print page (not asked). **On the dashboard's
  Party page** (the maintainer's ask, 2026-12-04): each ticked curse is a chip after her Ailments in
  the same cell (headed "Ailments & Curses"), the curse's glyph and its name, dashed, what it does as
  its tooltip (`curseChips` in `sheet/curses.mjs`, the GM's rows looked up once for the party).
  **One glyph for a curse, the evil eye** (the user's pick, 2026-12-06, asked whether there were
  better icons than the skull and crossbones; Font Awesome's `fa-eye-evil`, shipped with Foundry, no
  art made): `CURSE_ICON` beside the curse code (`sheet/cursed.mjs`), read by every place a curse is
  shown, so they cannot drift apart: the sheets' Cursed chip and the fold's random curse, the Party
  chips (`curseIcon`), the curse and curse-shared cards and the roll cards' curse badges (the views'
  `icon`; the fold before them wore a plain skull), and a Mishap follow-up's curse button and card.
- **A curse never changes a roll; a cursed character's rolls say so** (the user's asks, 2026-12-05,
  after a Princess cursed with a curse that speaks of disadvantage rolled without it). The curses do
  different things, and few touch a roll, so the system applies none: **every card with a die
  wears the roller's badges**, her Ailments and curses at the roll, each with what it does as its
  tip. The cards with a die: Virtue test, d20, pool, Heart Dice, Gift Dice, attack, a thing's roll,
  spell, first aid, Picnic and a friend's Heart Die (`BADGE_CARDS` in `roll-cards.mjs`); the curse
  card itself and the cards with no die have none. **Badges, not a fold** (the user's ask and pick of
  a live trial, 2026-12-06: it was a closed `details`, "Cursed: …", with each curse's words inside, and
  showed no Ailment): a wrapping row in the Party page's chip look a size up on the card's ground
  (`templates/parts/chat-badges.hbs`, `badgesView`): each **Ailment** first, by its name, solid in the
  failure red with no glyph, its tip the sentence of the GM's Ailments table that says what it does
  (`ailmentTexts`, the sheet's Ailment tooltips' reading, its effect alone), else the system's own
  words for the Virtue it weighs on ("GRACE tests default to disadvantage."); then each **curse**,
  dashed, under the evil eye, its tip its tooltip's words (`curseEffect`), a name the table prints in
  capitals shown as a word ("Burnt Toast", `asWord`). Both are read once, when the card is made
  (`withBadges`: `ailing`, each Ailment's key and the table's sentence, '' while it is not built, so the
  card's facts hold only keys and the GM's words; `cursed` from `cursesOn` in `sheet/cursed.mjs`, the
  dashboard chips' reading, with a row the table lacks kept by its number and no name, so each reader's
  client names it "Curse N" in their own language; Foundry review #7), and kept in the card's facts, so a card stays as it was rolled after an
  Ailment or a curse ends; an NPC's rolls carry them too (they have both). A Picnic that ends her
  Ailments is posted after they end, so its card shows none. A card posted before the Ailments were
  kept shows its curses as badges. The Ailments are shown whatever the Damage and Wounds switch says:
  they are her state, as the curses are, not a change to the roll.
- **A curse shown in the chat** (the user's ask, 2026-12-05: "Can players or GMs share a curse's
  text?"): a ticked curse has a speech button at the right of its row in the fold, for her owner and
  the GM (`curseShare`, both sheets; outside the tick's label, so a click never flips it), and the
  GM clicks a curse chip on the dashboard's Party page (the chips are buttons now). Either posts the
  `curse-shared` card, the curse's name and whole text from the GM's table, spoken as her, at the
  poster's message mode (`postCurse` in `sheet/curses.mjs`; only a curse ticked on her, only while the
  table has its row).
- **The Party folder is there by default** (the maintainer's ask, 2026-12-04; `ensurePartyFolder`
  and `fileNewPrincess` in `dashboard/party.mjs`): at `ready` the active GM who may write settings
  makes it (the system's flagged folder) unless the world has one, and marks the world
  (`party-folder-made`, an internal world record), so a Party folder the GM deletes is not made again
  (the dashboard still offers to). In `preCreateActor`, a Princess with no folder chosen, not bound
  for a compendium, is put in it: core's Create Actor, the generator and a blank Princess alike. Its
  Princesses are kept unlike one another in Gift, first name, godmother and realm (A unique party, in
  The generator).
- **Create Actor's Random Monster** (the maintainer's ask, 2026-12-03; `monsters/monster-maker.mjs`
  pure, `monsters/random-monster.mjs`). A monster is another character who is no Princess (the
  maintainer's ruling), so the type `randomMonster` (model `NpcData`, label "Random Monster", allowed
  in the book check by hash with the maintainer's say-so) is **never stored**: its `preCreateActor`
  returns false and an `npc` is made in its place from the core book's Monster Maker (printed page
  78, its seven tables `Monster Maker 1` to `7`, drawn with `worldServices().draw`): the name from
  the first two, notes of the attack and of its lair (tables 3 and 4), what it wants (5) and its lore
  (7) under the system's own labels, an attack from table 6 as a weapon item (`characterData`, the
  books' built monsters' path, its picture and labels from world-actors.mjs: `characterImg`,
  `characterWords`), an icon by plain words, an unlinked token, the flag
  `randomMonster`, its sheet opened. **The page leaves the numbers blank, so the system rolls its
  own** (the maintainer's ruling, 2026-12-03), fitted to the spread of the book's 24 monsters:
  `MONSTER_DICE`, Heart Points 2d6, SAVE 2d6+3, Armor d4−1 (0 to 3, the book's range for a monster),
  and a damage die by a d6 over d4, d6, d6, d8, d10, d12. The dialog's folder is kept, and a name
  typed there (core's default name gives way to the rolled one). **Core's Create Actor dialog renders
  the sheet of what `create` returns** (review #5: the hook alone made it return nothing, and the
  dialog stuck with a TypeError), so `PumpkinActor.create` makes the character and returns it, and
  `PumpkinActor.createDialog` offers the type only for the world and only while every Monster Maker
  table is built. Made another way (the API, `Actor.create`) with a table not built: the GM is told
  which, and nothing is made.
- **Consumables have uses, not quantities, Air Bladder's way** (user, 2026-12-01: "uses no
  quantities for consumable things"; Air Bladder's Torch, Rations, Candle and Oil Can carry
  `uses`, its lantern none). A light's fuel or a food (`sheet/uses-rules.mjs usesOf`) shows its
  uses on its Purse row as Air Bladder's filled and hollow circles in the quantity column (ten at
  most, else "value/max"), with Air Bladder's - and + among the row's controls, one at a time
  (`#useQueue`). The uses are the module's flag `flags.pumpkin-coach.uses` ({ value, max }; the
  system has no field); until one is spent they are all there, counted from the name: a leading
  number (as the starting kit writes its lights and food), else the book's bundle for one inventory
  space (torches 4, candles 8, lamp oil 4, meals 6, core page 49). A consumable is never stacked by
  the market or a gift (each one is a thing of its own, its uses with it; the user's ruling, 2026-12-01:
  buying a bundle adds a new row, never refills a spent one); the print page shows
  "value/max"; the change log tells a use spent or restored. There is no bundle rollover: Air
  Bladder's spends a quantity when the uses run out, and here there is no quantity.
  **The count dialog** (user, 2026-12-01; `scripts/sheet/count-dialog.mjs`,
  `uses-rules.mjs countPatch`): a click on a row's quantity or uses (editors only; never a weapon's,
  armor's or coins', whose quantity is the item sheet's) sets uses left and most uses (1 to 99), or
  turns uses off for a quantity (`uses.off`, which beats the name's bundle), or gives uses to any
  other thing: the book bundles arrows with torches and food. **Spent** (no use left): the row
  fades, wears a Spent chip, and Throw away (core's delete dialog) takes the -'s place; + still
  restores. Never deleted by itself: the book says nothing of an empty bundle, and a thing vanishing
  would surprise a player.
- **Everything the sheet makes wears the Princess's theme** (user, 2026-12-01: "apply the css and
  colors to everything that is produced by the character sheet"; `scripts/sheet/theme.mjs`): its
  dialogs (`dialogClasses`: the Virtue and attack dialogs, the dice counts, the pickers, the give
  confirm, the item delete, the hotbar question, the portrait picker) and the market window
  (`dressElement`, by the Princess it shops for) wear `pc-themed pc-theme-<theme>` with core's
  light scheme (`themed theme-light`, so core's fields read on the paper): the accent on the frame
  and title bar, the title in the display face, the sheet's paper and ink, buttons washed in the
  accent; the module's chat cards (rolls, attack, items, offers, the change log, the creation card)
  wear their speaker's theme, put on at every render (`themeChatCard` in `renderChatMessageHTML`),
  so a card follows a theme changed later. The print page stays ink on white, for paper. The
  theme's colours are one block for all of them in `princess-sheet.css`. **Goth, the fifth theme
  and the one dark one, is last in the list** (the user's ask and pick of a live trial, 2026-12-08,
  the Silver of four palettes: Charcoal, Silver, Plum and Oxblood): black paper (core's parchment
  under a dark veil, so its grain still shows), light gray ink, gray frames and silver edges, and
  lighter success, failure and warning tones. It sets again every colour the light themes share, the
  Mishap's green box in the chat, the links and core's scrollbars (gray, not the dark scheme's
  crimson) among them, and its themed windows wear core's dark
  scheme in place of the light one (`schemeOf`), so core's fields read on the black paper.
  **Every theme was then checked in both of core's schemes, for the windows and the interface**
  (the user's report of unreadable Goth cards, 2026-12-08), by a contrast sweep of the sheet's pages,
  the dialogs, the dashboard's pages, the market, an item sheet and the chat cards. It found three
  faults, fixed: a card class (`pc-card`) inside the sheet restarted the theme's colours, so the
  Gifts page's ability cards wore the first theme in every other (dark ink on Goth); a chat card's
  buttons took core's colours, which follow the interface's scheme (dark words on Goth), and now
  wear the theme's, as a themed window's do; and the amber warning text was 3.3:1 on the parchment
  (now #7d5512, 4.6:1). A second sweep found the creation card's dice line and notes on core's
  colours too (dark gray on Goth); they take the theme's soft ink and warning tone. The market's warning text and the dashboard's
  level badge take `--pc-warn`; the import's kept status and the generator's warning wore core's
  scheme, #7d5512 on its light one and core's amber on its dark one (Foundry review #9), until both
  windows were themed whole (Every window in a theme, below), where they take `--pc-warn`. The sheet
  probe opens her Virtue test's dialog while Goth is picked and reads it as drawn (`theme-dark`,
  `pc-theme-goth`, light ink on a dark ground), then the card it posts (Foundry review #9: it had
  read what `dialogClasses()` returns). In Goth a dice count's dice are drawn in the silver
  edge, the gray accent being too dim on the black. Left as they are: the pink theme's ink on its
  accent (title bars, the rail, filled buttons) at 4.46:1, a hair under 4.5. In the foot the Theme
  select keeps its whole width (it ran under the notice, which now wraps to three lines). A themed
  dialog's checkbox is the sheet's own (a square in the accent, an ink tick), not core's: core's box
  in the light scheme draws its tick layer over its box layer, which showed as two ticks in the Rest
  and Picnic dialogs (the user's report and pick of a live trial, 2026-12-05). **A dialog's opening
  message is a callout** (the user's ask, the pages' "or dialog boxes", and pick of a live trial, 2026-12-06):
  the Innate Abilities' card look (2px accent border, 6px radius, the soft ground, 15px upright in
  the full ink), led by the glyph its action wears on the sheet, built by one helper, `dialogLead`
  (`sheet/theme.mjs`, which escapes the words), so the dialogs cannot drift apart: the d20 for a
  Virtue test, a SAVE, the plain d20, an attack and the hotbar question; Rest's bed, Picnic's
  sandwich, first aid's kit, the goodie's cookie, Creation's wand for the new Princess's how-to, and
  the Damage page's burst for the Apply picker's "who takes it". A test's callout opens with
  "Testing {Virtue} against {value}:" in bold (the user's ask from a screenshot of the Grace test, and
  pick of a mock-up, 2026-12-10): `dialogLead`'s `lead`, the rules after it plain on the same lines, two
  language keys (`Roll.VirtueAskLead`, `Roll.VirtueAskRules`). Only the Virtue and SAVE tests (their pick:
  Rest, Picnic and First Aid, which also open with a phrase and a colon, are left as they were).
  An Ailment's warning sits under it on its own strip (Damage and Wounds). The same `pc-callout`
  leads the Creation and New level pages and the dashboard's Your tables (its tab's glyph) and Party
  foot (an open folder). The dashboard's confirms wear the dashboard's own theme
  (`themedDialogClasses(dashboardTheme())`; The Game Master's dashboard).
- **A thing from her Gift wears a Gift chip** (user, 2026-12-01): on its Purse row, after its
  name, a small chip saying Gift, for an item whose `flags.pumpkin-coach.source` is `gift` (the
  creation step that dealt the Gift's items). Bought, given or hand-made things wear none. **The
  name line's chips wrap** (the maintainer's ask, 2026-12-04: a magic thing's "0 of 2" crowded its
  name): `.pc-item-name` wraps, and the chips (a thing's Gift Dice, Spent, Gift, a goodie's sum) drop
  to a second line only when the name needs the room, and the row grows from its 29px. **The name is
  never cut short**: one too long for its line wraps beside its picture, its line keeping room for the
  picture and the share button (`max-width` on `.pc-item-title`; the maintainer's report, 2026-12-04:
  a long kit name, ellipsized only past its whole cell, fell to a line of its own under its picture
  and its Gift chip to a third, since the wrapping line broke before the name could shrink). A name
  that is a button (a thing with a description) takes the text's height, not a button's 28px.
- **A thing's description opens under its Purse row** (user, 2026-12-03): a thing whose
  `system.description` holds text has its name as a button (`itemDescribe`, open to anyone who sees
  her) that glows as the row is hovered (the Mishaps head's glow) and opens the enriched description
  on the line under the row, a sibling named by `data-page-of` (as the page folds, so core's sort
  counts each thing once). The open ones are this window's own (`#openDesc`), kept across renders;
  opening is in place, no render. The weapons and armor creation and the market deal carry the
  book's text; armor from a row of armor and a shield, which has none, takes its class's text from
  the first row that gives it (`armorText`, chargen/rules.mjs). An armor's or a shield's description
  ends with the Armor it gives, so a shield with no words of its own has one too (The Armor line).
- **The portrait picker is Air Bladder's, with the GM's folder as its one gallery** (user,
  2026-12-01: "the same portrait picker mechanism that Air Bladder has"; Air Bladder's shipped
  galleries were left out by the user's pick, so the module ships no portraits). Ported from Air
  Bladder's `art-picker.js` and its custom-portrait helpers (`scripts/portraits/`): the world
  setting `portrait-folder` (default `pumpkin-coach-portraits` at the data root, never inside the
  module) and its cache `portrait-list`, written only by the active GM, on login and from the
  picker's Refresh (a breadth-first scan, 200 folders and six levels at most), so a player who may
  not browse files still sees the pictures; the picker, a dialog beside the sheet with the loose
  pictures, a tile per subfolder, a picture's address and core's file picker for a user allowed
  to browse; the portrait's click and Air Bladder's list button open it, and its die (shown only in
  creation mode, below) rolls one from the current picture's own subfolder of the GM's folder, and
  one of Lydia Comer's gallery from any other picture (the user's answer, 2026-12-15). A pick sets the
  prototype token's picture too, and her placed tokens still wearing the old one (Air Bladder's
  `_setPortrait`; the GM's pictures are their own tokens). Not ported: Air Bladder's reserved
  category folders. **Portraits in creation** (the maintainer's ask, 2026-12-04;
  `portraits/set-portrait.mjs`, shared by the sheet, its Creation page and the generator): a Princess
  made at random (the generator, `createPrincess`, and Randomly Generate, `rollRest`) gets a portrait
  while hers is still Foundry's default, **from Lydia Comer's gallery alone** (the user's ask,
  2026-12-15: "randomly generated princesss should only draw random portraits from the lydia comer
  folder"; it had been the die's pool, which was the GM's folder once that held any picture). The die
  and the generator share one rule (`diePool`, gallery.mjs): the current picture's subfolder while it is
  one of the GM's, else the gallery, and a Princess made at random has no picture yet. The Creation page starts with a strip of
  thumbnails, the gallery then the GM's folder's loose pictures (`portraitStrip`), a click setting
  it, and More… opening the picker; **the die on the portrait shows only in creation mode**. **The
  strip shows her picture** (the maintainer's ask, 2026-12-04: one picked from a subfolder, by
  address or by Browse showed nowhere): one that is none of the strip's comes first, selected
  (`withCurrent`), unless it is core's default icon; the picked thumbnail is scrolled into view
  after each render, moving the strip as little as it can (`stripScroll`), and the strip keeps its
  place across renders (the part's `scrollable`). **Her portrait beside the strip** (the maintainer's
  pick, 2026-12-04, of three live trials: 112px beside the strip, 128px above it, the head shown on
  Creation): the head is hidden on the Creation page, so a 112px copy of her portrait, in the head's
  frame and with its die and list corner buttons, stands left of the strip; the strip keeps its
  height. Its die has no `pc-portrait-roll` class, which names the head's alone. **In One-Shot Character Mode a
  portrait another Princess of the party has is taken** (the user's ask, 2026-12-10; A unique party):
  greyed and marked in the picker and the strip, refused when typed or browsed to, skipped by the die.
- **The game-icons gallery** (the maintainer's ask, 2026-12-14: all of Base Knavery's game-icons,
  restyled as the ones here; the picks of a mock-up page, the same day): Base Knavery's selection,
  2011 game-icons.net icons in 39 category folders under `art/game-icons/`, beside the characters'
  icons, which stay where they are (`icons.json`, the import and the pile point at them).
  - **Restyled, not redrawn.** `tools/dev/import-game-icons.mjs <its art/game-icons folder>` checks
    that each source file is exactly the black square and one white figure (it refuses any other),
    and writes the figure's path as it is, in the ink `#332828`, with no ground and an explicit
    width and height of 512: the form of the characters' icons. It writes `manifest.json`
    (`{categories: [{key, names}]}`, Base Knavery's shape) and the gallery's part of `CREDITS.md`
    (file, artist, the icon's page on game-icons.net), kept apart from the hand-written part, so a
    re-run gives the same files. Base Knavery's column of icon titles is left out: as names in
    title case they match entry names the books set. The one icon Base Knavery credits to the site
    alone is credited as game-icons.net credits it, to various artists, with its own page. A path
    whose numbers run together like a private network's address gets a space where a reader
    splits them anyway (the same drawing), so the private check needs no exception for it. Two
    words of the private-names list are file names here (an armor piece and a creature),
    allowed by hash with the maintainer's say-so.
  - **In the portrait picker, at its foot** (pick B of three: between the gallery and the GM's own,
    after the GM's own, or Base Knavery's tabs): after Lydia Comer's gallery and the GM's folder,
    before a picture's address, headed like the gallery with its source and licence. A tile per
    category, faced with its first icon (Base Knavery's), opens its icons in the tiles' place;
    Back, naming the category, returns. The drill is the GM's subfolders' (`wireDrill`, picker.mjs),
    and an icon is a picture like any other: her token wears it too, and in One-Shot Character
    Mode one another Princess has is taken. The categories' names are in the language file
    (`Portrait.IconFolder`), Base Knavery's words. The picker offers them to a Princess and, since
    2026-12-15, to anyone else on the plain sheet (below; the item and pile sheets keep core's file
    picker), and **the die never rolls an icon** (its pool is the gallery or the GM's folder; Base
    Knavery's die skips its icons too), nor does the Creation page's strip offer them.
  - **A switch** (pick yes): `portrait-icons`, a world setting in the Character Creation window
    beside the portrait folder, on by default (Base Knavery's gallery switches); off, no one sees
    the section.
  - **On Goth, each icon sits on a tile of the light themes' parchment** (pick G2 of three: as
    they are, a tile, drawn light): the icons are in the light themes' ink, which hardly shows on
    Goth's black paper. A rule on any `img` whose address is under `pumpkin-coach/art/game-icons/`
    in a Goth window gives it the tile: the picker, a portrait on the sheet, a card. The files stay
    as they are, so a token on the map is unchanged. Drawing them light (G3) was passed over: it
    changes their colour, which the ask kept.
- **Anyone who is not a Princess has her portrait picker** (the user's ask, 2026-12-15: "the same
  portrait picker that princesses use - with the addition of game-icons.net"). The plain sheet's
  picture (`npc-sheet.mjs`, `editPortrait`) opens `pickPortrait`, the whole of it: Lydia Comer's
  gallery, the GM's folder, the game-icons, an address and Browse. A pick goes through `setPortrait`,
  so the prototype token follows (a gallery portrait's round token, any other picture as itself), and
  a token's own sheet changes that token alone. The click alone opens it (the user's pick: no list
  button in its corner, as the 64px picture has no room), and it has no die. Nothing is taken: the
  One-Shot party's pictures bind Princesses only. The item and pile sheets keep core's file picker:
  they are no characters.
- **Show to all** (the user's ask, 2026-12-15: Base Knavery's, "check the base-knavery project for
  details"; its words since 2026-12-12, an eye and "Show to all" under every sheet's portrait;
  `portraits/show.mjs`, ported whole from its `art.js` `showPortrait`). Under a Princess's portrait and
  under anyone else's picture, for the Game Master on any sheet and an owner on theirs (the user's
  answer: as Base Knavery), never while the picture is core's blank one (`mayShowPortrait`). **Its
  place** (picks A and A of mock-ups on the real sheets, over B under her Gift and C a framed
  button, and over an eye alone or a button under the 64px picture): Base Knavery's small muted
  words with an eye, centred right under her portrait, above her Gift, and under the plain sheet's
  picture a size smaller (`.pc-doc-portrait`); a button reset to text, glowing under the pointer,
  live on a locked sheet (`data-always-live`). A click
  opens the portrait on every other user's screen in core's `ImagePopout` and tells the one who clicked
  it was shown. Each client checks the asker: a player's show counts only for a character they own, and
  shows that character's own picture, never a path from the message; a Game Master's falls back to the
  path sent when the character is not found there. A picture shown again brings its window forward, no
  second one.
  **Over a user query, not Base Knavery's socket, on purpose**: the system has no socket, its other
  shows (a table, a Rulebook page) are user queries, the server says who asked, and core's own
  `shareImage` relay drops a plain Player's (Base Knavery's reason for its own channel). Players hold
  core's Query Users by default; one whose role lacks it is told so (`Portrait.NoQuery`), as giving is.
  It keeps `system.json` as it was.
  **It asks first** (the user's ask, 2026-12-18: "the show to all button should prompt for confirmation", with
  a tick box that "when unchecked, reveals the name of the character in the title bar of the portrait"; "By
  default the character name should not be revealed", "wherever the "Show to all" button appears"; picks A
  and A of mock-ups, the filled button and the shown window as recommended, left unanswered): a confirm in the picture's theme (`askShowPortrait`), the question in a callout and
  "Hide the name" under it, ticked; Show to all is its filled default, unlike the confirms that guard what
  cannot be taken back. The name is the shown window's title only when the box was unticked, and then for
  everyone, whoever may see the sheet; ticked, for no one. That replaced the first rule (the name for a viewer
  who could see the sheet, Limited). A picture shown again with the name hidden or revealed this time opens
  again so. `showPortrait` alone, with no confirm, is for code and the probes.
  **On everything with a picture** (the user's ask, 2026-12-16: "items, spells - everything that has a portrait or
  token needs the "Show to All" button that Princesses and other Characters have"): the sheet of a thing, a
  feature, a spell and an Item Pile have it in the same place, by the same rules (the NPC, item and pile sheets
  share its action, `plain-sheet.mjs`, and all four its button, `templates/parts/show-portrait.hbs`). The owner of an
  item someone carries is the owner of who carries it; its window
  wears the theme of who carries it, else the viewer's. An item's blank picture is core's bag, so a
  thing built from the rulebook, which has no picture in the book, gets the button once it is given one.
- **Special Abilities above her level are folded away** (user, 2026-11-30): on the Gifts page in a
  closed `<details data-sync>` ("N more at higher levels"), core keeping its open state over a
  render; the print page leaves them out (the user's ruling, 2026-12-08).
- **The change log** (user, 2026-11-30, Air Bladder's ported; `scripts/changelog/`): a change a user
  makes to a Princess (Heart Points and their maximum, the Virtues, Armor, Level, the Ailment,
  Trauma, Heart Dice and Gift Dice ticks, things added or taken away, a thing's quantity or name;
  the user's pick, never story text, descriptions or the list's order) is told in a chat card
  whispered to the GMs and her owners (the user's ruling, 2026-12-04: not to a player who may only
  see her; it was Observer or better until then). Only the client that made the change posts, so a
  change is told once: **the very tab**, by a mark its pre-hooks put in the operation's options
  (`scripts/tab-mark.mjs`; review #5: another tab of the same user receives the same options and the
  same `userId`, so a user logged in twice posted every card twice; encumbrance, core's Create Actor
  dialog and the level raise's card use the same mark); writes in the same moment make one card. The
  module's own writes that post cards of their own (creation mode, the market, giving) pass
  `{ pcSilent: true }`. Giving's direct move between two actors the user owns (`moveItem`) posts no card
  of its own, so a Princess's side is told by her change log, as any thing added or taken away; a pile's
  side stays silent, as `moveOntoPile`'s does (Foundry review #10: both sides were silent). The card's entries are data in its flag and each reader's card is written
  again in the reader's language; no roll is attached. One switch, `change-log` (world, on by
  default).
- **Roll cards are in each reader's language** (the user's ruling, 2026-12-01, after Foundry review
  #2; `scripts/sheet/roll-cards.mjs`): a Virtue test, d20, pool, Heart Dice, Gift Dice, attack or
  item roll keeps its facts in `flags.pumpkin-coach.card` (`{ name, data }`: the template and keys
  and numbers, never words), and every client draws the card again from its template as the
  message renders (`renderChatMessageHTML`, before the theme), the templates loaded at `init` so the
  redraw is synchronous. A Mishap's words are the GM's table's and stay as written; a weapon's or
  item's name is its own. The flavor written at roll time, in the roller's language, is what a
  client without the module sees. The item card's Roll button is relabelled the same way. **The
  creation card and the market note too** (the user's ask, the same day): the card keeps its steps'
  facts (step keys, the dice, the GM's tables' words, skipped steps' notes as keys) and whether it is
  creation mode's, the note whether she bought or took, the item and the cost; `noteLine` is the one
  wording of a skipped step for the card and the warning.
- **The pop-out is core's detach** (2026-11-30; `scripts/sheet/popout.mjs`): a title bar button runs
  core's own `detach` action (the title bar menu's Detach entry goes, being its double; Attach
  stays), and the `sheet-popout` client setting pops a sheet out as it opens. A browser may refuse a
  window no click asked for: core says so, the sheet stays, and the module says once a session where
  the setting is. Every dialog the sheet opens passes `dialogBesideOf(this)` (`host-window.mjs`), so
  it lands in the sheet's window: a `DialogV2` helper (`wait`, `confirm`, `prompt`, `input`, and
  `Document#deleteDialog` over `confirm`) takes render options as its `renderOptions`, and a
  `window.windowId` put in its config is ignored without a word (found in the browser, 2026-11-30).
  A sheet rendered directly takes `besideOf(this)` as its render options.
  **A DialogV2 button's callback never returns null or undefined for "nothing"**: core answers it
  with the button's action (`dialog.mjs`, `callback() ?? button.action`), so a Cancel returning null
  came back as the word 'cancel' (2026-12-01: the picker's Cancel rolled a creation step at random,
  the count dialog's set a quantity of 0). Return false, and read a result by its type. The picker
  (`pick-dialog.mjs`) answers only with a row the user can see (Foundry review #6). A filter that
  hides every row turns Choose off, and with it Enter in the filter box, since a disabled default
  button submits nothing. A hidden row's tick passes to the first row shown, and comes back with its
  row when the filter is cleared. Giving's picker and the Level up picker have no dice entry, so the
  filter could hide every row there.
- **The windows the sheet opens are its children** (Foundry review #2, 2026-12-01; `openFrom` in
  `host-window.mjs`): the market, the import window, the welcome, the portrait picker, and the file
  picker the portrait picker opens are rendered through core's `renderChild`, so they open in the
  sheet's browser window and move with it. A file picker browses before its first render, as core's
  own input does (until it has, its render drops the window option); a window open in a popped-out
  sheet comes back to the game window when it is opened from there (core's attach) (review #3). Core moves an already open window between browser
  windows without drawing it again (`#move` skips `_prepareContext`), so `openFrom` draws a moved
  window afresh: the market may have been opened for another Princess. The welcome and the guide
  open each other, and the import window, as plain windows, never as children: a pair of windows
  each the other's child would close each other, and a window opened from the welcome would close
  with it in a detached window. The sheet's `DialogV2.wait` helpers stay `dialogBesideOf` (they
  are answered and gone).
- **Cards are whispered within core's whisper rule** (Foundry review #2, 2026-12-01;
  `scripts/whisper.mjs`): core refuses a whispered message from a user whose role lacks
  `MESSAGE_WHISPER` unless every recipient is a GM or the user, so the creation card, the level-up
  card, the market's note and the change log's card go to the GMs and the user alone for such a
  user. The user is always a recipient (an empty whisper list is a public message). All four are
  addressed to the GMs and her owners by one function, `whisperToOwners` (`whisper.mjs`), and the
  three the Princess speaks (the creation card, the level-up card, the market's note) are posted by
  `whisperCard` (`sheet/roll-cards.mjs`), so who receives them is changed in one place
  (2026-12-04). A card refused anyway never
  reads as the work failing: the Princess, the step or the purchase is already written, so the
  refusal goes to the console.
- **One creation step at a time per Princess** (Foundry review #2, 2026-12-01; `scripts/serial.mjs`):
  `applyField`, `rollRest` and `changeGift` queue by the actor's uuid, since each reads the record,
  rolls and writes items and record in turn; two at once (a double click) duplicated items. The
  generator's Create and Blank ignore a second submit while the first runs. Inside that queue, a step
  waits in the one queue new Princesses are made in on that client (`MAKING`, A unique party below).
- **The Game Master's dashboard** (user, 2026-12-01: "model it after the warden dashboard and party
  sheet in Air Bladder", no calendar; `scripts/dashboard/`). Air Bladder's Warden's Dashboard ported:
  one window (`dashboard-app.mjs`), GM only (`openDashboard` refuses anyone else), opened by **the
  dashboard's button**: Base Knavery's, ported whole with the crown for its clipboard (the user's ask,
  2026-12-15), a square of 1.6 times core's control size with 8px corners and a shadow, prepended to
  core's `#ui-left-column-1`, in the column's flow before the scene controls, so they move down for it
  rather than being covered (`placeDashboardButton`, id-guarded, on `renderSceneControls` and `ready`; the
  `dashboard` world setting is its switch, and off it is removed). It has no label, so its name, "Game
  Master's Dashboard", is its tooltip, shown to its right, and its label (the user's ask the same day).
  It wears the GM's dashboard theme, re-dressed when it changes (`refreshDashboardTheme`). It is the only
  door: a labelled button atop `#ui-left-column-2`, Air Bladder's place, until then. Its pages (Party,
  CharGen, Tables and, with Damage and Wounds on, Damage) on the sheet's rail (`templates/sheet/tab-rail.hbs`, the window wearing `pc-sheet` for the rail and paper),
  each page a part and a tab of the `page` group, each with its own size (`PAGE_SIZE`); it pops out
  like the sheet. Two tab groups, so `_prepareContext` prepares both. **Its title names the open
  page**, "Game Master's Dashboard: CharGen" (the user's ask, 2026-12-10; `Dashboard.TitleOf`):
  `get title()` reads the `page` group, and a page turn, which draws nothing, sets the title bar
  itself (core titles a window from its render options on the first render only) and, popped out,
  that browser window's title, which core set as it left. **Each page opens whole** (the user's ask,
  2026-12-10: "Make sure that this window is sized so that it open fully expanded and everything is
  readable"; asked whether every time or only the first time in a session, they picked every time): as the window
  opens, as a page is shown, as it comes back from a browser window of its own and as its button
  brings it forward, `fitPage` adds what the page's scroller hides to the window's height (two px more
  for rounding). Core's `setPosition` keeps a window on the screen, moving it up and stopping it at the
  screen's height, where the arrow takes over (A page with more below says so, above). It never
  shrinks a page below its `PAGE_SIZE`, and a window just opened stays centred, as core placed it; it
  is grown in `openDashboard`, after the render, since core places a window only once its first
  render's `_onRender` has run. **A size the GM gives a page by hand is kept** for the session and
  that page is grown no more: a drag of core's resize handle (`.window-resize-handle`) that changes
  the size, read on its `pointerup` or lost capture, is the only thing written to `pageSizes`; a page
  turn no longer keeps the size it leaves, nor does popping out, so a page left at its fitted size is
  fitted again next time.
  **Its theme is the GM's own** (the user's question, where the dashboard's theme is changed, and pick
  of a live trial, 2026-12-06: a foot under every page): the sheet's Theme select (`pc-select-field
  pc-theme-field`, the sheet's five themes and their names) in the `foot` part, under every page on a
  paper strip ruled in the accent; kept in the user setting `dashboard-theme` (each GM their own, out
  of the settings window since the select is its one control), worn as the sheet's `data-theme` in
  `_onRender`, as it is picked and when the setting changes (`applyTheme`, nothing drawn again), and
  again as the window moves to or from a browser window of its own. It was always the default
  before. The confirms it opens (the bulk asks, Pluck Points' unlock, the Party folder) wear it too.
  Each page's own context (the Tables page's panels, the rolls' visibility choices and the Rulebook
  fold; the Damage page's ticks) is built only when the render draws its part (`options.parts`),
  still in `_prepareContext`, so the Rulebook read ends before core marks the window as rendering
  (the refresh hooks skip a window that is not rendered) and a Party redraw neither reads the
  Rulebook pack nor rebuilds the tables (2026-12-05; Air Bladder builds its panels in
  `_prepareContext`, on every render). **Party** (`party.mjs`, `templates/dashboard/party.hbs`): the
  roster is the Actors folder named Party (the user's pick of Air Bladder's way), the module's
  flagged folder first, then one named Party; when Princesses with a player are outside it, the page
  offers to make or fill it (asks once, naming them). **The page's foot is a reminder** (the user's
  ask, 2026-12-06: not in italics), always, after the table or the empty line: only Princesses in the
  folder appear here, by the folder's own name ("Party" when there is none yet), and how to drag one
  in; upright, so outside `pc-hint`, in the callout (`pc-callout`, led by an open folder). Rows in the marching order (the internal world
  setting `party-marching-order`, ids leader first; a stale id is skipped), dragged to reorder; an
  item dropped on a row is copied to her. Every cell reads what her sheet shows; Carried is her load
  as the sheet counts it (things and spells, `encumbrance.mjs`) of double her RESOLVE, amber past
  her RESOLVE and red past double, as the sheet's Purse shows it since encumbrance (2026-12-04; it
  was amber only at double). Colour does the warning: red at no Heart Points, no dice
  left, no meals, no light uses, any Trauma; amber below her most Heart Points. **A hurt Princess's
  Heart Points wear a red burst** before the numbers (the user's ask, 2026-12-06; a splotch was picked
  then from a live trial, and on 2026-12-08 the user asked for `fa-burst`, the mark of the cards' Apply
  damage and the sheet's Attack, so every hurt and damage mark is one icon): in the failure red, its
  tip and label "Hurt: 3 of 6 Heart Points" (`isHurt` in `rows.mjs`, below her most; nothing at her
  most). **A Gift's cell has the Gift's introduction as its tip** (the user's ask, 2026-12-08;
  `giftTip`), the words the Gift picker's panel shows, from the GM's Gifts table: a Gift not built from
  the books has none. Air Bladder's party sheet has no tip on its background column, so this is new.
  **Her Fairy Godmother is a wand column after the Gift** (the user's pick of three suggestions,
  2026-12-15, after looking for her on the GM's party view): the head a wand whose tip is "Fairy
  Godmother", each cell the same wand in the mark ink with her Fairy Godmother as plain text (`plainText`,
  tags dropped) for its tip and label; empty when she has none. A narrow icon column, as the Heart and
  Gift Dice columns are, since her words are a sentence that would widen the table.
  **Players may create Princesses, turned on, opens each player's Actors tab with the Party folder
  unfolded** (the user's ask, 2026-12-09: this is how they start a session's creation; a separate
  button to open the tab was built and then dropped at their word: no other button). The
  player-chargen setting's onChange runs on every connected client, so each player's Foundry does it
  for itself, from the Party page's switch or the settings alike (`openActorsForPlayer`,
  party-tools.mjs): core's `SidebarTab#activate`: on the sidebar's directory, the sidebar turned to Actors
  and expanded; with the player's Actors directory popped out, that popout's own `activate`, which brings it
  forward and leaves the sidebar alone (Foundry review #10: `ui.actors` is the sidebar's instance, whose
  `activate` never raises the popout; core's render of it draws the popout too, so the folder shows unfolded
  there), and the Party folder and any folder above it recorded in `game.folders._expanded`
  before the directory draws again. That record is core's own state with an underscore, used on
  purpose: core has no call to unfold a folder, and its own toggle writes the same record. A GM's
  Foundry is left alone, as is everyone's while Create a Princess is off; turned off, nothing opens.
  **Place the party on this scene** (the user's ask, 2026-12-09; `placeParty`): a token for everyone
  in the Party folder, the Princesses in marching order and then the folder's others by name, on the
  scene the GM is viewing, as Air Bladder's encounter roller places its monsters (`spawnTokens`,
  `clusterOffset`, ported into `cluster.mjs`): each actor's own token from `Actor#getTokenDocument`
  (so a Princess's stays linked to her, nothing forced as the encounters force unlinked neutral
  copies), on the level viewed and its floor, in one create. **Near the top right of the screen** (the
  user's ask, 2026-12-10: "near the top right of the screen instead of the dead center"; it was a
  cluster round the middle of the view): the marching leader's token stands with its top-right corner
  at the view's top right, left of the sidebar (collapsed, its strip of tabs) and 24 pixels in, turned
  into the scene's pixels by core's `canvasCoordinatesFromClient`, held inside the scene's rectangle so
  a view zoomed out past its edge keeps the party on the scene (`cornerAnchor`); the rest grow from that
  corner, ring by ring, left and down (`cornerOffset`), so the whole party is on screen.
  Anyone with a token on the scene already is left where they stand, and, one change from Air
  Bladder's, a cell another token stands on is passed over (`freeCells`); on a gridless scene, which has no
  cells (core's offset there is the pixel itself), a square of the grid's size overlapping a token already
  there (`overlapsToken`; Foundry review #10: tokens had been stacked). The notice says how many were
  placed and how many were there. `dev:party` checks both. **Players may shop** (the user's ask,
  2026-12-10: a toggle on the Party page "same style used for toggles on CharGen sheet" to show and
  hide the Marketplace button, which "should open everyone's actors tab" when turned on, as players'
  creation does; on the Party page only, the user's pick): the `player-market` setting, moved out of
  the Items and Sharing menu into `DASHBOARD_SETTINGS`, as a `pc-switch` titled by the setting's name
  after Place (`togglePlayerMarket`, `#whileDisabled`). It is the players' button only: the GM's
  follows the Marketplace setting, unchanged (the user's pick). Its tip is the setting's hint, on its
  wrapper, so a greyed switch still says why (the Marketplace off, `MarketOffTip`). Turned on, the
  setting's `onChange` runs `openActorsForPlayer(on, market)` on every client, the opener gated on the
  feature its button belongs to; the Marketplace's own change redraws the page, so the switch follows.
  **Pluck Points** (Pluck Points, below): the lock toggle and the table's Pluck column, after the Heart
  Dice's, drawn while the world plays with them.
  The lock toggle, Place and the switch stand in one row, each with what it does as core's tooltip (`data-tooltip-text`,
  upright), not a line of italic words under it (the user's ask, 2026-12-09: the lines read as
  clutter); the row is drawn while any of them shows (`sessionRow`). The bulk buttons (the
  user's pick: Ailments and dice, not Rest) act on the ticked rows: an Ailment from a select marked
  (asks, naming who changes) or cleared (does not ask), and the spent Gift Dice, Level dice and
  Bonus Die given back (asks; Heart Dice from two sources, below). The
  GM's note is the actor flag `gmNote` (200 at most), hidden from the sheet but not
  secret. The part redraws on actor, item, folder and user changes, debounced, and waits for a focused
  note to blur; since Foundry review #13 on roll table and row changes too, as the CharGen page does, since
  Gifts, Fairy Godmothers and curses are named from them, and on a user renamed, given another role,
  added or deleted. **Tables** (`rows.mjs tableGroups`, `tables.mjs`, `templates/dashboard/tables.hbs`):
  every world roll table on five tabs (the user's pick, the fifth added with the book's other
  tables, 2026-12-02): Creation (the books' character-creation tables, then those the sheet reads),
  Gifts (the shared tables, then each Gift's three under its name), **Rollers** (the book's other
  tables, a head per section in the catalogue's order: Wrinkles, Wounds, Magic, Monsters, Monster
  Maker, Curses, Strangers, Treasure, then each adventure under its title), Market (`Market: …`
  tables) and Your tables; a book's table is known by the import's
  `rulebook` flag, never its name. **The page opens on Your tables** (the user's ask, 2026-12-06),
  which leads, always and not only while it is empty, with how a table gets there: made with core's
  Create Table in the Rollable Tables sidebar or imported there, every table not built from the books
  and not named `Market: …` (a panel's `lead`, in the callout led by its tab's glyph; core's sidebar
  and button named by core's own keys, so they read as the reader's Foundry does). A tab picked is kept while the window stays open (core's
  `tabGroups`); `openDashboard` sets it back to Your tables when it opens the window anew, though the
  page group keeps the page it was left on, because the ask was for a default to come back to. Each table is a roll button, an eye and an open link. A roll posts core's
  own card (`draw` without chat, then `toMessage`, the table as speaker, never a selected token) at the
  visibility chosen above the tabs (kept across the part's redraw), and its flavor line is rewritten in
  each reader's language (`bindDrawCard`, flag `tableDraw`), **only for a reader who may see it**: to
  anyone else core shows a private draw as rolled privately, by its author's name, and writing the
  line over that named the table drawn (found answering the user's question, 2026-12-05, how to draw
  for the GM alone: "Rolls go to" Private to Gamemasters, the default, or Self Only; never the eye). The eye is public whatever the choice: each
  active player's client is asked to open the table's read-only window over a user query
  (`pumpkin-coach.showTable`, answered only when the server says a GM asked), and a public card keeps
  the rows. Each row shows as core's results do (`rowText`): its name in bold at the head of its
  description, unless the description is the whole row. The table's `rulebook.kind` flag decides
  (`WHOLE_ROW_KINDS`: a Gift's paragraph, a weapon's, a thing's or a spell's whole row); for a table
  not built from the books, the name is dropped only when the description opens with it. The
  description alone had dropped every row's name on the tables that store it apart (Foundry review
  #8), and finding the name anywhere in the text still dropped it from rows that repeat it (Foundry
  review #9). Probe `dev:dashboard`. **The switches reach an open window** (Foundry review #6), as the
  other feature switches redraw the sheets and close the shop. Turned off, the `dashboard` switch
  closes an open dashboard as its button goes. The `damage` switch adds or removes the Damage page's
  tab on the rail (only the rail part is drawn again). If the Damage page is showing when the switch
  goes off, the window turns to Party first and takes Party's size, and `openDashboard` opens on
  Party a window that was left on the Damage page. **A turn asked during a redraw** (of the page, or
  of the Tables tabs) waits until the window's draws end: `Dashboard#render` counts the draws under
  way, `Dashboard#changeTab` keeps the last turn asked in each group, and the turns land as the last
  draw ends, before its promise resolves. Core queues such a turn behind its render semaphore only
  from 14.370 (`ApplicationV2#changeTab`); 14.368 and 14.369 made it at once, so a part drawn from
  the context read before the turn could come back marked with the old page (a probe on those builds
  caught the page turning at once, 2026-12-05). `Dashboard#changeTab` hands the window its page's
  size only once `tabGroups.page` shows the turn landed (it had resized at once, and left the old
  page in the new size when the turn failed; core still defers a turn behind a detach or a close). A
  turn to the Damage page that lands after the switch went off goes nowhere: the rail has no tab for
  it, and core threw "No matching tab element" (a probe run caught it, 2026-12-04).
- **The Rulebook compendium** (the user's ask, 2026-12-03; `rulebook/world-journal.mjs`,
  `rulebook/book-pages.mjs` pure, `rulebook/rulebook-sheet.mjs`). The user's choices: core's PDF
  viewer opened at the page (not extracted text, whose layout breaks, nor page images, which would
  put copies of the book on the server), shown to players from three places. Build makes a world
  JournalEntry pack, `world.pumpkin-coach-rulebook` ("Rulebook"), one entry per book whose PDF is
  set (flag key `book:<id>`, its name kept), each page core's `pdf` type with `src` the book's path as
  set: the whole book (section `book`, PDF page 1) and one per section at the first printed page any
  of its tables or stat blocks stands on (`bookPages`; a Gift's own tables fold into the Gifts', an
  adventure starts at the page its title is read from), named in the user's language (an adventure by
  its title read). **Players see the pack, page by page** (the maintainer's ruling, 2026-12-04; it was `PLAYER:
  NONE`): the pack is `PLAYER: OBSERVER` and core caps an embedded page's level by its pack's
  (`getUserLevel`), so each page's own default ownership decides. Core does so from 14.370; 14.368
  and 14.369 read the pack's level alone, so every player read every page there, a hidden one too
  (found by the `dashboard` probe's eye check, 2026-12-05). The system's page class
  (`documents.mjs` `PumpkinJournalEntryPage`) reads a Rulebook page as 14.370's core does on those two
  builds, and leaves every other page to core. From 14.370 it leaves the Rulebook's pages to core too
  (Foundry review #7): core's page class also honours a page shown with force, by a `_temporaryObserver`
  flag only it reads, so an override there hid a hidden page again from the very player it was shown
  to. It tells the builds apart by that field, not by a version number; on 14.368 and 14.369 the
  force show writes the reader's own Observer into the page's ownership in memory, which it reads. A new page takes `defaultShown`
  (`book-pages.mjs`): the core book's sections OBSERVER; its whole book and its adventure (an
  `adventure:` section, by catalogue key) NONE, the whole book holding the adventure's pages; every
  page of every other book NONE. A Build never touches an existing page's ownership (not in the
  digest), so the GM's choice stands, nor its place in the entry and whether its name shows at its top
  (Foundry review #13): it writes the page's name, file, heading level and flags alone. The dashboard's Tables page has a **Rulebook** fold, each book's
  pages with an eye (`setPageShown`: unlock, write, lock); showing or hiding the core adventure does
  the same to the whole book (`pagesTiedTo`). The fold keeps its open state across a redraw by core's
  `data-sync` (it had been a flag an eye set and nothing cleared; Foundry review #9). A pack built before is opened once by the active GM
  (`upgradeRulebookShown`, the `rulebook-shown` record): each page that still inherits gets its
  default first, and only then the pack's PLAYER OBSERVER, so no page is open for a moment through
  its entry. The pack is locked after each Build, unlocked while one writes. Pages keep
  the never-overwrite rule: key `<source>:<section>`, `hash` a digest of name, file and heading
  level, rewritten only while it matches, a renamed page kept and reported, a section no longer read
  losing its page only while unchanged. Its failure is reported apart and leaves the tables built.
  **Its pages have this system's sheet**, `RulebookPageSheet`, named by each page's
  `flags.core.sheetClass` and no default (the GM's own PDF pages stay core's): core's PDF sheet
  passes the viewer only the file, and pdf.js reopens a PDF where that browser last left it, so the
  sheet returns the params with `#page=N` after them (core stringifies them in both its places), N
  being a shown page's start (`takeStart`) or the section's printed page plus the book's offset read
  as it opens (so a changed offset needs no rebuild); in view mode it loads the PDF at once while its
  entry shows one page. With the entry in multiple-page mode (core then draws every page's view sheet,
  each on the whole book) each page keeps core's Load button (Foundry review #8). It reads the mode
  from the entry's own sheet (`page.parent.sheet.isMultiple`), the sheet core's show opens.
  **Showing**: core's own Show Players works on a compendium page (`Journal.show` with force gives a
  temporary Observer, nothing written) and opens it at its section; the dashboard's book button on a
  table with the `rulebook` flag, and a GM-only title bar button on an item with one, open it at the
  table's or item's own printed page. A page number cannot ride core's show socket (it carries only a
  uuid), so they go over this system's user query `pumpkin-coach.showPage` (answered only when the
  server says a GM asked, and only for a uuid in the pack), which leaves the start page and then calls
  **`Journal._showEntry(uuid, true)`: core's `@internal` receiver of its own show socket, used on
  purpose** so the page opens exactly as a core show does (single-page mode, the temporary Observer).
  A shown player has the whole PDF in the viewer, as they could already fetch the file: the guide
  says so.
- **The books' stat blocks are built as characters, in Other Characters** (the maintainer's ask,
  2026-12-02; Part 2 of that day's plan). The catalogue's `MONSTER_SPECS` holds one spec per
  adventure (structure only: printed pages and an expected count): the core book's monster pages, the
  adventure printed in the core book (its title read from its first page, the largest text there),
  and The Princess and the Dragon, a book that is one adventure (named by the book). `monsterBlocks`
  (`tables.mjs`, pure) finds each `HP n SAVE n Armor n` line, the name set larger just above it, the
  attack line under it (a die or a flat amount in brackets, or a line ending in a colon over one, and
  a line that runs on), and gives every other line to the nearest block above whose column it
  shares (overlapping the block's name, stats and attack), so blocks side by side, centred or full
  width keep their own text; a description ends at the next block in its column, a heading larger
  than the block's name, a gap over 40 points or the page's foot, and keeps its paragraphs. The
  import shows an **Other Characters** group, one fold per adventure, each block one line
  (`Name | HP | SAVE | Armor | attack | description`, " // " between paragraphs; `monstersToText`,
  `parseMonsterRows`), built with the tables. `world-actors.mjs` mirrors `world-tables.mjs`: the
  Actors folder Other Characters (flag `charactersFolder`), a subfolder per adventure (flag
  `adventure`, named the title read; a renamed folder keeps its name), one `npc` each (HP value and
  most, SAVE, Armor, notes of the attack line and the description), each attack a weapon item with
  its die (`attackParts`; a flat amount has no die and says its damage), equipped; the key
  `<adventure>:<slug>` (a second of the same name `-2`), `rulebook.hash` (`actorDigest` over name,
  picture, system and items, keys in a stable order) and the never-overwrite rule;
  **a digest leaves out every value still at its model's initial** (`rulebook/digest.mjs`, found by
  the first fleet run after magic, 2026-12-02: core fills a field a later version adds into every
  stored document, so a digest over the whole system data stopped matching and every built
  character read as the GM's); characters sealed by 0.1.0 still match by its own digest less the
  fields added since (`firstActorDigest`, `ADDED_SINCE_FIRST` for items and
  `ACTOR_ADDED_SINCE_FIRST` for the character's own data: **every field added to the `npc` or gear
  model must be named there** (`tests/unit/models.test.mjs` holds them, and `ADDED_SINCE_WHOLE`'s
  gear list, to the models, leaf by leaf, against frozen baselines; a key added inside a field a seal
  hashed cannot be named, so `withoutAdded` would first have to learn nested paths), since 0.1.0's
  seal hashed the whole data; found by the fleet,
  2026-12-03, when `curses` made every sealed character read as the GM's), and items by the
  whole-data form; an unlinked
  prototype token, its texture the picture; placed tokens never touched. **A rebuild keeps what the digest does not cover** (review #4): an
  unchanged character whose book data is the same is not written at all; otherwise her attack items
  are updated in place (by name, then in order), so their ids and any hotbar macro stay, and her
  prototype token's name and picture follow only while they are still the built ones. A built item is
  replaced with its system data and this system's flags set whole (`ForcedReplacement`), other
  packages' flags left. A built item or character that the rows no longer make (a name corrected in
  the box) is deleted while unchanged since its build (a character only when on no scene, and only while she
  carries no play: `carriesPlay`, Heart Points below her most or a field of `PLAY_STATE` off its initial,
  since her seal reads her play aside; Foundry review #10: a played one is kept and named with the kept), and named
  in a notice; one the GM changed stays. `game.pumpkinCoach
  .worldCharacters()` lists them. Settle builds them, so a probe box's pristine holds them.
- **Settings written by the GM are gated on `SETTINGS_MODIFY` too** (Foundry reviews #2 and #3,
  2026-12-01; one check, `mayWriteWorld` in `constants.mjs`, and `isWorldWriter` beside it for the
  one GM who writes the world's records, the active one or any when none is active): the portrait
  scan (its list is a world setting), the market's prices, the dashboard's marching order (rows drag
  only for such a GM; any GM may still drop an item on a row), the import window's book paths and
  offsets (shown read-only, with a line saying why; tables can still be read and built), the
  welcome's memory of the version seen, and the Rulebook compendium (Foundry review #13: core keeps a
  pack's lock and ownership in a world setting, so such a GM's Build could make the pack and not lock it,
  or throw at unlocking it). Its Build leaves the Rulebook as it is, the import's line says so, and the
  Tables page's eyes are off, each tip saying what players see and why it is fixed, and drawn as plain
  words with no button's box (the user's pick of a mock-up, B, over core's darker look for a button that is
  off, A, and today's boxes, C). An Assistant GM whose
  role may not write settings sees no control that would be refused.
- **The settings menus open their windows through `open()`** (review #3; `menu-launcher.mjs`):
  core's settings window builds `new type()` for a menu, which for a window with a fixed id would
  replace an open import (its tables read, not built) with a blank one. The menus' type is a
  launcher that is never drawn and calls the window's own `open()`. So do the settings groups' windows
  (Foundry review #10: each had a fixed id and was the menu's type itself, so a second click replaced an
  open window and the rows changed in it). Each group keeps one window (`SettingsGroupMenu.open`); open, it
  is brought forward as it stands, not drawn again, which would put its rows back to the stored values.
- **One window each** (Foundry review #9): the market, the import, the welcome, the guide, the
  generator and each shown table keep their one instance in a static or module variable, as
  `openDashboard` does. Core lists a window only after its first render, so
  `instances.get(id) ?? new App()` opened two windows on a double click. The market forgets its
  search on close. A shown table's window takes its title from the table's name at every render (Foundry
  review #10: the kept window showed its first title, frozen in its options), and leaves the map when it
  closes, so a deleted table's window is not kept.
- **Printing is a browser print page** (user decision; 2026-11-30; `scripts/sheet/print.mjs`): two
  fixed 186 × 261 mm pages, the A4 and US Letter intersection, written into a window opened
  synchronously in the click (a popup blocker allows `window.open` only inside the gesture) from the
  sheet's own browser window, then handed to the browser's print dialog. **Two pages by
  construction** (the user's ruling, 2026-12-08, which replaced one page: on one page her Mishaps
  were always cut short, and Perils & Princesses needs a two-page sheet). Page 1 is her sheet; page 2
  starts a page of its own (`break-before: page` on a spacer before it, which also gives it the 10 mm
  top that page 1 takes from the body's padding, since a margin at a break may be truncated; on
  screen the spacer is the gap between the two pages, stacked). Every zone has a fixed height, or a
  fixed share of its page, so the page count never depends on the machine's fonts; a text that was
  cut is marked, on either page, and page 1's foot says so. **Inside the Gift and the Story, the
  lines each text may take are fitted** (user request, 2026-12-01: "give the Gift more room";
  `fitZone` with `GIFT_FIT` / `STORY_FIT` in `print-layout.mjs`): roomiest first, the first step
  whose text fits the zone's box is kept, so a short Gift prints whole and a long one shares its
  room; the zones themselves stay fixed. With the Mishaps on page 2 and the curses field gone from
  the Story column, both start roomier, so the room goes to the abilities and the Story fields.
  The portrait falls back to the prototype token's picture when it is Foundry's blank one. Nothing
  secret prints (enriched without secrets); a viewer with Limited permission has no print button and
  the action refuses. The Gift's text is the GM's tables', as on the sheet.
  **Page 2** is a grid as page 1 is: a head of a line or two (her name and her Gift's, small in the
  heading face, so a loose page still says whose it is; fitted as page 1's name is, below); her Mishaps under page 1's Mishaps heading, every
  row whole with no line clamp, sized to their content; her curses, injuries and trauma, moved from
  page 1's Story column (the user, 2026-12-08), in a section headed with the field's label, her text
  at its top and the rest space to write in, clamped to the whole lines its share holds and marked
  when cut (`clampToBox`); then Notes, a heading and empty space to the foot, with no ruled lines and
  no box (the user's words: a space, not lines; a Princess has no notes field, so nothing prints
  there). The curses take `1fr` to the Notes' `3fr`, about a third. The foot is page 1's line
  without the word about cut text. With no Gift, or her Mishaps table not built, the Mishaps show the
  notes page 1 showed for them. **Her talents are in one place, each part saying where its talents
  came from** (the user, 2026-12-08: page 1 listed them twice, in the head and the Story column): the
  head has no Talents line, and the Story column's last field is one Talents section (`talentParts`)
  of two parts, labelled `Print.TalentsFromGift` (her Gift's talents from the GM's Gift Talents
  table, as the sheet shows them, `talentsLine`) and `Print.TalentsOther` (her `otherTalents` text).
  A part with nothing in it is left out, so a Princess with no Gift shows only her other talents. It
  is fitted with the rest of the Story column.
  **The page is one to play from on paper, not a record of her state now** (the user, 2026-12-07:
  someone may run their Princess from the sheet instead of the table): her dice, Ailments and Trauma
  print unticked and her things' uses full. Her Heart Points print as Max, her maximum, beside
  Current, an empty box to write in (the user's ruling, 2026-12-08, which replaced printing them
  full). **Only the Special Abilities she has reached print** (the user's ruling, 2026-12-08, which
  replaced all four with those above her level in grey): their room goes to the ones she has,
  through `GIFT_FIT`, and a Gift whose table is not built still shows the not-built note. **The page
  has one column no wider than itself** (`grid-template-columns: minmax(0, 1fr)`): the implicit
  column grew to a long name's width and the paper cut off the page's right side. **A long name takes
  two lines** (the user, 2026-12-10: a Princess's name was cut short by its ellipsis; page 2's head too,
  their answer): one line at 22 pt when it fits; else two, **the second at three quarters of the
  first's size** (16.5 pt; the user's pick, the same day, of four sizes rendered on the real head:
  her realm reads as a line under her name, and a long realm fits without shrinking her name), broken
  before the name form's joining words (`realmJoiner`, " of "), so her title and name stand over "of"
  and her realm (the user's second print, the same day: "of" had ended the first line; the tokens then
  followed, `nameLines`), or, when her title and name alone are too wide for a line, at the break
  whose wider line is narrowest; the joining words are bound to the word after them throughout
  (`bindJoiner`), so no line ends in "of"; only when neither fits is the size stepped down, to 14 pt,
  the second line keeping its share (`nameFit`, `NAME_FIT`), so a larger name wins over the preferred
  break; at 14 pt the first line is filled as full as it fits and the ellipsis and the clipped mark
  are the last resort. Each line is a block of its own size (`.ln`), marked when cut. A first line of
  30 px and a second of 1.1 its size, each with 6 px below it for the heading face's depth (it is
  taller than its line: without the room its descenders were cut, the "g" of a first line too in the
  trials, and Chrome counted the overflow, so every name was marked cut; the lines' margins take the
  room back), and the level line fit the head's fixed 92 px, so the page count never changes. Page 2's head does the same from 12 pt to 9 pt (`HEAD2_FIT`), breaking first at its
  " · " (left off the line it ends or starts), then before "of", its row `auto` so the sections below give up at most
  16 px. **The faces load before any fit**: `document.fonts.ready` could resolve before the heading
  face was even asked for, so the fit had measured the fallback serif and the wider real face ran
  past the box (the user's print); the page now asks `document.fonts.load` for both faces, within
  the settle race, and marks `data-faces` for a check. The level line is larger,
  12.5 pt (the user's ask, the same day), and fitted the same way (2026-12-08; `LINE_FIT`, down to
  9.5 pt, then marked), since a long Gift name or long pronouns would end it in an ellipsis nothing
  marked. **The Virtue names under the rings are larger, bold and black** (the user's ask,
  2026-12-08): 9 pt, fitted down to 7 pt within their 64 px columns (`VIRTUE_FIT`), so a longer
  translation keeps the head's height.
- **Creation is one path, and the record is its truth** (2026-11-30; `scripts/chargen/fields.mjs`):
  every step of the book's character creation is a field that knows its tables, how it rolls, what
  it writes on the actor and which items are its. The generator runs every field in the book's
  order; the sheet's creation mode (`scripts/sheet/chargen-mode.mjs`) runs one at a time, rolled,
  picked by hand or taken away, over the record the actor carries in
  `flags.pumpkin-coach.chargen.record`. While the mode is on that record is the source of truth: a
  step rolled again rewrites its field and replaces the items of its source (an item's
  `flags.pumpkin-coach.source`), and nothing else. Outside the mode nothing is touched. A blank
  Princess is the same actor with nothing rolled, opened in the mode. Players without core's
  Create Actor permission still cannot create Princesses, blank or rolled: the module relays no
  creation through the GM, which would grant a permission the GM did not configure.
- **A welcome and a guide, in the module's own words** (user, 2026-11-30; `scripts/welcome/`): the Game
  Master sees a welcome window at each login while the box in its foot, "Show each time a Game
  Master loads the world", stays ticked (the `welcome-on-start` world setting, on by default; Air
  Bladder's way, the maintainer's ask, 2026-12-01; it replaced once per version). Only a GM who may
  write settings gets the box and the window by itself; the probes ask `welcomeDue()` and close it.
  Anyone opens it from the logo at
  the sheet's foot, or from the Settings tab (below). Since 2026-12-01 (the user's asks) it was headed by the publisher's full-colour
  Compatible logo alone; since 2026-12-16 (the user's pick of a mock-up) **the system's own logo heads it, with the
  publisher's beside it**, smaller and unaltered (the window is always `theme-light`: the publisher's file is the
  one for light grounds, and the system's has black lettering). A window too narrow for both puts one under the
  other. The module's notice (`Sheet.Notice`, the foot's) is under them; then a box saying the
  books must be the Game Master's own purchased copies, each with a buy link (the publisher's itch.io
  pages, opening in a new tab): the Core Rulebook, required (eight Gifts); The Princess and the
  Dragon, a separate adventure (two Gifts); The Secret of the Night Market, the adventure the Bog
  Wisdom Gift comes with (one Gift), both optional, each with its own itch.io page (the user's
  ruling and links, 2026-12-01: three separate purchases, the third named as the adventure to
  buy). The books are one list, `BOOKS` in `welcome-app.mjs`, and the welcome's body scrolls
  inside a window at most 88% of the screen tall, so more books only lengthen the list; then what the
  module does and the three things to do first, with where each stands in this world. **Those marks
  stay current and readable** (the user, 2026-12-07: after a Build they could not be read, and they
  did not change): each is a tinted pill with a border in literal colours, done `#24502f` and not
  yet `#6b4300` (5.8:1 and 5.5:1 on the parchment's average with the tint laid over it; the user's
  pick of two, from a page of live copies), because core's `--color-level-*-bg` are notification
  grounds made for white text and read 1.0 to 1.7:1 with their own text colours on the parchment;
  and `registerWelcome` re-renders an open welcome, debounced, when a world roll table is made,
  deleted, renamed or re-keyed, or the core book's path setting is written (a world setting, so its
  document's hooks fire on every client). **Links on the system's light windows are rose**
  (`#8a2a44`, the welcome's heading colour, underlined, 5.9:1; the user's pick of three, 2026-12-07):
  core draws every `a[href]` in its orange accent, about 1.6:1 on the parchment. The rule covers the
  welcome, the market, the Princess sheet and the plain sheets (`pc-themed`), and the guide in the
  light scheme only (it follows core's scheme, and core's orange reads on the dark one); the filled
  Buy buttons keep their own colours. The system's layer comes after core's element rules, so a
  plain selector wins.
  The guide is a window anyone may open from the module's settings, a template in English
  (`templates/guide.hbs`) that explains the module and links to the shop; it carries nothing of
  the book, and no compendium pack is involved (the Rulebook compendium is made in each world by its
  Build, from that world's own PDFs).
- **The Settings tab's buttons** (the user's ask and picks, 2026-12-15; `welcome/settings-tab.mjs`):
  under core's game details in Foundry's Settings sidebar, a section headed by the system's title holds
  **Welcome & credits** (with a Font Awesome pumpkin), **Open the guide** and **Rulebook**,
  for anyone. It is Base Knavery's section ported whole (its place, its divider, core's own buttons
  and a 4px gap), but for its dashboard button: the crown atop the toolbar is the dashboard's only door
  (the user's ruling the same day). Rulebook opens the Rulebook compendium. While the user may not read
  it, it is greyed as Base Knavery's is, the reason its tooltip: not built yet (the GM's words say how
  to build it), or a player the pack's ownership keeps out. A disabled button still shows core's
  tooltip in today's browsers. The test is core's `testUserPermission(user, 'OBSERVER')`, which puts a
  GM above the pack's ownership; the pack's `visible` does not. The section is drawn on
  `renderSettings`, and drawn again on `renderCompendiumDirectory`: core draws the Compendium tab
  again on every client when a pack is made, deleted or has its ownership changed, so the Rulebook
  button follows its pack without the Settings tab being drawn, the tab popped out as a window too
  (Foundry review #13). "Not built yet" is said only when there is no pack; a GM whom the pack's own
  ownership keeps out is told what a player is. Picked from a mock-up page of the real
  tab: under the game details (A), not above them at the very top (B); and the welcome, the guide and
  the Rulebook (C), not the welcome alone (A) or with the guide (B).
- **The marketplace sells at the book's price tiers, and the GM's prices win** (user, 2026-11-30;
  `scripts/market/`). The book prices gear in six tiers (an amount each, with a line of what sells
  at it), not per item; the user's text-only edition of the book showed them, and they are on a
  page of the "Digital Pages" PDF too. The amounts are a rule, so they are code (`TIERS`); what
  sells at each is the book's text, read from the GM's copy as the "Gear Prices" table (kind
  `amounts`) and shown in the shop as a legend. The stock is the book's own lists (the kit, the
  purse's columns, the weapons, the armor, each Gift's items), read with the generator's readings
  so an item bought is the item a Princess would have rolled, plus any roll table the GM names
  "Market: …" (a text row read like a purse entry, with a price named in it taken out; a row
  linking an Item sells that item at its cost). The module's reading of the tiers prices each
  item by what it is (a weapon by its damage die, armor by its class, the kit at the lowest tier);
  the GM's price for an item, set in the shop and kept by the item's name in the `market-prices`
  world setting, wins wherever that item appears. The name's key keeps the letters of any alphabet
  (`slugOf`; Foundry review #13: names not in Latin letters all gave one empty key, so one price set was
  every such thing's). The "Market:" prefix is a fixed English token,
  not a language string: a GM's and a player's clients may run different languages, and both must
  find the same tables. A Princess pays in the coins her kit gave her:
  the kit's dice line is her coin item (flagged `coins` at creation; found by the kit's name for
  older Princesses), and buying takes from its quantity. The coins go first and come back if the
  item cannot be added, whether the write failed or another package stopped it without an error
  (Foundry review #13). The GM takes without paying, and so does a Princess in creation mode
  (she is still packing); `player-market` lets players shop for their own Princesses, switched on the
  dashboard's Party page (The party at the table).
- **Giving is an offer, settled between the two players' clients** (2026-11-30; `scripts/give/`).
  A Princess's owner offers one of her things to another Princess on a public chat card; the
  other's owner accepts or declines on it, with no Game Master needed. The receiver creates the
  item first, and the giver's client takes its own away only after seeing the created item on the
  receiver; a hand-over that fails leaves the offer standing. The questions between the two
  clients go over core's user queries (`CONFIG.queries`, `User#query`): a claim first, so that one
  of the giver's tabs is elected and the others stay silent, then the work to that tab; who asked
  is the server-authenticated `user` of the query context, never anything in the payload. The
  card's flag is the offer's state and only its author (or the GM) writes it; the author must own
  the giving Princess, or the card gets no Accept and every path refuses it (a crafted card could
  otherwise have the GM's Accept move someone else's item). The GM, or a user who owns both
  Princesses, hands the item over on the spot. A player needs core's Query Users permission to
  answer any offer they did not post themselves (the GM's included: the question goes to the
  author's client either way); the module says so and names the GM as the way round. Drops:
  an item dropped onto a Princess sheet or token the user does not own is offered (the module's
  sheet accepts a non-owner's drop for that); dropped onto another Princess of the user's own, it
  moves. Drops onto the system's own sheet are out of scope: a V1 sheet never takes a non-owner's
  drop. One switch, `give`.
- **Typing kept across a redraw** (Foundry review #8; `sheet/prose-drafts.mjs`). Core draws a part afresh
  on every render, so an open `<prose-mirror toggled>` editor lost its typing to any redraw the form
  did not cause (the GM's change of her Heart Points, a roll, an item's update). The editor saves
  itself as it goes, but its change event fires on a node already out of the form, and core submits
  only while rendered. So each sheet's `_preRender` (all four sheets) writes every editor typed in
  since it opened to its own field alone, never the whole form, whose other fields are older than the
  change being drawn and would write it back. A field written since the editor was drawn (a creation
  roll of that field, another user's edit) keeps that write. The write passes `pcUndo`, so an open
  Undo recording leaves it out: it is the user's typing, not the action's. The redraw shows the old
  text closed for a moment, then the write's own render shows what was typed. Core's `isDirty()` was
  passed over because a selection change marks it (an empty field would be written as `<p></p>`);
  so were carrying the text into a reopened editor (core's save would then see no change and drop it)
  and refusing renders while an editor is dirty, as core's journal page does (stale fields would
  write back on the next submit).
  A pop-out or an Attach is no redraw (Foundry review #10): core moves the drawn window with no
  `_preRender`, taking it out of the page while the sheet is not rendered (the element replaced with itself,
  or adopted), so each open editor's save fires a change the form ignores and its close drops the draft. So
  each sheet's `_configureRenderOptions` runs the same write when core configures a move (`movesWindow`: not
  a first render, `window.detach` or `window.attach` set), while the sheet is still rendered: the title bar's
  pop-out, core's Attach, a parent's move carrying a child sheet and the pop-out preference all pass there,
  where overriding `detachWindow`/`attachWindow` would miss a parent's move. A pop-out from the game window
  with an editor open raises a page error that is core's own (14.371): the element replaced with itself,
  the editor's save runs its queued `connectedCallback` early, which rebuilds its children and then
  updates the editor it has not yet destroyed, whose menu is gone. Nothing is lost: the save goes on, the
  draft is written by then, and the move into the new window builds the closed editor again whole. The
  probes allow that one error by its frames (`lib.mjs` `watchPage`), and type into the popped-out window
  as text, not keys: Playwright reports every page focused, so core's keybindings read the game window's
  focus there and took the space bar and some letters.
- **What the two checks read** (Foundry review #8; `tools/dev/book-check.py`, `private-check.py`). Both
  run git with fixed options (paths unquoted, `a/` and `b/` prefixes, whatever the user's git config
  says) and refuse, with exit 2, a diff whose added lines name no file they can read. The book check
  reads every file except binaries (by extension; a file of a text kind that git judges binary is
  read whole, below), every path, and phrases wrapped across lines: each hunk, each message and, with `--all`,
  each whole file joined, a quote across lines opening and closing at a word boundary. The private
  check also reads each commit's author and committer, each tag's tagger and every ref name pushed.
  The part of an email before the @ is read for the patterns only, since the maintainer's own
  address holds a private name; the host part after it is read in full. It reads the lockfile except
  its integrity hashes, the allow lists' comments, and itself, where a line spelling out a pattern
  carries `# private-check: own pattern`, which spares it the patterns but not the names. A text
  file whose diff git prints as binary (UTF-16, which Windows PowerShell 5.1's `>` writes, a NUL
  byte, a `binary` or `-diff` attribute) shows no added line, so neither hook read it (Foundry review
  #9). Both checks now take git's `--numstat` of the same changes and read every path it counts no
  lines for whole, from its blob, through a UTF-16 or UTF-32 byte order mark; a file of a text kind
  holding a NUL is refused (`[nul-byte]`). Every diff is asked for with `--no-textconv`. The private
  check's `--text` reads every line, since `-m` and `-F` keep `#` lines (down to git's scissors line
  only before `commit -v`'s diff: below),
  and an allow-list line that is not a hash is read whole. The book check reads each PDF both with
  and without `-layout` and indexes the two texts together (Foundry review #9: laid out, 6.8% of the
  reading order's five-word runs crossed a column's wrap and were missing); the reading-order text
  is cached beside the other as `<name>.reading.txt`. A probe's cleanup that throws fails the probe.
  Each check reads its own allow list: a hash's comment, and any other line whole (the book check since
  Foundry review #10; it had skipped its list whole). The book check's `--text` also stops at git's scissors
  line (review #10). Both stop there only when the line wears git's comment mark (`#`, or the clone's
  `core.commentChar`) and what follows it is `commit -v`'s diff or nothing but comments (`scissors_cut`):
  `-m` and `-F` keep every line below such a line, which had gone unread into the commit (review #11). The private check reads a UTF-16 or UTF-32 file of a kind off its text list through its
  byte order mark as well as its printable runs, of which such a file has none (review #10).
- **One on/off setting per feature**, so a feature broken by a system update can be turned off alone.
  A switch redraws only the cards the chat log shows (`chat/redraw.mjs redrawDrawn`): core's
  `updateMessage` posts a visible message with no element as newly visible, at the log's foot, so old
  prompts and offers had jumped to the bottom with live buttons (Foundry review #8). The Damage switch
  redraws every drawn system card, since the log's own render redraws no message once it has rendered.
- **Settings in submenus** (the user's ask, 2026-12-08, after Air Bladder's). Air Bladder's
  `settings-menus.js` is ported whole as `settings-menus.mjs`: one `registerMenu` button per group of
  `SETTING_GROUPS` (settings.mjs), each opening a small ApplicationV2 whose rows are core's own
  `formGroup` rows (label, control, hint beneath). Core has no grouping inside its list, and a menu is
  its own way, as its Dice Configuration is. Six groups, their names and places proposed with the plan
  and approved: **Character Creation** (Create a Princess, the portrait folder, the Virtues' formula, the
  re-roll; Players may create Princesses and the starting level moved to the dashboard's CharGen page,
  2026-12-09, with One-Shot Character Mode), **Rulebooks** (the three PDFs and
  their offsets), **Rules and Play** (spent dice, encumbrance, Damage and Wounds, the
  initiative prompt, Abundant Gifts), **Homebrew** (Pluck Points alone, the user's ask, 2026-12-15: rules
  of the table's own, not the books'; after Rules and Play, its icon the cauldron, the user's pick of three
  on a mock-up; Pluck's stored key and its default, off, unchanged), **Items and Sharing** (the marketplace, giving, piles; Players
  may shop moved to the dashboard's Party page, 2026-12-10) and **Game Master's Tools** (the dashboard, the change log). The import's button stands beside
  Rulebooks, the guide's last. Every grouped setting is `config: false` and otherwise unchanged (scope,
  default, onChange, stored value), so no world needs a migration. With the port come: values switched
  on are written before values switched off; each window's own Reset Defaults (core's skips
  `config: false` settings), which skips a disabled row; a sub-option greyed while its master is
  unticked (player-chargen under chargen and player-market under market, both since moved to the
  dashboard); and a hidden index of each
  group's labels and hints on its button's row, so core's search still finds a setting behind a
  button. One addition Air Bladder has no need of: core's file and folder pickers, built as core
  builds them, for the books' PDFs and the portrait folder. Each user's own settings (the sheet's
  tooltips, pop-out and rail) stay on core's list: only a user who may change the world's settings can
  open a submenu, so a player would lose them there. `dev:settings` checks all of it.
  **The dashboard's four settings while it is off** (Foundry review #12: with the dashboard switched
  off, Players may create Princesses, One-Shot Character Mode, the starting level and Players may shop
  had no control anywhere, `config: false` and in no group): a group's `keys` may be a function, asked
  each time its window is drawn (`groupKeys`), and the two groups name them while `dashboardEnabled()`
  is false (`whileNoDashboard`): Character Creation's three after Create a Princess, Items and
  Sharing's one after the marketplace, each a sub-option of that master, greyed while it is off as on
  the dashboard. With the dashboard on they are on its pages only, as before. A window open while the
  switch changes shows the change when next drawn.
- **Tables are the GM's.** The import builds world RollTables under the names the generator looks
  up, each carrying a hash of its rows as built. A rebuild replaces a table only when that hash still
  matches, and reports the ones it kept. A table the GM made or edited is never overwritten. Nor is
  a name the GM gave a built table (review #6). The name is outside the digest, so a renamed table's
  rows are still rebuilt, but each Build stamps the name it offered in `rulebook.name`. A rebuild
  sets the name only while the table still bears that stamp (`rebuiltName` in `world-tables.mjs`),
  so a corrected Gift name still reaches its per-Gift tables. A table built before the stamp keeps
  whatever name it has: a per-Gift table built then whose Gift name is later corrected keeps its old
  name once. The name is never put in the digest, which would turn every table already sealed into
  "keep".
- **A book not read leaves its rows** (Foundry review #13): a table whose rows stand in two books, built
  again with one of them not set or not opened, keeps that book's rows (`unreadRows`, by the numbers the
  read left `unread`) and its die, and the things those rows made are not cleared away. Such a Build had
  taken them out.
- **An empty table skips its step and says so.** The generator never invents a result.
- **The sources are the GM's books** (2026-11-30): the v1.2 Core Rulebook as its single-page
  "Digital Pages" PDF, and the supplements that hold the other Gifts (*The Princess and the Dragon*,
  "Digital Pages"; the one-page *Bog Wisdom* Gift). Each is a PDF the GM owns, with its own path and
  page offset setting (printed page + offset = PDF page; 2 in the "Digital Pages" PDFs). A book with
  no path is simply not read: the rows that come from it show as "not read", never as missing. A
  book whose PDF cannot be opened (moved, mistyped, damaged, locked) is treated like one with no
  path, and the other books are still read (review #6: one bad path had stopped every book).
  `readRulebookTables` returns it in `failed`, never in `sources`. The import window says so on the
  book's row, beside its tables ("could not be opened", not "no PDF set") and in a notice naming it:
  a warning, or an error when no book opened at all. The module checks each page count and offers
  the offset for other printings, as Base Knavery does.
- **The Gifts table's formula follows the rows built**: `1d8` from the core alone, `1d11` with
  both supplements (a null catalogue formula means "1d<rows>"). A GM who wants the book's strict
  d8 edits the formula once; the hash then keeps that edit. The same goes for the Gifts' shared
  tables (Gift Items, Gift Talents), which are drawn by the Gift's number anyway.
- **A Gift's talents are recorded, not written.** The system's sheet already shows a Gift's own
  talents from its own data, so writing them into `otherTalents` would double them. The generator
  records them (`record.gift.talents`, a card step); `otherTalents` keeps the rolled hidden talent.
- **Per-Gift tables are named at build time** ("Mishaps: <the Gift's name>", the name from the
  Gifts table just read) and found by flags (`key` such as `mishaps-3`, `family`, `gift`, and
  `giftKey` when the name matched a system key), never by name. The catalogue holds no Gift names.
- **Wording:** "Game Master" in titles and at first mention, "GM" after. "Princess" is the game's
  gender-neutral word for a player character and is used as such.

## Layout

- `system.json`: the manifest (types and their HTML fields); `scripts/data/models.mjs`: the data
  models; `scripts/documents.mjs`: the Actor and Item classes; `fonts/`, `art/lydia-comer/`,
  `assets/logo/`, `assets/compatible/`: the faces, the portraits, the system's logo, the publisher's
  compatibility logos; `docs/logo/`: the logo for the foundryvtt.com page, whose ground is dark.
- `scripts/main.mjs`: entry; the documents, models and sheets; at `init`, the settings
  (`settings.mjs`) and then each feature's hooks and queries (the tab marks first, before the hooks
  that ask which tab made a change); at `ready`, the one-time upgrades and `game.pumpkinCoach`; the
  chat cards' bindings, the canvas and hotbar drops, and the buttons at the top of the Rollable
  Tables sidebar (the import window) and the Actors sidebar (the generator, the marketplace). **Buttons
  at the top of the sidebar** (the maintainer's ask, 2026-12-09; they were at the foot, far from core's
  Create Actor): Air Bladder's `directoryActions` ported, a header of the system's own before the
  directory's header, wearing core's `directory-header` and `header-actions action-buttons flexrow`
  classes so its buttons look like core's, above core's Create and folder row; rebuilt at every render,
  since it is no part of core's template and a button whose setting turned off must go; each
  directory's own, so a popped-out one has its row
- `scripts/owned-star.mjs`: **a star on the Princesses a player plays**, after the name in the Actors
  sidebar. It was the user's ask, 2026-12-10, after One-Shot Character Mode's warning named a Princess nobody knew a
  player owned by name. They picked A and G3 of six mock-ups:
  - A player sees the star on each Princess they play: given Owner on her by name, or, since 2026-12-16 (the
    user's pick B of a title bar question), assigned her as their character in User Configuration, which core
    does not make them her owner for (it offers there only a character the player may already observe). The star
    shows in every folder. One-Shot Character Mode still counts Owner by name alone (`partyPrincessesOf`): until
    then the two never disagreed, and now a player assigned a Princess without Owner by name is starred on her
    yet may still make one of their own.
  - The Game Master, who owns them all, sees it on every Princess a player plays so, with the players'
    names beside it, cut short past 40% of the row.
  - The default level never counts, and a Game Master is never named. Only Princesses (`character`)
    get a star.
  - The star carries its words as `aria-label` and tooltip (`Sidebar.OwnedByYou`/`OwnedBy`).
  - It is drawn at each `renderActorDirectory`, after taking the old marks away. Core redraws the
    directory when an actor's ownership changes (`renderUpdateKeys`), and a GM's is redrawn when a
    player is renamed, changes role or character, or is deleted (a player's own, when their character
    changes).
  - Gold with a soft glow on the dark scheme; a deeper gold, unglowing, on the light one.
  - **Her sheet's title bar names the same players** (`PrincessSheet`'s `title`, from `playerNamesOf`):
    "Princess: Ladle", or "Princess: Ladle and Whisk", and with no player "Princess: Game Master"
    (`Sheet.TitleNoPlayer`), in place of her name, which heads the sheet just under the bar. This is the
    user's ask and picks of 2026-12-16, from a mock-up page: every player named (A, not the first alone),
    Game Master for none (B, over her name, Princess alone, or "no player"), and the assigned character
    counted (B). From 2026-12-10 it had been "Ladle: Princess …", core's "Princess: …" with no player.
    Core sets the title again only when her name changes, so `_configureRenderOptions` also sets it when
    an update changes her `ownership`. When a player is renamed, changes role or character, or is deleted,
    every open Princess sheet takes its title again.
- `scripts/settings.mjs`: the world and client settings and the two settings menus (the import,
  the guide), registered in the order the settings window lists them, with the switches' redraws
  (`redrawSheets`, `redrawFeature`) and the `i18nInit` fill of the giving and piles hints. A world
  switch goes through `toggle` and a hidden record through `record`, each language key written
  out whole so `tests/unit/lang.test.mjs` checks it; a key a setting does not have is left out
  rather than set to undefined, since core keeps the object as given. The portrait settings stay
  in `portraits/folder.mjs` (Air Bladder's, ported), called at their place in the order.
- `scripts/rulebook/catalogue.mjs`: the books (`SOURCES`) and where the eighteen character-creation
  tables are (structure only, see Content policy), plus `ALL_SPECS`, which adds the Gifts' own
  tables from `gifts.mjs` (the eleven spreads, the two shared tables and the three per-Gift
  families, the Gear Prices, the Virtue Examples, the Ailments, the Heart Points and Trauma), and
  `BOOK_TABLES`, the book's other tables (48: Wrinkles, Wounds, magic, monsters, Monster Maker,
  curses, strangers, treasure, and each adventure's): 106 tables in all, each with a section
  (`SECTIONS`, `sectionOf`); `scripts/rulebook/tables.mjs`: pure functions that read them out of
  pdf.js text items, with no Foundry dependency, so they run in the browser and in Node alike (it
  began as Base Knavery's single `rulebook-tables.js`), and the page loader and per-table read the
  browser's reader and the check tool share (`PDF_OPTIONS`, how a book is opened; `pageLoader`, the
  page cache, a page read plain read again with its faces named when a rich table needs it;
  `readTable`), so the check tool reads the books exactly as the import does; beside it, pure and
  importing nothing, `row-shapes.mjs`: how a row is shaped (`shapeRow`; `weaponParts`, `itemParts`,
  `magicWeaponParts` and `spellParts`, the parts the build, the generator and the market read;
  `keyOf`) and `marks.mjs`: the marks a rich table's text carries (`BOLD`, `PARA`) and their drawing
  (`markedBlocks`, `markedToHtml`); `reader.mjs`: the read in the GM's browser with Foundry's pdf.js
  build (it opens the books, names a book that cannot be opened in `failed`, builds one `pageLoader`
  per read and destroys the loading tasks); `world-tables.mjs`: the build into world roll tables and
  their seal (`digest`); `world-rows.mjs`: a world table's rows and draws on Foundry's dice
  (`worldServices`, `rollOnTable`, `foundryRoll`, `realRows`, `plainText`, `rowOf`, `isRealResult`,
  `resultName`): the generator's services, which the sheet, the market and the monsters read too,
  kept apart from the build; `digest.mjs` (pure): the builders' digests and the never-overwrite rule
  they share (`buildStatus`, what a Build does to a document it built before; `sealedBy`, whether
  its digest still matches; `escapeBuilt`, the four-character escape (apostrophe left as it is) that
  the item and character builders write descriptions with: kept apart from Foundry's escapeHTML
  table, which `rulebook/marks.mjs` `escapeHtml` follows for table rows and a created Princess's
  paragraphs, because both outputs are hashed and must not change; a Build compares fresh HTML with
  stored through `storedHtml`, so an escape the server reads back, a quote or an apostrophe, does not
  make an unchanged document read as changed); `world-build.mjs`: what the
  builders share on Foundry (`replaceWhole`, `flaggedFolder`); `import-app.mjs` and
  `templates/import.hbs`: the import window.
- `scripts/chargen/`: the generator. `rules.mjs`: the mechanics (the dice, the table names, the
  system's gift keys) and the readings of a row (slots, damage dice, a kit line, an armor row, a
  bonus row), pure; `fields.mjs`: the steps as fields (tables, roll, patch, has, clear, text, the
  items' source), the blank record, the record a Princess carries filled out from her flag
  (`recordFrom`), the procedure's context, the record as actor and item data, pure; `princess.mjs`:
  the procedure, every field in the book's order over services the caller supplies, pure;
  `create.mjs`: the procedure on Foundry over those services (`rulebook/world-rows.mjs`: the world
  tables, Foundry's dice), the language strings the patches need, the chat card and the warning of
  skipped steps (`reportSteps`, the one report of the generator and the creation mode),
  `missingTables`, `createPrincess` and `createBlankPrincess`;
  `generator-app.mjs` and `templates/chargen.hbs`: the Create a Princess window;
  `templates/chargen-card.hbs`: the card.
- `scripts/sheet/`: the Princess sheet, and the NPC's, an item's and the pile's.
  `princess-sheet.mjs`: the `ActorSheetV2` class (parts: the rails (`tab-rail.mjs`: the pages and
  the dice, their side and placing), head, Virtues, Gifts, Purse, Story, Special, and the foot (the
  Theme, the notice and the logo); `templates/sheet/*.hbs`); `npc-sheet.mjs`, `item-sheet.mjs`
  and `pile-sheet.mjs`: the NPC's, an item's and the pile's (`templates/npc-sheet.hbs`,
  `item-sheet.hbs`, `pile-sheet.hbs`); `plain-sheet.mjs`: the frame those three share
  (`PlainSheetMixin`, over `HandlebarsApplicationMixin(…SheetV2)`: the themed window's options, the
  form's `formNumbers` and `submitRestoring` with a sheet's own refusals through `_refusedSubmit`,
  a row's Edit left live for a viewer who cannot edit, the more-below watch; the class is anonymous,
  so it adds no hook names) and `proseView`, a prose field as stored and enriched, which the
  Princess sheet reads too; `sheet-actions.mjs`: the actions the Princess, NPC and pile sheets
  share (the editable guard, a row's item, Create, Edit, Delete, Post, Roll, Give, the
  cast, the recharge, Into the grimoire, the d20, the curse roll and the import), each sheet
  naming them with its own guards; it imports no sheet module, since a sheet reads them as its class
  is defined; `number-steps.mjs`: the Princess sheet's number controls (the Heart Points bar's
  steps, the shield's arrow and typed box, Air Bladder's widgets; the shield's steps, which copy the
  Heart Points steps) and the two queues they write in, `hpQueue` (which damage, healing, first aid,
  Rest and Picnic share) and `armorQueue`; `item-rows.mjs` (pure): the part of a things row the
  Purse and the NPC sheet share (`magicRow`); `magic.mjs`: casting, a spell written into a thing, a
  page taken out, a recharge; `magic-rules.mjs` (pure): magic's rules (`castSource`, `takesPages`,
  the dice left, the refusals, the pages); `uses-rules.mjs` (pure): a consumable's uses and the
  count dialog's patch; `virtue-view.mjs` (pure): a Virtue's tip and examples from the GM's Virtue
  Examples rows; `ailment-view.mjs` (pure): an Ailment's tip from the GM's Ailments row;
  `curse-view.mjs` (pure) and `curses.mjs`: the curses fold and chip, the tick and the random curse
  (`templates/sheet/curses.hbs`, a partial both actor sheets draw), and `SHEET_PARTIALS`, the
  sheets' partials loaded at init: the fold, and the row pieces the Purse, the Special page, the NPC
  sheet and the pile share (`templates/parts/row-magic.hbs`, `row-edit.hbs`, `own-dice-chip.hbs`,
  `item-pages.hbs`); `rolls.mjs`: the dice and chat cards (a Virtue test at or under the Virtue,
  with advantage `2d20kl` and disadvantage `2d20kh`; a plain d20; d4/d6 pools; the Gift Dice with
  their Mishap; an item's card and die; `templates/chat/*.hbs`, bound by the module's own
  `renderChatMessageHTML` handler on `data-pc-roll`, and two partials in `templates/parts/` loaded
  at `init` with the cards (`loadRollCards`): `text-blocks` (the Gifts page draws it too) and
  `chat-mishaps`, the doubles line and its Mishaps on the Gift Dice and spell cards, called at the
  start of its line with its lines in the card's indent, since Foundry compiles with
  `preventIndent`); `roll-cards.mjs`: the cards in each reader's language (`cardView`, drawn again
  as a message renders by `bindRollCard`) and the posting helpers most cards go through
  (`speakerOf`; `postCardMessage` for a card with no roll and `postRollCard` for a roll, both in the
  user's message mode; `whisperCard` for the whispered creation, level-up and market cards; the
  attack and item cards, the dashboard's damage roll and the Pluck Points card are still built
  where they are posted); `gift-view.mjs`: a Gift's text from the GM's tables; `gift-lookup.mjs`
  (pure): tables by flags, doubles, placeholders, the default dice count, what a Gift ability's
  share icon posts (`abilityToShare`); `host-window.mjs`: opening a dialog or sheet beside a
  detached window; `tooltips.mjs`: the tips (`data-pc-tip` ids to `PUMPKINCOACH.Tip.*`, the
  `sheet-tooltips` preference); `popout.mjs`: the pop-out on core's detach (the `sheet-popout`
  preference); `print.mjs`: the print page (`printPrincess`, `buildPrintPage`, `printContext`,
  `markClipped`; `templates/print/princess-print.hbs`); `print-layout.mjs` (pure): the page, the row
  caps, the portrait's fallback, text out of HTML, absolute URLs, and the dice boxes the sheets draw
  too (`ROMAN`, the numerals of the dice and Trauma boxes; `diceBoxes`, the Gift Dice; `heartBoxes`,
  the Heart Dice in their three groups, under the sheet's words or the page's + and B);
  `princess-view.mjs` (pure): the Princess sheet's context rules (each row's extra die, the Gift
  select, her Gift's title and talents line, which the print page shares, and the Purse's
  encumbrance note, escaped by core's `escapeHTML` passed in); `chargen-mode.mjs`: the creation mode
  (who may use it, the record on the actor, `applyField`, `rollRest`, `pickField`, `changeGift`, the
  Creation page's rows; `templates/sheet/chargen.hbs`); `pick-dialog.mjs`: the picker, a `DialogV2`
  radio list under a filter box; `pick-list.mjs` (pure): its entries and filter.
  `scripts/system-fields.mjs` (pure): the system's field paths. `styles/princess-sheet.css`.
- `scripts/market/`: the marketplace. `prices.mjs` (pure): the tiers, the default price by what an
  item is, the GM's price by name slug, a price named in a row's text or in an item's cost field,
  the legend and its table's name; `stock.mjs` (pure): the aisles out of table rows, a "Market: …"
  table's aisle name, the search, a bought item's record shape; `market.mjs`: who may shop and who
  takes free, the coin item, the stock from this world's tables (and the "Market: …" tables, linked
  Items included), `buy`; `market-app.mjs` and `templates/market.hbs`: the window.
- `scripts/portraits/`: the portrait picker, Air Bladder's ported. `paths.mjs` (pure): the folder's
  prefix, its pictures split into loose ones and subfolders, a picture's name, the die's pool and
  choice;
  `folder.mjs`: the settings, the folder made and scanned by the active GM, the cached list;
  `picker.mjs` and `templates/portrait-picker.hbs`: the dialog and the die; `icons.mjs`: the game-icons
  gallery's setting and manifest (art/game-icons/manifest.json, written by `tools/dev/import-game-icons.mjs`).
- `scripts/give/`: giving. `relay.mjs`: the user queries (the claim and the election of one tab,
  `queryUser`, `registerQueries`); `offer-state.mjs` (pure): the states, the buttons a viewer
  gets, the giver's judgement of an answer and of "done", the targets' order, the gift's data, the
  stacking rule that giving and the piles share (`stackOnto`);
  `offer.mjs`: the picker and the card (`offerItem`, `createOffer`, `bindOfferCard`), the answers
  and the hand-over on both sides, the drops (`offerFromDrop`, `moveItem`, `onCanvasDrop`);
  `templates/chat/offer.hbs`.
- `scripts/dashboard/`: the Game Master's dashboard. `rows.mjs` (pure): the marching order, the
  cells' warnings, the Tables page's groups; `party.mjs`: the Party page (the roster, a row, the bulk
  acts, `PartyPage`); `tables.mjs`: a roll, a table shown, its window and query; `dashboard-app.mjs`:
  the window, its button and hooks; `templates/dashboard/`.
- `scripts/chargen/order.mjs` (pure): the bands of a Princess's things and the lists' order.
- `scripts/changelog/`: `audit.mjs` (pure: the tracked fields, the entries, their lines, the
  fields' names) and
  `changelog.mjs` (the hooks, the card, its rebuild for each reader).
- `scripts/welcome/`: `welcome-app.mjs` (the welcome, `openIfDue` on ready, `welcomeDue`, the shop links;
  `templates/welcome.hbs`) and `guide-app.mjs` (the guide, a settings menu entry for anyone;
  `templates/guide.hbs`, its prose in English, with a contents list that scrolls the window), and
  `settings-tab.mjs` (the system's section in Foundry's Settings tab).
- `lang/en.json`, `styles/pumpkin-coach.css`, `templates/`
- `tools/dev/book-check.py`, `private-check.py` and `install-hooks.sh`: the book-text check, the
  private-infrastructure check (first paragraph) and the git hooks that run both.
- `tools/dev/catalogue-check.mjs`: `npm run check:catalogue -- <core.pdf> [--source dragon <pdf>] [--source bog <pdf>] [--pdfjs <dir>] [--show <table>|<key>|all]`
  reads every catalogued table from local PDFs with a Foundry install's pdf.js build and reports
  the counts; `--show` prints rows for the terminal only.
- `tools/dev/e2e-*.mjs`: the browser probes (Playwright, pinned to the maintainer's probe image),
  each a `dev:<name>` script, run as `FOUNDRY_URL=… npm run dev:<name>` against a Foundry the
  maintainer names outside this repository: `setup` (what the others assume: API, settings, the
  sheet, served files and PDFs, every table built), `import` (Read and Build in the window, the GM's
  edit kept; the book's characters as found still sealed, the fields NPCs gained at their starting
  values), `chargen` (rolled and blank Princesses; things made at once, a step rolled again in
  creation mode too, at the bottom of a Princess's list in the batch's order, never an NPC's or a
  pile's; a shield made with no Armor taking a shield's; two tabs of one GM: a level raise's card
  posted once, one sent with `noHook` too, and core's Create Actor asking in the making tab only),
  `sheet` (pages, rolls, tooltips, theme, the
  creation wand, print, an Observer's view; Armor from a token cleared when it lands on what she
  wears), `dice` (split from `sheet`, 2026-12-05, so that a throw in one hides no check of the
  other: the Heart Dice's pool and roll, Pluck and its lock, spent dice with Picnic and Rest, the extra die, a
  Gift's Armor, Damage and Wounds, a Mishap follow-up, the sheet's d20 (its three ways, Advantage
  2d20kl and Disadvantage 2d20kh, its card whispered to the GMs in core's GM-only message mode),
  first aid at 0 (a friend's WITS test with Advantage, Enter taking Normal, a kit), a Gift Dice
  roll's forced doubles bringing their hurt, healing and random spell as buttons, each done once,
  Pluck under the lock on her player's sheet, the dice ticked and unticked by hand, an ailing roll's dialog (its callout, the reason under the
  shield, its default way glowing and no other; none glowing on the plain d20), an ailing, cursed
  Princess's badges on her card (kept at the roll) and no curse badge once the curse is gone, a curse
  shown in the chat from her sheet,
  and Heart Dice help
  between two clients), `items` (the two
  plain sheets, an NPC's and a thing's: their rolls, number boxes, dice and editors; a spell dropped
  on an NPC taken and shown; an NPC row's Edit for an Observer (the thing's own sheet, read-only; no
  Delete, a forged one asking nothing) and its Post and Delete for the GM; magic: a grimoire's pages
  and what each cast spends, her cast's Undo and follow-ups; an NPC's magic: the GM's Gift Dice, a
  cast with no Undo record or follow-ups, a thing's own dice and Recharge, a scroll spent, Into the
  grimoire and drops onto it, Sapped, the apron's die, a goodie, and a player's number refused; a
  built thing's Rulebook page), `market` (stock, Buy, stacking, Take, the GM's price, a "Market: …"
  table), `give` (accept, decline and take back between two players' clients, a crafted card
  refused), `piles` (Drop into the Dropped Item Pile and back, a player's Edit on its row opening
  the thing's own sheet read-only, a GM's pile shown to a player only once given Owner, a forged ask
  and a missing Query Users permission refused, the switch; a forged ask to drop a spell, or one
  with the switch off, refused; a pile token's tracked attributes; a chest's unlinked token as its
  own heap, for a canvas drop and a drop on its sheet; a pile's spell written into her grimoire only
  once she owns it), `changelog` (the change log between two clients), `dashboard` (the GM's
  dashboard: its button, the Party page's rows, a hurt Princess's splotch, and bulk acts, the Theme at
  its foot worn and kept when opened again, by its questions too, and Give back spent dice popped out,
  its question in the dashboard's own window; the Tables page's rolls and shows, the Rulebook fold
  and its eye, which shows a page to every player by its default ownership; a Party redraw that
  reads neither the Rulebook pack nor the tables; the Damage page's folds, the Party's first and
  open, and a throwaway character's two unlinked tokens on a throwaway scene: numbered, lit when
  hovered, one ticked from the map, hit on that token alone and undone, one removed),
  `undo` (the GM's Undo on a player's cards: a Gift Dice roll, a Rest, damage applied from a card, a
  value changed since left as it is; two writes in one action; a value written over, or the card
  deleted, while the GM is asked; a record the player rewrote refused whole, one reaching another
  character's Heart Points among them; a Mishap Ailment
  follow-up's own card and its button back; the dialog naming the Princesses it changes, as text) and
  `review` (the faults Foundry review #13 observed, each looked for again in a scenario of its own: Spend
  Pluck's forged cards, its one Pluck for one card and a defend's hit given back, One roll for each applied
  again, windows, focus, copies, an Adventure, a stopped purchase, one thing on two offers, tokens one over
  another, the Rulebook and the tables; a fault a later review observes goes here too).
  `lib.mjs` holds their helpers (Linemap's and Base Knavery's pattern: one line per check, a summary
  line, a watchdog, `PROBE_TAG` on everything made; `until()` and `watchWithin()` scale their own
  timeouts by the run's time scale, as `globalThis.__pcUntil` does for code inside `page.evaluate`,
  which cannot reach Node's helpers (`pageHelpers`, installed on every page by `joinAs`); a wait for
  something to show is an until on it, and a fixed sleep is only for a check that nothing happens,
  or a settle: in a page it is `globalThis.__pcSleep(ms)`, scaled like `__pcUntil` (Foundry review
  #9: 29 bare sleeps were unscaled); only
  Playwright's waits take `scaled(n)`, so a caller of the others passes a bare number; a poll for
  the card an action posts tests message ids against a mark of the log taken on the polling page
  before the action (`markMessages()`, or the same id list taken inline), not a time, which the
  server stamps by its own clock; only a cleanup's backstop goes by time, and the hotbar attack's
  poll and a read in the same evaluate as its action still count cards or read the log's tail).
  `settle-world.mjs` readies a probe world: it checks that the world runs this system, points each
  book's setting at the GM's PDF in the `pumpkin-coach` data folder, builds the tables, the books'
  characters and their magic items through the import window when any is missing, and the Rulebook
  compendium when the world has none, then waits until the world stops changing. It refuses a world
  that still holds a probe's leftovers: `sweep` deletes every tagged message, combat (by a tagged
  combatant), actor, item, scene, roll table, macro, folder and user, and settle refuses a world holding any
  of them (Foundry review #10: the folders, tables, hotbar macro and combats had been left to each probe's own
  cleanup). **The probes need the GM's PDFs on the server they run
  against, and print counts and keys only, never a row** (Content policy); invented rows (kitchen
  things) where a probe makes a table of its own.
- `tests/unit/`: vitest on invented fixtures (`npm test`). `tests/unit/stand-ins.mjs` holds what
  several suites share: the invented chargen world and fake services, enough of Foundry's fields to
  build the data models (`loadModels()`, which sets `foundry` only when it is called, so importing
  the module leaves a pure module's test without it), and the marked stand-in language. Vitest does
  not collect it, since it is no `*.test.mjs`. On Windows, run it from a working
  directory whose drive letter is upper case: a lower-case one makes vitest load two copies of
  itself and fail to find its suite.

## The parser, and what the book taught it (2026-11-29)

Base Knavery's parser, ported and extended; the catalogue was proved complete against the v1.2
"Digital Pages" PDF with both the pdf.js 4 build of Foundry 14.365 and the pdf.js 6 build of
14.371.

- Entries are numbered with a period ("7. Name"), and a number set apart from its text joins it
  across a wider gap. Range entries ("1-2:", "3–5:") stand alone over their lines; a table made
  only of them has no "N text" entry to align bare numbers with, so every bare number in range
  starts an entry there.
- Tables stand side by side in thirds of a page (names; the purse), as a region of fractions of the
  page width; four tables share the personality page, so `above` ends a region at a heading as
  `below` starts one. Both headings are looked for on the whole page.
- The weapons are scattered over two pages in no column order, with the "(1)" slot marker set a few
  points above or below the name: a marker alone on its line joins the segment that ends just
  before it. Lines above any entry in their sub-column are dropped (`wraps` is off; Base Knavery's
  d100 lists needed the opposite).
- The starting kit is an unnumbered list (`kind: 'list'`, `count`), one line per entry.
- Each Gift's own items are a labelled paragraph on the first page of its spread, the spreads in
  the d8's order (`kind: 'paragraphs'`, one row per page: the segment opening with `label`, then
  every segment below it in its column down to the one opening with `until`). Row N is Gift N's kit.
- The Gifts' own spreads (2026-11-30, `gifts.mjs`): the name set large over an introduction that
  runs down to "ITEMS:" (`giftHead`: the largest text above the label, over one line or two, then
  the smaller text in the label's column; the row reads "NAME. Introduction" so the 'gift' shape
  names it), "TALENTS:" as a second labelled paragraph, two "Name: text" paragraphs under "Innate
  Abilities" (`kind: 'headed'`, unnumbered: a line that opens with a short capitalised name and a
  colon starts an entry), four numbered Special Abilities (`kind: 'colon'`), and six Mishaps
  numbered "1s–" to "6s–" (`entry: 'doubles'`). The core sets a Special Ability's name as a short
  line over its text ("1. Stargazer"); the supplements set "1. Name: text" on one line. A 'colon' table is
  parsed `named`: an entry must open with a name, so an inline "4. …" wrapped onto a new line stays
  in its entry, and a name without a colon is given one, so every row reads "Name: text" and
  `colonParts` splits it. One core spread sets the capital A of "Innate Abilities" and "Special
  Abilities" as a glyph pdf.js drops ("Innate bilities"), so those headings are matched on
  "Innate" and "Special". Bog Wisdom is one landscape page: its two halves are the spread's two
  sides, each a ref with its own region. Pages are keyed `"<source>:<pdfIndex>"`, and a ref whose
  book is not read makes its rows `unread`, not missing. The check tool reads all 53 tables
  complete from the maintainer's three PDFs.
- Row shapes: 'gift' takes the name set in capitals out of its paragraph; 'named' splits a leading
  name in capitals from its description ("HELM (1) and a CLOAK (1)" stays whole); 'weapon' yields
  name, slots and damage die; 'either' rows offer two choices split on "or".
- pdf.js 6 under Node 24 needs a `Uint8Array.prototype.toHex` polyfill (the check tool has it; the
  browser does not need it).

**The book's other tables, in sections** (the maintainer's ask, 2026-12-02: the tables were all in one
folder, and many were missing). `BOOK_TABLES` in the catalogue reads 45 more: the four Wrinkles,
Wounded, the Magic Mishaps, the Spells, the magic things (Wondrous Items and the short d6 inside its
eighth entry, the example Relics, their looks and recharges, Herbs & Mushrooms, Potions, Enchanted
Weapons), the random monsters and the seven Monster Maker lists, Curses, the strangers' names,
nicknames and reactions, the fairy folk and their names, supper, the weather, treasure and junk;
four tables of the adventure in the core book and eight of The Princess and the Dragon (its repeated
Scorchwoods table read once). Trauma, three paragraphs each under its step's word, joins the sheet's
tables: each step is its box's tooltip (`sheet/trauma-view.mjs`). Each table's `section` is its group
in the import, its subfolder under "From your rulebook" (flag `rulebookSection`, named in the user's
language or, for an adventure, the title read for its characters, so both folders share it; a
renamed folder keeps its name; Monster Maker inside Monsters; creation's, the sheet's and the Gifts'
shared tables stay in the root) and its head on the dashboard's Rollers tab. A table built or kept
that still stands in the root folder moves to its section's folder on the next Build; one the GM
moved elsewhere stays. Gear Prices is filed with the treasure, on whose page it stands. What the
parser learned: a number set "2.Name" with no space, or split "1 4." by the PDF; two entries on one
line where three numbers line up ("3. … 6. …"); `columns: 1` for a list set on a slant; `nested`
(a short list inside an entry, set in the same column) and `fence` (another table's numbers end an
entry) for the d6 inside the Wondrous Items; `gaps` for a number the book's own table skips (the
weather has no 11: no row is invented); a ref's own label or headings, for paragraphs that each
stand under their own; and the kinds 'item' ("Name (1): (2 GD) text"), 'magic-weapon' and 'spell'
(its first line kept apart from its text by " — " in the row, so range and save read back:
`itemParts`, `magicWeaponParts`, `spellParts`). Three more, read only to build things (not rolls,
like the sheet's tables): the Magic Gear, the first two of the magic page's four paragraphs each under
a name set large (`kind: 'titled'`, `parseTitled`: a line belongs to the nearest name above it whose
left edge or centre it shares, so zigzagged and centred paragraphs keep their own; a line in no
name's column goes on with the entry whose last line stands one line pitch above it, within
`WRAP_PITCH` 1.4 body sizes, and overlaps it across, which keeps a paragraph wrapped round a picture
whole: its lines start further in or out, and the Magic Gear's second paragraph lost its last line
until 2026-12-04, the only row of every table to change with the rule; `count` keeps the
first ones top to bottom); the Potions of Healing, the two paragraphs after the potions page's
introduction and above its list (`kind: 'run'`, `parseRun`: paragraphs kept apart by gaps, `skip`
the introduction, each named by the words before its first "are" or "is", `subjectName`); and the
Adventure Treasure, the five things of the core book's adventure, titled in two columns. Names
read "Name: text" so the 'item' shape splits them; a name may hold an ampersand. The check tool reads all 106 complete with the
pdf.js builds of 14.365 and 14.371.

### A Gift's items (2026-12-04)

Found by a read of every book against the code (the maintainer's ask): the three supplement Gifts
each came out of creation, and stood in the market's Gift aisle, as one thing with the rest of the
paragraph for its description. The core book sets a Gift's items apart with semicolons, and that
was the only shape `giftItems` knew. `giftEntries` now reads the paragraph by how it is set, never
by which Gift it is:

- **semicolons**, when it has any: read exactly as before, names included;
- else **a comma after a slot marker** ends a thing ("Tin (1), a kettle (2), …"); what is left
  after the last marker is a plain list of things, unless it holds an "and", which makes it one
  thing (a run of small makings named together), named by its first word with the whole as its
  description;
- else **sentences**: each is a thing, and a sentence that goes on about the one before it (it
  opens with a pronoun) is that thing's description.

In the last two shapes a thing is a phrase, so its name drops a leading "A" or "An". A damage die
told in a clause is taken out with the words that lead to it, so no half clause is left in the name.
Things already dealt to a Princess are not changed.

### Bold and paragraphs in Gift text (2026-12-04)

The maintainer's report: an ability made of several parts (an introduction, then parts that each
open with a bold word) read as one flat run. Nothing had kept the book's bold or its paragraphs:
the face was dropped with the page's items, an entry's lines were joined with spaces, the row was
stored as one `<p>`, and the sheet read it back as plain text.

- **Only the Gifts' Innate and Special Abilities are read this way** (`rich: true` on their parts,
  `gifts.mjs`). Every other table reads exactly as before; the check tool's read of all of them was
  compared before and after. Mishaps are one short paragraph each and stay plain.
- **Bold is the face's real name** (`isBoldFace`: heavy, bold or black in it, the subset prefix
  dropped). pdf.js names a face only once the page's drawing has loaded it, so the reader asks for
  a page's operator list when a rich table needs that page, and only then (`fontNames`); a face it
  cannot name is not bold. The books are opened with `fontExtraProperties`: without it the
  browser's build keeps the name in its worker (Node's does not, so the check tool saw bold where
  the first browser read saw none).
- **The marks, the maintainer's pick**: a bold run stands between two `**`, and ` // ` starts a
  paragraph (the mark the stat blocks' review already used). One row stays one line, so the review
  and `parseRows` did not change; the review says what the marks mean above a rich table. The marks
  and their drawing are `marks.mjs` (`BOLD`, `PARA`, `markedBlocks`, `markedToHtml`), pure and
  importing nothing: the parser, the build and the sheet share them.
- **A paragraph starts** at a line gap over 1.3 line pitches (the pitch is the gap most of the
  entry's lines keep) or over 1.75 body sizes; or at a line that opens with a bold run ending in a
  colon; or at a bullet. The second rule is the one the report needed: the books set such parts
  one under the other with no gap at all. A bold run that merely begins a wrapped line starts
  nothing, so a phrase set bold inside a sentence stays in its sentence. A numbered list inside an
  entry is left in its run: the books set some of those across a line, and breaking only the ones
  that happen to begin a line read worse.
- **A bold name is still the name**: the marks of a bold run that opens an entry are taken off
  before its number and name are read (the supplements set "Name:" bold).
- **A named entry no longer owns a line set above its own first line.** One page sets a note beside
  the heading a few points above the first entry, and it had been read as that entry's first words.
- **Stored** as a `<p>` for each paragraph and `<strong>` for each bold run (`markedToHtml`).
  **Read back** from the stored HTML (`gift-view.mjs markedOf`), so bold and paragraphs a GM types
  into the table show too. A card carries the marked words and each reader's client draws them
  (`gift-lookup.mjs textBlocks`, the `text-blocks` partial), tokens filled inside either kind of
  run. Always escaped text in the system's own tags: no stored HTML is drawn as HTML.
- **The print page keeps bold but not the paragraphs**: its Gift column is fitted to a fixed height.
- **A table read rich is stamped, and a GM with older ones is told** (the maintainer's report,
  2026-12-04: a world whose Gift tables were built on 0.2.0 showed no song names in bold, and nothing
  said why). Build writes `rulebook.format` (`RICH_FORMAT`, 1) on every table read with `rich`
  (`world-tables.mjs`, beside the `hash` seal). On `ready`, the active GM who may write the world
  is told once a login, by a notice that stays (`noticeStaleRich`), how many Gift ability tables
  were built from the book, are unedited (`replace`) and lack the stamp (the pure `staleRich`), and
  that a Build in the import window keeps the bold and the paragraphs. Nothing is read or built by
  itself: reading the PDFs is the GM's. A table the GM edited is never counted, as a Build keeps it.

### Heart Dice from two sources (2026-12-04; Self-Care taken out 2026-12-10)

The maintainer's ruling: the Heart Dice are one pool, from two sources since 2026-12-10. The book has
one Heart Die a level and a Rest that gives back every spent one (core page 43), and one Gift's Innate
Ability that grants an extra Heart Die. From 2026-12-04 to 2026-12-10 a third source, up to five
**Self-Care** dice the GM unlocked and locked, stood in for the GM's free Heart Dice option; the user
replaced it with Pluck Points, which have nothing to do with the Heart Dice (Pluck Points, below).

- **The two** (`LEVEL_HEART`, `BONUS_HEART` in `system-fields.mjs`; `heartGroups` in `dice-track.mjs`,
  `heartSources` beside it): her **Level** dice, one a level, with her Gift's extra die among them
  (asked: it is a Level die, so it comes back at a Rest as the book has it); and the GM's **Bonus Die**
  (`bonusHeart`, granted by `extraDice.heart`; only a GM's "+" gives it and its "−" takes it, its tick
  with it). One pool: the roll, the Picnic, the help on a failed test and the dashboard read
  `heartKeys`, the two in box order.
- **Spent the Bonus Die first, then the Level dice** (asked; the maintainer's pick over spending the
  Level dice first). The row is drawn Level, then Bonus, so `spendPatch`'s "spent from the end of the
  row" is the rule unchanged.
- **Only the Level dice come back at a Rest** (`restPatch` over `LEVEL_HEART`); the Rest card says
  how many Bonus Dice stay spent (`HeartKeptBonus`; a card from before keeps its `care` flag unread and
  reads the same). The dashboard's "Give back spent dice" gives back every Heart Die, Level and Bonus.
- **Every die is a box to tick and untick** by anyone who may edit her (the user's ruling, 2026-12-09,
  when a lock on the Self-Care dice had held more than their count).
- **Self-Care's data is left unread**, not migrated (as the free option's flags were): `selfCare` and
  `heartDice.care1` to `care5` are out of the schema, so a Princess who had them has her Level and
  Bonus dice alone, and her Pluck starts at 0. The change log keeps the old ids' names
  (`ChangeLog.HeartCare`, `ChangeLog.SelfCareCount`), so an older card still reads.
- **Players create Princesses: On / Off** (the user's ask, 2026-12-08: a switch on the dashboard):
  the `player-chargen` setting, on the dashboard's CharGen page since 2026-12-09 (below; it was a
  toggle on the Party page and a row of the settings menu). Both it and `chargen` redraw the CharGen
  page and every client's Actors sidebar, so a player's Create a Princess comes and goes at once. The
  switch is all it takes: every player's Princess is made by the active GM's client (The generator, below).
- **The dashboard's CharGen page** (the user's asks, 2026-12-09: "one shot princesses" in the dashboard,
  "it should not be hidden in setting", the starting level moved there too, on a page "for character
  creation stuff" named CharGen, with "Players may create Princesses" moved from the Party page;
  `dashboard/chargen-page.mjs`, `templates/dashboard/chargen.hbs`). A page after Party on the rail
  (`fa-wand-magic-sparkles`), three controls each writing its world setting at once, as the Party
  page's toggles do (`#whileDisabled`): **Players may create Princesses** (`player-chargen`), **One-Shot Character
  Mode** (`one-shot`, The generator, below) and **Princesses start at level** (`start-level`, a
  1-to-4 select). The labels and hints are the settings' own (`Settings.PlayerChargen` and the rest), so
  the words live in one place. Then a callout on the party's uniqueness, which needs no switch, drawn
  only while One-Shot Character Mode is on, the rule being that mode's (the user's ask, 2026-12-10). With
  the `chargen` feature off, the controls are drawn off and a callout says why; a GM whose role may not
  write world settings sees them off too. The three settings are registered as before (`config: false`)
  but in no settings group (`DASHBOARD_SETTINGS` in `settings.mjs`, which dev:settings counts as placed),
  and each one's `onChange` redraws the page (`refreshChargenPage`), so another GM's change shows.
  **Its look, the user's picks of mock-ups (2026-12-10)**, asked as "Can these on/off buttons just be
  toggles after the section title?" and "the section header need to read as headers and should be bold
  or slightly larger": each control is a section ruled from the next, its header an `h3` in the
  heading face at 23px (a step above the sheet's 20px labels; bold body type was offered and passed
  over) with its control on the same line after it, and the description under it in the soft ink at
  14.5px. The two on/off controls are a switch with its state's word beside it (`pc-switch`, a
  `role="switch"` button with `aria-checked`, named by its header through `aria-labelledby`; the track
  and the word are one button, so a press on either flips it). A plain switch and Font Awesome's
  toggle glyph were offered too; no toggle exists in core, Air Bladder or Base Knavery to port. The
  level is its select. The line that stood above them ("How Princesses are made in this world…") is
  gone, the title naming the page (a short "changes take effect at once" was offered and passed over).
  **Its words were rewritten** at the user's ask the same day ("rewrite these descriptions using
  natural language and not tell the gm things they already know"): plain sentences saying what each
  control does for the table and only what the GM needs (that they must be in the game while a player
  makes one; that the Actors tab opens for the players), not how it is done ("made by your Foundry").
  **Then the user wrote them** (2026-12-10, every text on the page edited and sent back): their words
  are the hints now, with three slips mended (the button's name quoted, "to" read as "top", "CharGen
  Mode" capitalized as the mode's name) and "Origin" left out of the One-Shot hint and the callout, as
  a place of origin picked by hand stays free. The level's hint lost its sentence on how levels above
  1 are rolled, as they asked.
  **A fourth section, the Fairy Godmother** (the user's ask, 2026-12-14: "the Game Master needs an option
  to allow only one specific Fairy Godmother for newly created characters"; A Fairy Godmother for all,
  below): a select under the level's, its title over it and the select the whole width on a line of its
  own, as her words are long (the user's pick of three mock-ups, A; the same in the settings menu, and a
  switch with the select under it, were the others). Its options are the book's way first ("Rolled or
  picked, as the book says") and each row of the world's Fairy Godmothers table, "{n}. {words}".
- **The head, layout A'** (the maintainer's pick of live trials, made for room for ten dice when
  Self-Care dice were among them): the portrait 140px (from 180), the Gift's name 22px over two lines,
  and the Heart Dice panel as the title and Roll over the dice in groups, each under a small label with
  a rule between them; the numbers under the dice are left out (each die keeps its label for a screen
  reader). A tighter one-row layout (221px, smaller dice, an icon-only Roll) was offered and passed
  over. The print page draws the pool as tick boxes: I to IV and + (her Gift's), then B (the Bonus
  Die). The sheet and the page build their boxes with one function (`heartBoxes` in
  `print-layout.mjs`), each with its own labels; the sheet adds only its lock (`fromGift`). **The Level
  dice's label is "Base"** (the user's pick of four, 2026-12-07; it was "Level"): beside the head's
  Level field the word stood twice, which confused players. "Base" says they are the dice she always
  has, against the Bonus one; the tip still says one die per level. Leaving the label out, and "Own",
  were passed over. The groups' code names (`LEVEL_HEART`, `heartDice.level`) stay.
- **The Heart Dice's tip** (`Tip.heartDice`) is the words the user approved on 2026-12-10 for a world
  without Self-Care dice, the only kind since: d4s, Base and Bonus, a ticked die spent, the Bonus Die
  spent first.
- Old worlds: the free option's flags (`heartDiceCount`, `heartDiceSession`) are left unread, not
  migrated.

### Pluck Points (2026-12-10)

The user's ask, replacing Self-Care Dice: "Pluck" is short for Princess Luck. In their words: the
Game Master still unlocks and locks them; the value is labelled simply "Pluck", at most 5; it adds no
Heart Dice to the sheet, but has a + and − button like Armor's that players can use to adjust, "even
when locked. But when the locked it cannot go over the amount it was set to when it was unlocked by the
GM"; it has no mechanical use in the system, being handled at the table by hand; and its hover tip is
simply "Ask GM about spending Pluck". Since 2026-12-15 a player may spend it on a d20 roll's card
(Spend Pluck on a d20 card, below), and the tip says so. Their picks, asked: unlocking sets every Princess's Pluck back to
0, as Self-Care's unlock did; and the ceiling holds the GM too. Their added ask: on the dashboard's
Party page, the Self-Care count gives way to Pluck as current/max.

- **Data** (`pluck: { value, max }` on `CharacterData`, each 0 to 5; `MAX_PLUCK`, `pluckOf` in
  `sheet/pluck.mjs`). `max` is her ceiling. **While unlocked, a change sets both**, so the ceiling
  follows what is set and locking writes nothing to anyone; **while locked, only `value` moves**, held
  to 0..`max`, and a `max` sent is dropped.
- **The rule holds whatever writes**: one pure function (`pluckPlan`) applied in the model's
  `_preUpdate` (`#holdPluck`, beside the level guard), so the steps, a macro and a crafted update from
  a player or the GM are all held alike. The GM is held by the ceiling too (the user's pick): to go
  higher, the GM unlocks. The unlock's reset passes `pcPluckReset`, honoured only for a GM, the one
  write the lock lets through. **And whatever creates** (Foundry review #12): a player's new Princess
  naming a Pluck is held in `_preCreate` as a change from 0/0 is; a Game Master's keeps what her data
  names (a copy, an import), as her level does. **And through an operator** (Foundry review #12): a
  `system`, `pluck` or `level` sent inside core's `_replace` or a ForcedReplacement is read through it
  (`sentValue`, models.mjs; the level guard and the fall's mark too), and a part a guard takes out of a
  `system` sent whole is put back as stored, since a part left out of a replacement is reset.
- **The sheet**: after her Level on the Pronouns and Level line (`.pc-pluck-line`; the user's pick of
  three mock-ups, 2026-12-10, over a panel of its own under the Heart Dice and a line under Armor), its
  word, then − and + steps with the number between them, each step a clover with its sign over it, after
  the shield steps of Armor. Locked, a lock follows the number (the user's pick over showing the ceiling
  as "2/3"). The steps queue per Princess
  (`stepPluck` in `number-steps.mjs`) and are drawn for whoever may edit her, each off at its end:
  − at 0, + at 5, or at her ceiling while locked, with a lock beside the number then. No typed box: 0 to
  5 is a short range. The whole panel carries the user's tip (`Tip.pluck`).
- **The Party page**: the lock button stays as Self-Care's was, reworded "Pluck Points: Unlocked" /
  "Pluck Points: Locked" with its tips, its confirm and its public card (`togglePluck`). Unlocking asks,
  then sets every Princess's Pluck and ceiling to 0 (every `character` actor, filed in the Party folder
  or not; `pcSilent`, the card tells it). A **Pluck column** after the Heart Dice's shows her Pluck of
  her ceiling, "2/3", as the table's other ratios are, under a clover with a tip saying what the two
  numbers are.
- **The setting** "Pluck Points" (Homebrew since 2026-12-15, Rules and Play before), off at first as Self-Care's was. Off, no sheet shows
  Pluck and the Party page has neither the lock nor the column; her numbers are kept.
- **Names**: the code says `pluck` (`pluckOn`, `pluckOpen`, `SETTINGS.pluck`, `SETTINGS.pluckLock`), but
  the two settings keep their stored keys (`self-care`, `self-care-award`) and the lock's card its id
  and template (`self-care`), so a world keeps its choice and an older card in the log draws, now in
  Pluck's words.
- **The change log** tells her Pluck (`pluck.value`) as a number; the ceiling, which follows it, is not
  told apart. The print page has a Pluck box after Armor, blank to be written in as her Heart Points
  are, while the setting is on.

### Spend Pluck on a d20 card (2026-12-15)

The user's ask: while Pluck Points is on, a player may spend 1 Pluck to take back a card, and a new card
says "<her name> spent Pluck to pretend that never happened." The books have no Pluck rule (read for it
the same day), so this is the table's own. Their answers, asked: only a d20 roll; anyone's, the Game
Master's SAVE for a monster included; players only; the card is taken away and nothing is rolled again by
the system (whoever rolled it rolls again by hand); paid by the player's assigned Princess; the damage
applied from it comes back too; confirm first; the user's words for the card, as given; the sheet's Pluck
tip names the clover.

- **Which cards** (`pluckCard`, `chat/pluck-rules.mjs`): a card whose first die rolled is a d20 (the
  card's name is its author's word; Foundry review #13) and whose name in its flag is
  `virtue-test` (a Virtue test, any character's SAVE, a defend), `d20`, `attack` (a Princess's or a
  monster's), `first-aid`, or `initiative` when it names its combatant (the rolled one: the curse card
  that rolls nothing has no roll, and an initiative card posted before this change has no `combatant`
  flag, so it shows no clover). Not a pool, the Heart or Gift Dice, a Heart help's d4, an item's die, a
  spell, damage, or any table's roll.
- **Who sees the clover**: a player, never a Game Master, while the setting is on, who can read the card
  (`isContentVisible`) and has a Princess to pay with. It stands at the card's foot where the GM's Undo
  does, `fa-clover` alone at the Undo's size (the user's pick of a mock-up, A, over the words "Spend
  Pluck" beside it), its tip "Spend 1 Pluck to pretend that never happened".
- **Who pays** (`pluckPayer`): her assigned Princess when she owns her; else the one Princess the player
  owns; owning several and none assigned, the player picks one in the confirm.
- **The confirm** (themed, Yes the filled default, `DialogV2.wait` since core's confirm defaults to No):
  "Spend 1 of <her name>'s Pluck (n left) to pretend that never happened?", with a line for each thing
  that comes back with it: damage applied from it (a defend's too), a Heart help given to it, a
  combatant's initiative. At 0 Pluck the click only says she has none; with no Game Master on, or no Query Users permission, the
  player is told before anything is asked (`mayQueryGM`, as a Drop).
- **It runs on the active Game Master's client** (the relay query `pumpkin-coach.pluckUndo`,
  `servePluckUndo`), since a player may not delete others' cards. The GM's client checks everything
  again from the server's word for who asked: the asker is a player who can read the card, the card is a
  d20 card, the paying Princess is theirs by the payer rule, Pluck is on and she has at least 1. It does so
  in its turn, one spend at a time, whatever the card (Foundry review #13: two cards confirmed together with 1 Pluck
  left each found her with it, and both went):
  1. A defend test already applied gives its hit back first (`takeBackHit`, below). The later cards that changed it go back first, newest first (`linkedCards`): the cards whose Undo
     record holds an update to this card (the `DAMAGE_APPLIED` mark an Apply, an area or a defend sets
     inside its own recording) and the Heart help cards that are its own. Each record is applied
     (`applyUndo`) and its cards deleted. A card with no record changed nothing, so it is never one.
  2. The card's own record, if it has one (a Princess's card; a monster's keeps none), is applied and the
     card deleted; with none, the card is deleted. A value changed since by something else is left, as
     the GM's Undo leaves it, and the player is told how many.
  3. An initiative card also clears its combatant's initiative and two-actions mark, so the tracker
     offers the roll again (`combatant` uuid flag, `combat.mjs`): only the number this card gave. A newer
     one, rolled again or typed by the GM, is left, and counted with the values left.
  4. Then her Pluck goes down by 1 in her Pluck queue (`stepPluck`, `pcSilent`), and the new card is
     posted as her, in her theme, keeping no Undo record (`pluck-spent`). It is whispered as the card
     was, to the player who paid too (`spentTo`: a roll made to the Game Master alone left them no sign
     of where their Pluck went). A card that cannot be posted takes nothing from what was done.
  A step that fails stops it: no Pluck is spent, and the player is told that part could not be taken
  back. An answer that does not come in time is not told as a refusal, since the GM's client may still be
  at it: the notice says to look at the chat first.
- **What a card names is believed only as far as the world bears it out** (Foundry review #13). A card's
  flags are its author's word, and the GM's client acts on them with the GM's rights: a player's card
  naming any message as its help had that message deleted, and one naming a monster's combatant had its
  initiative cleared. A help is the card's own (`ownHelps`) when the message named is a help's card, by
  the one the list says asked it, and no other card names it. A combatant counts when the card's author
  may roll for them (`authorOwns`).
- **A defend test already applied gives its own hit back** (`takeBackHit`, `sheet/defend.mjs`; Foundry
  review #13: the Pluck went and the damage stayed). In the defend card's queue, out of the Apply's own
  Undo record. When the Apply hit nobody else it is undone whole, its dice card with it, so the damage is
  rolled again. When it hit others, the record is cut in two (`splitRecord`): this hit's part is put
  back, and theirs stays on the dice card and in the GM's Undo. The test card's going then sends the row
  back to waiting (`onDefendTestGone`). Once the Apply's card is deleted nothing holds the record, so the
  spend is refused before anything is touched, and the notice says why.
- **The clover follows the switch at once**: turning Pluck Points on or off draws the cards again on every
  client.
- **One spend at a time over every tab of the GM**, and never beside an Apply (One turn over a user's
  tabs): two requests each elect a tab, and two tabs serving one each took back two cards for one Pluck.

### The Armor line (2026-12-10)

The user's ask: armor and shields always say what Armor they add in their description, ending it
with a line that gives the number, as their example of a heavy armor did. The book's text, as the import or the market reads it, never says
the number, and a shield's is often empty.

- **Drawn when shown, never stored** (the user's pick, asked against writing it into the stored
  description when a thing is built, dealt at creation or bought): `armorLine` (`system-fields.mjs`)
  reads the thing's own `system.armor` each time, so the line always says what the thing gives. A
  changed Armor shows its new number at once, and things made by hand or built before need no new
  Build. Nothing for 0.
- **Where**: the last paragraph of the Purse's description fold (`armorParagraph`, `sheet/item-rows.mjs`;
  a thing with no words but an Armor gets a fold holding only the line, so its name glows and opens as
  the others do); the thing's chat card, written into the card when it is posted, as its description
  is; and the Marketplace row, under its text (`stockArmor`, `market/stock.mjs`: the book's armor and
  shields by their class, `ARMOR_VALUES`, a thing from the GM's own tables by its own Armor). Not on the
  item sheet, whose Armor field sits above the description.
- **Its look**: plain, `Sheet.ArmorLine` with its number on a line of its own in the description's type,
  as the user's example (their pick, A1 of a mock-up beside the word in bold), `pc-armor-line`.
- It says what the thing gives while she wears it; whether it counts toward her Armor is the equip tick's
  business (`armorFrom`).

### Rules terms in bold (2026-12-04)

The maintainer's report, with two marked-up pictures of the Gifts page: words that should be bold
were not. Both editions of the core book and both supplements were read for it: on the Gifts'
pages the books set only an ability's parts in a bold face (the entry above), never the rules'
terms. So the terms the maintainer marked are bold by the system's own doing, wherever a Gift's
words are drawn.

- **Which terms** (`TERMS` in `sheet/gift-lookup.mjs`), the kinds the maintainer marked, and their
  like across every Gift read: the two placeholders, unfilled, in their brackets; a SAVE; the three
  ranges; Armor with its capital (the number: the books write the worn thing small); a curse, either
  case, as the noun; advantage and disadvantage only before "on" (the rule, not the plain word).
  Then, at the maintainer's word the same day: an Ailment (the word, and each of the three by
  name), Trauma, and the Virtues' names in the books' capitals; then Wounded and Sapped, with
  their capitals; then (the maintainer's ask, the same evening) Spend Time, Spending Time too, and
  a Gift Die or Gift Dice, each with its capitals. Heart Points, damage, lengths of
  time and tests of a Virtue as such were left unmarked in the pictures and stay plain.
- **Done as the words are drawn, not at Build** (`boldTerms`, inside `textBlocks`): the Gifts
  page, the print page, the Gift Dice card and the ability card all take it from the one place, a
  table built earlier needs no rebuild, and words a GM types get it too. Nothing is stored. A run
  already bold and a filled placeholder are left whole.
- Mishaps are not drawn through `textBlocks` and stay plain (the report named the abilities).

### Undo on a card (2026-12-04)

The maintainer asked whether a GM could undo a chat card, as Ctrl+Z would, as though it never
happened. Core has nothing for it: deleting a card leaves what its action changed, and core's Ctrl+Z
is the canvas's (tokens, walls, drawings). Nothing recorded what an action changed, either (the change
log keeps display lines, and silent writes are not logged), so the system records it.

- **Scope (asked)**: a Princess's own cards: her rolls (a Virtue test, a d20, a pool, an attack, a
  thing's die), Heart Dice, Gift Dice, a friend's Heart Die help, Rest, Picnic, damage taken (with the
  Wounded roll it brings), Wounded, healing, first aid, a spell cast, a curse rolled, a goodie eaten,
  a Mishap's follow-ups. Not giving, the market, creation or a level raise: each has its own way back,
  and undoing them would reach into other people's things. A monster's roll keeps no record
  (`withUndoFor`): deleting it is enough. So does a cast or a goodie eaten by anyone who is no
  Princess (Magic for anyone who is no Princess). A hit the Game Master lands on another character
  (Damage and Wounds, 2026-12-06) keeps one, on their card: undone, their Heart Points come back.
- **No trace (asked)**: the action's cards are deleted, nothing is posted, and only the GM who
  clicked is told, by a notification.
- **A second way back** (2026-12-15): a player's Spend Pluck takes a d20 roll's card back through the
  same records and the same `applyUndo`, on the active GM's client, and it does leave a card, saying so
  (Spend Pluck on a d20 card). `judge` takes `quiet` there, so the GM is not shown the player's refusals.
- **The recorder** (`chat/undo.mjs` `withUndo`): the action runs with a recording open. While it
  is, this client's `preUpdateActor`, `preUpdateItem` and `preUpdateChatMessage` hooks keep each
  changed path's value before and after; `createItem` (this user's) keeps what was made,
  `preDeleteItem` the whole of what was deleted, and `createChatMessage` (this user's) the cards it
  posted. A path new to the document is kept at its highest new part (`absentTop`), so a new flag
  goes whole when undone, not leaving an empty object that would still read as set. A path under a null is
  kept at the null, which is put back (a defend row's hit; Foundry review #13). When the
  action ends, the record goes on the first card it posted (`flags.pumpkin-coach.undo`, written by
  the client that acted, a player's as much as a GM's); writes to its own cards are left out, as
  they are their making. The changes are kept as a list of `{ path, before, after }`, never an
  object keyed by path: Foundry expands the dotted keys of the data it stores (the first build's
  record came back nested, and every field read as changed since). An action inside another (damage bringing a Wounded roll, a whole damage
  card applied to three Princesses) joins the outer recording: one click made it, one Undo takes it
  back. The record is plain data: the rules on it (`undo-rules.mjs`) are pure and tested. An action
  that fails part way keeps the record of what it wrote and posted before it failed, and the error
  still goes to its caller (Foundry review #9).
- **The wrap goes after the dialogs**, round the writes and the card only, the card's drawing
  included (roll-cards.mjs `postRollCard` and `postCardMessage` render its template, loaded at
  start, inside the wrap: at the sheet's wrapped rolls, a cast, a goodie eaten and a friend's Heart
  Die help, as at Rest, damage, curses and the Mishap follow-ups before; the attack's card, built by
  hand, is still drawn before it opens), so a recording is open for as short a time as can be. The
  risk accepted: one recording is open on a client at a time, and another action started on the same
  client while it is open (a second click elsewhere in that instant) joins it. A write a client makes
  for another user (a player's Princess made, a Drop, giving's hand-over and the offer card's state)
  carries `pcUndo`, so it never joins a recording that client has open in the same moment. A card's
  button and a write served for another user record alone (`withOwnUndo`): a recording already open
  on the client is waited out, never joined, so one Undo cannot take another action with it and a
  served Apply cannot go into the serving client's own action. The Heart help's repost is recorded
  nowhere (`pcUndo`). An action started on the client while such a recording is open still joins it:
  making joiners wait would deadlock against the Heart Points queue (Foundry review #10). A wait for
  a die to land inside a recording (a Mishap follow-up's damage or healing) is made with the recording
  set aside (`outsideRecording`): nothing else is recorded meanwhile, an action started then records
  alone, and the recording waits for it to close before it goes on (Foundry review #11: a chat line
  typed while the Dice So Nice die rolled went into the follow-up's Undo).
- **The button** (`bindUndo`, last in the `renderChatMessageHTML` chain): a small rotate-left glyph
  at the card's foot, right, for a GM only, on a card with a record. Its own class, not
  `pc-card-control`, since `bindDamageCard` stops at a card that has one. Old cards have no record and
  no button.
- **On a click**: each field the action wrote is compared with its value now; one changed since
  (someone wrote over it) is left as it now stands, and the confirm dialog says how many. The rest
  is put back last op first, with `pcSilent` (the change log stays out) and `pcUndo` (nothing is
  recorded): a field set back to its value before, one that had none deleted with core's
  `ForcedDeletion`, a thing made deleted, a thing deleted made again with its id (`keepId`). Then
  the action's cards go, and the one clicked: a test card a friend's Heart Die helped is posted again
  under a new id, carrying the record it had.
- **After the dialog (review #6)**: the dialog waits on the GM while others play on, so after a yes
  the card is read again. If it went meanwhile (another GM undid it, or a test card was posted again
  with a help, whose new card has its own Undo), the Undo stops with a notice. Its record is judged
  again and its values compared again: a value written over while the dialog was open is left as
  well, and the closing notice says how many more. Each step runs on its own: one that fails is
  logged and the rest still run. The cards are then kept, since they hold the only record, and the
  GM is warned that part was left. A second Undo finishes it: a value already set back reads as
  changed since, and a thing already deleted or made again is left. A thing made again is never
  replaced (no `createOrReplace`), so one remade or edited since stays. The conflict check reads
  each op's own paths, kept per op, never per document: two writes to one document (damage, then the
  Wounded roll it brings) name different paths. It had cached the first op's paths for both, and
  left the Wounded roll's marks as "changed since".
- **A friend's Heart Die help** keeps an op of its own (`{ type: 'help' }`) and only the roll and
  the die spent: writing the help onto the test card posts that card again, perhaps from another
  client, and recording it would delete the reposted card. Undone, the die comes back and the line
  comes off the test card, its outcome judged again (`helpedOutcome`), in place. Undoing a test card
  does not undo the helps on it: each help card has its own Undo.
- **What a damage card's apply leaves**: the damage card's stamp is one of the writes, so the Undo
  takes it off and the card's Apply comes back; a Mishap's follow-up likewise gets its button back.
  Each follow-up's mark is a flag of its own on the roll's card (`followDone<index>`), so undoing
  one leaves any other used since as it is (review #6).
- **Who is trusted (review #6)**: a healing card's Heal and a Mishap's follow-ups also need the card's
  author to own the Princess it speaks for, or be a GM (`authorOwns`), when drawn and when run: the
  speaker is the author's word, and a GM's press of a forged card would have written to another
  player's Princess (Foundry review #8, as `authorOwnsGiver` for gifts). The record is the acting client's word. It sits on a card whose
  author may rewrite it at will (a message's author owns it), and the GM's client runs it with the
  GM's rights. A hand-written record could have made a player a Game Master, or deleted a scene. So
  the GM's client judges the whole record before the dialog and again after it (`undo-rules.mjs
  judgeRecord`, pure and tested). It judges against the card's author as the server knows them:
  `message.author`, which no player may change, never the record's own `by`. If any part fails, the
  whole record is refused: the GM gets a warning, the reason goes to the console, and nothing
  changes. A record may touch only these:
  - a Princess (a character Actor, not a compendium's), at her `system` data or the system's flags,
    but never her level: only a GM's write may change it (data/models.mjs), and no recorded action
    writes it;
  - a thing of hers, likewise;
  - another character's actor (an `npc`, a world one or an unlinked token's own: the kind `npc`,
    `undo.mjs kindOfDoc`), at its Heart Points alone (`system.hp.value`), and only in a Game
    Master's record (`facts.gm`): the GM's hit from the Damage page or a card's Apply
    (2026-12-06). A player's record naming one is refused whole;
  - a card, at the system's flags under a key (the applied stamps, a Mishap follow-up's mark);
  - a thing deleted, made again only on a Princess, only as one of the system's Item types, and
    without the ownership, stats and folder it was read with;
  - a help, taken off only when its card is one of the record's own and the author asked for it;
  - only cards the author posted.

  Never a document's bookkeeping (`_id`, `_stats`, `sort`, `ownership`), `type` or `folder`, and no
  path that is not plain keys (no operator prefix, nothing that reaches a prototype). Each document
  is judged as resolved, never by the shape of its uuid. A compendium's uuid, or one that cannot be
  read, is a refusal; one that names nothing now is let through, since nothing is written to it.
  When the author is not a GM, every write must also be one the author could make themselves
  (`canUserModify`, and ownership of the actor a thing is made on), so the Undo does nothing its
  author could not. Ownership is judged at the click, so a player who has since lost a Princess has
  that card's Undo refused. The warning says the record would change something its author may not
  change, or something an Undo never touches. The button still shows on such a card; the judging
  happens at the click, where it can be told.
- **The dialog names whom it changes** (the maintainer's ruling, 2026-12-04, asked after review #6,
  which had left the dialog as it was): under its question, the confirm dialog names the Princesses
  the Undo will set back, each once, in the record's order, joined the language's way (core's list
  formatter, `Intl.ListFormat` in the game's language; commas if it fails). A Princess is named for
  a write to her, and for a thing of hers set back, deleted or made again. A card (an applied stamp,
  a help's line) and a document gone name nobody, and neither does a write already left because it
  changed since, so a Princess whose every recorded value was written over is not named. Which
  documents is pure (`undo-rules.mjs touchedBy`, over the judge's kinds and the steps `inverseOf`
  would run); the names are read from the documents, a thing's from its Princess, and two Princesses
  of one name are both named. A name is the GM's own world data, so the line is escaped whole. The
  string is plural, one Princess or more, though no count is shown; the changed-since line stays
  under it. A record that writes no Princess (a roll whose dice are not kept track of) has no names
  line, and another character hit is not named: the line names Princesses.

## The import (2026-11-29)

One window (`import-app.mjs`, ApplicationV2): each book's path on the server (core's file picker,
or an upload from this computer into the `pumpkin-coach` folder at the data root) with its page
offset, Read, then every table, grouped by section (character creation; the tables the Princess
sheet reads; Wrinkles, Wounds, Magic, Monsters, Monster Maker, Curses, Strangers, Treasure; each
adventure under its title; the Gifts' shared tables; then each Gift's three tables under "Gift N:
<name>"), with its rows in an editable box (one per line,
"N text" or "N-M text"; `parseRows` reads them back), and Build. Read saves whatever paths are
typed first, so the button is never disabled; Enter in a path or offset field reads too, and
never submits the form (which is Build). A row corrected in a box is what the window keeps after
Build, so a later Build writes the correction again, and the boxes keep their open state over a
render (`details[data-sync]`). **Every redraw keeps the form** (Foundry review #8): the ticks, every
box's text, and a book's path or offset typed and not yet saved (kept only while it differs from the
setting) are read from the window before it is drawn again, so opening the import while it is open
(welcome, guide, generator, a sheet, the settings menu) or moving it between windows undoes nothing.
Only a fresh Read, a new book path, and the render after a Build (which keeps the form itself, then
shows the rows as built) draw from what is stored. A Build is a state: while one runs, the render
draws its button disabled and a second Build is refused; Read, Browse and Upload are drawn disabled
and refused too. A read replaced meanwhile (a book picked from a picker opened before the Build, or a
Read started before it) is left alone at the Build's end (Foundry review #9). Browse opens at the
book's path when one is set, else where the picker last was: the rulebook folder exists only after
an upload. The window is one instance kept for the session, as the dashboard's is: closed and opened
again, it shows its read and the form as the GM left it (the form is saved on close), and a Build
still running holds. An uploaded PDF, like any file in the user data, can be fetched by
every user of the world, and its path is a world setting every client receives: the window, the
setting's hint and the guide say so, and the GM decides (user's default, 2026-11-30: warn, keep
the upload). Tables land in a "From your rulebook" folder under
their catalogue names (the per-Gift ones in its "Gifts" subfolder, named "<family>: <Gift name>"
from the Gifts rows just read, else the world's Gifts table, else "Gift N"), each with
`flags.pumpkin-coach.key` (the name's slug, or the per-Gift key, so a rename is still found) and
`flags.pumpkin-coach.rulebook.hash` (a digest of the rows as stored); core's Duplicate copies the
flags, so when two tables carry a key the oldest is used and the console says so once. A rebuild
creates the new rows before deleting the old, so a failure never leaves an empty table, and a
table with no catalogue formula gets one die over its highest row. A rebuild replaces only a
table whose digest still matches; a hand-made or edited table shows "yours: kept", unticked and
locked, and is reported by name. The digest is cleared first on a replace and written last, and a
table built from the book (`rulebook.built`) with no digest is built again: a Build cut off part way
(a reload, a dropped connection) is finished by the next one instead of reading as the GM's own
(review #3). **A Build writes only what changed** (Foundry review #8: every Build rewrote every table,
five requests each, and gave its rows new ids). A sealed table that already holds the rows and formula
a rebuild would write (`sameRows`: every field the digest reads, compared whole) keeps its rows and
their ids; only its name (by the stamp), folder and flags are brought up to date, and core sends
nothing when they match. A sealed item whose digest and system flags (its digest aside) match the
fresh item the model makes from the build's data (`builtAlready`) is not written, as `writeCharacters`
already left an unchanged character. A character is compared the same way (`sameCharacter`). Every
HTML field is read on both sides as the server stores it (`storedHtml`, digest.mjs; `htmlAsStored`),
because the server writes `&quot;` and an escaped apostrophe back as the characters: a thing or
character whose text held a quote had been written again on every Build (Foundry review #9). The
seals are still hashes of the stored bytes. Both still count as replaced, and a skipped item is still linked
and still offered to `repairCutCopies`. Anything that differs, or a Build cut off with no digest,
takes the full path: digest cleared first, new rows created before the old are deleted, digest
written last. **The window says what a Build would change** (the user's ask,
2026-12-08, after a caster on dev had gone without the Gift Dice a Build would give it: the window
said to rebuild for every character built before, changed or not). A table reads new, will change,
unchanged or yours: kept; the things a table makes and each adventure's characters are counted the
same way (n new, n to change, n unchanged, n kept). The counts come from the plans the Build itself
follows (`planItems` and `plannedLinks` in world-items.mjs, `tableFate` in world-tables.mjs,
`planCharacters` in world-actors.mjs), worked out at each draw (`#planFates`) from the rows as drawn
(a box's text as typed, else as read), so the window and the Build cannot disagree; text typed in a
box shows at the next draw. A character's count reads the world's spells as they stand, so a spell
the same Build changes shows only after it. A thing built by an older version and otherwise the same
is unchanged: the version that built it is no longer compared (`ownFlags`), as a character left alone
already kept hers; it had made every thing read as changed after an update, and be written again.
The boxes are ticked as before. **A character's play is no change** (the user's ruling, 2026-12-08:
a Gift Die spent on a built caster had made her the GM's own, so no Build would give her anything again).
Her seal and the Build's comparison read her as a Build leaves her (`asBuilt`): her Heart Points at
their most, and her Ailments, Trauma, curses, spent Gift Dice, the GM's extra Gift Die and Sapped at
the model's initial (`PLAY_STATE`). So a seal taken at her Build still matches her once played, and
only a change to what the book gives (her most Heart Points, SAVE, Armor, notes, things) makes her
yours. A rebuild keeps her play: none of it is in the data written, and the Heart Points she has
lost stay lost within her new most (at her most, she takes the new most). Her things carry nothing
play changes. A row stores a short `name` and, for gifts, named rows and
weapons, the full text as `description`, so the generator can parse slots and damage from it.
Proved on Foundry 14.371 in the browser: 18 of 18 read, built, a hand edit kept on a re-read. The
three-book read (53 tables, 2026-11-30) is proved by the check tool on the maintainer's PDFs; its
browser proof is pending. The shield's word and the relics' spells are read as the Build reads them, from the boxes drawn ticked
(`#buildInputs`, which `#onBuild` writes from too; Foundry review #10: the window had read every table read, and
an unticked Spells box's draft). Every table with rows is still planned with them: a table's things hang on its
own rows, so a ticked table's count is the Build's. A table the GM made their own is locked unticked and never
built, so it shows no items line.

**The books' magic things are built as items** (the maintainer's ask, 2026-12-02;
`rulebook/world-items.mjs`). A Build makes items from the rows of the ticked tables that hold
things (`ITEM_TABLES`: the Spells, Wondrous Items, the adventure's Hoard, Relics, Potions, Herbs &
Mushrooms, Enchanted Weapons; since 2026-12-03, at the user's ask, the creation tables' Weapons
and Armor too), **before** the tables, and then builds those tables with each such
row a `DOCUMENT` result linking its item (the row keeps its name and text), so a roll gives the
item. A spell row makes a `spell` and a scroll of it ("Scroll — " and the name, one use; the
scroll is linked from no row). A thing gets its slots, text and the die and Gift Dice of its own
read from the brackets after its colon (`itemParts`, all brackets or none), else Gift Dice told in
words (`textDice`), and with dice of its own its recharge sentence; a potion or herb one
use (the uses flag 1 of 1); a thing named a shield the book's shield Armor; a relic its pages,
the Spells rows its text names (longest name first, matched as whole words, against the Spells
rows as edited when that table is ticked, else as read). A creation weapon is its die, slots and
the text after its damage (`weaponParts`), each row linked. The Armor rows give each class of armor
once, named as creation deals it ("{kind} armor", with the first text a row gives that class) with
the book's Armor and slots, and a shield once (key `armor:<heavy|light|shield>`); only a row that
gives one piece is linked, so the row of armor and a shield, and no armor, stay text. Items land in
the Items folder "From your rulebook", a subfolder per table named by the table (the scrolls in
"Scrolls"), each folder found again by its flag. The promises are the tables': key
`<table key>:<slug>` (scrolls `spells-scrolls:<slug>`), `rulebook.hash` a digest of the stored
name, type, picture, system and uses, replaced in place only while it matches, a kept item still
linked from its row and reported by name, the digest cleared first and written last. The import
shows "builds N items" on each such table; `game.pumpkinCoach.worldItems()` lists them; the settle
script builds when none exist. **The Phase 4 extras** (the maintainer's ask, 2026-12-02): the Magic
Gear builds a grimoire (no pages) and a thing that gives a Gift Die, marked by their place on the
page (`ROW_MARKS`, structure, never a name); the Potions of Healing build things of one use whose roll
is the dice their text heals by (`healRoll`: dice before HP or Heart Points), so the row's die heals;
the Adventure Treasure builds by each thing's own words (build `thing`): a potion, elixir, draught
or tonic by name, or a thing its text has eaten, drunk or consumed, is one use and heals by its dice
(`isConsumed`); otherwise a die of damage in its text makes it a weapon (`damageRoll`); Gift Dice of
its own ("has" or "with" N Gift Dice or GD, `textDice`) bring its recharge and the spells it names as
pages. **A copy cut short is brought up to date** (2026-12-04, with the wrapped-paragraph rule above):
after a Build rebuilds its items, a thing any character carries whose plain description is a strict
start of a rebuilt item's (of its type), stopping mid-sentence and at least 40 characters long, takes
the rebuilt description (`cutShortOf`, `repairCutCopies`), and the import says how many. The match is
by text, since the GM may have renamed the thing; nothing else of it changes. **A thing of uses is no weapon for its die** (`itemKind`): a potion's die is its healing, so
it keeps its uses and gets no attack; with its uses turned off it is a weapon again.

## The generator (2026-11-29)

**Create a Princess**, at the top of the Actors sidebar for the GM (and for players when the
`player-chargen` setting is on, switched on the dashboard's CharGen page; the `chargen` setting
is the feature's switch). A small window (`generator-app.mjs`) takes a title (default "Princess"), a name
(blank rolls one), pronouns, the Gift (rolled, or a row of the world's Gifts table, chosen in its
select or in the Gift picker its list icon opens) and whether to open the sheet;
`api.createPrincess(options)` does the same without the window. The window keeps
what was typed and picked when it is drawn again, as opening it again while open does to show tables
built since (Foundry review #8). A Gift another Princess of the party has is in the select greyed, "(Taken:
…)" after its name, and the list icon is off only while the Gifts table is not built (the user's ask,
2026-12-10: with every Gift held it had gone off, and the window looked broken). With the party full
(A unique party, below) the window has no fields and no Create buttons (the user, 2026-12-10: nothing
there could make a Princess; it had shown the whole form with both Create buttons off). It is titled
**"Party is full!"** with a crown for its icon and 520px wide, not 480. It shows a crown badge in the
Candy theme's purple, why in the heading face at 23px (`Chargen.FullGift`/`FullGodmother`), what
makes room in bold (`Chargen.FullRoom`: moving one or more Princesses out of the Party folder, their
words), and one wide Close. This was the user's pick D of four mock-ups, after a single line of warning
text, which they wanted "bigger and more noticeable". The notices keep the two sentences as one
(`PartyFullGift`/`PartyFullGodmother`). Core sets a window's title and icon only on its first draw, so
`_configureRenderOptions` sets them, and the width, on every draw from the party it reads then. The
one reused window, reopened once there is room, is Create a Princess again. The two buttons stand apart (`gap`: they had touched
since A blank Princess was added beside Roll and create).

**The Virtues' formula and the re-roll** (the user's asks, 2026-12-08): two Character Creation
settings, read through `creationServices()` (gift-switch.mjs), so every way of making a Princess has
them: the generator, a player's Princess made by the GM's client, creation mode's Roll and Roll the
rest, and Randomly Generate after core's Create Actor. `virtue-dice` is a dropdown over a fixed list
(`VIRTUE_DICE`, rules.mjs), as Air Bladder's ability dice are, so nothing typed can fail at roll time:
the book's 4d4, the default, or 3d4 + 3, which gives 6 to 15, inside 4d4's range, so the data model
needs nothing (3d4 + 4, 7 to 16, until the user's ask of 2026-12-10; a world that had picked it is moved
to 3d4 + 3 by the active GM at ready, `upgradeVirtueDice` in gift-switch.mjs, since a key no longer
among the choices would roll 4d4 without a word). The Creation page's Roll for a Virtue names the formula in use. `virtue-reroll`, off by
default since the book has no such rule, rolls all three Virtues again while all three are 9 or less,
until one is 10 or more, at most 200 times (`VIRTUE_REROLL`; with 4d4 about one Princess in fourteen needs it, at 3d4 + 3
one in thirty-three). Until the user's ask of 2026-12-10 (at least one 10 or more) it rolled again
until one was 11 or more, and one Princess in five needed it at 4d4. It runs
after any Virtue roll that leaves all three set (`rerollLowVirtues`, fields.mjs), so in creation mode
the roll that completes them rolls the other two again as well. The test reads the record's rolls, and
the re-roll writes all three, over a value typed on the sheet too (the user's approval of the plan);
creation mode then writes all three fields (`withRerolled`). The card keeps the Virtues kept, their
dice thrown as before, and one line of the count (a `rerolled` step); the rolls thrown away are not
listed. Level-ups are not affected.

**A player's Princess is made by the GM's client** (the user's pick, 2026-12-08; Air Bladder's and Base
Knavery's way). Until then a player needed core's Create New Actors as well as the setting, and a world
with the setting on and that permission off showed players nothing. The other way offered, the switch
giving and taking core's permission for Players and Trusted Players, was not taken: while on, players
could make any actor from core's Create Actor. **Since 2026-12-09 every player's is**, and a Game
Master's in a tab of a GM who is not the active one (`viaGm`): a player whose role core lets create
actors had made hers on their own client, where no queue could keep her unlike a Princess made at the
same moment (A unique party, below). The cost: no player creates a Princess with no GM logged in.
The asker's client asks the active GM's client over a user query (`pumpkin-coach.createPrincess`,
`serveCreate`, give/relay.mjs's claim first). Who asked is the server's word, never the payload's,
and the payload is rebuilt (`chargen/request.mjs requestOf`): known fields only, strings cut short,
the kind blank or rolled, a Gift a whole number. The GM's client makes her only while `chargen` is on,
and for a player only while `player-chargen` is, owned by that player alone among the players (a GM's
by no player) (default None; core's server
adds the creating GM as Owner too, as for anything a GM makes, which gives a GM nothing it lacks), and rolls for a Gift the GM has
switched off instead of taking it, as the player's picker never offers one. A rolled Princess gets
her card and her starting levels there, and the answer carries her id, her card's and the skipped
steps; the player's client then warns of those steps, gives her dice their moment and opens her
sheet. A refusal answers one of `REFUSALS`, and the player is shown that key alone. With no GM logged
in the player is told one must be (`NoGm`). An answer that has not come within two minutes is said
(`NoAnswer`), with a word that she may still have been made: two since 2026-12-09, as asks now wait
their turn behind the Princesses asked for before (`GM_WAIT`).
A player whose role lacks core's Query Users is told so before any ask (`Chargen.NoQuery`, naming the
permission, as giving and Drop do): core's `User#query` throws at once without it, which had read as no
answer. The GM's client makes one Princess at a time per asker (`serial`, keyed `create-princess:` and the
user's id); an ask while that user's last one is still being made is refused as `busy` (`Chargen.Busy`),
so a player who gave up waiting and asked again is told she is on her way, and a flood of asks makes one. Its
writes for the player (her card, her starting levels' update and cards) carry `pcUndo` (Foundry review #10).

**A unique party** (the user's ask, 2026-12-09: every Princess in the Party folder has a unique Gift, a
unique random name, a unique fairy godmother and a unique place of origin, and two players creating close
together never collide; `chargen/party-taken.mjs`, `fields.mjs` `ctx.take`'s `avoid`). The user's answers
the same day: it covers **every Princess in the Party folder, and only those** (one made elsewhere is
neither checked nor counted, and one moved out stops counting); the place of origin is **the whole
realm** (one adjective with another place is another realm); **only a Gift and a godmother picked by
hand are refused**, a first name or realm picked by hand is free; and **the GM's picks follow the same
rule**. Neither sibling had this to port; their patterns are the ones used: roll again while taken (Air
Bladder's switched-off backgrounds, already the Gift switch's `skip`) and filter the list before the pick.
**Revised 2026-12-10**, after the test world's party of 13 got repeats past the books' 11 Gifts and 8
godmothers, which 03abd90 allowed without a word: the user picked **no repeated Gift or godmother, ever**
(a new Princess for a full party is refused, for the GM and players alike), and asked that **the pickers
stay open and list everything**, what is taken greyed with **"Taken: {player}"**, the players who own her,
else "Game Master". **Moving a Princess into the folder is left to the GM**, and Princesses who repeat
already keep their Gifts.
**Revised again 2026-12-10: only in One-Shot Character Mode, and portraits too.** The user asked "One-shot mode
should prevent Princesses from using Duplicate portraits too", and, answering, ruled that **the whole rule
is One-Shot Character Mode's**: with the mode off, Princesses may share anything, Gifts and godmothers included, and
the CharGen page says nothing of it. `partyTaken` answers null, nothing taken, while the `one-shot`
setting is off (`uniqueParty`, read there because `create.mjs` imports the file), so rolls, refusals,
badges and a full party all follow from that one switch, and the setting's `onChange` redraws open sheets
and the generator. **Portraits bind the GM too**, as Gifts do (the user's pick). A place of origin picked
by hand stays free (the user's answer), so the page's words name a Gift, a godmother and a portrait.
**A Fairy Godmother for all** (the user's ask, 2026-12-14; `chargen/gift-switch.mjs` `chosenGodmother`, the
`one-godmother` world setting, set on the CharGen page above): the GM may choose one row of the world's
Fairy Godmothers table, and every new Princess gets her. The book allows it: its godmother table lets
a player roll or choose, and this is the choosing done once for the whole party. Stored as her number in the
table, 0 (the default) for the book's roll or pick; a number the table has no row for (not built, or
built again from another book) reads as 0, so creation never stalls on a step that finds nothing. What
follows from it:
- *Every way of making a Princess* takes her: `creationServices` puts her number on the context
  (`ctx.godmother`), and the godmother field's roll takes that row whatever was rolled or asked for by
  number, the GM's asks too, so the generator, a player's Princess, One-Shot Character Mode, Roll and Roll
  the rest all give her, and the step shows no roll. A Princess already made keeps hers; her Story page's
  text is hers to change, as before.
- *The party shares her*, One-Shot Character Mode included: `partyTaken` holds no godmother while one is
  chosen, so none is avoided, refused or greyed, and a party never fills up over godmothers (without
  that, a chosen godmother in that mode would have allowed one Princess). Gifts and portraits stay unique.
  The CharGen page's callout and its One-Shot words then leave the godmother out (`UniqueShared`,
  `OneShotHintShared`); the settings menu's One-Shot hint, shown only with the dashboard off, keeps the
  general words.
- *The Creation page* (the user's pick of three mock-ups, 2026-12-14: a lock, over the list with the
  others greyed and a list of her alone): her step offers no Pick, and once she has the chosen one a
  lock stands where Roll was, its tooltip "Chosen by the Game Master" (`.pc-step-lock`, a span, no
  action); a Princess whose step is empty or holds another (the setting changed while she was being
  made) keeps Roll, which takes the chosen one ("Take the Fairy Godmother the Game Master chose").
  `pickField` asked for her anyway takes her with no list.
- *What is taken* (`partyTaken`, its pure part `traitsOf`/`takenFrom` tested in Node): over the Party
  folder's other Princesses (a Princess never counts against herself, `except`), five maps, each value
  as `normName` keeps a name (no case, spaces tidied) to who has it (`holderOf`: her players by the
  Party page's rule, `playerUsersOf` in party-folder.mjs, else `Chargen.TakenGm`), for the badge. Her Gift and godmother, which a pick is refused for,
  are her sheet's (`giftChoice`, `fairyGodmother` read as plain words), with the number her creation kept
  while it is still that Gift, so one changed by hand frees the old one. Her first name and realm, which
  only steer rolls, are read from her record and besides from her name by the name form ("{name} of
  {realm}", the title its first word), so a Princess made or renamed by hand counts too: reading one
  value too many there only steers a roll from it. Her portrait is her `img`, as written (core's default
  picture never counts).
- *Portraits* (`portraits/picker.mjs`, `paths.mjs` `pickFrom`/`heldPicture`): the die on the portrait,
  a Princess made at random (`randomPortraitData`, read in the `MAKING` queue, so two made at once never
  share one) and Randomly Generate (`portraitIfDefault` after Roll the rest) skip the pictures the
  party's other Princesses have while any other is left; with every one held, any is taken, so portraits never fill the party.
  The picker and the Creation page's strip draw a taken one greyed, not to be clicked, with **a lock in a
  round mark at its top right and who has it in the tooltip** (the user's pick of three mock-ups,
  2026-12-10, B; the holder's name on a band across the picture and the word Taken in the Gift picker's
  pill were the others; `.pc-portrait-taken-mark`). The strip's is an `aria-disabled` button with no
  action, so its tooltip still shows; a
  picture typed or browsed to that another has is refused with `Portrait.Taken`, naming who, and the
  picker stays open; a strip drawn before another took one refuses it on the click. Her own current
  picture is never taken from her, so a Princess moved in with a repeat keeps it. A typed address is
  compared as a path on this server too (`heldPicture` reads away the origin and leading slashes).
- *Rolls steer clear* (`creationServices({ taken })` puts the sets on `ctx.taken`): a drawn row that
  `avoid` refuses is drawn again, as one `skip` refuses (a Gift switched off), up to `SKIP_TRIES`, then a
  row neither refuses is taken at random. **A Gift or a godmother is never repeated** (`hard`, since
  2026-12-10): with every row refused, no row is taken and the step's note says so (`Chargen.Note.giftTaken`
  /`godmotherTaken`, shown in the skipped-steps warning). **A first name or a realm may repeat** when
  every row is taken (a hand-picked one is free anyway), but never with a Gift switched off. The Gift
  and godmother avoid their party's rows; a first name takes the row's other offer when one is taken and
  draws again on a row whose offers are both taken (`ctx.choose`'s `avoid`); the realm's place, and its
  adjective rolled again beside a place she has, avoid rows that would make a realm the party has. The
  adjective, rolled first, is not rolled again when every place is taken with it: the realm then
  repeats, by the repeat rule.
- *Where*: the generator (GM and player alike), the GM's client for another user, Randomly Generate
  after core's Create Actor (through Roll the rest), CharGen Mode's rolls and Roll the rest, and the
  portrait's picker, strip and die wherever the sheet shows them. Only a
  Princess bound for the party is steered: the generator's and core's go into it (`fileNewPrincess`);
  creation mode steers while she is in it (`takenFor`), so a Princess outside it rolls freely.
- *Picks refused*: the generator's Gift select and its picker, creation mode's Gift picker
  (`giftPickGroups`' `taken`, for the GM's switched-off view too) and the godmother's pick list
  (`pickRow` entries' `disabled` and `badge`) show the party's rows greyed with the badge, not to be
  ticked (left out until 2026-12-10, when a full party left only Random and the picker looked off; a
  taken Gift's look is not the switched-off strike-through); `pickedGift` answers nothing for one, and
  creation mode refuses a taken Gift or godmother at `value` when it writes
  (`pickedTaken`, read just before, `Chargen.GiftTakenPick`/`GodmotherTaken`), so the API and a list left
  open meanwhile are held too; a Gift asked of the generator or the GM's client that the party has is
  rolled for instead, with `Chargen.GiftTaken` (the GM's client sends `giftTaken` for the asker's to say).
  A godmother typed into the Story page's prose is no pick, and free.
- *A full party* (`partyFull`, its pure part `openGifts`/`openGodmothers`/`fullOf`): no Gift both on and
  untaken, or no godmother untaken, while the tables are built. Then no new Princess is made for the
  party: the GM's `createPrincess` and `createBlankPrincess`, the GM's client for another user (`makeAsked`,
  in the queue, refusals `partyFullGift`/`partyFullGodmother`), One-Shot Character Mode's Create before its confirm (when
  the player's client can read the tables; else the GM's client answers after it), the generator (above),
  and core's Create Actor with no folder or the Party folder chosen, refused at `preCreateActor`
  (`fileNewPrincess`; the Party folder chosen was let through until Foundry review #12). A blank
  Princess is refused too: she could never get a Gift. The warning names one way out: move one or more
  Princesses out of the Party folder (a Gift switched back on also makes room when the Gifts are what is
  full; the warning does not say so).
- *Copies* (`fileNewPrincess`): while the party is unique, a copy (core's Duplicate, `duplicateSource`)
  or a compendium import (`compendiumSource`) is never filed in the Party folder, full or not: moving one
  in is the GM's call. Core's Duplicate keeps the original's folder, so a copy of a Party Princess is
  taken out of it, to no folder (Foundry review #12: she had stayed in the folder, repeating her Gift,
  godmother and portrait); an import dropped on the folder is the GM's own move, and stays. With
  One-Shot Character Mode off, Princesses may share anything, so a copy stays where core puts it.
- *One at a time* (`MAKING`, in a turn: `turn.mjs` `inTurn`): the active GM rolls and writes every Princess
  in one queue over all their tabs, a player's after the per-asker `busy` check, the GM's own
  `createPrincess` in the same queue, so the next starts only once the one before is written and filed and
  is read as taken. Her starting levels are rolled after, outside it: they change nothing the next one
  compares. Creation mode's steps wait in it too, for whichever user runs them. The queue was one tab's
  until 2026-12-15: the claim elects one tab per ask, not always the same, and two players answered by two
  tabs both got the last free Gift. `busy` is still one tab's, so an ask sent again and answered by the
  other tab waits its turn and is made, or in One-Shot Character Mode is refused there as a second
  Princess. **Limits**: creation mode runs on the owner's client and sees the party that client sees (every
  Princess is Observer to all since 1.1.0, so in practice all of it), and two people picking in creation
  mode at the same moment are not queued against each other.

**One-Shot Character Mode** (named One-shot Princesses until the user asked, 2026-12-10, for it to be renamed
One-Shot Mode, and renamed again at their ask the same evening; the user's asks, 2026-12-09: a GM switch "one shot princesses" on the dashboard,
where a player's Create a Princess "just immediately randomly generates everything and opens the sheet",
skipping the name, pronouns and Gift; `oneShotOn`, `oneShotFor`, `createOneShot` in `create.mjs`). The
`one-shot` world setting, on the CharGen page, off by default. **A unique party is this mode's rule**
(the user's ruling, 2026-12-10; above). The user's answers the same day: **players
keep creation mode**, CharGen Mode since (bound by A unique party's picks); **one Princess per player**, in the Party folder
(the GM can make more: One-Shot Character Mode binds players only); and **ask first**, a confirm before the roll (Air
Bladder's lesson: a create in one click made characters by accident). A player's Create a Princess
(`GeneratorApp.open`) then opens no window: a player who owns a Princess in the Party folder by name is
warned, naming her (`Chargen.OneShotHaveName`, `party-taken.mjs warnOneShotHave`; the user's ask,
2026-12-10, after a player who owned one by name was told so and nobody could see which), and asked
nothing; any other is asked (`Chargen.OneShotTitle`/`OneShotAsk`, titled Create your Princess, its words
the user's of 2026-12-10, edited for spelling and clarity; only a strict `true` rolls, DialogV2's null-callback trap), then `createPrincess({})` rolls her whole on
the GM's client at the starting level and opens her sheet. **The GM's client holds a player to it** too
(`makeAsked`), so a request sent by hand gets the same: the typed name, pronouns and Gift are left out, a
blank one is refused (`oneShot`), and one from a player who already has a Princess in the Party folder is
refused (`oneShotHave`, with her name, which the player's client shows when it cannot see her yet), read
in the `MAKING` queue after the Princesses asked for before. The player's
own `createBlankPrincess` refuses first (`Chargen.OneShotNoBlank`). Not covered: a player whose role core
lets create actors can still make one with core's Create Actor, outside the system's paths.

**The Gift picker** (the user's ask, 2026-12-08: see each Gift's description while choosing it;
`sheet/gift-picker.mjs`, its rules pure in `chargen/gift-pick.mjs`): **Air Bladder's background
picker, ported whole** (`promptBackground`; Base Knavery's career picker lists names only). A DialogV2
of two columns: on the left a list of radio rows, Random first, then the GM's Gifts grouped under the
book each comes from (core, then the supplements, as Air Bladder groups by archetype), each row the
Gift's name and a tagline, the first sentence of its introduction; on the right a panel that follows
the row checked, arrow keys too, holding **the Gift's introduction only** (the user's answer, the same
day). Air Bladder's rules come with it: the group opens with a row checked (her Gift, else Random: a
radio group with none checked draws its circles invisible in core's styles), the buttons answer at once
and a wrapped `close()` covers X and Escape behind a guard, and the answer is read from the Gifts the
picker was built from (`pickedGift`), never from the form's value. One picker at a time for a
Princess: a second press brings hers to the front, and once it is answered the Gift she has is read
again in her queue. In the generator the Gift chosen is written into the select drawn after the
picker closes (an eye pressed in the picker redraws the window), and only while that Gift is still
offered (Foundry review #9). The panel's words go in as text. It
opens from the Gifts page's name box (a click, Enter or Space) and list icon, the Creation page's pick
on the Gift step, and the generator's list icon; on the sheet it opens beside it, in a popped-out
sheet's window. A Gift another Princess of the party has is listed greyed, without the switched-off
strike-through, with a badge naming who has it, and cannot be checked (A unique party). Left out of the
port: Air Bladder's guide link for custom backgrounds (there are no custom Gifts), its translation overlay and secret blocks (the GM's tables are in the GM's words and
hold no secrets) and its one-column Barebones layout (every Gift has an introduction).

**The GM may switch a Gift off** (Air Bladder's Warden eye, the user's "yes", 2026-12-08;
`chargen/gift-switch.mjs`): an eye on each row, for a GM who may write the world's settings. A Gift
switched off is greyed and struck through, its radio disabled (a check on it goes to Random); the ids
are kept in the world setting `disabled-gifts` (config: false), each a Gift's system key or "#n" by its
number, never on the tables, so a rebuild keeps them. Toggles run one at a time, so two eyes pressed
together cannot write a stale list, and the last Gift on cannot be switched off. **A player never
sees a Gift switched off**: it is left out of the picker and the generator's select. **Rolls skip
it**: the Gift step (in creation mode, Roll the rest, the generator) rolls again when it lands on one
(`fields.mjs` `ctx.take`'s `skip`, `SKIP_TRIES` times, then a Gift still on at random, the step
showing no roll); a row taken by number is never refused. **Abundant Gifts offers no ability of a
Gift switched off** (`level-up.mjs abilityOptions`; the plan's recommendation, taken at approval).
A Princess who has the Gift keeps it, its abilities and its items.

The procedure (`princess.mjs`) follows the book's four steps in order, and is pure: it takes `roll`,
`draw`, `rows` and `random` services, so the tests run it on fakes and invented tables, and Foundry
runs it on its dice and the GM's world tables (`rulebook/world-rows.mjs`). What is a rule is code:
4d4 per Virtue in order, d4+4 Heart Points, one d20 on each of the three name columns, one on each
purse column plus the bonus item's column, heavy armor stops 2 and light 1. Every word comes from
the GM's tables. A missing or empty table skips its step and is noted on the card and in a warning;
nothing is invented. A "X or Y" row (first names, talents) takes one at random and the card shows
both. The bonus item draws again, up to five times, when it repeats an item already in the purse.

Draws are the module's own roll on the table's formula and `RollTable#getResultsForRoll`, never
`RollTable#draw` (which posts to chat and marks results drawn); a roll in a gap of a GM's edited
table takes a row at random. A row is found by its range alone, so a row the GM's own Draw marked
drawn is still found (core's `getResultsForRoll` skips those). A formula the dice cannot read
(`Roll.validate`) is rolled as one die over the rows, and the GM is told once which table it was.
The random curse and the Wounded roll use the same roll (`rollOnTable`), but a roll in a gap there
finds no row (the card names none; nothing is ticked or marked), and an unreadable formula's
fallback is silent: the notice is worded for the GM, and their roller may be a player. The actor is
created with her items in one write. The generator's dice are its own
(`Roll#evaluate({ allowInteractive: false })`), so Foundry's manual dice entry never asks for them.

The record lands where the system's `character` template has a place for it: Virtues, HP (value
and max), `giftChoice.value` (the system's key matched from the Gift's name by prefixes of its
words, `rules.mjs` `giftKeyFor`; an unmatched Gift is noted and left for the sheet), `fairyGodmother`,
`personalityQuestion1`–`4` (appearance, reputation, secret, motivation, the sheet's order),
`otherTalents` (the hidden talent), `appearance` (the clothes), `armor.value`. Items are the system's
`item` type: slots as `weight`, a damage die as `roll` (so the sheet's chat roll works), a `(1)`
bundle as one item named as written, a dice line of the kit ("3d6 …") rolled into `quantity`. The
Gift's own items come from the Gift Items table (above), split as below (A Gift's items); its talents from the
Gift Talents table, split on commas or semicolons, recorded for the card and not written to the
actor (see Design decisions). A shield is an item,
not armor value, since it counts only while wielded. Each item carries `flags.pumpkin-coach.source`.

The card is whispered to the GM and the actor's owners, and lists every step with its dice. A
player's Princess is owned by that player. **Her Virtues' and Heart Points' dice are thrown** (the
user's ask, 2026-12-07: random creation and the Creation page's rolls should always roll dice, with
the dice sound and Dice So Nice; Air Bladder's `postGenerationRolls`, ported): those steps' Rolls
ride on the card (`thrownRolls` over the steps, `whisperCard`'s `rolls`), so Dice So Nice throws them
with no call of ours and core gives the message its dice sound, once a card (the user's pick over a
sound per die). The table rolls (names, the Gift, things) stay silent (the user's pick over
throwing every roll). It covers the generator, Randomly Generate, Roll the rest and a step rolled
on the Creation page, and each level's card at a starting level above 1 (its d4 and d20s,
`rollLevels`' `thrown`). The New level page in play is unchanged. A reader the card is not whispered
to sees core's "rolled privately" line, as for any private roll. The generator gives the dice two
seconds before her sheet opens over them (`diceGlimpse`, Air Bladder's `awaitDiceAnimation`). No
setting of its own, unlike Air Bladder's: there the setting posted the whole card, which here is
always posted, and core's volume and Dice So Nice's settings already turn the sound and the dice down. The actor also carries the record itself
(`flags.pumpkin-coach.chargen.record`, with the module's version, the Gift's number and name,
`mode` and `handBuilt`), for the sheet's creation mode.

The window's second button makes a **blank Princess** (`createBlankPrincess`, `api.createBlankPrincess`):
the title, name and pronouns typed, nothing rolled, no tables needed, the sheet opened in creation
mode with `handBuilt` set. Her name is the "New Princess" label until she has a first name.

Known upstream quirk, not worked around: the system's Story tab (v1.3) shows `fairyGodmother`
under its "curses, injuries and trauma" heading and `cursesWounds` under "my fairy godmother is".
The module writes the field the template names; if upstream fixes the labels the data is right.

## The Princess sheet (2026-11-30)

`PrincessSheet extends HandlebarsApplicationMixin(ActorSheetV2)`, 700×860, resizable, `submitOnChange`.
The head, shown with the Virtues page, holds the portrait (the portrait picker), name, level and
pronouns, then her appearance; the foot of every page the theme (`princessTheme`: default, candy, dragon, market, as a
`data-theme` on the sheet with one accent variable each, labelled Pink, Purple, Green and Gold, the
user's words, 2026-12-02: no adjectives; Market gold was dropped the same day and brought back,
darker, `#c09a4a` in place of the washed-out `#cec58e`) and a pumpkin in its accent; the
Gift (its name box, die and list icon, the Gift picker's way in; see "The Gift picker") is on the
Gifts page; the d20/d6/d4 buttons are the
dice rail's, under the rail of pages; the Heart Dice and their roll are in the head (only the dice
she has, since 2026-12-03: The extra die, and Heart Dice from two sources). Virtues: the
three Virtues in rings with a banner each that runs the test, Heart Points, Armor, then the
Ailments (each with its tip from the GM's Ailments table) and Trauma on one line. Story: six `<prose-mirror>` editors under the headings the
fields are named for (see the upstream quirk above). Gifts: the Gift's chooser (in creation mode only), the Gift's name and introduction, the Gift Dice and
their roll, the Innate Abilities as cards, Special Abilities (one per level, those above the
Princess's level folded away), the Mishaps table (always open), its talents and items, and the
other-talents editor. Purse:
the items (picture posts the card, name, slots = quantity × weight,
quantity, the die rolls, edit, delete; rows draggable; the slots carried summed, against her RESOLVE
while encumbrance is on). Special: the
features the same way. A viewer with Limited permission sees the head and Story only; a page a
render no longer has (the owner's pages once a viewer is lowered to Limited, the Creation page
once the mode goes off) leaves the DOM, since core keeps a skipped part's old element. A page that
comes on in an open window (the Creation or New level page, or the owner's pages for a viewer raised
from Limited) has no element yet, and core appends it after the foot. `_replaceHTML` puts the parts
back in `PARTS` order and moves only a part that is out of place, since a moved page loses its
scroll (review #6). A viewer who may see but not edit her (Observer) gets no dice, no Virtue tests,
no posting or rolling of items: those are the owner's acts, and core disables every button of a
sheet its viewer cannot edit. Only an item's own sheet still opens, read-only (user's default,
2026-11-30). Dialogs are `DialogV2`, opened beside the sheet's window (`host-window.mjs`). Drops
onto the sheet are core's: an item from elsewhere is copied in, an own item re-sorted.

The title bar has three buttons of the module's (`_getFrameButtons`): the creation-mode wand
(below), print, and the pop-out, core's `detach` action, hidden while the sheet is in a window of
its own (`_canDetach()`, synced on render, detach and attach); core's Detach entry leaves the
title bar menu, its Attach stays.

**CharGen Mode** (`chargen-mode.mjs`; named creation mode, and Character Creation Mode in its
introduction, until the user picked CharGen Mode, 2026-12-10, wherever the sheet's mode is named to
players: its intro, the wand's tip, the blank Princess's hint, the Gift's hints and the guide; the code
keeps `mode`, `inMode` and the Creation page's name, and older entries here still say creation mode):
the wand is shown to those who may use it (the GM; a
player who owns the Princess when `player-chargen` is on; always behind the `chargen` switch) and
lit while the mode is on. The mode is the actor's `flags.pumpkin-coach.chargen.mode`, so every
user who may use it sees the same state. On, the sheet gains a Creation page, first among the
tabs and opened when the mode starts or the sheet opens in it: every step of the book's character
creation in order, with what it gave her, a roll button (the table, the dice, or "deal the kit"),
a pick button on the steps that are one roll on one table (a `DialogV2` radio list of the GM's
rows, an "X or Y" row as two entries, a filter box, the dice as the first entry) and a clear
button; "Roll the rest" rolls every empty step in order; "Done Creating" leaves the mode. The
page's intro is the user's own words (2026-12-06, only a typo mended), which quote the button, so the
button reads "Done Creating" too (a lang test holds the quote to the label). **The intro is a
callout and nothing on the page is in italics** (the user's ask and pick of a live trial, 2026-12-06:
"the message at the top of these pages or dialog boxes should be in a call out or something that
draws attention to [it], like the cards used for innate abilities"): `pc-callout` (see "Everything
the sheet makes wears the Princess's theme"), led by the page's own rail glyph (the part's
`tab.icon`, from `TAB_ICONS`); the count line and an empty step's "Not yet" stand upright, by
rules scoped to `.pc-tab-chargen` and `.pc-tab-levelup`, so hints elsewhere keep their italics. Each
apply rolls the field into the record (`fields.mjs`), writes the record and the field's patch in
one update, replaces the actor's items whose `source` is the field's (the new ones created
first), warns of a skipped table and whispers a card of the steps. A Gift chosen in the Gift picker
while the mode is on (`chargen-mode.mjs pickGift`, from the Gifts page and the Creation page's pick)
takes that row of the Gifts table with its items and talents, Random rolls the step, and her own Gift
changes nothing. `changeGift(actor, key)` stays in the API for a key: a key the GM's Gifts table has
no row for keeps the key and only takes the old items away. A Princess
with no record (made by hand, or before the mode) gets a blank one that keeps her name as its
first name, so a roll of the realm adds to it and only a roll of the first name replaces it. The `sheet-popout`
client setting (`popout.mjs`) calls `detachWindow()` from `_onFirstRender` without awaiting it (the
move is a render of its own, queued behind the one in progress) and polls `window.windowId` for up
to five seconds; a refused window leaves the sheet where it is, with core's notice and one of the
module's a session. Tooltips (`tooltips.mjs`): a template marks an element `data-pc-tip="id"`, with
`data-pc-arg-*` for a string's arguments; `applyTooltips` sets or strips `data-tooltip-text` on
every render and when the `sheet-tooltips` client setting changes, without a re-render. An element
carries a tip or a label tooltip, never both. A test checks that every tip id on the templates has
its text and arguments, and every text a place; another that every language key the templates and
scripts name is a string (a key naming a group showed on the sheet as the key itself, 2026-11-30).
A tip whose text is empty shows nothing (`applyTooltips` strips it). The Self-Care Dice tips the user
left blank on 2026-12-10 went with Self-Care Dice the same day: `Tip.heartDice` took the words written
for a world without them, and Pluck's one tip is the user's (Pluck Points). The dice tips are the user's
plain words of 2026-12-10 (Claude's rewrites, which the user edited), and each die says what a click
does by its state, the user's words: Available: Tick to mark this die as spent. / Spent: Untick to
mark this die as available. Ask your GM first. (`dieAvailable`/`dieSpent`, the NPC sheet's dice
too, an extra die's where-from tip after it). Each row of dice counts them (the user's ask and pick of
look A, 2026-12-10; `print-layout.mjs diceCount`): "{n} available", then ", {m} spent" only when some
are, run on from each Heart Dice group's name ("Base: 2 available", not in capitals) and beside the
Gift Dice title in the soft ink, on the NPC sheet's Gift Dice heading too; a group with no dice shows
none.

The print page (`print.mjs`, `templates/print/princess-print.hbs`) is self-contained HTML, styles
inline and URLs absolute (`absoluteUrl`: a URL of its own passes through, a path goes through
`foundry.utils.getRoute` and the origin), ink on white with no fills, the system's heading font by
URL as its art is. Two `.sheet` boxes, the second `.page2`. Page 1's grid, top to bottom: the head
(round portrait, name, "Level N · pronouns · Gift", the three Virtues in rings, their names bold), a
strip (Heart Points as Max and a blank Current, Armor, Heart Dice, Gift Dice, Ailments, Trauma as
tick boxes), a narrow left column (64 mm) of the Story fields but the curses, appearance and the
Talents section (3 to 6 lines each, fitted) over the features (6 rows), beside the Gift
(introduction, items, Innate, the Special Abilities she has reached; line counts fitted from the
roomiest step down, see Design decisions), the purse in two lists of 7 side by side (14 rows then
"+N more", the slots carried), and a foot with the system's line. Page 2's: a one-line head, the
Mishaps, the curses section and Notes (`1fr` to `3fr`), and the same foot. `buildPrintPage(win,
actor)` writes and settles the pages (fonts and portrait awaited, three seconds at most, then the
name, the level line and the Virtue names fitted, the Gift and the Story fitted, the curses
clamped and `markClipped`) without printing, so a check can measure them; `printPrincess` opens the
window in the click, builds and prints. A browser check measures each `.sheet` box against its
content: each is 261 mm tall and nothing scrolls past it.

**Focus after a step** (Foundry review #8): the Heart Points and Armor steps, the shield's box, the
Purse's − and + and the curse ticks have ids built from core's `rootId`, unique per sheet and row,
because core gives focus back after a render only by id or field name. First aid and the trash
button have none, so a repeated Enter cannot fire a different action. Since Foundry review #10 the other
buttons that write to her have them too: the Purse's Equip hand, the granted-die toggles (the + and − of a
row are one toggle, never drawn together, so they share one id and the focus stays on the toggle), the
Creation page's Roll the rest and each step's Roll, Pick and Clear, the Gifts page's Gift die (an id apart
from the Creation page's Gift row), and the New level page's Roll and Clear. Since review #13 her Pluck's −
and + have theirs, and one at its end is `aria-disabled`, not disabled, since a disabled button cannot
hold the focus (the last step lost it); and the lock that stands in a Creation step's Roll while it may not be rolled has that
Roll's id and can take the focus, so a step that locks itself does not drop the keyboard to the page's top.

### Damage and Wounds (2026-12-04)

The maintainer's ask after an audit of the books against the system: nothing happened when a
Princess took damage or fell to 0, healing never changed her Heart Points, and an Ailment gave no
disadvantage. One world setting, `damage`, turns the whole of it on (default) or off. The rules are
pure functions in `sheet/damage-rules.mjs`; `sheet/damage.mjs` is the Foundry side.

- **Air Bladder's damage, ported whole** (the maintainer's ruling, asked with the other choice of a
  take-damage dialog on the sheet). A damage roll's card carries **Apply damage** for the Game
  Master alone (the handler refuses anyone else too); a picker asks who takes it, nobody ticked to
  start; the amount is read from the message's roll, never its HTML; a card is applied once (a
  message flag, plus a set of the cards whose apply is under way on this client), and afterwards
  shows who took what in place of the button. Each Princess gets a card of her own, its numbers in
  the flag so each reader's client words it. The dashboard has a **Damage page**: source, formula
  (1d6 to start), who takes it; with anyone ticked the card is applied at once through the same
  path, and the ticks are then cleared. Its list follows the world and the GM's view while the
  window is open (Foundry review #6; the next bullets): it is patched in place (`syncDamageTargets`,
  debounced; not on every update, since the page's own hits change Heart Points). Patching instead
  of drawing the part again keeps the source, formula, boxes, ticks, each fold's open state and
  focus as the GM left them, and a roll in progress still clears the boxes it read. The dashboard asked
  for again while open (its button, `api.openDashboard`) is brought forward drawing every part but
  this one, then patches it (Foundry review #7: a whole redraw had wiped it). The roll and a card's Apply read the switch where they write
  (`rollDashboardDamage`, `applyDamageCard`): with Damage and Wounds off, nothing is rolled or
  applied, even from a dashboard left open when it was turned off (review #6). After the picker the
  card is read again: one applied meanwhile by another GM, or deleted, is not applied (Foundry review
  #8). A remedy's Heal reads the switch where it writes too (`applyHealCard`).
- **What differs from Air Bladder, and why.** The picker and the page list every Princess by her
  actor, map or no map, beside the other characters' tokens on the scene viewed (below), where Air
  Bladder lists the scene's tokens alone: this game is played without a battle map as often as with
  one. Two boxes say how the hit lands, because the book needs them: from a
  physical source (her Armor comes off; on by default) and ignoring Armor (a natural 20 on her
  defence). Air Bladder's dice builder is not ported; the formula is typed. The Apply control shows
  on the dashboard's damage cards, on an item's die rolled by someone who is not a Princess (a
  monster's attack), and on an attack card that hit, a Princess's included (the user's ask,
  2026-12-06: her weapon's damage lands on the tokens picked, as the Damage page's would). Her own
  item rolls get none (her thing's die is hers to use: a potion heals her). One pure rule says which
  cards hand out damage (`cardDamage`, damage-rules.mjs); a miss hands out nothing, and the hit's
  card names her weapon as what it is from.
- **Who takes it: folds by Actors folder, other characters as their tokens** (the user's asks,
  2026-12-06). The rows: each Princess, by her actor; and each token on the scene the GM is viewing
  (`canvas.scene`) whose actor is another character (`npc`; never a pile; a Princess's token is her
  row). A tick's value is what is hit: a Princess's or a linked character's actor id (a linked
  token is its actor, listed once, at its first token), an unlinked token's uuid. **Tokens, not
  sidebar actors** (the user's pick of the two, with the selected-tokens button): the books'
  characters' and the Random Monster's tokens are unlinked (`world-actors.mjs characterData`), each
  placed token its own actor, its changes a delta on the token; a hit on the sidebar actor would
  leave the map's token unhurt and make every token placed after it start hurt.
  - **Folds** (`details.pc-damage-group`), by the actor's Actors folder (a token's by its sidebar
    actor's): the folder's path when nested ("Other Characters / …"), actors in no folder under "No
    folder". The Party folder first and open; the rest closed, by path; No folder last; names within
    (numbers read as numbers). A folder with nobody listed is not drawn. The summary is the
    dashboard's fold heading (the Rulebook fold's `pc-label`) with how many it lists and how many of
    them are ticked, bold while any are, so a closed fold never hides a tick.
  - **The combat's fold first** (the user's ask, 2026-12-07): above the folders, an open fold
    (`IN_COMBAT`, `Damage.InCombat`) lists those in the combat the tracker shows
    (core's `game.combat`, its hidden combatants too: the list is the GM's), in the tracker's order,
    each once. A row there is a copy of its row in its folder's fold, the same value and name, so the
    two are one target: a tick on either ticks both (`mirrorTick`), the page and the picker read each
    value once (`tickedTargets`), and the patch keeps each fold's own row (a row moves only between
    folder folds; one drawn anew takes its twin's tick). Only rows already listed: another character
    whose token is on a scene other than the one viewed is left out there too, while a Princess is
    listed wherever her token is. A combatant made for an actor alone is its actor's row. The fold's
    name is the user's words, a phrase the books use too, allowed by hash in `book-check.allow` (the
    maintainer, 2026-12-07). Live on the page through the combat's and the combatants' create, update and delete hooks
    and the tracker's render (another combat shown).
  - **Copies told apart**: tokens of one name are numbered in their order on the scene ("… 1", "…
    2", `Damage.Copy`); a token the GM renamed goes by its own name. The number goes on the hit's
    card and on the damage card's stamp (kept with the token's entry, `applied[].name`), so the
    table knows which copy was hit. Hovering a token's row lights its token on the map, core's own
    hover as the combat tracker gives it (`_onHoverIn` with `hoverOutOthers`, only where core
    would: the token layer active and the token seen), put back on leaving, and also when the list
    or the row goes with the pointer still on it: the picker closed by Enter, the dashboard closed,
    the row patched away (`unlightDamageList`; Foundry review #7).
  - **Tick selected tokens**, over the list: the rows of the tokens selected on the map
    (`canvas.tokens.controlled`; a Princess's token ticks her row) are ticked and their folds
    opened; with none of them listed, a notice says so. The page's damage card is spoken by the
    Game Master, never by a token selected (core's default speaker): the tokens ticked from the map
    are often still selected, and the card would read as theirs. No scene viewed (or no canvas),
    only the Princesses are listed, under a line saying other characters come from the scene being
    viewed.
  - **One list for the page and the picker**: `damageTargetGroups` (`damage-rules.mjs`, pure and
    tested) builds the rows; `sheet/damage-targets.mjs` reads the world for it, draws the list as
    escaped HTML (`damageListHtml`, for the page's template and the card's Apply picker alike),
    binds its behaviour (`bindDamageList`) and patches it (`patchDamageList`), so both list the same
    rows the same way. Live on the page: a Princess made, renamed, deleted or moved; another
    character's sidebar actor moved or deleted; a token on the viewed scene placed, renamed,
    relinked or removed; another scene viewed (`canvasReady`, `canvasTearDown`); an Actors folder
    made, renamed, moved or deleted. An element already in its place is never moved; a ticked token
    removed loses its tick with its row. The Party folder is found by `dashboard/party-folder.mjs`,
    a module of its own: `party.mjs` imports the sheet's rolls, which import the damage code, and
    reaching it from there would make an import cycle.
- **Damage on another character** (2026-12-06): the same hit (`applyDamage`; `applyDamageCard`
  resolves each tick, `damage-targets.mjs damageTargetOf`): Armor off a physical hit as off hers,
  Heart Points down to 0, written on the token's actor (an unlinked token's own delta; the sidebar
  actor untouched), and a `damage-taken` card of their own, spoken as the token (core's speaker for
  a token's actor), its lines saying Armor rather than her Armor. No Wounded roll and no Trauma: the
  book writes the Wounded table and Trauma for Princesses, and a monster's hits come off its Heart
  Points. At 0 the card says they are down (`Damage.Down`). The Heart Points queue is keyed on the
  actor's uuid (`hpQueue`), so a token's hits queue apart from those on its sidebar actor. Undo,
  for the GM, puts their Heart Points back (Undo on a card, Who is trusted). Healing and first aid stay a
  Princess's.
- **Ask for a test first** (the user's ask, 2026-12-08: the GM's dashboard should both apply damage
  directly and prompt for a test, with targets, a source, the Virtue, half damage on a success, and one
  roll or one each). Air Bladder has no such flow, so this one is built from Pumpkin Coach's own parts
  (`sheet/defend.mjs`). **The book's order** (core book, printed pages): no roll to hit; a Princess tests
  to avoid the harm and the GM rolls the damage on a failure (p.50); GRACE for blows, breath and traps,
  RESOLVE or WITS for some others, a spell naming its own (p.50, 54-57, 72, 91); anyone not a Princess
  tests their one SAVE (p.54, 64); a success avoids an ordinary attack (p.50), but some blasts and
  breaths take half on one (p.17, 21, 57, 72); a natural 20 on the defence ignores her Armor (p.51).
  - **The Damage page** gains When (Apply at once, today's flow, or Ask for a test first), Test (GRACE
    to start, as the book's attacks; RESOLVE, WITS; shown only for a test), On a success (no damage to
    start, or half; only for a test) and Damage roll (one for all, today's, or one for each, in both
    modes). The button's words follow When. They are fields of the part drawn once and patched, so they
    keep their values as the list changes.
  - **Ask posts one defend card**, spoken by the GM's name as the damage card, **public whatever the
    chat mode** (the maintainer's pick: everyone sees it, as attack cards), with a row for each target
    ticked: waiting, then passed or failed (the total against the Virtue, a natural 1 or 20 chip), then
    what they took. A row's Test is shown to her owner and the GMs: hers rolls `virtueTest` with its
    dialog, so Ailments and advantage work as on her sheet; anyone else's is the GM's, through
    `saveTest`'s dialog, and **Roll the SAVEs** rolls every waiting one plainly with no dialog, as
    initiative does.
  - **How a result reaches the card:** the test posts its ordinary test card, tagged `defend: { card,
    target }`, and the active GM's client reads each tagged card as it is made (`createChatMessage`)
    onto its row, in the card's queue. No query is needed and no player writes the GM's card. A
    Princess's tagged test is posted public too, so the GM's client receives it whatever her player's
    chat mode. A test is taken only from a card its author owns her for (`authorOwns`), of the card's
    Virtue; another character's only as a GM's SAVE. **A row keeps its first test**, then only that
    same roll with more Heart Dice on it (`keptResult`): a friend's Heart Die reposts the test card,
    tag and all, so a help that turns a failure updates the row before Apply. Tests made while no GM
    was here are read the first time the active GM's client draws the card that session. Only a Game
    Master's card is a defend card (`message.author`; Foundry review #9): a player's message with forged
    flags draws nothing and is never applied. A test a GM takes away, by Undo or by hand, sends its row
    back to waiting unless the row was dealt with; a player deleting her own test gets no reroll. A test
    read onto the card is recorded in no Undo then open (`pcUndo`). **Each row's result and hit are kept
    apart from the rows**, by the row's number (`results`, `hits`; `defendRows` reads them, and an older
    card's from its rows; Foundry review #13): kept in the rows' one list they were a single value to the
    Undo, so a later test on another row read as "changed since" and left an undone Apply's row spent.
  - **Apply (the GM, once the tests are in;** the maintainer's pick over each failure landing by
    itself, so a friend's help can land first) deals with every row tested and not yet dealt with. The
    damage is rolled then, as the book orders it: one roll, kept on the card for a later Apply, or one
    for each row a hit reaches, all on one damage card stamped with who took what. A failure takes it
    all, past her Armor on a natural 20; a success takes **half, rounded down, then Armor** (the
    maintainer's picks; the book says neither), or nothing. Each is `applyDamage` as before (Armor, the
    Wounded prompt, Trauma, her card), all in one Undo with the card's rows. **Waiting rows stay
    waiting**, so Apply can be pressed again once they test; each row is hit once. **Every Apply runs
    on the active GM's client**, which reads the tests too: another GM's press is handed to it over a
    user query (`pumpkin-coach.defendApply`), so an Apply and a test, or two Applies, take turns in one
    queue (Foundry review #9), and two Applies over that GM's tabs (One turn over a user's tabs). Claiming
    rows in a first write was not sound: an update is taken whatever it replaces, so two presses together
    could both claim. A GM whose query goes unanswered is
    told the Apply may still be under way (`Defend.NoAnswer`). A waiting row whose target is gone (a
    token cleared from the map) is marked gone by the Apply, which shows for such a row; Roll the
    SAVEs shows only while a waiting target is still here. The formula is validated before it is
    rolled.
  - **Source stays free text**, which the attacker picker (next entry) fills.
  - **Apply at once with One roll for each:** every ticked target has a roll of their own, named on the
    one damage card, and takes it; it needs someone ticked. The card keeps whose roll is whose (`each`) and
    how it lands (`how`: physical, ignores Armor), so one applied again after its Undo asks nobody and
    deals each the same roll, its button's tip naming each with theirs (Foundry review #13: the picker
    asked, and everyone took the first roll). Only a GM's card is read so. A card made before this kept
    nobody's roll, so it shows no Apply.
  - Unchanged: the folds, Tick selected tokens, Physical and Ignores Armor (which the card passes on),
    GM only, and nothing at all while Damage and Wounds is off.
- **The attacker picker** (the user's yes, 2026-12-08, to the offer made with Ask for a test first; Air
  Bladder has none: its monsters attack from their own sheets, and its Damage page reads the attacker off
  that roll card). Two selects above Source on the Damage page (`sheet/attacker-picker.mjs`, pure part
  `attacker-rules.mjs`); they only fill fields, and nothing about the attacker is stored on a card.
  - **Attacker** lists every character who is no Princess, each once: their tokens on the scene viewed
    first, named as the target list names them (a copy numbered), then the sidebar's characters by
    Actors folder, so one with no token placed can be picked too. Princesses attack from their own
    sheets (the weapon's test), so they are not listed. The first line is none, for a typed source.
  - **Attack** lists that character's attacks: their things and features with a damage die that are no
    thing of uses (`chargen/order.mjs itemKind`'s weapons, so a remedy is left out), in the sheet's order,
    read from an unlinked token's own actor. Spells are not listed: they have no damage die of their own.
  - **Picking an attack** fills Source with the attack and who makes it ("the attack (the attacker)", a
    format of my choosing, so the cards read "Damage: ..." or "Defend: ...") and the damage with its dice;
    both stay editable. An attacker with one attack has it picked at once; one with none fills Source with
    their name. Nothing else changes: the Test, Physical and the rest stay as the GM set them.
  - **Live**, as the target list: the lists are patched with it (`syncDamageTargets`), keeping what was
    picked while it is still there, and a select's options are written only when they differ, so a list
    held open is not shut. Another character made now refreshes it too, and so does a thing or feature
    of another character's made, changed or deleted (the Attack select).
- **A Princess's Attack window** (the user's ask, 2026-12-08; Air Bladder's `askAttack` ported, with
  its `nameableTokens`): `sheet/attack-window.mjs`, its pure part in `attack.mjs`. One window for every
  attack of hers, so there is one attack path: the dice rail's red burst (Font Awesome's `fa-burst`, the
  mark of the cards' Apply damage, the user's word on seeing a splotch there, 2026-12-08; in
  `--pc-failure`, under the d4, for an owner only as the dice are) opens it on the weapon she last
  attacked with this session, else her first; the Purse's d20 on a weapon and her hotbar macro open it
  on their weapon (the macro's Virtue too). `rolls.mjs weaponAttack` rolls its answer.
  - **Titled just Attack** (the user's ask, 2026-12-10; it was "{name} attacks"), the burst kept.
  - **Folds, to keep it small** (the user's word): Weapon and Virtue, closed to start, each head saying
    the pick and following it; the d20's three ways are the footer, the default filled with the accent
    (A d20 dialog's default, below), the Ailment default glowing as before, and the mark following the
    Virtue picked.
  - **Her Foundry targets, no Target fold** (the user's ask, 2026-12-10, from a screenshot; it had a
    Target fold from 2026-12-08). The attack is aimed at her Foundry targets, read as a button is
    pressed (`targetFold(actor).ticked`): the viewed scene's tokens she may be told about (no hidden
    token she does not own, no secret one), her own left out, a copy numbered among all the scene's
    tokens of its name as the GM's list numbers it, so the card's names and the Apply's stamp agree (a
    player may so learn a hidden copy exists, and that is accepted). None targeted is no one in
    particular. The fold itself is kept for the cast dialog (Area damage, below), the one window that
    still has it.
  - **Weapon**: her things and features with a damage die that are no thing of uses (`attacksOf`), then
    **Improvised**, a d4 to start (the book has no rule; its everyday weapons are d4s; the user's
    ruling), its dice typed in a small field in its own row, where the other rows show their die; typing
    there or clicking into it picks Improvised, but not passing through it with Tab, which took away the
    weapon picked (Foundry review #13) (the user's pick, 2026-12-10; it was a sub-form shown
    once picked). **No What with** (the user's answer, 2026-12-10): a new card says just Improvised
    attack; an older card keeps the what-with it stored and is still drawn with it. And **Unarmed**, 1
    (the core book's Fighting page). Both test RESOLVE to start. A die that cannot be rolled falls back
    to the d4. Picking a weapon sets the Virtue to its way.
  - **One damage roll for every target** (the books give an area one amount for all; the user asked
    whether more were needed, and they are not); a natural 1 doubles it, so Unarmed's 1 becomes 2.
  - **No save against a weapon**: monsters test their SAVE only against spells and Gift abilities (the
    user dropped the ask once told).
  - **The card names its targets** (`targets`, each a tick's value and its name; Improvised and Unarmed
    kept as `weaponKind`, named in each reader's words). **The GM's Apply hits them with no picker**
    (Air Bladder's way), each less their own Armor, in one Undo; its tip names them. A card naming no
    one, or only the gone, still asks. Who is hit is read from the world: the Apply's tip and the
    card's Against line name each value as the target list names it now (`worldTargetName`), and use
    the name kept at the roll only for a value that names no one here (Foundry review #9: the kept
    names are the author's word, tied to nothing). The title follows the weapon's kind: a thing, bare
    hands, or improvised (with what, on a card from before 2026-12-10).
- **Area damage from Gift abilities and spells** (the user's yes, 2026-12-08; `sheet/area-damage.mjs`,
  pure part `damage-rules.mjs areaDamage` and `saveVirtueOf`). A Gift Dice card for an ability, or a
  spell's card, gets the GM's Apply when its words (the GM's own table's) mention damage (the user's
  pick over every such card); its amount is the card's [SUM].
  - **Targets at the roll** (the user's pick): the cast dialog carries the Target fold
    (`attack-window.mjs targetFold`), closed, her Foundry targets ticked; the Gift Dice dialog and the
    Attack window had it too until the user's ask of 2026-12-10, and now take her Foundry targets as
    their button is pressed, as a scroll, a spell cast at will and a Gift Dice roll asked for without its
    dialog do. An unlinked token's actor leaves out its own token.
  - **Apply asks** in a small window: who (the Damage page's list, the card's targets ticked: the caster
    and friends can be picked, since these hit friends), the damage (the [SUM], the GM's to change, for a
    spell whose bolts each deal a die's face), Ask for a test first and Passing takes half (both ticked:
    the book has these take half on a passed SAVE), the Virtue a Princess tests (the spell's listed
    one, the core book's spell list giving one for each; GRACE for a Gift ability, which names none),
    and Physical, unticked (magic, as Mishap damage).
  - **With the test**, a defend card for the ticked holds the amount as already rolled (`askDefend`'s
    `amount`: `rolled` set, `fixed` saying so on the card), so its Apply rolls nothing. Without it, each
    takes the amount at once. Either way the card is stamped once (`damageApplied`: who took what, or the
    defend card's id), which refuses a second Apply, and the GM's Undo takes the stamp off with the rest.
- **A fall to 0 asks her owner and the GM to roll Wounded** (the user's ruling, 2026-12-07; until
  then only the GM's Apply damage rolled it, by itself, so a fall from the sheet's bar, a typed number
  or a token's bar rolled nothing). Every fall from above 0 to 0, by any write, owes the roll:
  `CharacterData._preUpdate` (pure `fellToZero`) adds `flags.pumpkin-coach.wound.pending` to the same
  write, in the model's pre-step so Undo, which records through the `preUpdateActor` hook that runs
  after it, records it too. The tab that wrote the fall (the tab's mark, keyed by actor in the
  options as a level raise is) posts **a prompt card whispered to the GMs and her owners**, with a
  Roll button for them while the roll is owed and a line saying it was rolled once it is not (every
  prompt naming her is drawn again as the flag changes); her sheet shows the same Roll as an alert
  chip beside her Ailments. Apply damage posts the prompt itself, inside its own Undo, and a hit that
  marks a Trauma owes none. **Only her owner or a GM may roll it, once**: `rollWounded` refuses anyone
  else, looks at the flag again after the dice, and clears it in the same write as the row's marks,
  so the first press wins and a later one is told it was rolled. The state is on the actor because a
  player may not write a GM's card. The roll is on the GM's Wounded table: a player's client may roll
  it as its casts roll the Magic Mishaps. The catalogue's `effects` on the Wounded spec says, by row
  number, what the sheet can mark (an Ailment, two, or a Trauma), and it is marked without asking.
  With the table not built, the card says to roll in the book, and the roll is no longer owed. A
  Magic Mishap's Wounded follow-up rolls whether or not a fall's roll is owed and leaves it as it is.
  The prompt names her by uuid, so an unlinked Princess token's own actor is the one read and rolled
  for; a card from before, by id, is still read (Foundry review #8). An Undo's write (`pcUndo`) is
  never a fall, even to 0: undoing a heal, first aid, Rest or Picnic that had raised her from 0 owes
  no new roll, and the flag comes back from the record as any value does. While the setting is off a
  prompt draws no Roll and `rollWounded` makes no owed roll. With the table not built it gives back
  the card's facts, so a Mishap's Wounded follow-up reads as done.
- **Her wounds are listed as reminders** (the user's ruling, 2026-12-07): `system.wounds`, a strict
  `ArrayField` of row numbers (no words stored, as the curses), each named on her sheet by the GM's
  row and its words as the tip, with a cross for her owner or a GM. **What a wound changes later is
  done by hand**: the list changes no number of hers. The change log does not follow it (a reminder
  is not one of her numbers or ticks). A lasting mark a row leaves is the player's to note. A cross
  passes its index and row; in her `wounds:` queue the list is read again and only that wound goes
  (`woundToRemove`: in its place, else the first of its row, else none). The Wounded roll, a cross and
  Rest's and Picnic's wound part share the queue, so a Rest confirmed while a roll lands keeps the new
  wound (Foundry review #8). The Rest or Picnic card keeps each ended wound as `{ row, name }`, the name
  empty for a row the GM's table lacks, named in each reader's language.
- **Resting or picnicking ends the wounds whose row says so** (the user's ruling, 2026-12-07): the
  Wounded spec's `ends` per row, structure only (`rest`, `picnic`, or `homely`, a Rest in a homely
  place, which a box on the Rest dialog says, shown only while she has such a wound). Pure `restEnds`
  takes those wounds off her list and ends their Ailments, keeping any a kept wound still brings; the
  card names the wounds ended. The dialog's own box to end every Ailment stays for the rest.
- **Trauma at double or more** (the maintainer's ruling): a hit that takes double her maximum Heart
  Points or more marks the next Trauma box in place of the Wounded roll. The book's rule and its
  example differ by the case of exactly double; the example is followed.
- **Healing.** A thing with uses and a die, rolled by its Princess, is taken for a remedy: its card
  has a Heal button for whoever rolled it (or a GM), once, which adds the roll to her Heart Points
  up to her maximum. A spell's card has none yet. A healing card heals the actor it speaks as
  (core's `getSpeakerActor`), an unlinked token's own, never the author's character (Foundry review
  #9).
- **First aid** takes the place of the Heart Points bar's step down while she is at 0 (the step has
  nothing to take there, and a button of its own under the bar made the page scroll): any other Princess tests
  WITS (the roll speaks as her), or a box says a healing kit or a healing talent is used and nothing
  is rolled (talents and kits are not modelled, so it is the table's word). Success puts her at 1.
- **An Ailment sets disadvantage as the default** of a Virtue test and of an attack with that
  Virtue, with a line saying why; the player can still pick another way, since the table may rule
  otherwise. **The line says it plainly** (the user's ask, 2026-12-05, after a Weary Princess's
  player rolled Normal; asked first for no choice, the user chose the default and its reason
  instead): "RESOLVE rolls default to disadvantage because she is Weary. You may still pick another
  way.", and a Weary that came from her load (the encumbrance setting's) names it: what she carries
  against her RESOLVE (`ailmentHint` in `sheet/damage.mjs`). The Gift Dice and casting dialogs remind of a marked Trauma and refuse nothing: the
  system does not know how long ago it was marked. **The warning stands out** (the user's ask after a
  Weary Princess's RESOLVE dialog, and pick of a live trial, 2026-12-06: a warning in keeping with a
  medieval fantasy game, larger, heavier, not italic, glowing slightly, and the Disadvantage button
  too): every Ailment's line wears one glyph, Font Awesome's `fa-shield-exclamation` (shipped with
  Foundry; chosen over a glyph per Ailment and three others), where core's dizzy face was; the Trauma
  reminder keeps its broken heart and shares the look (`warningLine`, class `pc-ailing`): 16px bold,
  upright, the full ink on the field wash with a 4px accent rule at the left, a soft glow in the
  accent round the strip and its words, the glyph 20px with a drop-shadow glow. Static: no animation.
  The way an Ailment made the default glows too: `modeButtons` takes `ailing` (passed by the Virtue
  test through `askD20`, and by the attack when the Ailment is on the Virtue ticked to start; never by
  the plain d20, first aid or a SAVE), and its button wears `pc-ailing-default` (DialogV2 buttons take
  `class`): the border ink, a wash and an outer glow in the accent, and no dark focus ring, focused or
  not. On the parchment the default pink accent is light, so the glow is slight there by design.
- **A dialog's default** (the user's ask, 2026-12-10: the default should be a little more
  obvious; every dialog's since 2026-12-15): the preset way of every d20 dialog (`modeButtons`: a Virtue test, the plain d20, a SAVE,
  first aid, the Wounded roll, the Attack window) wears `pc-d20-default`, filled with a 60% wash of the
  theme's accent, the ink border at 2px and the label bold (the user's pick of look A of three on a
  mock-up page, over a check mark and a "default" tag); it had only the 2px border and bold, easy to
  miss beside the other two. An Ailment's default wears `pc-ailing-default` in its place, never both,
  and its glow stays the louder; the mark follows the preset, as the Attack window's Virtue moves it.
  **Every dialog's default is filled the same** (the user's ask, 2026-12-15, beside the Attack window:
  "this is exactly how options in dialogue boxes should be made the default"): in a themed window, a
  footer button core marks the default (`autofocus` or `.default`) wears the fill, never on a disabled
  button nor in place of an Ailment's glow; until then other dialogs' defaults had only the 2px border and
  bold. Create a Princess's Roll and create wears `pc-d20-default` and `autofocus`, so it is focused
  on every open and Enter takes it (A blank Princess needs its own click); with the tables missing it is
  disabled, unfilled and unfocused. A full party's Close is filled and focused too. Core's own confirm
  makes No its default, so a confirm's filled button is No (the user approved it on the mock-up).
- **Every window in a theme** (the user's ask, 2026-12-15: "can all of the windows created by the system
  use the font, header and color scheme that the attack window uses?", and the welcome and dashboard "the
  same pink header too, changing with whatever theme the game master chooses"). A window about a
  character wears the character's theme (its dialogs, her sheet, a portrait shown to all); any other
  wears the user's own (`dashboardTheme`: a GM's pick at the dashboard's foot, pink for anyone else).
  **Themed whole**, as the dialogs are (`THEMED_WINDOW`, with `pc-window`, which maps core's text, rule,
  wash, warning and error colours to the theme's and puts its fields on the field wash, its headings in
  the display face): Create a Princess, the import, the guide, the settings submenus and a shown table,
  in the user's theme (`UserThemed`: put on each time the frame is drawn, so a window kept and opened
  again wears the theme of now, and on every open one when the setting changes, with no redraw); the
  GM's Undo confirm in the GM's; the Show to all picture in the shown character's (for an item, of
  who carries it), or the viewer's when the picture has no character here. **The title bar and frame only**: the Princess sheet (her
  theme, by its `data-theme`), the dashboard and the welcome (the user's theme), whose contents keep
  their own look; the welcome stays light inside, for the two logos, so it is a root of the
  theme's colours without `pc-themed` and keeps core's light scheme. The creation wand's "on" mark
  on her sheet's bar became the paper's light with a bright glow, since core's warm gold did not read
  on the accent. Core's own windows stay core's (Configure Settings, the sidebars, the journal the
  Rulebook opens in), and a popped-out window's browser bar is out of reach. In Goth the themed windows
  go dark; the welcome alone stays light. All approved on a mock-up page first. A dialog about nobody (a
  pile's, a picker with no character) wears the user's theme too (`dialogClasses(null)`; Foundry review
  #13: it was pink whatever the GM's pick).
- **One queue for her Heart Points** (refactor, 2026-12-05, naming a queue already shared): a hit,
  a heal, first aid, Rest, Picnic and the Heart Points bar's steps each write her Heart Points in
  one queue for her (`hpQueue` in `sheet/number-steps.mjs`: `serial`, keyed `hp:` and her uuid)
  and read her inside the job, so two at once land in the order made and neither loses the
  other's write.
- **An attack card is drawn from its rolls** (`roll-cards.mjs` `attackAsRolled`): Hit or Miss, the
  crit and the fumble from its `roll` flag, the damage's total and formula from its second roll,
  never from the card's stored words, so a forged card cannot show a hit or an amount its dice did not
  make; the damage line shows only on a hit with a roll. Only an attack card skips the target picker,
  and the Apply's tip names the amount, read from the roll (Foundry review #10).
- **One writer for each card's button** (`onWriter`): Apply, an area card's Apply and Heal go to one
  client over the relay (the active GM; for Heal the card's author when active, else the active GM,
  so an author's own Heal still works). Each runs in a turn (the next entry) that reads the stamp again
  first, and stamps in `finally`, so two GMs pressing at once apply it once, and a throw part way does
  not leave the targets already hit open to a second hit (Foundry review #10).
- **One turn over a user's tabs** (`turn.mjs`, its rules pure in `turn-rules.mjs`; 2026-12-15). The one
  writer is one user, and a user with the world open in two tabs has two queues: a press in each, or two
  requests that each elected a tab, crossed (seen on the probe farm: two cards taken back for one Pluck,
  six times of six). This was recorded as past closing, on the word that Foundry has no compare-and-set.
  The maintainer asked whether that was so, and it was not: the server makes the writes to one kind of
  document one after another, and tells every tab of them in that order, its answer to the writer among
  them. So each job **takes a number**: it writes a line of its own in its user's flags (`turns.<id>`),
  waits for the lines that were there when its write was answered, works, and takes its line away.
  - **In the user's own flags**: any role may write them, so a player's Heal has its turn too; nobody sees
    them, and core redraws nothing for them. Two other places were passed over: a folder, which shows in a
    sidebar tab, and a document made under one fixed id, which the server refuses to make twice (the piles
    claim a drop so) but whose refusal is an error in the console, and whose id, used again, let a late
    clearing of a closed tab's marker take away the next one's.
  - **A tab that closed with its turn taken**: a line is refreshed every 3 seconds while it stands, and one
    unchanged for 12, by the waiting tab's own clock, is cleared by whoever waits behind it. One that
    nobody waits behind is cleared when a tab of its user is next ready. A tab frozen for 12 seconds at work
    would be taken for closed.
  - **Whose turns**: every Apply (a damage card's, an area's, a defend's) and Spend Pluck share one, since
    they write the same cards and Heart Points; a Heal and each Mishap follow-up has its card's own. All the
    answers to a giver's offers share one (Giving), and so do every Princess made or rolled in creation
    mode (*One at a time*, above), the Heart Dice given to a user's tests and the drops into the Dropped
    Item Pile. So every query that writes for whoever asked (`registerQueries`) does it in a turn, but a
    blank Princess's, who has nothing the next one compares; a new one should too. The turn is taken first
    and any queue or recording inside it, so nothing waits for a turn while it holds what the turn's job
    waits for. A creation step does wait in her own queue: no Princess's making waits for that one.
  - **Not covered**: two different Game Masters, when the active one changes while a job runs.
- **A defend card keeps its dice card's id** (`card.data.diceCard`): a later Apply adds its hits to
  that card's stamp rather than posting a new dice card, and a stamp is written only when it names
  someone; a spent card's applied-to line is drawn only when it does (Foundry review #10).
- Not done here: healing from a spell's card.

### Mishap follow-ups (2026-12-04)

The maintainer's ask from the same audit: every Mishap but the sapping one was words on a card.
Now the card of a Gift Dice roll or a cast carries a button for each thing its Mishap asks that
the system can do. It goes with the `damage` setting, since it stands on its damage and Wounded roll.

- **Structure in the catalogue, words in the GM's table.** `rulebook/gifts.mjs` holds `mishaps` by
  Gift number and doubled face, and the Magic Mishaps spec its own, in keys and numbers only
  (`sheet/mishap-rules.mjs` reads them): damage (a die, or the roll's own total; `nearby` when those
  around her take it too; `test` when a Virtue test avoids it), healing, an Ailment, a curse (random,
  or a row of the Curses table), the Wounded roll, a random spell. A face with no spec (a change of
  looks, a story hook for the GM, a ban on speaking) stays words. A table the GM rewrote keeps the
  book's follow-ups: the spec cannot see the words.
- **A Princess's cards only** (2026-12-04, with NPC magic): the follow-ups damage, mark and curse
  the roller, and damage to anyone but a Princess is not built. A cast by anyone else keeps no
  `follow` (`magic.mjs`), and `mishap-card.mjs` draws and runs none on a card that speaks for anyone
  else, even should its flag carry some; the card still names the Mishap and its words.
- **Buttons, never automatic.** The table may rule otherwise, and a player should see what happens
  to her. A button is for whoever rolled, when the Princess is theirs, or a Game Master; used, it is
  recorded on the message, a flag of its own for each (`followDone0`, `followDone1`; review #6:
  under one `followDone` object, undoing the first one used while a later one stayed done left it
  marked and its button never came back; an older card's object is still read), so a card drawn
  again cannot do it twice, and it reads as done. The card's author must own the Princess it speaks
  for, or be a GM (`authorOwns`; Undo on a card, Who is trusted).
- **Mishap damage is not physical**: Armor does not come off it. The die is rolled to a damage card
  and put on her at once; when it reaches those near her too, that card keeps the Game Master's
  Apply for the others. Damage avoided by a test says so on its button: she tests first, by hand.
- **A random spell** is drawn from the GM's Spells table by the system's own roll (a player may not
  be able to draw from the table itself) and shown on a spell's card, the Mishap's roll filling its
  [SUM] and [DICE].
- A follow-up that reaches others (healing those near her, an Ailment on all who hear) is done for
  her alone; the rest is the table's.
- **Each follow-up posts a card of its own**, which carries its Undo (`withUndo` keeps a record only
  on a card the action posted). An Ailment, or a curse named by its row, wrote only to her sheet, so
  it gets a short card (`mishap-mark`): the Ailment by its key, the curse by the GM's row with its
  words as a random curse's card shows them, or a line saying it was on her sheet already (then
  nothing is written, and the Undo only gives the button back). Its write is silent, as the Wounded
  roll's is, since the card tells it. The sheet's tick by hand, through the same `toggleCurse`, is
  still told by the change log (review #6: with no card, the record was dropped and there was
  nothing to undo).
- **What a follow-up's cards are from**: the Mishap row's name in the GM's table, kept as it is. A
  row with no name, or no table read, keeps `sourceKey: 'mishap'`, and each reader's card words it
  (`roll-cards.mjs` `fromWords`: the damage card, her hit, her healing and the healing roll's card),
  never the system's words in the clicker's language (review #6), as with the spell card's `source:
  'mishap'`. It is a field of its own, not `source`, because a GM's row could be named with the same
  word. The GM's Apply for those near her passes it on.
- **The roller is the card's speaker** as core reads it (`getSpeakerActor`): an unlinked Princess
  token's own actor, never the world one by id (Foundry review #9).
- **A follow-up is run by its card's one writer** (`mishap-card.mjs` `followWriterOf`, `followHere`,
  the query `pumpkin-coach.followUp`): the card's author's client while they are online, else the
  active GM's, as a healing card's Heal is, in a queue of its own, the card read again there. Who
  pressed must be its author or a GM, and the writer one who may press it (`mayFollow`). Foundry
  review #10 marked it used before it ran, which narrowed the window, but each client still checked
  the mark on its own copy, so two presses within one round trip both ran (review #11). The mark is
  written first, inside `withOwnUndo`, and taken back when the follow-up does nothing or fails; both
  writes are recorded, so Undo takes the mark back too. What a follow-up rolls, and a Heart help's
  outcome, are written once the Dice So Nice die is seen to land (`diceGlimpse`, five seconds at most,
  no wait without the module) (Foundry review #10), the follow-up's wait outside its recording
  (Undo on a card).

### The goodies (2026-12-04)

The maintainer's ask: the Kitchen Gift's first Special Ability was words on a Gift Dice card, and
its treats need keeping. Asked whether to hold them as a daily list on the sheet or as things, the
maintainer chose **one thing in the Purse for each goodie**, so one can be handed to a friend.

- **No names in code.** `GIFT_GOODIES` (system-fields.mjs) says which Gift bakes and which of its
  four abilities does it. The list of six spells by a die's face is read from the ability's own
  words in the GM's table (`sheet/goodie-rules.mjs` `goodieNames`), and each name must be a spell of
  the world (a spell item, else a row of the Spells table). A list that does not read whole, or a
  spell that is missing, means no goodie: the roll's card is then what it always was.
- **Baked by the Gift Dice roll** for that ability. The roll, its Mishaps and the dice spent are
  unchanged. One die gives its face's spell; several dice let her pick among the spells rolled (a
  dialog; dismissed, the first). The goodie is one weightless thing named for its spell, the spell
  kept as a page, the roll's [SUM] and [DICE] in `system.goodie`, and the card says it was baked.
- **The limit of goodies she may hold is not policed**: the book ties it to the dice of each roll,
  and the dice she has left already bound her.
- **Eaten from its row's cast button**, by whoever holds it: no dialog, no dice, no Mishap; a
  spell's card with the baked [SUM] and [DICE] filled in; then the thing is removed (another
  consumable fades and waits to be thrown away, but a goodie eaten is gone). A second press queued
  behind the first finds the goodie eaten and does nothing (Foundry review #9).
- **Given like any thing**, and never stacked on arrival: each keeps its own roll.
- **A Rest removes the goodies of the Princess who rests**, with a line on her Rest card. The book
  ties spoiling to the baker's Rest; the party rests together, so the holder's Rest stands in.
- Not done here: the Gift's other abilities and its Innate refill.

## The marketplace (2026-11-30)

One window (`market-app.mjs`): the Princess shopping (a select of the characters this user may
shop for; the sheet's Purse page opens it on that Princess, beside a popped-out sheet), her coins
(the coin item's quantity, or "no coins"), a search box that filters the rows without a render, the
legend from the GM's Gear Prices table when built, and the aisles as `<details>` (the kit, the
purse, weapons, armor and shields, each Gift's items under the Gift's name, then the GM's Market
tables), each row with its description, slots, price (an input for the GM, written to
`market-prices` by the item's name slug on change) and Buy, plus Take for those who take free.
Buy is disabled while she cannot afford the item and during a purchase (one at a time). An open shop
draws itself again when what it shows changes elsewhere (Foundry review #6). That covers the
shopper's things (her coins), any change to the shopper herself (her theme, her creation mode), and
a Princess made, deleted, renamed, or given to or taken from the user. It also covers the world's
roll tables and their rows, through the `TableResult` hooks, because a row is a document of its own.
The hooks are registered once (`registerMarketHooks`) and draw only a shop that is already open,
debounced. They never draw during a purchase, whose own render follows it. They also wait while the
search box, a price box or the select has focus, because a redraw would lose the typing; the redraw
runs when the focus leaves, as the dashboard's Party page waits for a note. The price setting's
onChange goes through the same guarded redraw (`queueRender`) on every client, and the search box is
named, so a redraw keeps its focus; `setPrice` runs one at a time (`serial`), so two prices set within
one round trip both stick (Foundry review #9). A purchase (`market.mjs`
`buy`) takes the coins, then adds the item: one more of the same thing she already has (giving's
rule, below), else a new item with `system.cost` set to its price and `source: 'market'`; then
whispers the GM and her owners. Entry points: the Purse page's shop button, the top of the Actors
sidebar, `api.openMarket(actor)`. The Gear Prices table (catalogue kind `amounts`: unnumbered
entries that open with an amount and a colon, in two columns under the heading) is optional and only
feeds the legend. A row linking an Item is fetched with `fromUuid`, since a compendium Item resolves
synchronously only to its index entry. Bought, it lands as a given thing does
(`give/offer-state.mjs` `landingData`, flagged `market`): never the coins flag, which would make it a
second purse beside her coins, and never a Dropped Item Pile's "where" note; the world's folder and
ownership stay behind too. A text row's item is given core's default picture as it is built, the
one Foundry would give it, so the picture check of giving's rule matches it to the same thing bought
before.

**Stacking and creation's sources.** "One more of the same" (a purchase, a gift) stacks only
onto an item that is no creation step's: one bought (`source: 'market'`), given (`'given'`) or
made by hand (no source). A step rolled again in creation mode takes away the items of its
source, so a bought or given thing stacked onto a rolled one would go with it. An item moved
between two of the user's own Princesses arrives as `given` for the same reason. Giving and the
piles share one rule (`give/offer-state.mjs` `stackOnto`): one more of a thing stacks only onto a
thing of the same kind, the same name (case and outer spaces aside) and the same picture, never the
coins and never a creation step's. Nothing stacks when either side has uses or when the arriving
thing is a goodie, and the piles stack only gear. A purchase (`market.mjs` `addToPurse`) stacks by
the same rule (the maintainer's ruling, 2026-12-04, "use giving's rule"; it had stacked by name
alone): a thing bought whose picture differs from hers, or a goodie, is a thing of its own.

## Giving (2026-11-30)

The Purse page's give button (not on the coins) asks whom to give the item to (the picker of
`sheet/pick-dialog.mjs`: the other Princesses, those with a player first, each with her players
and whether one is online) and posts the card (`templates/chat/offer.hbs`, the offer in
`flags.pumpkin-coach.offer`: state, the giver's and target's uuids, the item's id, name, picture
and slots, the acceptor). Every render of the card redraws its state line and buttons from the
flag. Accept on the receiver's side: the GM, or the author when they own the target, run the whole
hand-over locally (accepted → create one of the item on the target, one more of the same thing she
has (`stackOnto`, Stacking and creation's sources) → the giver's one fewer, or gone → settled; a failed creation reopens); anyone else
asks the author's elected tab (`offerAccept`: judged, marked accepted with the asker as acceptor,
one of the item returned), creates it, then reports (`offerDone` with the created id: the giver's
client checks the item is on the target, takes its own away and settles, else reopens). When the giver has
none left to take (used, sold or lost while the offer was answered) the offer lapses and the receiver's is
taken away again, on either path (`removeGiverHalf` says whether one went; Foundry review #13: one thing
became two). Decline
and Cancel write the state the same way, Decline through the author's tab when the decliner is
not the author or the GM. An item gone from the giver when answered marks the offer lapsed. One
answer is dealt with at a time for each giver, whatever the offer and over all their tabs (`OFFERS`, a turn:
`turn.mjs` `inTurn`), each reading the offer and what is left again inside it; an accept the receiver has
sent is not sent twice (`pending`). The giver's tabs elect one for each question, not always the same
one: until 2026-12-15 two people accepting one card at once were both told yes, and two of one thing given
on two cards at once took only one from the giver. One turn for all of a user's offers, not one for each
card, because two cards may offer the same thing. A client's own list of offers in hand (`inFlight`) and its
"being handled" refusal went with it: the second answer waits, then finds the offer answered.

**A drop on the canvas** goes to the token on top, of those seen under the point, that may take the thing
(`takerAt`, shared by giving and the piles): a Princess while giving is on, a pile while the piles are,
never the thing's own Princess. A monster's token or her own lying over a friend's hides neither (Foundry
review #13: only the bottom token was looked at).

**An accepted offer always ends** (review #1, 2026-11-30). If the receiver's `offerDone` never
comes (the author's tab closed, a query timed out, a handler failed), the author's elected tab
reopens the offer a minute after accepting it, and the author or the GM can take back an offer
stuck in "accepted" at any time. The receiver's client, unless `offerDone` answered ok or it sees
the offer settled with its own acceptance (`acceptorId`: a GM's Accept racing it settles the offer
without it, review #3), takes its delivered one away again (one fewer of a stack, a stack of none
left at none, or the new item deleted), so an item is never doubled; a late `offerDone` is refused
once the offer has moved on. A thing with a quantity of 0 cannot be given (none of it is there to
hand over). With the `give` switch off, posted cards show no Accept or Decline and every answer is
refused, and the switch redraws the cards already posted on every client; Take it back still
works, so a card can always be cleared. An item that arrives whole on another Princess (moved
between two of the user's, dropped on a dashboard row, or copied by any other drop onto her sheet)
is built by `arrivalData`: no creation step's source, no place in her list, never coins, which
are refused (review #3: the dashboard and core's own drop had copied them). A stack's quantity is read
and written in a per-actor queue (`quantityQueue`: `serial`, keyed `qty:` and the actor's uuid; review #2's
class) for a delivery, its taking back, the giver's one fewer and a move onto a pile, so two at once both
count (Foundry review #10).

## Item piles and Drop (2026-12-04)

Air Bladder's Item Piles and Drop, ported whole at the maintainer's ask (`scripts/piles/`,
`sheet/pile-sheet.mjs`); Air Bladder's Fatigue route (drop something or take a critical) is left
out, as this system has no Fatigue. The reasons where it differs or chooses:

- **A `pile` Actor type of its own** (`PileData`: notes only), not Air Bladder's `npc` with a
  container role: Air Bladder's NPCs have many roles, these have none, and a role field on `NpcData`
  would change a model every world already stores. No HP bar: `PileData` has no `hp`, and
  `CONFIG.Actor.trackableAttributes` gives `pile` (and the never-stored `randomMonster`) an empty
  entry, `{ bar: [], value: [] }`, with both keys. Core offers a type with no entry the choices of
  every configured type put together, so a pile's token settings had listed a Princess's and an
  NPC's (Foundry review #6).
- **No capacity** (the maintainer, 2026-12-04): Pumpkin Coach has no slot count for a heap to hold.
- **Its picture**: game-icons.net's `stack.svg`, Air Bladder's, recoloured to the ink and credited
  like the characters' icons (the maintainer allowed it, 2026-12-04, beyond the ruling that named
  character portraits only).
- **A hand-made pile** is Limited for everyone unless its maker says otherwise ("a stranger until
  someone finds it": players see its head, not what it holds), its token unlinked (core's default);
  the GM gives Owner when the party finds it, and they empty it.
- **Taking from a sheet the user may not change is refused** (`refuseNoSource`, on the Princess
  sheet, the pile sheet, a pile's token and a spell written into a grimoire, `writeIn`), never
  copied: before this an Observer's drag from an NPC made a second of the thing. A pile's sheet lets
  only an owner drag out; a drop onto a pile the user does not own becomes an offer to its owner
  (giving's card). A hand-made pile's token is unlinked, so the heap in the scene is that token's
  own actor: giving's `canReceive` lets a pile's token actor receive (a Princess's never does: hers
  is linked), and a thing offered on it lands in that heap, not in the sidebar's actor (review #6: a
  drop on such a token, or on the sheet opened from it, was refused as "cannot be given").
- **Drop**, on a Purse row beside Give (`canDrop`: a thing, never her coins or a spell, one at
  least, an owner's, in the world, not on a pile), asks to confirm with an optional "where" note of
  25 characters (a few words, never a paragraph), shown only on the Dropped Item Pile's sheet and
  stripped by every other route (`arrivalData`, `giftData`, the market).
- **The move runs on the active GM's client** (`QUERIES.pileDrop` through the relay's election): a
  player cannot write the pile. The asker is the query's own `user`, who must own the actor; the
  copy is created under a claim id (a fresh id per gesture, never the thing's own, which a copy
  already in the pile could hold), so the create is the election and a second is refused; the thing
  leaves her only once its copy has landed, and the asker takes the claim standing in the pile as
  the last word, so a lost answer still counts. One drop at a time, over all of that GM's tabs (`DROPS`,
  a turn: One turn over a user's tabs), and one per thing in flight: until 2026-12-15 a world's first two
  drops, asked of two tabs at once, each made a pile, and the merge of the two could take a thing with it
  (five times in ten on the probe farm), and one thing dropped twice became two. No GM logged in, or no
  Query Users permission: refused, saying which. The GM's side applies the switch and the Drop rule
  itself, in `moveToDropped`, inside the queue, for the GM's own drop and an asked one alike. With the switch off nothing moves and no pile is made, and a
  spell, none of a thing, her coins or a thing on a pile are refused, since the asker's client is
  not trusted (review #6). `owner` there is the handler's test of the asker
  (`testUserPermission(user, 'OWNER')`), never the item's `isOwner`, which a GM's client always
  passes.
- **The Dropped Item Pile** is made on the first drop, by a GM's client only (nothing on load):
  Observer for all, its token linked, in the Party folder. It is the pile carrying the flag, owned by
  no player and last written by a GM, so a flag a player plants on an actor of their own makes no
  pile (and the active GM's client takes it off, on create, update and ready); with two, the lowest
  id is the pile and the other is merged into it, deleted only once all its things are in. Deleting
  it says how many things go with it.
- **Her change log names the player**, not the GM whose client deleted the thing: the delete
  carries `pcBy` (Air Bladder's `abChangeLogBy`). No chat card of its own (Air Bladder posts one only
  on its Fatigue route).
- **One switch**, "Item piles and Drop" (one setting per feature), on by default; its hint names
  Query Users as Giving's does.
- **The pile sheet's row actions are the actor sheets'** (refactor, 2026-12-05): the editable
  guard, a row's item, and Create, Edit, Delete and Give come from `sheet/sheet-actions.mjs`, as Air
  Bladder's one actor sheet class serves its container too: Edit unguarded (an Observer opens a
  thing's sheet read-only), Create, Delete and Give for an owner, and Create makes a thing only.
  Its rows draw no pages, so the shared row lookup, which reads a page's `data-page-of` too, finds
  the same rows. Its drop and drag rules (`_onDropItem`, `_canDragStart`, `_canDragDrop`) and
  their reasons above stay its own.

## The combat tracker (2026-12-07)

Air Bladder's combat tracker, ported whole at the user's ask (`scripts/combat/combat.mjs`, pure
`combat/initiative-rules.mjs`, `templates/sidebar/combat-tracker.hbs`, the `initiative` card), with the
book's initiative in place of its DEX save. The book's rule (core page 50, and its quick reference), in
short: each Princess tests WITS as the fight starts; passing puts her ahead of the enemies, failing
behind them, the Princesses ahead choosing their own order among themselves, and the order holds
every round; a natural 1 is critical and brings two Actions on her first turn; the enemies roll
nothing. The reasons where it differs or chooses:

- **Sides, not numbers** (Air Bladder's): the side is stored as the combatant's initiative, 1, 0 or
  -1, so core's descending sort orders the sides by itself; a combatant not rolled keeps null and
  sorts last under the roll button. The tracker shows a divider for each side (Act first, Enemies,
  Act last) and the side's word on each row where core shows a number box. A number typed by hand
  still reads as a side (above 0 first, below last), in the tracker's order too: rows sort by side,
  then by the drag, then by id, so a typed 5 and a 1 are ordered by the drag (Foundry review #9). The words of the first side and of the
  two-Actions mark are the book's own; the book check flags them, and the maintainer allowed both
  (2026-12-07; they had been reworded to pass it).
- **Who tests** (the user's pick of Air Bladder's rule): every Princess, whatever her token's
  disposition, and anyone on a friendly token, a companion or a hireling, who tests the SAVE, since
  only a Princess has WITS. Everyone else is an enemy, set to 0 with no roll and no card.
- **A natural 1 brings two Actions to whoever rolled it**, an ally too: the book ties it to the
  initiative roll, not to WITS. It is said on the card and, at the user's ask, on her row in the tracker (a mark, Two Actions, in its controls row, so rows keep their height), from the roll until the turn moves
  past her in round 1. `flags.pumpkin-coach.twoActions` holds it; every roll writes it, so a new roll
  clears it.
- **An Ailment on WITS gives disadvantage with no dialog** (the user's pick: the roll button, Roll All
  and Roll NPCs stay one press), as a WITS test offers it first on the sheet (Damage and Wounds; nothing
  while that setting is off). The card names the Ailment.
- **The curse that puts her first** (the Curses table, core page 79, row 11; the user's pick): a Princess
  with it ticked acts first with no roll and no dice, and the card names the curse, in the GM's words
  or by its row's number. The row is the catalogue's `actsFirst`, structure only. Only those who test
  are looked at: an enemy with it still acts with the enemies, who roll nothing.
- **One batched write and one dice sound** for a set, as core does (`rollInitiative` overridden, never
  patched after core's), and **a public card whatever the message mode** (Air Bladder's ruling: the
  sides are the turn order, which the table sees); a hidden combatant's card goes to the GMs and stays
  hidden from players. A caller's own message mode still wins.
- **The GM drags rows within a side** to set the order the players choose (`flags.pumpkin-coach.combatSort`,
  10, 20, 30... written for the whole side in one batch); a drop across sides or onto a row not rolled
  is refused with a warning, since changing sides is a new roll. A reorder once the fight has started
  keeps the turn on whoever had it: core's `Combatant._preUpdateOperation` works out the new order and
  keeps the turn on the current combatant, with no turn events, for every combatant update (Foundry
  review #8 removed a follow-up update of ours that never ran). **A roll that brings someone onto a
  side** (a first roll, or a change of side) puts them last on it when the GM has dragged that side
  (one step, 10, past its highest sort; a batch counts those placed before), and gives 0 on a side
  nobody dragged, clearing a number kept from the side left (`arrivalSorts`; Foundry review #8: a
  missing sort read as 0, so an arrival landed anywhere, often at the top). One who stays on a side
  keeps their place, and a combat nobody dragged gets no sort at all, so core's order by side then id
  holds. A player who
  owns a combatant may write its initiative and flags from the console, as core allows its owner: the
  GM-only drag is a gesture, not a wall (Air Bladder's accepted deviation).
- **A Princess added to a combat asks for her initiative** (the user's ask and answers, 2026-12-08;
  `combat/initiative-prompt.mjs`, pure `initiativeAsks` and `owedInitiative`). Air Bladder has no such
  prompt, so this is the system's own, on the tracker's roll. A Princess not yet rolled asks her
  players who are on, each on their own client (two who own her are both asked, and the first to roll
  closes the other's window); when none of them is on, the active GM is asked, so a second GM never
  is. Not a hidden combatant (the GM is keeping it secret), and not a companion on a friendly token,
  whose SAVE is the GM's to roll. Combatants made together are gathered for a moment and asked about
  in one window, whose Roll rolls them in one batch as Roll All does; Later leaves the tracker's roll
  button. The window closes by itself once nobody it asks about is owed a roll (`updateCombatant`,
  `deleteCombatant`, `deleteCombat`); while only some are, it is replaced by one asking about the rest, as a
  gathering replaces it (Foundry review #10: its names were drawn once). A Princess whose curse puts her first is
  told she needs no roll, naming the curse as the card does, in place of her Ailment line (`Initiative.AskCursed`;
  Foundry review #10). The window is registered before it is drawn, and closes as soon
  as it is drawn if nobody it asks about is still owed or a newer one replaced it. Its Ailment line
  names each Princess whose roll an Ailment makes disadvantage (Foundry review #9). The world setting `initiative-prompt`, on by default (the
  user's answer), switches it off. **The risk accepted** (Foundry review #9): two of her players
  pressing Roll within one round trip, or a Roll crossing the GM's Roll All, both roll, each client
  judging what is owed from what it has seen; two cards post and the later write stands. Core's own
  roll button on the tracker has the same race, and a lock across clients would cost a query for a
  case that needs two hands on one button in the same instant.
- **A combatant's own roll goes through its combat's** (`PumpkinCombatant`, an addition to the port):
  core's `Combatant#rollInitiative` writes the bare d20 total, which would read as acting first. Core's
  tracker never calls it, but a macro or a module may.
- **The order guard** (Air Bladder's finding): Dice So Nice's initiative mask, a tracker render hook
  keyed on core's `initiativeRoll` mark (which the card keeps), appends the rows again in the previous
  render's order. A hook registered at ready, after the module's, puts the rows and dividers back.
- **The tracker part is core's template copied**, the same in 14.369 and 14.371; nothing pins it, so it
  is compared with core's at every verified bump. Its words are core's keys, which the language test
  leaves to core.
- **Left out of the port**: Air Bladder's monster names in the reader's language (this system has no
  such names) and its DEX 0 rule (the book has none for WITS: a 1 always succeeds). The card is this
  system's own, drawn again in each reader's language like every roll card, so Air Bladder's per-viewer
  flavor rebuild is not needed. No Undo: initiative changes combatants, not Princesses.

## Releasing

Versions are tags `vX.Y.Z`. A release carries `system.json` and `system.zip`, so Foundry's
installer can fetch them from the manifest URL in `system.json` (`.github/workflows/release.yml`
builds both from the tag with `git archive`). Nothing of the book goes into a
release (see Content policy). The zip carries what Foundry loads and the README, CHANGELOG and
LICENSE: `.gitattributes` marks the working notes, tests and tooling `export-ignore`, so a
`git archive` leaves them out; a workflow that zips by hand must leave out the same. Each of those
patterns is anchored to the top (`/tools/`): an unanchored folder name matches that folder at any
depth, and `tools/` took the game-icons gallery's `tools` category out of the archive (found
2026-12-15, before any release carried the gallery). The workflow
then refuses the tag when the zip holds a PDF, `reference/`, `tests/`, `tools/`, `node_modules/`,
`.github/`, `CLAUDE.md`, `package*.json` or the vitest config, or `docs/`, `__pycache__/` or a `.pyc` (review #4), or lacks `system.json`, `LICENSE.txt`,
the game-icons credits, the fonts' licences
or the artist's licence, or any tracked file of the shipped folders (`art`, `assets`, `fonts`,
`lang`, `scripts`, `styles`, `templates`) but the `-row` portrait copies. Each refusal is an explicit `exit 1` inside an `if`: bash `-e` ignores a
failing command negated with `!`, so a bare `! grep` let the step pass (review #3). It also refuses
while the README still says the system is unreleased: reword "Status" and "Install" before the
first tag; and (review #5) unless the README says "Version X.Y.Z is the latest release" and the
CHANGELOG has a `## X.Y.Z` heading and no `## Unreleased` one, so a zip never ships naming the last
version. Every action in the workflow is pinned to a commit, with its release's version in a comment
beside it (review #6: `actions/checkout` had ridden its moving `v5` tag): the build job may write to
the repository, and the dry run runs a script from its checkout with the foundryvtt.com token, so a
moved tag would change what runs with them. A pin takes no fixes by itself: bumping one is done by
hand, to the commit of a named release. The build job's checkout keeps no credentials
(`persist-credentials: false`): `git archive` reads the local tag, and the release action takes its
token as an input. The README pictures' `-row` copies (for the foundryvtt.com page) are
`export-ignore`.

**The release page's text is the version's CHANGELOG section** (the maintainer's go-ahead,
2026-12-08: GitHub's generated notes had left each release page with only a "Full Changelog"
compare link, and that page is what foundryvtt.com links as the version's notes).
`.github/scripts/release-notes.sh vX.Y.Z` prints the section, from its `## X.Y.Z` heading to the
next `## ` heading, and fails when it is missing or empty; the workflow passes it to the release
action as `bodyFile`, and keeps `generateReleaseNotes`, so GitHub adds the compare link after it.
The four releases made before it (0.1.0 to 0.4.0) were given the same text by hand: each version's
section as the CHANGELOG has it now (cut to about a third on 2026-12-06), then its compare link.

The workflow's last step adds the version to the foundryvtt.com package listing through Foundry's
Package Release API (`POST https://foundryvtt.com/_api/packages/release_version/`, header
`Authorization` = the package's release token, `fvttp_…`), in `.github/scripts/foundry-release.sh`.
It fetches this tag's own `releases/download/vX.Y.Z/system.json`, checks it serves this version,
and sends from it `id`, `version` and the compatibility, the release page as `notes`, and that URL
as `manifest` (the API wants a version-specific manifest, while `system.json`'s own `manifest`
stays on `/latest/`). It retries once after a 429, as `Retry-After` says.

**Dry run:** "Run workflow" on the Release workflow in GitHub's Actions tab (or
`gh workflow run release.yml [-f tag=vX.Y.Z]`) builds nothing and sends a published release, the
latest by default, with `"dry-run": true`: foundryvtt.com checks the token and the request and
saves nothing. A version the listing already has comes back refused as a duplicate
(`unique_together`); the dry run counts that as passed, since the token was taken. Anything else
fails it. The token lives only in the repository secret `FOUNDRY_RELEASE_TOKEN`; without it the
step warns and passes, and the version is added on the package page by hand. A refused request
(HTTP not 200 or `status` not `success`) fails the run after the GitHub release is out, so the
fix is on the package page, never a second tag. Version 0.1.0 was added by hand.

**With the second release, prove the update check once** (the maintainer's ask, 2026-12-01).
Foundry's Setup screen offers an update when the release behind the installed manifest's
`manifest` URL carries a higher version; it has never been seen working for this system, which is
not listed on foundryvtt.com (the 14.366 release notes mention a fault in update checks for such
packages). Install the first release from its manifest URL, the way a player does, into a Foundry
whose system folder is not a git checkout (pressing Update on a checkout replaces it with the zip);
publish the second; check that Setup offers it and that the update installs and the world opens on
it. Record the result here.

**Proved 2026-12-03 with 0.2.0, on 14.371:** v0.1.0 installed from its version-specific manifest
(`releases/download/v0.1.0/system.json`) into a Foundry whose system folder came from the zip; Setup's
update check (`checkPackage`) read the `/latest/` manifest and reported an upgrade to 0.2.0 with the
v0.2.0 zip; the update installed, and a new world opened on 0.2.0. The system is listed on
foundryvtt.com by then (0.2.0 was the release workflow's first API post), so the check of an
unlisted package was not the one tried.
