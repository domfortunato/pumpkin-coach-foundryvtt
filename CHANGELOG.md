# Changelog

## Unreleased

**New**

- A Fairy Godmother choice on the dashboard's CharGen page: the book's roll or pick, or one of your table's Fairy Godmothers for every new Princess. Every Princess in the party may then share her, in One-Shot Character Mode too, and her step on a Princess's Creation page shows a lock instead of its roll and pick. Princesses already made keep theirs.
- 2011 game-icons.net icons in the portrait picker, at its foot, in 39 categories: a tile opens each one. They are drawn in the sheet's ink like the characters' icons, and on a tile of parchment in the Goth theme. The Game Master can turn them off in the Character Creation settings. The die on the portrait never rolls one.
- Everyone who is not a Princess has the Princess portrait picker too: a click on their picture opens it, with Lydia Comer's portraits, your own folder and the game-icons. A pick changes their token's picture too.
- Show to all under every character's portrait: it opens the portrait on everyone else's screen. The Game Master has it on every sheet, a player on their own Princess. Anyone who cannot see that sheet gets the picture without the name.
- Spend Pluck: while Pluck Points is on, a player can spend 1 of their Princess's Pluck with the clover at the foot of any d20 roll's card (a Virtue test or a SAVE, an attack, first aid, a plain d20 or rolled initiative, anyone's, a monster's too) to pretend it never happened. After a yes the card is taken away, with the damage applied from it, any Heart help given to it and a combatant's rolled initiative, and a card says "<her name> spent Pluck to pretend that never happened." Whoever rolled it rolls again. It needs a Game Master on.
- A Homebrew section in the settings, for rules of your table's own: Pluck Points has moved there from Rules and Play, still off at first.
- The Fairy Godmother on the dashboard's Party page: a wand column after the Gift, her words its tooltip.
- A Pumpkin Coach section in Foundry's Settings tab, under its game details, for everyone: Welcome & credits, Open the guide and Rulebook. The Rulebook button is greyed, its tooltip saying why, until the Rulebook is built, or while players may not read it.

**Changes**

- Pumpkin Coach has a logo, drawn by Lydia Comer. It heads the welcome, beside the publisher's Compatible logo, and the README, and the coach is the button at the foot of the Princess sheet that opens the welcome, in place of the pumpkin. It is used with Lydia Comer's permission, for Pumpkin Coach alone, and is not under the portraits' licence.
- Every window the system opens wears a theme, as the Attack window does: Create a Princess, the import, the guide, the settings windows, a shown table, the Game Master's Undo confirm and a portrait shown to all wear it whole; the Princess sheet, the dashboard and the welcome wear its title bar and frame. A window about a character wears that character's theme, any other the Game Master's dashboard theme (pink for players), and changes with it. The creation wand on the sheet's title bar lights up white.
- A dialog's default button is filled with the theme's colour, as the Attack window's Normal is, in every dialog. Create a Princess's Roll and create is the default: Enter takes it.
- Her Fairy Godmother has moved from the Story page to the top of the Gifts page, and "<her name>'s Gift:" stands over her Gift's name.
- The Game Master's dashboard button is now a crown square at the top of the left toolbar, its name in its tooltip.
- A Princess sheet's title bar names her players after "Princess:" (Princess: Ladle and Whisk), no longer her name, which heads the sheet; with no player, it says Princess: Game Master. A player assigned her as their character in User Configuration counts as hers there and on her star in the Actors tab, without Owner on her.
- A Princess made at random gets one of Lydia Comer's portraits, never a picture from your own portrait folder. The die on the portrait rolls hers too, unless her portrait is one of yours: then it rolls another from the same folder.

- A thing that gives a Gift Die and has Armor of its own (a crown of Armor 1, say) now gives the Gift Die: its own Armor no longer takes it away. Any other armor she wears still does.

**Fixes**

