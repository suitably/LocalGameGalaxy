---
type: Spec
title: 'UX/UI audit December 2026: laptop and phone'
description: 'Findings from a screenshot and metric pass over hub, settings, party lobby and all 16 game entry screens at 1366x768 and 390x844, with the slices delegated to implementer subagents and the rounds that fixed them.'
tags: [ux, ui, audit, consistency, spec]
status: draft
generated:
  at: 2026-12-20T15:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-21T00:00:00Z
  method: 'Status of F6-F10 checked against the merged audit commits on main fec0217. Original pass: Playwright screenshots and DOM metrics (control sizes, font sizes, radii, overflow) of 19 routes in two viewports on the dev server, locale en-US; F2 and F3 sources confirmed with grep.'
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

| #   | Finding                                                                                                                                                               | Where                                          | Viewport | Slice             |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | -------- | ----------------- |
| F1  | Segmented controls have three corner styles: square (0 px), 4 px, 12 px                                                                                               | Whisperword, Darts, Settings vs Sudoku, Wordle | both     | S1                |
| F2  | Player chips are 35 px high; the remove icon is below the 44 px touch target                                                                                          | all setup screens with a roster                | phone    | S1                |
| F3  | Default player names are German ("Spieler 1") in the English UI; other games show "Player 1"                                                                          | Cards, Imposter, Storyteller, Five Dice        | both     | S2                |
| F4  | The notification-channel dialog opens on entering the setup screen and covers it before the user did anything                                                         | GuessArt, Storyteller                          | both     | S3                |
| F5  | Section titles inside setup cards mix 14, 16 and 18 px on one screen                                                                                                  | GuessArt, Storyteller, Imposter, Whisperword   | both     | S4                |
| F6  | Score sheet and grid stay a ~330 px column and need scrolling at 768 px height although two thirds of the width is empty                                              | Dice Grid, Five Dice                           | laptop   | R2/R3/V1          |
| F7  | Number cells are 28–31 px wide                                                                                                                                        | Color Rows, Dice Grid                          | phone    | R3, rest accepted |
| F8  | Help entry differs: header info icon (Imposter, Whisperword), in-body icon (GuessArt), none (Werewolf)                                                                | setup screens                                  | both     | R4/V2             |
| F9  | Setup column width differs per screen (≈ 570 / 600 / 840 / 900 px)                                                                                                    | Draw Pot, setup screens, Game Table, Party     | laptop   | R4                |
| F10 | German `Spieler N` fallbacks remain outside the lobby defaults (GuessArt waiting views and header, Tabletop seat selector and scripted games, Storyteller repository) | GuessArt, Game Table, Storyteller              | both     | R1                |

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

## Round 5 (maintainer 2026-12-20: continue with everything, do not wait between rounds)

- **V1 — Five Dice sheet height** (`src/games/kniffel` only): from the desktop breakpoint use compact rows (hide or inline the per-row hint line, smaller row padding) so upper and lower section fit at 1366×768 without scrolling; phone and tablet unchanged.
- **V2 — help for games without one** (Werewolf, Storyteller, Cards, Draw Pot; one implementer): header info icon exactly like Imposter (`useHeaderLayout().setMenuItems`, label `common.a11y.info`), opening a dialog with 3–5 short sentences on how the game works, in de and en, placed where the game keeps its strings. Reuse Imposter's dialog component if it is shared; otherwise a plain MUI `Dialog`. Text describes only what the code does (read the game's logic and hub description first).

### Round 5 audit: late-game states, TV, Melodiq, two-device party

Captured on a phone: Imposter to the vote, Werewolf role reveal, Card scores to the winner, Word Guess lost, Darts mid-leg, Color Rows with crosses; on a laptop: `/tv`, Melodiq TV, Melodiq, queue, party host, game picker. The companion server and tracker ran locally. **Not verified:** the guest phone never connected to the host in headless Chromium (both showed one player), so synced game screens are still unaudited.

| #   | Finding                                                                                                                              | Where                                         | Slice |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- | ----- |
| J1  | "Connected Players" and its caption share one row and wrap into each other; the leave icon stands alone on its own row               | Party lobby, phone                            | W1    |
| J2  | Action buttons and selected toggles are teal (`color="secondary"`); DESIGN.md §2.2 reserves the accent for focus, "you" and the turn | Werewolf "Next", "Hide dice", Color Rows mode | W2    |
| J3  | Header title is "Nexumia" instead of the page name                                                                                   | Melodiq song queue                            | W3    |

