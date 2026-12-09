# Changelog

## Unreleased

- **A Gift picker.** In creation mode the Gifts page shows her Gift in a box with a die and a list icon. The box or the icon opens a window of every Gift, grouped by book, each with the first sentence of its introduction; the Gift checked shows its whole introduction beside the list. Choose takes it with its items and talents, and Random rolls it. The generator has the same list icon beside its Gift.
- **The Game Master can switch a Gift off** with the eye beside it in the picker. Players no longer see it, rolls skip it, and Abundant Gifts offers none of its abilities. A Princess who has it keeps it. One Gift always stays on.
- **The printed sheet is two pages.** Page 2 has the Mishaps in full, then "My curses, injuries and trauma" with room to write, then space for notes. Page 1's Gift has the room the Mishaps left.
- **Her talents print in one place**, in the left column: her Gift's talents and her other talents, each saying where they came from.
- **Heart Points print as her Max and a blank Current**, to write in.
- **The printed Virtue names are larger and bold.**
- **The printed sheet leaves out the Special Abilities above her level.**
- The printed level line shrinks to fit instead of being cut short.
- **Ask for a test before the damage.** The dashboard's Damage page can ask everyone ticked for a test first: GRACE, RESOLVE or WITS for the Princesses, and their Save for anyone else. One card, seen by everyone, has a row for each target with a Test button for whoever plays them; the Game Master's Roll the Saves rolls every other character's at once. Apply damage then rolls the damage and hits each target who has tested: a failure takes it all, past her Armor on a natural 20, and a success takes nothing or half (rounded down), as you chose. A friend's Heart Die that turns her test is counted. Anyone still waiting is dealt with by pressing Apply again once they test.
- **One damage roll for each target**, if you prefer it, whether the damage is applied at once or after a test.
- **Pick the attacker** on the Damage page: any character who isn't a Princess, from the scene you're viewing or the sidebar, then one of their attacks. Source and Damage fill themselves in, and you can still change them.
- **An Attack window for Princesses.** A red burst under the dice on her sheet, the same mark as Apply damage on its cards, opens it, and so do the Purse's d20 on a weapon and her hotbar macros. It asks, in three small folds: who she attacks (one or more tokens on the scene, her friends included, her current targets ticked), with what (her weapons, Improvised at 1d4 with what she uses, or Unarmed for 1), and which Virtue. The d20's three ways are its buttons. A hit rolls the damage once for everyone she picked, and the Game Master's Apply on the card hits them all, each less their own Armor, without asking who.
- **Gift abilities and spells that deal damage get the Game Master's Apply.** The Gift Dice and cast windows have the same Target fold. Apply opens on the roll's total and the targets picked, and can ask for a test first: anyone who isn't a Princess tests their Save and a Princess the spell's Virtue (Grace for a Gift ability), a pass taking half. Without the test, the damage lands at once. Armor doesn't count unless you tick it.
- **The d6 and d4 under the dice show six dice**, one picked, with a dropdown beside them to roll up to 12.
- **A Princess added to a combat asks for her initiative.** Her player gets a window to roll it, or the Game Master does when none of her players is logged in. Princesses added together are asked about in one window, and it closes by itself once they are rolled some other way. A setting turns it off.
- **The import window says what a Build would change.** Each table reads new, will change, unchanged or yours, and the things it makes and each adventure's characters are counted as new, to change, unchanged and kept. A character owed something by a newer version, such as a caster's Gift Dice, now shows as to change.
- **Playing a character from the books no longer makes it yours.** Heart Points lost, Gift Dice spent, Sapped, Ailments, Trauma and curses don't count as changes, so a Build still updates the character, and it keeps them.
- **The dashboard's hurt mark is the red burst** of Apply damage and the sheet's Attack button.
- **Hover over a Gift on the dashboard** to read its introduction.
- **The system's settings are in five windows**: Character Creation, Rulebooks, Rules and Play, Items and Sharing, and Game Master's Tools, each a button under Configure Settings with its own Reset Defaults and Save. Players may create Princesses greys out while Create a Princess is off, and Players may shop while the marketplace is off. The settings search still finds a setting behind its button. Each player's own settings for the sheet stay where they were.
- **Formula for Rolling Virtues**, in Character Creation: the book's 4d4, or 3d4+4.
- **Re-roll the Virtues until one is above 10**, in Character Creation, off at first. A new Princess whose three Virtues are all 10 or less rolls all three again until one is 11 or more, and her creation card says how many times.
- **Turning on Players may create Princesses opens each player's Actors tab**, with the Party folder unfolded, for everyone logged in.
- **Place the party on this scene**, a button on the dashboard's Party page: a token for everyone in the Party folder, the Princesses in marching order, around the middle of the scene you're viewing. Anyone already on it stays put, and no token lands on another.
- **The Party page's buttons share one row**, what each does now a tooltip on hover rather than a line of words under it.
- **A switch on the dashboard's Party page lets players create Princesses.** They no longer need Foundry's Create New Actors permission: the Game Master's Foundry makes their Princess for them, so a Game Master must be logged in. A player whose role can create actors still makes their own without one.
- **Cards keep the [SUM] and [DICE] labels with their numbers**, as [SUM: 4] and [DICE: 3], on Gift Dice abilities, spells, goodies and Mishaps, and a goodie's badge in her Purse.
- **A fifth theme, Goth**, last in the list on the Princess sheet and the Game Master's dashboard: black paper, light gray text, gray frames with silver edges. Her dialogs, the market and her chat cards wear it too.
- **Fixes**:
  - the Gifts page's ability cards wear the sheet's theme (they were always pink);
  - a chat card's buttons wear its theme, whichever light or dark scheme Foundry uses, and so do the creation card's dice and notes;
  - the amber warning text is darker, to read on the paper, and so is the warning text in the marketplace, the import and Create a Princess, and the dashboard's level badge;
  - a friend's Heart Die asked for on an older card of the test lands on the newest, one the test no longer needs is given back, and Add Heart Die says so when none of your Princesses has one left;
  - a healing card or a Mishap's buttons rolled by an unlinked Princess token reach that token;
  - a goodie pressed twice is eaten once;
  - a number typed by hand in the combat tracker sorts as its side, so the Game Master's drag orders it;
  - a table shown to the players shows every row's name in bold, also when the row's text repeats the name;
  - the marketplace search keeps its focus when the Game Master sets a price, and two prices set quickly both stick;
  - a double click on a button that opens the marketplace, the import, the welcome, the guide, Create a Princess or a shown table opens one window;
  - the import window holds Read, Browse and Upload while a Build runs, and keeps its read when closed and opened again; Browse with no book set no longer warns about a missing folder;
  - the dashboard's Rulebook fold stays open or shut as left;
  - a built thing or character whose text holds a double quote is no longer written again at every Build.
  - words typed in an open editor on a sheet are kept when the sheet is popped out or attached back;
  - keyboard focus stays on the Equip hand, a granted die's toggle, and the Creation and New level pages' buttons after pressing them;
  - a settings window's button pressed while that window is open brings it forward, keeping what you have not saved yet;
  - Place the party on a gridless scene no longer puts a token on top of another;
  - a player whose Actors directory is popped out has that window brought forward when players may create Princesses;
  - a shown table's window shows the table's current name;
  - a player whose role lacks Foundry's Query Users permission is told so when creating a Princess, rather than that the Game Master did not answer;
  - asking for a Princess again while the Game Master's Foundry is still making the last one is refused with a notice, rather than making a second;
  - a thing moved between two of your Princesses, or from an Item Pile to a Princess, is written in her change log;
  - Roll the rest names a Princess left with Foundry's default name, whatever language the Game Master reads;
  - a Build no longer deletes a book character that the rows stopped making once she has been played: she is kept and named;
  - the import window shows no things count for a table you made your own, and counts the shield's name and the relics' spells as the Build does;
  - the initiative window stops naming a Princess once she has rolled or left the fight, and tells one whose curse puts her first that she needs no roll;
  - the change log reads 1 use, not 1 uses, for a consumable's last use.
  - two Game Masters pressing Apply on one damage card at once apply it once, and so for a Heal;
  - an attack card shows the hit and the damage its dice rolled, and the Apply's tooltip names the amount;
  - a Mishap's follow-up pressed on two clients at once runs once;
  - a Mishap's follow-up and a friend's Heart Die show their outcome once the Dice So Nice die lands;
  - a Gift ability shown in the chat, and a wound's card, read in each player's language;
  - a defend card's later Apply adds to its one dice card rather than posting another;
  - Undo on one card no longer takes back another action made in the same moment, such as a Princess made for a player or a Drop.

