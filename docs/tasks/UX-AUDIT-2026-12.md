---
type: Spec
title: 'UX/UI audit December 2026: laptop and phone'
description: 'Findings from a screenshot and metric pass over hub, settings, party lobby and all 16 game entry screens at 1366x768 and 390x844, with the slices delegated to implementer subagents and the open follow-ups.'
tags: [ux, ui, audit, consistency, spec]
status: draft
generated:
  at: 2026-12-20T15:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-20
  method: 'Playwright screenshots and DOM metrics (control sizes, font sizes, radii, overflow) of 19 routes in two viewports on the dev server, locale en-US; F2 and F3 sources confirmed with grep.'
sources:
  - 'src/lib/theme.ts'
  - 'src/modules/player-management/useLobbyPlayers.ts'
  - 'src/components/push/NotificationChoiceDialog.tsx'
  - 'DESIGN.md'
---

# UX/UI audit December 2026

Method: 19 routes × 2 viewports (laptop 1366×768, phone 390×844), fresh profile, English locale. Flow: [multi-agent-token-strategy.md §8](../workflows/multi-agent-token-strategy.md).

What already holds everywhere: one header (57 px laptop, 49 px phone), no horizontal overflow, no unnamed buttons, no text under 12 px, sticky primary "Start" bar on setup screens.

## Findings

| #   | Finding                                                                                                                  | Where                                          | Viewport | Slice     |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | -------- | --------- |
| F1  | Segmented controls have three corner styles: square (0 px), 4 px, 12 px                                                  | Whisperword, Darts, Settings vs Sudoku, Wordle | both     | S1        |
| F2  | Player chips are 35 px high; the remove icon is below the 44 px touch target                                             | all setup screens with a roster                | phone    | S1        |
| F3  | Default player names are German ("Spieler 1") in the English UI; other games show "Player 1"                             | Cards, Imposter, Storyteller, Five Dice        | both     | S2        |
| F4  | The notification-channel dialog opens on entering the setup screen and covers it before the user did anything            | GuessArt, Storyteller                          | both     | S3        |
| F5  | Section titles inside setup cards mix 14, 16 and 18 px on one screen                                                     | GuessArt, Storyteller, Imposter, Whisperword   | both     | S4        |
| F6  | Score sheet and grid stay a ~330 px column and need scrolling at 768 px height although two thirds of the width is empty | Dice Grid, Five Dice                           | laptop   | follow-up |
| F7  | Number cells are 28–31 px wide                                                                                           | Color Rows, Dice Grid                          | phone    | follow-up |
| F8  | Help entry differs: header info icon (Imposter, Whisperword), in-body icon (GuessArt), none (Werewolf)                   | setup screens                                  | both     | follow-up |
| F9  | Setup column width differs per screen (≈ 570 / 600 / 840 / 900 px)                                                       | Draw Pot, setup screens, Game Table, Party     | laptop   | follow-up |

| F10 | German `Spieler N` fallbacks remain outside the lobby defaults (GuessArt waiting views and header, Tabletop seat selector and scripted games, Storyteller repository) | GuessArt, Game Table, Storyteller | both | follow-up |

Status 2026-12-20: S1–S4 implemented and re-measured (12 px segmented corners, 44 px chips on touch, "Player N", no dialog on setup, 18/17 px card titles). S2 added `src/lib/defaultPlayerName.ts` with the key `common.defaultPlayerName`.

## Slices (one implementer each, disjoint files)

- **S1 — theme** (`src/lib/theme.ts`, `src/lib/touchTarget.ts`): one radius for `ToggleButtonGroup` / `ToggleButton` (12 px outer corners, like buttons and the Sudoku/Wordle groups; find where those two set it and why the others end at 0/4 px). Deletable `Chip`: on `@media (pointer: coarse)` min-height 44 px and a delete-icon hit area ≥ 44 px, without changing the hub filter chips' look.
- **S2 — default names**: `useLobbyPlayers` defaults (`'Spieler 1'`, `'Spieler 2'`) and callers that pass German defaults → translated `common.player` + number, de and en. Stored rosters stay untouched.
- **S3 — notification prompt** (`src/games/guessart/GuessArtGame.tsx`, `src/games/storyteller/StorytellerGame.tsx`, shared push code if needed): do not open the dialog on mount; open it once when the user starts the game or creates/joins a live session. Keep the "ask once" persistence.
- **S4 — section titles**: setup section titles use the same Typography variant as the title in `src/modules/player-management/PlayerManagerCard.tsx`; option-group labels (Words, Forgers, …) one common smaller variant. Not in the two files of S3.

