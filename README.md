<h1 align="center">Pumpkin Coach™</h1>

<p align="center"><img src="assets/compatible/pp-compatible-full-light.svg" alt="Perils &amp; Princesses Compatible" width="320"></p>

<p align="center"><em>Pumpkin Coach is an independent production by Dom Bosco and is not affiliated with Outrider Creative LLC. Perils &amp; Princesses is copyright Outrider Creative LLC.</em></p>

A game system for [Foundry Virtual Tabletop](https://foundryvtt.com) 14, for playing with the
Perils & Princesses books: Princess creation rolled the rulebook's way from the tables in **your
own copy**, a Princess sheet, a marketplace, giving, and a Game Master's dashboard.

> **Status: early.** Nothing has had a release yet.

## What is, and is not, in the box

- **No art and no game text from Perils & Princesses is distributed with this system.** No rules
  text, no tables, no pictures, no PDF. The one exception is the publisher's "Perils & Princesses
  Compatible" logo above, used under the
  [Perils & Princesses 3rd party license](https://perilsandprincesses.notion.site/).
- **Game Masters must provide their own purchased PDFs to make the system work.** Pumpkin Coach
  knows only *where* the tables are in the books. It reads them in the Game Master's browser, from
  the Game Master's own copy, and writes what it reads only into the Game Master's world. Without
  the books it has nothing to roll on.
- **The only art included is by [Lydia Comer](https://linktr.ee/lydiadidmyink)**, under
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/): thirty character
  portraits with their tokens, the portrait picker's default gallery. No AI was used to make it.

## The books you need

| Book | | Where to buy it |
|---|---|---|
| **The Core Rulebook**, v1.2, as the "Digital Pages" PDF: eight Gifts and everything else | **required** | [Outrider Creative on itch.io](https://outrider-creative.itch.io/perils-and-princesses) |
| The Princess and the Dragon, an adventure of its own: two more Gifts | optional | [Outrider Creative on itch.io](https://outrider-creative.itch.io/the-princess-the-dragon) |
| The Secret of the Night Market, an adventure that comes with the Bog Wisdom Gift: one more Gift | optional | [Outrider Creative on itch.io](https://outrider-creative.itch.io/the-secret-of-the-night-market) |

## First things first

1. Put your PDFs where the server can read them: the import window uploads them from your
   computer, or set their paths in the system's settings.
2. Read the tables out of the books, look them over, and build them into your world.
3. Create a Princess from the foot of the Actors sidebar, and open her sheet.

A welcome window says the same to the Game Master in the game, once per version, and a guide in the
system's settings explains the rest.

## What it does

| Feature | What it does | Needs |
|---|---|---|
| Rulebook tables | **Tables from your rulebook**, at the foot of the Rollable Tables sidebar: point it at your PDFs, on the server or uploaded from your computer. It reads the character-creation tables and every Gift's own pages, shows every table for review with its rows editable, and builds the ones you tick as roll tables in a "From your rulebook" folder. A rebuild never overwrites a table you have made or edited. | your PDFs |
| Create a Princess | **Create a Princess**, at the foot of the Actors sidebar, rolls a new Princess the rulebook's way and whispers a card of every roll to the chat. A table you have not built is skipped and said so, never made up. Players can be allowed to roll their own. Or make a blank Princess and build her on her sheet in **creation mode**, where every step is rolled again, picked by hand from its table, or taken away. | the tables |
| Princess sheet | Five pages on a rail of icon tabs, with her dice on a second rail: Virtue tests, Heart Dice and Gift Dice (with the Mishap read off her Gift's table on doubles), her Gift's text from your tables, her things in order with their dice, weapon attacks (and hotbar macros of them), uses for consumables, four colour themes, tooltips, a pop-out into a browser window of its own, and a print page. Her portrait opens a picker: Lydia Comer's gallery, and a folder of your own. | the tables, for the Gift |
| Other sheets | A sheet for everyone who is not a Princess (Virtues to test, Heart Points, armor, notes, things) and one for items and features. | nothing |
| Marketplace | **A shop** stocked from your tables and from any roll table you name "Market: …", priced by the rulebook's tiers, with your own price for any item a click away. A Princess pays in the coins her kit gave her. | the tables |
| Giving | **Give an item** to another Princess: an offer card in the chat that her owner accepts or declines, with no Game Master needed. | nothing |
| Change log | **Changes to a Princess told in the chat**, in a card whispered to everyone who can see her. | nothing |
| Game Master's dashboard | **One window for the Game Master**: a Party page (every Princess in the Party folder in marching order, with what needs a look marked, notes, and bulk buttons) and a Tables page (every roll table, to roll, show the players, or open). | nothing |

Each feature has its own switch in the system's settings.

## Requirements and installing

- Foundry VTT 14 (build 368 or later)
- Your own purchased PDFs, above

Not released yet. Once it is, install it in Foundry with the manifest URL
`https://github.com/domfortunato/pumpkin-coach-foundryvtt/releases/latest/download/system.json`.

## AI disclosure

- **No AI art.** The portraits are human-made, by Lydia Comer; the icons are Font Awesome's, which
  Foundry ships.
- **No AI game text.** The system holds no game text at all: it comes from your books.
- **The code is written with the help of an AI coding assistant.**

## Licensing and acknowledgements

This distribution is not under a single licence; `LICENSE.txt` has the whole of it.

- **Code:** MIT, © 2026 Dominic Bosco.
- **Code heritage:** Pumpkin Coach began as a module for
  [helloshyann's Perils & Princesses system](https://github.com/helloshyann/perilsandprincesses)
  for Foundry VTT, itself built on Asacolips' Boilerplate system, both MIT. It carries none of
  their files, but its data keeps that system's field names so documents made there can be brought
  here. Thank you to both. Several features are ported from the author's own
  [Air Bladder](https://github.com/domfortunato/air-bladder) system.
- **Portraits:** [Lydia Comer](https://linktr.ee/lydiadidmyink),
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
  ([source](https://domfortunato.itch.io/lydia-comer)): not for commercial use, and anything made
  from them carries the same licence.
- **Fonts:** SIL Open Font License 1.1, each with its licence in `fonts/`.
- **The Perils & Princesses Compatible logo:** © Outrider Creative LLC, used unaltered under the
  Perils & Princesses 3rd party license; not covered by any licence above.
- **The name:** Pumpkin Coach™ is a trademark of Dominic Bosco. The licences above cover the code,
  art and fonts, not the name: a fork or a derived work needs a name of its own.
- **Perils & Princesses** is © Outrider Creative LLC. Pumpkin Coach is not an official product and
  is not endorsed or sponsored by Outrider Creative LLC.