- The item sheet's ticked boxes (Grimoire, Gives a Gift Die) centre their tick in the box, no longer in its corner.
- The guide no longer says players cannot open the Rulebook compendium (they read the pages you let them), and counts the six settings buttons.
- Giving: a thing used, sold or lost while someone was accepting it no longer reaches them too. The offer lapses and nothing is made twice.
- Dropping a thing on the map finds the Princess or pile under the pointer when another token lies over it.
- A damage card made with One roll for each, undone and applied again, gives each target their own roll again, and its button says whose is whose.
- With one Game Master logged in on two browser tabs, two things asked in the same instant no longer cross: an Apply, a Heal and a Mishap's button are each done once, and two players creating a Princess never get the same Gift in One-Shot Character Mode.
- Giving: with the giver logged in on two browser tabs, one offer accepted by two people in the same instant goes to one of them, and two of the same thing accepted in the same instant both leave the giver.
- Two Heart Dice given to one roll in the same instant both land on its card when whoever rolled is logged in on two browser tabs. They had left two cards with one die each.
- Two things dropped in the same instant both reach the Dropped Item Pile when the Game Master is logged in on two browser tabs. Before the pile was first made, one of the two could be lost.
- The Undo of an Apply on a defend card gives every target back, even after another has tested since. A defend card keeps a copied token's number when the Game Master looks at another scene.
- The print page counts the slots of a Princess whose Purse holds a spell book with pages.
- A Princess the Game Master duplicates or imports keeps her level, level 1 too, whatever level new Princesses start at. One who comes with an Adventure is left where the Adventure puts her, with no question how to make her.
- Building the tables with one of the books not set no longer takes that book's rows out of a table two books share. A Build also leaves where you moved a Rulebook page, and whether its name shows, as you set them.
- A Game Master whose role may not change the world's settings finds the Rulebook's eyes on the Tables page drawn as plain words, with the reason in their tips, and a Build leaves the Rulebook alone rather than failing half way.
- The marketplace keeps a price for each thing whose name is not in Latin letters; they had all shared one. Coins come back when another module stops a purchase.
- In the Attack window, Tab through Improvised's dice no longer picks Improvised.
- Everyone reads the Armor line on a thing's chat card in their own language.
- The dashboard's Party and CharGen pages follow a renamed player and a changed table at once, and a choice about no one Princess wears the Game Master's theme.
- The keyboard keeps its place on a Princess's sheet after a step of her Pluck, and on a Creation step that locks itself.

## 1.3.0 (2026-12-10)

**New**

- A CharGen page on the Game Master's dashboard: switches for whether players may create Princesses and for One-Shot Character Mode, and the level new Princesses start at, each taking effect at once.
- One-Shot Character Mode: for a game played in a single session, a player's Create a Princess asks once, then rolls everything at random and opens her sheet. Each player makes one Princess, and a player who already has one is told her name.
- In One-Shot Character Mode, every Princess in the Party folder has her own Gift, first name, Fairy Godmother, place of origin and portrait. New Princesses' rolls steer clear of the others', and nobody, the Game Master included, can pick a Gift, a Fairy Godmother or a portrait another Princess in the folder has. With One-Shot Character Mode off, Princesses may share anything.
- In One-Shot Character Mode, no Gift or Fairy Godmother is ever repeated in the Party folder. When every one is held, no new Princess can be made for it, and the warning says how to make room. The Create a Princess window then turns into a large "Party is full!" notice with a Close button.
- A star in the Actors tab marks the Princesses a player owns: each player sees it on their own, and the Game Master sees it on every player's Princess, with the player's name beside it. A Princess sheet's title bar starts with her player's name instead of "Princess".
- The Gift picker, the Create a Princess window's Gift list and the Fairy Godmother list show every choice. In One-Shot Character Mode, those another Princess in the Party folder has are greyed, marked with who plays her, and so are the portraits in the portrait picker and on the Creation page.
- Each die on the Princess and NPC sheets says whether it is available or spent and what a click does, and each row of dice counts how many are available and spent.
- A friend's Heart Die can now help a missed attack too; if it turns the miss into a hit, the weapon's damage is rolled then.
- A "Players may shop" switch on the dashboard's Party page shows and hides the players' Marketplace button. Turning it on opens every player's Actors tab, where the button is. It is greyed out while the marketplace is off.
- **Pluck Points** replace Self-Care Dice. With the Pluck Points setting on (it is off at first), each Princess has Pluck, 0 to 5, beside her level, with a minus and a plus. The system only counts it; what spending it does is up to the table. The Game Master unlocks and locks it on the dashboard's Party page: unlocking sets every Princess's Pluck back to 0, and players set it again. Locked, it still goes down and back up, but never above what was set while unlocked, the Game Master's too. The Party page's table shows each Princess's Pluck of that most, as in 2/3.