- **W1** (`src/features/party/**` lobby components): on phones stack the caption under the "Connected Players" title; put the leave action next to "Share Lobby" (same row, labelled button or icon with aria-label); no behaviour change.
- **W2** (`src/games/werewolf`, `kniffel`, `knister`, `qwixx`): buttons, toggle buttons and selectable chips that use `color="secondary"` for an action or a selected state → primary (contained primary for the main action, like "Reveal Role"). Leave turn/"you" markers and status colours alone. List every place changed.
- **W3** (`src/games/melodiq` queue route): set the page title via `usePageTitle` like the other Melodiq screens (existing translation key if there is one, else add de + en).

## Round 6 (maintainer feedback 2026-12-20)

| #   | Finding                                                                                                                                                                                      | Where                | Slice |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ----- |
| K1  | Game actions (players, show/hide dice, undo, restart, score guide) sit in a toolbar row in the body; Color Rows, Sudoku, Word Guess, Darts and the others register them in the global header | Five Dice, Dice Grid | Y1    |

- **Y1** (`src/games/kniffel`, `src/games/knister`; one implementer): move the toolbar actions into the header with `useHeaderLayout().setMenuItems`, following `src/games/qwixx/useQwixxHeaderActions.tsx` (same icons and order where the action exists there: dice toggle, undo, restart, players). Remove the in-body toolbar row; local and room variants both. Labels via existing keys.

### Round 6 inventory: game-level actions in the body (scout, all games)

Rule applied: actions that concern the whole game (undo, restart, players, rules/help, settings, history, share) live in the header; actions of the current step stay in the body (play again on a result screen, show/hide a secret card, numpad undo, player transport controls, "send this link" on a waiting screen, admin page of a draw pot, Melodiq Notes stage bar, Game Table surface tools).

| #   | Finding                                                                                            | Where      | Slice |
| --- | -------------------------------------------------------------------------------------------------- | ---------- | ----- |
| K2  | Rules open from an info icon on the sheet card; every other game uses the header info item         | Color Rows | Y2    |
| K3  | "Manage Games" (settings icon) is a body button in the lobby and may duplicate the header settings | Game Table | Y2    |