## 0.4.0 (2026-12-08)

- **Creation rolls dice.** Making a Princess at random, Roll the rest, or rolling her Virtues or Heart Points on the Creation page throws those dice with Dice So Nice, and the card makes the dice sound once. A Princess made at random above level 1 throws each level's dice on its level card too. The table rolls (names, Gift, things) stay silent.
- **A fall to 0 Heart Points asks for the Wounded roll**, however she gets there: Apply damage, her sheet's bar, a typed number or a token's bar. Her owner and the Game Master get a card with a Roll button, and her sheet shows the same button. Only her owner or a Game Master can roll it, once. A hit of double her Heart Points or more still marks a Trauma instead.
- **Wounds are listed on her sheet** as reminders, named by your Wounded table, each with a cross to take it off. What a wound changes later is up to the table. Resting or picnicking takes off the wounds that end that way and ends their Ailments; the Rest asks whether it is in a homely place when one of her wounds needs that.
- **A Princess made at random above level 1** has every level rolled at once, by the generator and by Randomly Generate, with her Heart Points full and one level card for each level. One made by hand still levels up on her New level page.
- **The welcome can be read on the parchment**: the steps' marks are dark on a pale tint, and they change while the welcome is open as you set your book's path or build tables.
- **Links are rose** on the system's light windows (the welcome, the market, the sheets, and the guide in the light scheme), where core's orange could not be read.
- **A Self-Care Dice setting** turns the Self-Care dice off for the whole world: off, no sheet shows them, the Game Master's included, no roll counts them, and the Party page has no lock toggle. It is off at first: turn it on to play with Self-Care dice. Each Princess's count is kept while it is off. While it is off, only the Game Master gives back a spent Bonus Die, and no tooltip, confirmation or Rest card speaks of Self-Care dice.
- **A combat tracker** that rolls initiative as the book has it. Each Princess tests her WITS: a success acts before the enemies, a failure after them, and the enemies roll nothing. An ally on a friendly token tests its SAVE. The tracker shows the sides as Act first, Enemies and Act last, with no numbers, and the Game Master drags rows to order a side. A 1 gives two Actions on her first turn, said on the card and on her row in the tracker. An Ailment on WITS rolls it with disadvantage, and the curse that puts her first in a fight puts her there with no roll. The card is public, except for a hidden combatant's. Someone rolled onto a side the Game Master has ordered goes last on it.
- **Six more of Lydia Comer's portraits** in the portrait gallery, knights each with a token, so the gallery holds thirty-six.
- **The Heart Dice's first group is labelled "Base"**, so "Level" no longer appears twice in the sheet's head; the tooltips, the Rest dialog and the guide call it Base too.

