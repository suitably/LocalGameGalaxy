---
type: Task
title: 'Hub and play modes: the game first, the party room on demand'
description: 'Five small slices (issues #1176–#1180): name the play modes by connection, add "Invite players" to local games that have a room mode, open dice games without the play-mode sheet, and turn the hub''s party room card into an ordinary tile.'
tags: [hub, party, play-modes, spieltisch, ux, spec]
status: deprecated
generated:
  at: 2026-12-21T18:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-21T00:00:00Z
  method: 'Built and merged (#1183–#1187). Read src/features/hub/{Hub,useHubOpen}.tsx, src/lib/catalog/tableCatalog.ts (directModeOf), src/features/party/definition.tsx (listing), src/modules/party/hooks/useInvitePlayers.ts and the mode strings in public/locales/de/translation.json. The Problem section describes the state before the work.'
sources:
  - '../adr/0011-one-game-catalogue.md'
  - 'src/features/hub/Hub.tsx'
  - 'src/features/hub/useHubOpen.ts'
  - 'src/lib/catalog/tableCatalog.ts'
  - 'src/components/common/PlayModeSheet.tsx'
---

# Hub and play modes: the game first, the party room on demand

Status: **done** — all five slices are merged (table below). Decision: maintainer, 2026-12-21 ([ADR-0011 item 6](../adr/0011-one-game-catalogue.md#decision), amended).

## Problem (before this task)

- The party room card is the largest element of the hub and sits above every game. Guests join by QR code or link and never use it.
- Dice, card and Spieltisch games ask "Ein Gerät für alle" or "Jeder am eigenen Gerät" before they open. The second always means a party room.
- The common case has no name: everyone opens the game on their own phone, unconnected. It works through "Ein Gerät für alle", whose label says the opposite.
- Werewolf, Imposter and the dice games have a room mode, but nothing in their local game leads to it.

## Which games need a room

From `modes` in each `definition.tsx` (`grep -n "modes:" src/games/*/definition.tsx`).

| Need           | Games                                                  | Entry now                                              |
| -------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| Required       | Gartic Phone, Melodiq, Storyteller                     | unchanged                                              |
| Useful         | Werewolf, Imposter, GuessArt, card and board games     | local game, room through "Invite players" or the sheet |
| Optional       | Kniffel, Knister, Qwixx                                | local game directly, room through "Invite players"     |
| Not applicable | Sudoku, Wordle, Darts, card score tracker, Whisperword | unchanged                                              |

With virtual dice, Knister and Qwixx need the same roll for everyone: unconnected play means one phone rolls for all, or real dice. "Invite players" must stay easy to find there.

## Target (built)

1. A tile opens the game on this device. The play-mode sheet is only for games of the tabletop engine with both modes (hidden hands).
2. The two modes are named by connection: "Auf diesem Gerät" / "Gemeinsamer Raum".
3. Every local game with a room mode has "Invite players" in its header menu (existing `party.invite_players`, `buildInviteRoute`).
4. The party room is an ordinary hub tile in the Party section. Saved rooms (`HubStammtische`) stay first.

## Slices

One PR per slice. Each issue is self-contained (files, steps, done-when) and sized for a Sonnet session.

| #   | Issue                                                            | PR                                                             | What                                                      | Depends on |
| --- | ---------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------- | ---------- |
| 1   | [#1176](https://github.com/suitably/LocalGameGalaxy/issues/1176) | [#1183](https://github.com/suitably/LocalGameGalaxy/pull/1183) | Rename the play modes and the hub filter (strings only)   | —          |
| 2   | [#1177](https://github.com/suitably/LocalGameGalaxy/issues/1177) | [#1184](https://github.com/suitably/LocalGameGalaxy/pull/1184) | `useInvitePlayers` hook; menu item in local dice games    | —          |
| 3   | [#1178](https://github.com/suitably/LocalGameGalaxy/issues/1178) | [#1187](https://github.com/suitably/LocalGameGalaxy/pull/1187) | Menu item in local Werewolf and Imposter                  | 2          |
| 4   | [#1179](https://github.com/suitably/LocalGameGalaxy/issues/1179) | [#1186](https://github.com/suitably/LocalGameGalaxy/pull/1186) | Dice games open without the sheet (`directModeOf`)        | 2          |
| 5   | [#1180](https://github.com/suitably/LocalGameGalaxy/issues/1180) | [#1185](https://github.com/suitably/LocalGameGalaxy/pull/1185) | Party room becomes a hub tile; `HubPartyRoom.tsx` removed | —          |

Slices 1, 2 and 5 could run in parallel. Slices 1 and 4 both edited the "Spieltisch (lobby)" paragraph of [tabletop-engine](../tech/tabletop-engine.md).

## Not part of this task

- The party lobby and its game picker.
- A shared bottom-sheet frame for `PlayModeSheet` (#1049).
- The shared local player roster in setup screens (#1159, #1160).

## Open

- No test was run on a real phone.
- If the party room tile proves too hard to find at the end of the Party section, the alternative is a slim one-line row under the area filter (maintainer decision after a phone test).