Accepted as contextual: Party lobby room card (code, share, leave — the lobby's content), GuessArt/Storyteller share buttons on waiting screens (also in the header), result-screen "play again" buttons.

- **Y2** (`src/games/qwixx`, `src/games/tabletop`; one implementer): Color Rows — add the header info item (`common.a11y.info`, same as Imposter) opening the existing rules dialog and remove the in-body icon. Game Table — if the lobby's "Manage Games" button and the header settings action open the same thing, keep only the header one; if they differ, change nothing and report.

## Round 7: copy quirks (scout inventory over all locale files, 2026-12-20)

Measured: 2930 keys per language in `public/locales`, about 600 in the five game bundles.

| #   | Finding                                                                                                                                    | Count                               | Slice |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- | ----- |
| L1  | English titles, buttons and labels mix Title Case and sentence case, often on one screen                                                   | 137 Title Case vs 113 sentence case | C1    |
| L2  | Descriptions and titles end in "!" and use hype words ("hilarious", "ultimate", "geniale")                                                 | 41 en, similar de; 7 + 3 hype       | C1    |
| L3  | One action, several labels: "Start Game" / "Start New Game" / "Let's go"; "Party Lobby" vs "Party room"                                    | —                                   | C1    |
| L4  | Developer jargon as headings for players ("WebRTC Signaling Service (Platform Infrastructure)", "Host Backend Connection", "STUN servers") | 60 en / 40 de strings               | C1    |
| L5  | Game bundles: 11 keys only in English, 1 only in German; 5 English values are German                                                       | 17                                  | C1    |
| L6  | `t('key', 'German fallback')` in code — the source of the "Spieler 1" and "Keine Antwort" leaks                                            | 305 of 1064 fallbacks               | C2    |

Decisions (orchestrator):

- **Sentence case** for every English title, button, label, tab and menu item. Proper nouns keep capitals: game names as shown on the hub (Dart Checker, Word Guess, Color Rows, Five Dice, …), Nexumia, Melodiq, role names in Werewolf, card game names. German is unaffected.
- **No "!"** in descriptions, titles, hints and success messages; keep it only for in-game calls (Blitz!, Busted!, Game Over!, new high score). Replace hype adjectives with a plain description of what the game does.
- **Terms:** start button of a setup screen = "Start game" (de "Spiel starten"); the shared multi-device room = "Party room" (de "Party-Raum") everywhere, including the header title and "Back to …"; a single game's waiting screen stays "lobby". "Players" for people who play; "participants" only in Draw Pot.
- **Jargon:** headings and labels in plain words, the technical term at most once in the description: "Connection service" (signaling), "Game server" (host backend), "Fallback connection servers (STUN)". Server setup instructions and the GitHub token page keep their terms.
- Numbered steps in install/setup instructions and the arrows in three hints stay (they are steps).

- **C1** (one implementer, locale files only: `public/locales/{de,en}/translation.json`, the five `src/games/*/i18n/index.ts`): L1–L5. Work with a script that lists candidates, then edit; never rename keys. After editing: `npm test` (tests may assert English strings — update those assertions), `npx tsc -b`.
- **C2** (separate PR, after C1): for every `t('key', 'fallback')` whose key exists in both locale sources, remove the fallback argument (scripted); where the key is missing, add it to both locales and remove the fallback. Tests with a `t` mock that returns the fallback need the key mapped instead.

## Round 8: header on phones

| #   | Finding                                                                                                                                      | Where                                              | Slice |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----- |
| M1  | With three or more always-visible game actions plus settings and feedback, the page title is cut to "Five…", "Dice…", "Col…" at 390 px width | Five Dice, Dice Grid, Color Rows, Card game scores | H1    |

- **H1** (shared header, e.g. `src/components/layout/GlobalHeader*` and the menu-item rendering; one implementer): on phones (`useIsPhone()`) show at most two always-visible game actions, in registration order; further `showAlways` items move into the existing overflow menu with icon and label. Tablet and desktop unchanged. No change to the games' registrations. Add a unit test for the split function (pure, in `logic/` or next to the header).

## Round 9: accessibility, landscape, large text (two audit agents, 2026-12-20)

Method: axe in dark and light on all routes; phone landscape 844 × 390; 130 % root font and 320 × 568; Tab walk at 1366 × 768.
No dark-mode defects and no horizontal overflow were found. `prefers-reduced-motion` is guarded globally (`src/index.css`).

| #   | Finding                                                                                          | Where                                             | Slice |
| --- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------- | ----- |
| N1  | No `<main>` landmark; no skip link (about 5 Tabs to reach content)                               | all routes                                        | P1    |
| N2  | Heading in `primary.main` on white, contrast 1.61:1                                              | Party lobby, light mode                           | P1    |
| N3  | Group card: name cut to "Sta…", description one word per line at 320 px / 130 % text             | Party lobby                                       | P1    |
| N4  | Board cells are clickable boxes without role or tabindex; the games cannot be played by keyboard | Sudoku, Dice Grid, Five Dice                      | P2,P3 |
| N5  | Landscape phone: board cut off, controls below the fold                                          | Sudoku, Word Guess, Darts, dice games, Color Rows | P2–P4 |
| N6  | Header takes 57 of 390 px in landscape; titles cut to "F…" at 320 px / 130 % text                | header                                            | P5    |
| N7  | Digits in rem collide with cell borders at 130 % text                                            | Sudoku                                            | P2    |
| N8  | Two-column checkbox grid clips labels at 130 % text / 320 px                                     | Imposter setup                                    | P6    |
| N9  | Right lock cell clipped at 130 % text                                                            | Color Rows                                        | P4    |
| N10 | JS `behavior: 'smooth'` scrolls ignore reduced motion                                            | GitHub settings, USDB credentials                 | P6    |

Accepted, not changed: Color Rows cells and Word Guess keys under 40 px on narrow phones (dense grids by design).

Shared rule for N5: use `useIsShortLandscape()` from `src/hooks/useBreakpoint.ts`; in that mode put board and controls side by side so the whole game fits 844 × 390 without page scroll where possible. Portrait and desktop stay unchanged.

Slices (file fences): P1 `src/components/Layout/MainLayout.tsx`, `src/features/party/components/{PartyGameSelection,PartyStammtischCard}.tsx` · P2 `src/games/sudoku/**` · P3 `src/games/kniffel/**`, `src/games/knister/**` · P4 `src/games/wordle/**`, `src/games/darts/**`, `src/games/qwixx/**` · P5 `src/components/Layout/GlobalHeader*`, `splitHeaderItems*` · P6 `src/games/imposter/**`, the two smooth-scroll call sites.

## Round 10: Android, contrast, Melodiq with songs, synced play (four audit agents, 2026-12-20)

Method: static Capacitor review plus keyboard emulation; real contrast for axe's undecided nodes; Melodiq against a test server with three synthetic songs (`CONFIG_PATH`/`PORT` instance, client keys `melodiq_helper_url`, `melodiq_helper_token`, `melodiq_enable_helper`); synced play with one browser context per device and the public MQTT broker hosts bridged to a local broker via Playwright `routeWebSocket`.

| #   | Finding                                                                                               | Where                               | State |
| --- | ----------------------------------------------------------------------------------------------------- | ----------------------------------- | ----- |
| A1  | Android back does nothing while a dialog, menu or drawer is open (synthetic Escape never reaches MUI) | `src/App.tsx`                       | fixed |
| A2  | Android back ignores the header home action                                                           | `src/App.tsx`                       | fixed |
| A4  | Full-screen Melodiq layers and top snackbars ignore safe-area insets                                  | Melodiq stage, score board, drawers | fixed |
| A7  | No wake lock in Sudoku, Word Guess, Darts, Draw Pot, Drawing Telephone                                | single-device games                 | fixed |
| K1  | Numpad digits in `primary.main` on white, 1.61:1                                                      | Sudoku, light mode                  | fixed |
| K2  | Number chip at 3.77:1                                                                                 | Dice Grid, light mode               | fixed |
| Q1  | "Add songs" list has height 0                                                                         | Melodiq queue page                  | fixed |
| Q2  | Score digits dark on the black stage; hardcoded English ratings, ranks and footer; all-caps labels    | Melodiq player and results          | fixed |
| Q3  | Singer without an enabled microphone is dropped without a hint                                        | Melodiq singers dialog              | fixed |
| Q4  | "Library is empty" shown while songs load; empty-state button under the mini-player in landscape      | Melodiq library                     | fixed |
| N1  | Transport toggles 36 px wide                                                                          | Melodiq Notes                       | fixed |
| N5b | Color Rows bonus-row sheets, Five Dice sheet, Darts end states in landscape                           | round 9 leftovers                   | fixed |
| S1  | Sealed games: guests stay on the waiting text after the host starts                                   | Werewolf, Imposter (party room)     | fixed |
| S2  | Guest reload during a game: endless "Connecting to the room …"                                        | party room games                    | fixed |
| S3  | Guests get no "host left" information                                                                 | party room games                    | fixed |

Not changed, needs a device or a decision: soft-keyboard overlap (A6), leave confirmation on back (A3), hover-only affordances (A9), and Q8 (the running Melodiq session covered the global header; resolved as Q29 on 2026-12-22, see `docs/open-questions.md`).

### Round 10 addendum: real-device run (Fairphone 6, Firefox 162, production site, 2026-12-20)

- S1 and S2 reproduce on the real broker: Imposter with two guests fully worked in 1 of 3 runs; Werewolf with three guests gave 1 of 3 guests a role; a reloaded guest still showed "Connecting to the party room …" after 30 s.
- P1: a DNS filter on the phone blocked `broker.hivemq.com`; the app never tried the second broker and showed nothing (room stays empty). Open, with S1–S3.
- P2: a tab left open across a deploy failed with "error loading dynamically imported module". Fixed (#1089).
- P3: invite links carried `gameRelay=http://localhost:3000`. Fixed (#1089).
- With DNS working, guests joined in 3–10 s across 7 rooms without console errors (Wi-Fi, not pure mobile data).
- Transport direction after this run: [ADR-0013](../adr/0013-host-device-as-default-transport.md) (proposed).

### Round 10: synced-play fixes

- S1 root cause: the guest opens before the host's sealed peer listens, its hello is lost, and the hello retry stopped as soon as the guest saw the host's first table view (`useSealedPartyGame.ts`). The host never got the guest's key and sealed nothing for it. Fix: a seated guest without a box it can open sends hello again (`sealedRoomPeer.ts` `needsHello`, regression test). Harness: Imposter 0/10 → 5/5, Werewolf 0/5 → 5/5.
- S2 root cause: on a fresh page the first party state released the room peers (`gameStatusAt` undefined ≠ `statusAt`); pure `endsKeptGame()` in `lobbyReturn.ts`. A reloaded guest is back on its card within 3 s; after 10 s of connecting the page offers "Try again" and "Back to party room".
- S3: presence pings serve as heartbeat; after 10 s without the game's host the guest sees "Waiting for the host to reconnect …".
- P1: visible state after 8 s without a broker connection ("Cannot reach the connection service …" with retry). Broker failover: fixed afterwards by connecting to all listed brokers at once, publishing and subscribing on each and dropping duplicates (`MqttMailboxService.ts`, `MqttMailboxService.failover.test.ts`); two devices need one shared reachable broker. Not re-tested on the phone with the DNS filter.
- Not verified: the real HiveMQ broker after the fix (phone re-run pending), host reload mid-game (host state is in memory only), the tabletop game's own `SealedRoomPeer`, which may have the same hello gap.