- **Fixes**:
  - text typed in an open editor (the Story, appearance, other talents, notes, a description) is kept when the sheet redraws for another reason, such as a change of Heart Points or a roll;
  - keyboard focus stays on the Heart Points and Armor steps, the Armor box, a thing's − and + and a curse's tick after pressing them;
  - turning Damage and Wounds off or on updates the chat cards' Apply, Heal and Mishap buttons at once, and Heal no longer heals while it is off;
  - two Game Masters can no longer apply the same damage card twice;
  - a healing card's Heal and a Mishap's buttons work only on a card whose author owns the Princess it speaks for;
  - a Mishap's Wounded follow-up with no Wounded table built is marked done after one press;
  - in a long chat, old gift offers no longer jump to the bottom when a setting redraws them;
  - a friend's Heart Die no longer makes Dice So Nice throw the test's d20 again;
  - a table shown from the dashboard shows each row's name in bold before its text, as Foundry's own results do;
  - a book's Rulebook entry in multiple-page mode no longer opens a PDF viewer for every page at once;
  - bold in a Gift's text no longer goes missing now and then when the book's typeface is slow to load;
  - the welcome's art credit names the game-icons.net icons beside Lydia Comer's art;
  - the release's download carries the art's and the fonts' credits.

## 0.3.0 (2026-12-06)

