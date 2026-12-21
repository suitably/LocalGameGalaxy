---
type: ADR
title: 'ADR-0011: One game catalogue; hub, Spieltisch and party picker are views of it'
description: 'Every game, tool and place declares one typed catalogue entry next to its code (definition.tsx); src/lib/catalog collects them and derives every list a screen shows. Area, play modes, listing and launch are separate fields. PartyGameType stays the wire contract, kept complete by a test. The hub shows all games grouped by area, with tools apart; the party room is one tile among them (amended 2026-12-21).'
resource: src/lib/catalog/
tags: [adr, catalog, registry, hub, party, tabletop, navigation]
status: stable
generated:
  at: 2026-12-21T18:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-21
  method: 'Item 6 checked against src/features/hub/{Hub,useHubOpen}.tsx, src/lib/catalog/tableCatalog.ts (directModeOf), src/features/party/definition.tsx (listing), src/modules/party/hooks/useInvitePlayers.ts and public/locales/de/translation.json; rest: implemented and tested in src/lib/catalog/{types,entries,views,defineGame}.ts, src/games/*/definition.tsx, src/games/tabletop/catalog.ts; catalog.test.ts pins the lists; check:architecture rule 11 (scripts/lib/game-lists.mjs).'
sources:
  - 'src/lib/catalog/types.ts'
  - 'src/lib/catalog/entries.ts'
  - 'src/lib/catalog/views.ts'
  - 'src/lib/catalog/catalog.test.ts'
  - 'scripts/lib/game-lists.mjs'
  - '../tasks/GAME-CATALOG-RESTRUCTURE.md'
  - '../archive/HUB-PLAY-MODES.md'
---

# ADR-0011: One game catalogue

## Status

Accepted 2026-11-22; item 6 (navigation) amended 2026-12-21. The maintainer asked for the restructuring in [GAME-CATALOG-RESTRUCTURE](../tasks/GAME-CATALOG-RESTRUCTURE.md) to be carried out by agents end to end.

## Context

Five hand-kept lists described the same games: the hub registry (plus `extraGameEntries.ts`), the hub's exclusion list, the Spieltisch catalogue (`TABLETOP_STARTERS`, `CARD_GAMES`, `DICE_GAMES`, `SCORE_TRACKERS`), the party picker (a copy of the starters with other icons, five hard-coded buttons) and the party lists (`LAUNCHABLE_GAMES`, `ROOM_DICE_GAMES`, `PARTY_GAME_TITLES` with a hard-coded German title). Seven `category` values were shadowed by five areas. Places (party room, Spieltisch) and tools (Drawpot, Darts, score tracker) were filed like games; dice games were hidden from the hub; Gartic Phone had a hand-written route in `App.tsx`.

## Decision

1. **One entry per game, next to its code.** `src/games/<id>/definition.tsx` exports `definition` (built with `defineGame`); the Spieltisch presets and rule scripts, which have no page of their own, are data in `src/games/tabletop/catalog.ts`; the party room's entry is `src/features/party/definition.tsx`. `src/lib/catalog/entries.ts` is the only file that lists them; its order is display order.
2. **Separate axes.** `kind` (game, tool, place), `area` (symbol and colour), `modes` (solo, pass and play, party room, async), `listing` (hub, a Spieltisch section, hidden) and `launch` (own route or Spieltisch id) are independent fields; `category` and `AREA_BY_CATEGORY` are gone.
3. **Views, not lists.** Hub tiles, Spieltisch sections, party picker tabs, party titles and the `launch=` allow-list are functions in `src/lib/catalog/views.ts`. `gameRegistry` only registers routes and finds a game by path.
4. **Wire contract stays explicit.** `PartyGameType` and `ROOM_DICE_GAMES` are protocol values stored in rooms and links, so they stay hand-written; `catalog.test.ts` fails unless every `PartyGameType` has exactly one way to start and the room dice games equal the catalogue's dice entries with a party mode.
5. **Guards.** `catalog.test.ts` checks unique ids, translated keys, party launch and script ids, and pins what each screen lists (a change to a screen updates the test on purpose). `check:architecture` rule 11 fails on a string array naming two or more catalogue ids outside `src/lib/catalog/` and `src/games/`.
6. **Navigation** (amended 2026-12-21, maintainer decision): the game comes first, the party room on demand.
   - The hub shows saved rooms, then every game grouped by area (including the Spieltisch card, dice and board games and Gartic Phone), with an area filter and a "with shared room" filter; tools in their own section at the end.
   - The party room is an ordinary tile in the Party area, not a card above the games. Guests join by QR code or link (ADR-0009: typed room codes need the link's key); a game that needs a room opens the lobby from its own tile.
   - A tile opens the game on this device. Only games of the tabletop engine ask how to play (play-mode sheet: "Auf diesem Gerät" or "Gemeinsamer Raum"), because hidden hands depend on it; the dice games open directly on this device. A local game with a room mode offers "Invite players" in its header menu.
   - The Spieltisch stays reachable as the place for imported and own games. Old routes and `/party?launch=` links keep working; storage keys never change.
7. **Sync.** Live games use `useRoomReducer` / `useRoomEvents` of `src/modules/room-game`. The transport is chosen per game through their `transport` option: `getRoomTransport` (MQTT, BroadcastChannel on the same device) by default, `peerTransport.ts` over the game's WebRTC connection for Melodiq (host stamps `from`, `to` addresses one phone, no relay between phones; #813). WebRTC media (microphones) and the song/helper proxy stay direct data channels; Melodiq's own live logic (feedback, host settings, queue, library search, remote commands) is room events and state. Details: [melodiq-architecture §2.16](../tech/melodiq-architecture.md#216-room-protocol-at-a-glance-813).

## Consequences

- Adding a game is one `definition.tsx` and one line in `entries.ts` (the scaffolder does both); screens pick it up by its fields.
- Picker tiles now use the area symbols and colours of the Spieltisch instead of their own icons; the order of Melodiq and Melodiq Notes in the picker follows the catalogue.
- A list a screen shows can no longer drift: the tests or rule 11 fail first.
- Lazy loading is unchanged: definitions import only icons and `lazy()` pages. Melodiq's queue route imports `SongsProvider` from its hook file instead of the whole game index.