**Changes**

- "Players may create Princesses" and the starting level moved from the settings and the Party page to the dashboard's CharGen page.
- "Players may shop" moved from the Items and Sharing settings to the dashboard's Party page.
- The sheet's creation mode is now called CharGen Mode.
- The Game Master's dashboard is titled with the page it is on, and each page opens tall enough to show all of it, up to the height of your screen. When it can't, the bouncing down arrow shows there is more. A size you give a page yourself is kept until Foundry is reloaded.
- Every player's Princess is now made by the Game Master's Foundry, one at a time, so a Game Master must be logged in for a player to create one.
- A long token name puts the word that joins a Princess's name to her realm at the start of the second line, so no line ends with it.
- The Heart Die help button is now "Use Heart Die to help!", and it asks "Check with GM first!" before anything is rolled.
- The Roll Gift Dice window asks you to choose a Special Ability, or Other, before Roll works, warns that two or more dice risk a Mishap, and aims at your Foundry targets.
- The Attack window is titled Attack, aims at your Foundry targets, and takes Improvised's dice in its own row; a new improvised attack's card no longer says what with.
- The d20 test and Attack windows are narrower, and their default roll is filled with the theme's colour.
- The Gifts page always shows the Mishaps, and the One-Shot Character Mode confirmation and the dice tooltips have plainer words.
- The other Formula for Rolling Virtues is now 3d4+3, giving 6 to 15, in place of 3d4+4. A world that had picked 3d4+4 changes to 3d4+3 the next time a Game Master logs in.
- "Place the party on this scene" puts the party near the top right of your screen, left of the sidebar, instead of round the middle of the view, so everyone is in sight.
- Self-Care dice are no longer Heart Dice: the Heart Dice are Base and Bonus again, on the sheet, in every roll, in a Rest, on the print page and on the dashboard.
- A Virtue or SAVE test's window opens with "Testing … against …:" in bold.
- An armor's or a shield's description ends with a line giving the Armor it adds, on the Purse page, its chat card and in the Marketplace; a shield with no description now has one.
- The Virtue re-roll option now rolls again until one Virtue is 10 or more; it went on until one was 11 or more.

**Fixes**