- **Damage and Wounds**, with a setting to turn them off. The Game Master applies a damage roll from its card (Apply damage, then pick who takes it), or rolls one on the dashboard's new Damage page. The page lists who can take a hit in folds by Actors folder, the Party's first and open, with each fold's count of rows and ticks. Other characters are listed as their tokens on the scene you are viewing: copies of one character are numbered, pointing at a row lights its token, and Tick selected tokens ticks what is selected on the map. Armor comes off a physical hit and Heart Points drop, and each Princess gets a card saying what landed. A Princess who falls to 0 rolls on your Wounded table at once, and the Ailment or Trauma its row brings is marked; a single hit of double her Heart Points or more marks a Trauma. Another character takes a hit on that token alone, with no Wounded roll. A Princess's attack that hits can be applied straight from its card. A remedy's roll has a Heal button on its card, and a Princess at 0 Heart Points offers First aid: a friend's WITS test, or a healing kit or talent with no roll.
- **Ailments in rolls.** While she has an Ailment, a test or an attack of its Virtue offers disadvantage first and says why in a plain sentence; a Princess made Weary by her load is told what she carries against her RESOLVE. Another way can still be picked. The Gift Dice and casting windows remind of a marked Trauma.
- **Curses.** Every character's sheet has a Curses fold (on a Princess's Special page, under the Ailments on anyone else's) with a box for each curse in your Curses table, its whole text under it and what it does as its tooltip. A cursed Princess wears a Cursed chip on her Virtues page; anyone else wears it in the head. Roll a random curse rolls on your Curses table, ticks the curse and posts a card. A ticked curse can be shown in the chat from the sheet, or by the Game Master from the dashboard's Party page, which lists each Princess's curses beside her Ailments. Every roll with a die shows the roller's Ailments and curses at the roll as badges. A curse never changes a roll by itself.
- **Magic for everyone.** Monsters and other characters hold and cast magic as a Princess does. The Game Master gives them 0 to 4 Gift Dice on their sheet, and the extra Gift Die by hand; a thing they carry that gives a Gift Die adds one while they wear no armor. Their Things list shows spells, scrolls, grimoires and relics as the Purse does, with the cast, the recharge and Into the grimoire. They have no Rest, so a spent die comes back when it is unticked, and they have a Sapped box. Their spell cards are whispered to the Game Masters, whatever chat mode is picked, and keep no Undo record. A caster built from the books carries its Gift Dice and a copy of each spell its stat block names, from your world's spells; one built before gets them at your next Build unless you have changed it.
- **Spells cast at will.** Tick Cast at will on a spell, and it casts with no Gift Dice left, asks nothing, and always rolls two Gift Dice that are never used up; doubles still bring a Magic Mishap. Build ticks it on the spells a stat block says are cast at will.
- **Sapped.** A box beside her Gift Dice. Every Gift's Mishap on double 3s ticks it, and the Magic Mishap on double 3s saps the cast that brought it. While it is ticked a die showing 3 is used up too, on her Gift Dice and on her magic things' own dice, and the card says so. Only a hand unticks it.
- **Mishaps do what they say.** On doubles, the Gift Dice card or the spell's card has a button for each thing the system can do for her: roll the damage and take it, tick the Ailment, roll a random curse or tick the one named, make the Wounded roll, heal, or roll a random spell. Each button works once, for whoever rolled or the Game Master, and posts a card saying what it did. What only the table can settle stays words on the card. It goes with the Damage and Wounds setting.
- **Baked spells.** When a Princess with the Kitchen Gift rolls her Gift Dice for the ability that bakes them, the dice pick the spell and a goodie appears in her Purse, holding that spell and the roll's numbers. Eating it casts the spell with no dice rolled. A goodie can be given to another Princess, and a Rest clears the goodies of whoever rests. It needs the Gift's Special Abilities table and the Spells table built.
- **The Game Master's Undo.** An Undo button at the foot of a Princess's cards (her rolls, Heart Dice and Gift Dice, Rest, Picnic, damage, Wounded, healing, first aid, spells, curses, goodies and Mishap follow-ups) puts back what the card did and deletes its cards. The confirmation names the Princesses it will change. Anything changed again since is left as it is, and the Game Master is told; a card another Game Master has undone is not undone twice; a card whose record reaches beyond what its author may change is refused whole. Cards from before this version have no Undo.
- **Heart Dice from three sources** in one pool: Level dice (one a level, and the extra one a Gift grants), a Bonus Die the Game Master gives, and up to five Self-Care dice. The Game Master's Self-Care Dice toggle on the dashboard's Party page unlocks them, setting every Princess's back to 0 for players to set again, or locks them, for the Game Master too. A roll spends Self-Care dice first, then the Bonus Die, then the Level dice, and a Rest gives back only the Level dice. This replaces the Players set their Heart Dice setting and the dashboard's New session.
- **A friend's Heart Die.** Each player adds at most one Heart Die to a failed test, and none to a test of their own Princess; the Game Master may add one with each Princess.
- **Item Piles**: a new kind of actor for a chest, a cart or a heap by the road, which the Game Master fills and the party empties once given Owner. Each thing in a Purse has a Drop button that leaves it in the party's Dropped Item Pile, with an optional note of where; a Game Master must be logged in for it. A thing dropped on a pile you do not own is offered to its owner on a gift card. A setting turns it all off.
- **Everything a Princess carries counts as worn.** The equip hand and the Equipped tick are gone. Her Armor is her best armor plus her best shield, 3 at most, and Robes & Hats give their Gift Die while she carries no armor.
- **New Princesses start at level**, a new setting from 1 to 4. Above 1, each level waits on her New level page, rolled as a level-up. A Princess a player makes always starts at it; one the Game Master copies or imports keeps hers.
- **Random Monster** in core's Create Actor rolls on your Monster Maker tables and makes a character with its name, lair, wants and lore in its notes, an attack with a damage die, an icon and an unlinked token. It is offered once every Monster Maker table is built.
- **The Rulebook compendium is open to players**: the core book's sections at first, but not its adventure, its whole book or the other books until you show them. The dashboard's Tables page has an eye on each page to show or hide it.
- **Gifts keep the book's bold words and paragraphs**, on the Gifts page, the print page and the cards, and the rules' terms in a Gift's abilities are bold. Build your Gift tables again to see it; you are told at login if they were built by an earlier version. In the import's review, " // " starts a paragraph and two stars each side make words bold.
- **Gift items one by one.** The Gifts of The Princess and the Dragon and of Bog Wisdom give each of their items as its own thing, in creation and in the marketplace's Gift aisle.
- **The import builds the books' weapons and armor** as items, and a roll on the Weapons table gives the item.
- **Share to chat.** A comment icon on each thing, spell, feature and Gift ability posts it to the chat.
- **Choosing dice.** Heart Dice, Gift Dice, casting and the Picnic ask how many dice on a row of the dice themselves.
- **The dashboard** has its own theme, picked at its foot and kept for each Game Master. Its Party page shows how hurt each Princess is and reminds that only the Party folder's Princesses appear there. Its Tables page opens on Your tables. The Party folder is made at the Game Master's first login, and new Princesses go into it.
- **Fixes**: a spell written into a grimoire or baked into a goodie no longer copies the Game Master's secret blocks into its description, where everyone could read them; a book whose PDF cannot be opened no longer stops the others being read, and the import window names it; a roll table you renamed keeps your name when built again; an open shop updates by itself when coins, Market tables or Princesses change.

