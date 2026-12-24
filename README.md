<h1 align="center"><img src="assets/logo/coach.svg" alt="The Pumpkin Coach logo, drawn by Lydia Comer" height="170"><br><img src="art/lydia-comer/readme/Femme09.webp" alt="A portrait drawn by Lydia Comer" height="100" align="middle"> Pumpkin Coach™ <img src="art/lydia-comer/readme/Nb01.webp" alt="A portrait drawn by Lydia Comer" height="100" align="middle"></h1>
<p align="center"><strong>For use with the Perils &amp; Princesses RPG in Foundry VTT</strong></p>

<p align="center"><em>Pumpkin Coach is an independent production by Dom Bosco and is not affiliated with Outrider Creative LLC. Perils &amp; Princesses is copyright Outrider Creative LLC.</em></p>

Pumpkin Coach is a fan-made, freely distributed game system compatible with the Perils & Princesses RPG for [Foundry Virtual Tabletop](https://foundryvtt.com) 14. Its notable features are quick and easy random character generation, a marketplace, a Game Master's dashboard, and human-made character portrait art. Pumpkin Coach is free and will always be free. You just need to buy a Foundry licence and the delightful Perils & Princesses books!

<p align="center"><img src="art/lydia-comer/readme/Femme14.webp" alt="A portrait drawn by Lydia Comer" height="90"> <img src="art/lydia-comer/readme/Femme04.webp" alt="A portrait drawn by Lydia Comer" height="90"> <img src="art/lydia-comer/readme/Femme19.webp" alt="A portrait drawn by Lydia Comer" height="90"> <img src="art/lydia-comer/readme/Femme07.webp" alt="A portrait drawn by Lydia Comer" height="90"></p>

> Version 1.4.0 is the latest release.

## What is, and is not, in the box

- **No art and no game text from Perils & Princesses is distributed with this system.** No rules
  text, no tables, no pictures, no PDFs. The one exception is the publisher's "Perils & Princesses
  Compatible" logo at the foot of this page, used under the
  [Perils & Princesses 3rd party license](https://perilsandprincesses.notion.site/).
- **Game Masters must provide their own purchased PDFs to make the system work.** Pumpkin Coach
  knows only *where* the tables are in the books. It reads them in the Game Master's browser, from
  the Game Master's own copy, and writes what it reads only into the Game Master's world. Without
  the books it cannot build Princesses.
- **The only art included is by [Lydia Comer](https://linktr.ee/lydiadidmyink)**: thirty-six character
  portraits with their tokens, the portrait picker's default gallery, under
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), and the Pumpkin Coach logo,
  used with permission, which is for Pumpkin Coach alone. Lydia made them with her own brain.
  The characters the import builds from the books' stat blocks, and the Item Pile, wear icons from
  [game-icons.net](https://game-icons.net), human-made, under
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), and the portrait picker offers 2011 more
  of them in 39 categories.

## The books you need

| Book | | Where to buy it |
|---|---|---|
| **The Core Rulebook**, v1.2, as the "Digital Pages" PDF: eight Gifts and everything else | **required** | [Outrider Creative on itch.io](https://outrider-creative.itch.io/perils-and-princesses) |
| The Princess and the Dragon, an adventure of its own: two more Gifts | optional | [Outrider Creative on itch.io](https://outrider-creative.itch.io/the-princess-the-dragon) |
| The Secret of the Night Market, an adventure that comes with the Bog Wisdom Gift: one more Gift | optional | [Outrider Creative on itch.io](https://outrider-creative.itch.io/the-secret-of-the-night-market) |

## Install

Pumpkin Coach needs Foundry 14.368 or later. It is [listed on Foundry's site](https://foundryvtt.com/packages/pumpkin-coach).
In Foundry's Setup screen, open **Game Systems**, click **Install System**, search for Pumpkin Coach and
install it. Then create a world that uses it.

You can also install it from the manifest URL, at the bottom of the same window:

    https://github.com/domfortunato/pumpkin-coach-foundryvtt/releases/latest/download/system.json

## First steps

Log in to your world as the Game Master. A welcome window opens with the three things to do first:

1. Open **Tables from your rulebook**, from the welcome or the button at the top of the Rollable Tables
   sidebar, and give it your PDFs: upload them from your computer, or pick ones already on the server.
2. Click **Read the tables**, look over what it found, and click **Build the ticked tables**.
3. Click **Create a Princess** at the top of the Actors sidebar. Roll her at random, pick from the
   tables, or both.

The crown at the top of the left toolbar opens the Game Master's dashboard. The guide explains the rest:
open it from the welcome, or from the **Pumpkin Coach** section of Foundry's Settings tab, which everyone
can use. Options are in **Configure Settings**.

If something breaks, or you want something added,
[open an issue](https://github.com/domfortunato/pumpkin-coach-foundryvtt/issues). The
[changelog](CHANGELOG.md) says what changed in each release.

## What it does

| Feature | What it does | Needs |
|---|---|---|
| Rulebook tables | **Tables from your rulebook** - If at any point you want to rebuild your tables, use the button at the top of the Rollable Tables sidebar: point it at your PDFs, on the server or uploaded from your computer. It reads the character-creation tables and every Gift's own pages, shows every table for review, and builds the ones you select in your "From your rulebook" folder. A rebuild replaces a table it built only while nobody has edited it: a table you have made or edited is kept, even under a new name. Delete one to have the rebuild make it fresh from the book. | your PDFs |
| Rulebook compendium | **Your books in the journal**: the import's Build makes a Rulebook compendium, a page for each section of each book, opening your PDF at its page. Players can read the core book's sections from the start, but not its adventure or its whole book, and nothing of the other books until you show them; the dashboard's Tables page has an eye on every page to show it to them or hide it. | your PDFs |
| Create a Princess | **Create a Princess**, at the top of the Actors sidebar, randomly generates a new Princess - any character features relying on a table you have not built or imported yet are skipped and left blank. Players can roll up their own Princess, or make a blank one and build her on her sheet in **CharGen Mode**, where they can select specific table entries or randomly generate results in specific fields. | the tables |
| Princess sheet | Five tabs on a thumb rail for content and dice on a second rail: Virtue tests, Heart Dice and Gift Dice (with the Mishap read off her Gift's table on doubles), her Gift's text from your tables, her things in order with their dice, weapon attacks (and hotbar macros of them), uses for consumables, five colour themes, tooltips, a pop-out into a browser window of its own, and a print page. Her portrait opens a picker: Lydia Comer's gallery, a folder of your own artwork, or game-icons.net's icons by category (which you can turn off). Show to all puts her portrait on everyone's screen. | the tables, for the Gift |
| NPC sheets | A sheet for everyone who is not a Princess (a Save, Heart Points, armor, Ailments, curses, notes, things, and the Gift Dice and spells you give them; their picture opens the same portrait picker, with Show to all under it) and one for items, spells and features, with Show to all under their picture too. | nothing |
| Other Characters | The import also reads the monsters and other characters the books give stats for and, after your review, builds each as a character in an **Other Characters** folder, a subfolder for each adventure: Heart Points, Save, Armor, notes, its attacks with their dice, and an icon. A character you have edited is never overwritten. | your books |
| Marketplace | **A shop** stocked from your tables and from any roll table you name "Market: …", priced by the rulebook's tiers, with your own price for any item a click away. A Princess pays in the coins her kit gave her. | the tables |
| Giving | **Give an item** to another Princess: an offer card in the chat that her owner accepts or declines, with no Game Master needed. | nothing |
| Change log | **Changes to a Princess are logged in the chat**, in a card whispered to the Game Masters and her owners. | nothing |
| Game Master's dashboard | **A window full of tools for the Game Master**: a Party page (every Princess in the Party folder in marching order, with what needs a look marked, notes, and bulk buttons), a CharGen page (whether players may create Princesses, One-Shot Character Mode for a game in one sitting, the level new Princesses start at, and one Fairy Godmother for every new Princess), a Tables page (every roll table, to roll, show the players, or open) and a Damage page (roll a hit and pick who takes it). | nothing |
| Damage and Wounds | **Apply damage** from a damage card or the dashboard to the Princesses and the tokens on the scene: Armor comes off a physical hit and Heart Points drop. However a Princess falls to 0, her owner and the Game Master get a card with a Roll button for your Wounded table, which marks the Ailment or Trauma its row brings. Her wounds are listed on her sheet, and resting or picnicking takes off the ones that end that way. | the tables, for Wounded |
| Combat tracker | **Initiative as the book has it**: each Princess tests her WITS, and an ally on a friendly token its Save. A success acts before the enemies, a failure after them, and the enemies roll nothing. The tracker shows the sides instead of numbers, and the Game Master drags rows to order a side. A natural 1 gives two Actions on her first turn, said on her card and on her row. | nothing |
| Item Piles | **A chest, a cart or a heap by the road** as a character of its own, which you fill and the party empties; a Princess can drop a thing from her Purse into the party's pile. | nothing |
| Undo | **The Game Master can undo a Princess's card**: what it did is put back and the card deleted, unless something has changed since. | nothing |

Create a Princess, the Marketplace, Giving, the Change log, the Game Master's dashboard, Item Piles, and Damage and Wounds each have their own switch in the system's settings.

## AI disclosure

- **No AI art.** The portraits are human-made, by Lydia Comer; the sheet's icons are Font Awesome's,
  which Foundry ships, and the icons (the characters', the Item Pile's and the portrait picker's) are game-icons.net's, made by their artists. This system does not use AI art and will never use AI artwork.
- **No AI game text.** The system holds no game text at all: it comes from your books.
- **The code is written with the help of an AI coding assistant.**

## Licensing and acknowledgements

This distribution is not under a single licence; `LICENSE.txt` has the whole of it.

- **Code:** MIT, © 2026 Dominic Bosco.
- **Code heritage:** Pumpkin Coach began as a module for
  [helloshyann's Perils & Princesses system](https://github.com/helloshyann/perilsandprincesses)
  for Foundry VTT, itself built on Asacolips' Boilerplate system, both MIT. It carries none of
  their files, but its data keeps that system's field names. Thank you to both. Several features are ported from the author's own
  [Air Bladder](https://github.com/domfortunato/air-bladder-cairn-foundryvtt) system.
- **Portraits:** [Lydia Comer](https://linktr.ee/lydiadidmyink),
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
  ([source](https://domfortunato.itch.io/lydia-comer)): not for commercial use, and anything made
  from them carries the same licence.
- **The portraits in this README:** [Lydia Comer](https://linktr.ee/lydiadidmyink),
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
- **Icons:** icons made by Aussiesim, Carl Olsen, Caro Asercion, Cathelineau, DarkZaitzev, Delapouite, Faithtoken, GeneralAce135, HeavenlyDog, Irongamer, Lorc, Lucas, Pierre Leducq, Rihlsul, Sbed, SeregaCthtuf, Skoll, Sparker, Starseeker and Willdabeast, and one that game-icons.net credits to
  various artists, from [game-icons.net](https://game-icons.net),
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), recoloured; each one's artist and source
  in `art/game-icons/CREDITS.md`.
- **Fonts:** SIL Open Font License 1.1, each with its licence in `fonts/`.
- **The Pumpkin Coach logo:** drawn by [Lydia Comer](https://linktr.ee/lydiadidmyink), used with
  permission. The permission is for Pumpkin Coach alone: the logo is under none of the licences above
  and may not be reused.
- **The Perils & Princesses Compatible logo:** © Outrider Creative LLC, used unaltered under the
  Perils & Princesses 3rd party license; not covered by any licence above.
- **The name:** Pumpkin Coach™ is a trademark of Dominic Bosco. The licences above cover the code,
  art and fonts, not the name: a fork or a derived work needs a name of its own.
- **Perils & Princesses** is © Outrider Creative LLC. Pumpkin Coach is not an official product and
  is not endorsed or sponsored by Outrider Creative LLC.

<p align="right"><img src="assets/compatible/pp-compatible-full-light.svg" alt="Perils &amp; Princesses Compatible" width="200"></p>