- A long Princess name on the printed sheet spans two lines instead of being cut off, her realm on the second in a smaller size, and the name and Gift at the top of its second page wrap too.
- The Heart Die help button shows on every failed Virtue test again, whatever dice are left.
- With the dashboard turned off, its settings (players' creation, One-Shot Character Mode, the starting level and Players may shop) appear in the Character Creation and Items and Sharing settings instead.
- In One-Shot Character Mode, Duplicate no longer leaves the copy in the Party folder, so no Gift or Fairy Godmother repeats there, and a full party also refuses a Princess created straight into its folder.
- "Place the party on this scene" keeps the whole party on the scene, not only its first token.
- When a Heart Die turns a miss into a hit, the damage roll is now shown and heard.
- "Roll it!" on a Heart Die help says why nothing was rolled when the test's card changed while you picked, instead of doing nothing.
- The NPC sheet's dice tooltips follow the "Tooltips on the Princess sheet" setting.
- Renaming a player retitles their Princess's open sheet without drawing her other windows again.
- A Princess's Pluck follows its lock however it is written, and when a player creates her.

## 1.2.0 (2026-12-09)

**Changes**

- Locking Self-Care Dice now locks only how many each Princess has. Spent Heart Dice, Bonus and Self-Care dice included, are ticked and unticked on the sheet as when they are unlocked, and with Self-Care Dice turned off a player can untick a spent Bonus Die again.

**Fixes**

- A long token name breaks after the word that joins a Princess's name to her realm, so her realm stays on one line, and no last word stands alone.
- A Mishap follow-up pressed by two people at the same moment runs once.
- With Dice So Nice, a chat message or change made while a Mishap follow-up's die is rolling is no longer undone along with the follow-up.
- A small token's elevation stays on one line: the wrapping added for long names in 1.1.0 had reached it too.

## 1.1.0 (2026-12-09)

**New**

- A new Princess's token is Friendly, shows her name to everyone and has vision, unless your Prototype Token Overrides say otherwise.
- Every player can see a new Princess's sheet (Observer); her player still owns her.
- A token's name follows its actor's new name, unless the token was named on purpose.
- A long name wraps onto more lines under its token.
- Create a Princess, the Marketplace and Tables from your rulebook are at the top of their sidebar tabs.
- The level on the Princess sheet is larger.

**Fixes**

- On Foundry 14.370 and older, making an Item Pile by hand no longer leaves the next actors you make visible to every player.

## 1.0.0 (2026-12-08)

**New**

- A Gift picker on the Creation page and in the generator, with each Gift's introduction.
- The Game Master can switch a Gift off, so players no longer see it or roll it.
- The printed sheet is two pages, with Mishaps, curses and notes on page 2.
- Print tweaks: talents in one place, blank Current Heart Points, bolder Virtue names, no abilities above her level.
- The Damage page can ask for a test first: a Virtue for Princesses, a Save for everyone else.
- One damage roll for each target, if you prefer.
- Pick the attacker on the Damage page, and the source and damage fill themselves in.
- An Attack window for Princesses: targets, weapon and Virtue in one place.
- Gift abilities and spells that deal damage get the Game Master's Apply.
- The d6 and d4 under the dice roll up to 12 dice.
- A Princess added to a combat is asked for her initiative.
- The import window says what a Build would change before you press it.
- Playing a book character no longer stops a Build from updating it.
- On the dashboard, the hurt mark is the red burst, and hovering over a Gift shows its introduction.
- The system's settings are grouped into five windows under Configure Settings.
- Formula for Rolling Virtues: the book's 4d4, or 3d4+4.
- An option to re-roll the Virtues until one is above 10.
- A switch on the Party page lets players create Princesses without Foundry's Create Actors permission.
- Turning that switch on opens each player's Actors tab with the Party folder unfolded.
- Place the party on this scene, a button on the Party page.
- The Party page's buttons share one row, with tooltips.
- Cards keep the [SUM] and [DICE] labels with their numbers.
- A fifth theme, Goth.

**Fixes**

- Ability cards, chat card buttons and warning text match the sheet's theme.
- A friend's Heart Die lands on the newest card and is given back if not needed.
- Healing and Mishap buttons reach an unlinked Princess token.
- A goodie pressed twice is eaten once.
- A number typed in the combat tracker sorts onto its side.
- A shown table bolds every row's name and shows the table's current name.
- The marketplace search keeps its focus while prices are set.
- A double click opens one window, not two.
- The import window locks its buttons during a Build and keeps what it read.
- The dashboard's Rulebook fold stays as you left it.
- Built text with a double quote is no longer rewritten at every Build.
- Words typed in a sheet's editor survive a pop-out or attach.
- Keyboard focus stays on more buttons after you press them.
- A settings window that is already open comes forward instead of opening again.
- Place the party no longer stacks tokens on a gridless scene.
- A player without Foundry's Query Users permission is told so when creating a Princess.
- Asking twice for a Princess makes one Princess.
- Moving a thing between your Princesses, or from a pile, shows in the change log.
- Roll the rest names a Princess left with Foundry's default name, in any language.
- A Build keeps a book character who has been played.
- The import window's counts match what the Build makes.
- The initiative window stops asking a Princess once she has rolled.
- The change log says 1 use, not 1 uses.
- Two Game Masters pressing Apply or Heal at once apply it once.
- Attack cards show the damage their dice rolled, and Apply's tooltip names the amount.
- A Mishap follow-up pressed on two screens runs once.
- Mishap and Heart Die outcomes wait for the Dice So Nice die to land.
- Gift ability cards and wound cards read in each player's language.
- A defend card's later Apply adds to its one dice card.
- Undo on one card no longer takes back another action from the same moment.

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