## 0.2.0 (2026-12-03)

- **Levelling up.** Only a Game Master changes a Princess's level, 1 to 4. A raise whispers her owners a card with a button to her sheet, which opens a New level page: roll her Heart Points and her Virtues once each, take her Gift's next ability, and press Done to post the level's card. A Game Master can clear a step to roll it again, and the Party page marks a Princess with a level to work through. A new setting, Abilities from other Gifts, lets the new ability be the next of another Gift.
- **Magic.** A new Spell item, which may be a scroll. A thing can be a grimoire, have Gift Dice of its own with a way to recharge, give an extra Gift Die (robes and hats, while no armor is worn), and hold spells as pages. The Purse shows the pages under their thing and casts from a grimoire, a relic, a scroll or a spell she knows: pick the page and the Gift Dice, and the card shows the range, the save, the spell with its numbers filled in, what was spent and any Magic Mishap from your table. A scroll is used up when cast, a relic's dice come back with its Recharge button, and Into the grimoire writes a spell in.
- **The import builds the books' magic things as items**: spells and their scrolls, wondrous items, relics with their spells as pages, potions, herbs and mushrooms, enchanted weapons and the dragon's hoard, each linked from the table it comes from, so a roll gives the item. It also reads 45 more tables, including Wounded, the Magic Mishaps, Spells, the magic items, random monsters and the Monster Maker, curses and the adventures' own, built into a folder for each section. The dashboard's Tables page gains a Rollers tab, and each Trauma box shows what its step means.
- **Critical rolls.** A natural 1 or 20 on a d20 shows a chip on its card. A natural 1 always succeeds and a natural 20 always fails on a Virtue test and a Save, and an attack on a natural 20 always misses.
- **Fixes**: a Build keeps the token art and names you set, other modules' flags and her attack items with their hotbar macros, and takes away built characters and items whose name you corrected.