Rules for every slice: AGENTS.md §4; legacy files must not grow; strings in de and en; run only the narrowest check (`npx vitest run <file>`, `npx tsc -b` once); no commit; report ≤ 10 lines (files, what changed, anything skipped).

## Follow-ups (not in this change)

F10 is mechanical (use `defaultPlayerName`). F6–F9 need layout decisions per game (two-column desktop score sheets, landscape hint or larger cells on phones, one help pattern, one setup width token) and are separate PRs.

## Round 2 (maintainer: continue until no findings remain; decisions by the orchestrator)

- **R1 — F10**: every `'Spieler N'` / `` `Spieler ${n}` `` fallback in `src/games/guessart`, `src/games/storyteller/logic/repository.ts`, `src/games/tabletop/components/surface/PlayerSeatSelector.tsx`, `src/games/tabletop/scripted/components/LocalScriptedGame.tsx` → `defaultPlayerName(n)` from `src/lib/defaultPlayerName.ts`. Hooks/logic may call it directly (it uses the i18n instance).
- **R2 — F6 Five Dice** (`src/games/kniffel` only): from the desktop breakpoint (`useIsDesktop()`) show dice tray and score sheet side by side (tray left, sticky; sheet right), container up to ~1000 px, so the full sheet is visible at 1366×768 without scrolling where it fits. Phone layout unchanged.
- **R3 — F6 + F7 Dice Grid** (`src/games/knister` only): desktop: dice/roll/manual-number controls left, grid right, grid fully visible at 1366×768. Phone: the manual number buttons (2–12) wrap into two rows so each is ≥ 44 px wide.
- **R4 — F8 + F9 setup consistency**: one help pattern = the header info icon used by Imposter and Whisperword. Move GuessArt's in-body info icon there; add the header icon to other games only where a rules/help text already exists in the locales (no new copy). Draw Pot's column uses the same max width as the setup screens (Imposter). Game Table and Party lobby stay wider on purpose (catalogue grid, dashboard).
- **F7 Color Rows — accepted**: 12 cells per row cannot reach 44 px at 390 px width; the cells are 48 px high and mirror the paper score sheet. No change.

## Round 3 (screens behind the setup pages, settings sub-pages, dark mode, German)

Captured: first in-game screen of 11 games, 4 settings sub-pages, hub; dark + German for hub, Five Dice, Whisperword. Dark mode and German showed no new issue.

| #   | Finding                                                                                                             | Where                    | Slice |
| --- | ------------------------------------------------------------------------------------------------------------------- | ------------------------ | ----- |
| G1  | Handover card shows the raw placeholder `{{name}} is the Archivist this round`                                      | Whisperword              | T1    |
| G2  | The notification dialog covers the first game screen even in a one-device (pass-and-play) game where nobody is away | GuessArt, Storyteller    | T2    |
| G3  | German status text "Keine Antwort (Server offline oder nicht erreichbar)" in the English UI, clipped on phones      | Settings › Connectivity  | T3    |
| G4  | The intro sentence appears twice (page header and first paragraph)                                                  | Settings › Notifications | T3    |

- **T1** (`src/games/whisperword` only): find the string, pass the missing interpolation value (or fix the variable name) in de and en; add/adjust a test if a logic function builds it.
- **T2** (`src/games/guessart/GuessArtGame.tsx`, `src/games/storyteller/StorytellerGame.tsx`, `src/components/push/NotificationChoiceDialog.tsx` if needed): ask only when the game is played across devices (remote/live session or per-player links), not in a local one-device game. If the game state cannot tell the modes apart, change nothing and report.
- **T3** (`src/features/settings/**` or wherever Settings › Connectivity and › Notifications live; locales): translate the status text (de + en) and let it wrap instead of clipping; remove the duplicated intro paragraph.

## Round 4 (deeper game states, tablet 820×1180)

Round-3 fixes re-measured: no dialog in local games, no raw placeholders, status text translated and wrapping.

| #   | Finding                                                                                                   | Where                   | Slice |
| --- | --------------------------------------------------------------------------------------------------------- | ----------------------- | ----- |
| H1  | "Start Game" is teal; every other setup screen uses the primary (sun) button                              | Werewolf                | U1    |
| H2  | The filter chip row is centred while it overflows, so its first chip is cut off and cannot be scrolled to | Hub, 820 px wide        | U1    |
| H3  | Tracker URLs are cut off without an ellipsis                                                              | Settings › Connectivity | U1    |

- **U1** (one implementer, three small fixes): Werewolf start button → same component/props as Imposter's start bar; hub filter row → start-aligned when it overflows (e.g. `justifyContent: 'safe center'` or auto margins on first/last child), centred when it fits; tracker URL → `text-overflow: ellipsis` with the full URL as `title`.