## 0.1.0 (2026-12-02)

The first release. Pumpkin Coach began as a module on another system and became a game system of its own, with its own data models, fonts and dice, and Lydia Comer's portraits.

- **The rulebook import**: the Game Master's own PDFs, read in the browser and reviewed before anything is written, become roll tables (the core book's, the Gifts' own and the supplements'), and the books' stat blocks become characters with their Heart Points, Save, Armor, attacks and an icon from game-icons.net. An edited table or character is never overwritten by a rebuild.
- **Princess creation**: core's Create Actor rolls a Princess up, builds her by hand or leaves her blank. Her Creation page rolls any step again, picks it from its table or takes it away, her things following, and Roll the rest finishes her.
- **The Princess sheet**: Virtues with their d20 tests and the book's examples, Heart Points on a bar, Armor worked out from what she wears, Ailments and Trauma with tooltips from your rulebook, Heart Dice and Gift Dice with the Mishap on doubles, her Gift's page with its abilities and Mishaps, the Purse, Story and Special pages, colour themes, tooltips each player can turn off, a pop-out window and a one-page print.
- **Spent dice** (a setting): Gift Dice showing 4 to 6 and the Heart Dice rolled are used up. Rest fills her Heart Points and gives the dice back, and Picnic spends Heart Dice to heal, each eating a meal from her Purse.
- **Attacks**: a weapon in the Purse attacks with a d20 and rolls its damage on the same card, and dragged to the hotbar it becomes an attack macro. Lights, oil and food have uses, spent and restored on their row.
- **Other characters** have one SAVE, tested from their plain sheet; items and features have a sheet too.
- **The marketplace**, stocked from your tables and your own Market tables, priced by the rulebook's tiers with your own prices on top; a Princess pays in her coins.
- **Giving**: drop a thing on another Princess, and an offer card lets her owner accept or decline, with no Game Master needed.
- **The Game Master's dashboard**: a Party page of the Party folder's Princesses in marching order, with notes and buttons to mark or clear an Ailment for all and give back spent dice, and a Tables page to roll, show or open every table.
- **The portrait picker**: Lydia Comer's portraits and the Game Master's own folder, with a die that rolls one; the token's picture follows.
- **The change log**: changes to a Princess are told in a card to everyone who can see her.
- **A welcome** for the Game Master, with links to buy the books and the first things to do, and a guide from the settings.
- **Roll cards** read in each player's own language.
