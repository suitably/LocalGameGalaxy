---
type: Task
title: 'Logic audit December 2026'
description: 'Findings of the logic-bug sweep over all games and shared modules, each proven by a failing *.audit.test.ts, with fix slices and questions for the maintainer.'
tags: [audit, logic, tests]
status: draft
generated:
  at: 2026-12-20T23:30:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-20T00:00:00Z
  method: 'Every finding has a failing Vitest test written by a finder agent and run with npx vitest run <file>; causes not re-read by the orchestrator.'
sources:
  - 'docs/workflows/audit-loop.md'
---

# Logic audit December 2026

Flow: [audit-loop.md](../workflows/audit-loop.md). Evidence: one `*.audit.test.ts` next to the code per area; each test asserts the correct behaviour and failed before the fix. The tests stay as regression tests.

## Round 1 findings

Severity: H = wrong game result or stuck game, M = wrong in a reachable case, L = edge case.

| Id      | Sev | Where                                              | Finding                                                                                 | Slice | Status |
| ------- | --- | -------------------------------------------------- | --------------------------------------------------------------------------------------- | ----- | ------ |
| LA-1    | H   | `kniffel/logic/kniffelReducer.ts` SCORE_CATEGORY   | Scoring `kniffel_bonus` resets dice and roll count; the same roll must still fill a box | D1    | fixed  |
| LA-2    | M   | `kniffel/logic/kniffelRoom.ts`                     | Room accepts `kniffel_bonus` without a scored Kniffel or five of a kind                 | D1    | fixed  |
| LA-3    | L   | `kniffel/logic/kniffelScoring.ts`                  | Bonus offered (100) while the Kniffel box is empty                                      | D1    | fixed  |
| LA-4    | M   | `knister/logic/knisterRoom.ts` ROLL                | Dice outside 1..6 accepted; sum 0 blocks the round forever                              | D1    | fixed  |
| LA-5    | M   | `qwixx/logic/qwixxReducer.ts` bonus variant        | Uncross does not revert shield / partner cross, so they can be farmed                   | D2    | fixed  |
| LA-6    | L   | `qwixx/logic/qwixxReducer.ts` Big Points           | Uncrossing the supporting cell leaves the bonus cross scoring                           | D2    | fixed  |
| LA-7    | L   | `darts/useDartsGame.ts` `parseDartsState`          | Stored `currentPlayerIndex` out of range crashes the game                               | D1    | fixed  |
| LB-1    | H   | `sudoku/logic/sudokuGenerator.ts`                  | Puzzles can have several solutions; a valid digit counts as a mistake                   | W1    | fixed  |
| LB-2    | L   | `wordle/logic/wordleEngine.ts` `updateStats`       | Practice/duel finish wipes `lastCompletedDate`                                          | W2    | fixed  |
| LB-3    | L   | `wordle/logic/wordleEngine.ts` `generateShareGrid` | Practice share text says "Duel"                                                         | W2    | fixed  |
| LB-U1   | M   | `cards/components/OhHellGameView.tsx`              | After the last round "Complete round" still adds hidden rounds and score                | W2    | fixed  |
| LC-WW-1 | H   | `werewolf/logic/gameReducer.ts` NEXT_PHASE         | No win check at daybreak (wolves win not detected)                                      | S1    | fixed  |
| LC-WW-2 | H   | same                                               | No win check when the last wolf dies at night                                           | S1    | fixed  |
| LC-WW-3 | H   | `gameReducer.ts` CHOOSE_CAMP vs `utils.ts`         | Wolfdog camp written as `camp`, read as `chosenCamp`                                    | S1    | fixed  |
| LC-WW-4 | M   | `gameReducer.ts` PROTECT                           | Survivor self-protect never uses up a protection                                        | S1    | fixed  |
| LC-WW-5 | M   | `gameReducer.ts` HEAL                              | Witch healing herself keeps the potion                                                  | S1    | fixed  |
| LC-WW-6 | M   | `gameReducer.ts` KILL_PLAYER                       | Night log not cleared after a lynch; stale victims next night                           | S1    | fixed  |
| LC-WW-7 | M   | `gameReducer.ts`                                   | Angel not turned into Villager after a round-1 lynch via KILL_PLAYER                    | S1    | fixed  |
| LC-WW-8 | L   | `gameReducer.ts` NEXT_PHASE                        | Mutates its input state                                                                 | S1    | fixed  |
| LC-WW-9 | M   | `werewolf/logic/nightRoles.ts`                     | Survivor called after the wolves, so protection never saves them                        | S1    | fixed  |
| LC-IM-1 | L   | `imposter/logic/imposterRoom.ts` START             | Duplicate imposter ids kept                                                             | S2    | fixed  |
| LC-IM-2 | L   | `imposterRoom.ts` `drawImposters`                  | NaN count gives 0 imposters                                                             | S2    | fixed  |
| LC-IM-U | M   | `imposter/hooks/useImposter*State.ts`              | Pass-and-play imposter count not clamped (0 or everyone)                                | S2    | fixed  |
| LC-ST-1 | M   | `src/lib/utils/turnAssignment.ts`                  | A differing name makes a stale snapshot "newer"                                         | S2    | fixed  |
| LC-ST-2 | M   | `storyteller/logic/engine.ts` `importSnapshot`     | Two entries for the same turn after a merge                                             | S2    | fixed  |
| LD-1    | M   | `drawpot/logic/entries.ts`                         | "Alex 5" parsed as "Ale" ×5                                                             | P1    | fixed  |
| LD-2    | M   | `garticphone/garticEngine.ts`                      | After a mid-game join a player gets their own book again                                | P1    | fixed  |
| LD-3    | L   | `guessart/logic/transitions.ts`                    | Word mask built from the untrimmed word                                                 | P1    | fixed  |
| LE-1    | M   | `tabletop/logic/reducers/deckReducer.ts`           | DRAW_CARD takes a card that is not in that deck (card in two places)                    | T1    | fixed  |
| LE-2    | L   | `tabletop/logic/tabletopReducer.ts` SNAP_TO_HOLDER | Unknown widget id added to `childIds`                                                   | T1    | fixed  |
| LE-3    | L   | `tabletopReducer.ts` UPDATE_COUNTER                | NaN delta corrupts the counter                                                          | T1    | fixed  |
| LF-1    | M   | `melodiq/gameplay/logic/noteScoring.ts`            | Freestyle notes are scored                                                              | M1    | fixed  |
| LF-2    | M   | `modules/music-score/ultrastar.ts`                 | BOM hides the first header line (BPM lost)                                              | M1    | fixed  |
| LF-3    | M   | `ultrastar.ts`                                     | Note with empty lyric and no trailing space dropped                                     | M1    | fixed  |
| LF-4    | L   | `ultrastar.ts`                                     | `P  2` (two spaces) not read as track 2                                                 | M1    | fixed  |
| LF-5    | L   | `music-score/sungSong.ts`, `ultrastarScore.ts`     | Literal trailing hyphen lost                                                            | M1    | fixed  |
| LF-6    | L   | `music-score/ultrastarScore.ts`                    | Duet with empty P1 shifts P2 to track 0                                                 | M1    | fixed  |
| LF-7    | L   | `melodiq/logic/queueParticipantUtils.ts`           | `moveParticipant` accepts a negative index                                              | M1    | fixed  |
| LF-8    | L   | `noteScoring.ts` `activeNoteIndex`                 | Inclusive note end; earlier note wins at a shared boundary                              | M1    | fixed  |
| LF-9    | L   | `modules/song-library/songLibrary.ts`              | Sort order differs from its doc comment (decide by the UI; fix code or comment)         | M1    | fixed  |
| LF-10   | L   | `melodiq/logic/librarySearch.ts`                   | Query not trimmed, multi-word query finds nothing                                       | M1    | fixed  |
| LG-1    | H   | `modules/party/logic/partySession.ts`              | Host reload drops `statusAt`, `gameId`, `tabletopGameId`, `left`, `stammtisch`          | R1    | fixed  |
| LG-2    | H   | `modules/room-game/roomPeer.ts`, `sealedRoomPeer`  | Restarted host starts at rev 0; guests ignore it and freeze                             | R1    | fixed  |
| LG-5    | L   | `modules/party/logic/roomMarkers.ts`               | Marker from a clock in the future never expires and blocks correct ones                 | R1    | fixed  |
| LG-3    | M   | `src/lib/storageCore.ts`                           | Failed writes land in the memory fallback but reads prefer localStorage                 | R2    | fixed  |
| LG-7    | L   | `storageCore.ts` `parseJsonOr`                     | Stored `null` returned instead of the fallback                                          | R2    | fixed  |
| LG-4    | M   | `modules/sharing/parseGameUrlParams.ts`            | Any page query (`?utm_…`) hides the hash-route params; join links break                 | R2    | fixed  |
| LG-6    | L   | `modules/player-management/playerLogic.ts`         | Corrupt stored roster crashes the lobby                                                 | R2    | fixed  |
| LH-1    | M   | `tabletop/scripted/logic/cabo.ts`, `golf.ts`       | Fractional or NaN slot from a peer destroys the drawn card or skips a start flip        | T2    | fixed  |
| LH-2    | L   | `tabletop/scripted/logic/caboView.ts`              | Memory aid reveals a card that was reshuffled and drawn blind by someone else           | T2    | fixed  |
| LH-3    | L   | `tabletop/logic/gameValidator.ts`                  | Sanitizer mutates the caller's input                                                    | T2    | fixed  |
| LH-4    | L   | `gameValidator.ts`                                 | Whitespace-only id or name becomes an empty string                                      | T2    | fixed  |
| LH-5    | L   | `gameValidator.ts`                                 | NaN / fractional player counts accepted                                                 | T2    | fixed  |

Not fixed in this round, noted: MQTT message handler can deliver out of order (`MqttMailboxService.ts:92`; transport is owned by the ADR-0013 work); Qwixx room REPORT carries no game id; Darts `updateSettings` calls `resetGame()` inside a state updater.

## Round 2 findings

Areas not covered in round 1: companion server, shared library code, feature logic, importers.

| Id    | Sev | Where                                                    | Finding                                                                                    | Slice | Status |
| ----- | --- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----- | ------ |
| LS-01 | H   | `server/src/plugins/drawpot/index.ts`                    | `POST /api/drawpot/` (trailing slash) creates a pot without a token                        | SV    | fixed  |
| LS-05 | H   | `server/src/plugins/melodiq/routes/config.ts`            | A guest key may change library directories, download dir, preferences, USDB credentials    | SV    | fixed  |
| LS-07 | H   | `server/src/plugins/melodiq/routes/songs.ts`             | Library root with a trailing slash: deleting a loose song removes the whole library folder | SV    | fixed  |
| LS-08 | H   | `songs.ts` video upload                                  | Upload extension unchecked; `clip.txt` overwrites the lyrics file                          | SV    | fixed  |
| LS-09 | H   | `server/src/plugins/melodiq/services/songFileCopy.ts`    | Files over 32 MiB with equal size count as identical; a merge deletes the different source | SV    | fixed  |
| LS-03 | M   | `server/src/plugins/relay/index.ts`                      | Second create call on an existing room makes the caller a host                             | SV    | fixed  |
| LS-06 | M   | `melodiq/routes/media.ts`, `tabletop/routes/media.ts`    | Range end not clamped; suffix range fails                                                  | SV    | fixed  |
| LS-10 | M   | `melodiq/routes/songFiles.ts` meta                       | Concurrent meta updates lose changes                                                       | SV    | fixed  |
| LS-11 | M   | `songFiles.ts` upload                                    | Concurrent uploads with the same name overwrite each other                                 | SV    | fixed  |
| LS-13 | M   | `server/src/plugins/tabletop/services/workshopAssets.ts` | IPv6 link-local filter covers only `fe80:`, not `fe80::/10`                                | SV    | fixed  |
| LS-15 | M   | `server/src/utils/helpers.ts` `resolveSecurePath`        | Symlink inside a library pointing outside is served                                        | SV    | fixed  |
| LS-02 | L   | `server/src/plugins/drawpot/core/logic.ts`               | Identity id `toString` hits the object prototype (500 instead of 400)                      | SV    | fixed  |
| LS-04 | L   | `relay/index.ts`                                         | JSON body `null` gives 500                                                                 | SV    | fixed  |
| LS-12 | L   | `server/src/plugins/tabletop/routes/saves.ts`            | Concurrent saves with the same name all succeed                                            | SV    | fixed  |
| LS-14 | L   | `helpers.ts` `resolveSecurePath`                         | Library at `/` rejects every file                                                          | SV    | fixed  |
| LT-1  | M   | `src/games/melodiq/logic/songParticipants.ts`            | A guest phone can remove any singer via a foreign `peerId`                                 | C1    | fixed  |
| LT-2  | L   | `src/games/tabletop/logic/pcioParser.ts`                 | "2–6" players (en dash) read as 2–2                                                        | C1    | fixed  |
| LL-2  | L   | `src/lib/webrtc/trackerProtocol.ts` `isLocalTracker`     | Substring match treats public hosts/ports as local                                         | C1    | fixed  |
| LL-U1 | L   | `src/hooks/useWakeLock.ts`                               | Interaction listeners never removed; double wake-lock request                              | C1    | fixed  |
| LL-1  | M   | `src/modules/audio/AudioUtils.ts` `autoCorrelate`        | High notes (G#6, A7, C8) detected one octave too low                                       | C2    | fixed  |
| LR-2  | H   | `kniffel/logic/kniffelRoom.ts` SCORE                     | After LA-1 the same five of a kind can score the bonus repeatedly                          | RM1   | fixed  |
| LR-5  | H   | `knister/logic/knisterRoom.ts` PLACE                     | Row/column out of range throws inside the host reducer                                     | RM1   | fixed  |
| LR-6  | H   | `knisterRoom.ts` PLACE                                   | Guest can pass its own `value` instead of the roll sum                                     | RM1   | fixed  |
| LR-4  | M   | `kniffelRoom.ts` SCORE                                   | Reported score not checked against the dice                                                | RM1   | fixed  |
| LR-7  | M   | `qwixx/logic/qwixxRoom.ts` ROLL                          | Dice values not validated                                                                  | RM1   | fixed  |
| LR-3  | L   | `kniffelRoom.ts` HOLD                                    | Index out of range grows `heldDice`                                                        | RM1   | fixed  |
| LR-8  | L   | `qwixxRoom.ts` REPORT                                    | NaN / negative summary stored                                                              | RM1   | fixed  |
| LR-1  | M   | `werewolf/logic/werewolfRoom.ts` LINK_LOVERS             | One target accepted; Cupid's turn used up without lovers                                   | RM2   | fixed  |
| LR-9  | M   | `guessart/logic/guessartRoom.ts` selectWord              | Blank word starts the drawing phase                                                        | RM2   | fixed  |
| LR-10 | M   | `guessart` `applyHint`                                   | Hint after a blank word throws in the host reducer                                         | RM2   | fixed  |
| LR-12 | M   | `melodiq-notes/pult/logic/protocol.ts` STAGE             | Members keep the old instrument after a song change                                        | RM2   | fixed  |
| LR-11 | L   | `protocol.ts` JOIN                                       | Instrument not checked against the part                                                    | RM2   | fixed  |

Room games noted without a test: Werewolf and Imposter rooms wait forever for a player who left (no host skip); Qwixx REPORT/DONE and Gartic Phone submits carry no game id, so a late message can hit a new game.

Server items noted without a test (not fixed unless listed above): `/tabletop/proxy-image` follows redirects past the host allow-list; `isPublicImageUrl` does not resolve DNS; signaling health handler may answer twice.

## Round 3 findings

Last unread areas (LX) and a regression review of the fixes of rounds 1–2 (LV).

| Id    | Sev | Where                                        | Finding                                                                          | Status |
| ----- | --- | -------------------------------------------- | -------------------------------------------------------------------------------- | ------ |
| LV-1  | H   | `modules/room-game/roomSync.ts` (LG-2 fix)   | One late state of an old host run made a guest leave the live run for good       | fixed  |
| LV-2  | H   | `kniffel/logic/kniffelReducer.ts` (LA-1 fix) | Bonus could be repeated by holding all dice and rolling again; now once per turn | fixed  |
| LV-3  | M   | `qwixx/logic/qwixxRoom.ts` (LR-7 fix)        | Dice validation rejected 7 and 8 on the d8 Longo sheet                           | fixed  |
| LV-4  | M   | `qwixx/logic/qwixxReducer.ts` (LA-5 fix)     | Undo of a partner trigger removed the wrong cross                                | fixed  |
| LV-5  | M   | `modules/audio/AudioUtils.ts` (LL-1 fix)     | Low voice with a weak fundamental detected an octave too high                    | fixed  |
| LX-4  | M   | `tabletop/logic/ttsParser.ts`                | Two objects with the same GUID: states attached to the wrong one                 | fixed  |
| LX-5  | M   | `sudoku/hooks/useSudoku.ts`                  | Finishing with the last hint not counted as completed                            | fixed  |
| LX-6  | M   | `useSudoku.ts`                               | Undo after a hint emptied the hinted cell                                        | fixed  |
| LX-7  | M   | `useSudoku.ts`                               | Undo worked while paused, completed or game over                                 | fixed  |
| LX-9  | M   | `wordle/hooks/useWordle.ts`                  | Practice mode kept the old-language word after a language switch                 | fixed  |
| LX-1  | L   | `tabletop/logic/ttsFidelity.ts`              | Seat assigned beyond `maxPlayers`                                                | fixed  |
| LX-2  | L   | `tabletop/logic/luaValues.ts`                | Decimal and hex string escapes not decoded                                       | fixed  |
| LX-3  | L   | `tabletop/logic/luaControl.ts`               | `pairs`/`ipairs` visited nil fields                                              | fixed  |
| LX-8  | L   | `useSudoku.ts`                               | First puzzle never counted as played                                             | fixed  |
| LX-11 | L   | `wordle/logic/wordleEngine.ts`               | Decomposed umlaut not folded; duel word dropped umlauts                          | fixed  |
| LX-12 | L   | `storyteller/logic/modifiers.ts`             | Two-word roulette word missed with a hyphen or double space                      | fixed  |
| LX-13 | L   | `storyteller/logic/engine.ts`                | Blank rename stored an empty name                                                | fixed  |
| LX-15 | L   | `melodiq/hooks/settingsStorage.ts`           | Stored `null` layouts not replaced by the defaults                               | fixed  |

Suspected by the review, not proven and not changed: songs inside a symlinked folder of a library are listed but no longer served (LS-15 side effect); the song-merge lock covers only the target folder; a storage key whose write failed ignores later writes from other tabs.

## Round 4 findings

Second regression review of the round 1–3 fixes (`*.audit4.test.ts`), plus one bug noted during the Darts refactor.

| ID    | Sev | File                                         | Problem                                                                                    | Status                                                                                                               |
| ----- | --- | -------------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| LW-1  | H   | `kniffel/logic/kniffelReducer.ts`            | Bonus-taken marker was cleared on player switch and re-roll, so the bonus could repeat     | fixed                                                                                                                |
| LW-2  | M   | `kniffel/logic/kniffelReducer.ts`            | Saved games without the marker lost track of a bonus already taken                         | fixed                                                                                                                |
| LW-3  | M   | `qwixx/logic/qwixxReducer.ts`                | Sheets saved before `partnerCrosses` allowed uncross + re-cross to gain extra crosses      | fixed                                                                                                                |
| LW-4  | H   | `modules/audio/AudioUtils.ts`                | Pitch detection reported octave errors for low notes and weak fundamentals                 | fixed                                                                                                                |
| LW-5  | M   | `wordle/hooks/useWordle.ts`                  | Practice state of one language was restored after switching to another                     | fixed                                                                                                                |
| LW-6  | L   | `wordle/hooks/useWordle.ts`                  | Keys that do not fit the word's alphabet were added to the row                             | fixed                                                                                                                |
| LW-7  | M   | `sudoku/hooks/useSudoku.ts`                  | A board touched only by a hint still counted as untouched                                  | fixed                                                                                                                |
| LW-8  | L   | `tabletop/logic/luaValues.ts`                | Lua byte escapes were decoded per byte instead of as UTF-8                                 | fixed                                                                                                                |
| LW-9  | L   | `darts/logic/dartsReducer.ts`                | Undo after a player was removed — not reachable: removing a player clears the turn history | closed                                                                                                               |
| LW-10 | M   | `werewolf/logic/nightActions/killActions.ts` | An oiled player who was voted out was burned again and announced dead twice                | fixed                                                                                                                |
| LW-11 | M   | `werewolf` room play                         | Suspected: a Survivor sending their own id as target never uses up a protection (no test)  | closed (not reachable: SURVIVOR not in ROOM_ROLES/NIGHT_MOVES, werewolfRoom.ts:26-46; room start rejects it at :247) |

LW-4 replaced the autocorrelation with a normalised square difference function (McLeod) and removes a constant offset first. Tested with synthetic tones from E1 (41 Hz) to C8 at 44.1 and 48 kHz; not tested with a real microphone.

## Slices

Each slice: make its audit tests pass by fixing the code (never by weakening a test), keep existing tests green, touch only its files.

- **D1** `src/games/kniffel`, `src/games/knister`, `src/games/darts`.
- **D2** `src/games/qwixx`.
- **W1** `src/games/sudoku`: generator must return puzzles with exactly one solution (count solutions up to 2 while digging); make the audit test deterministic.
- **W2** `src/games/wordle`, `src/games/cards` (Oh Hell: no round after the last one).
- **S1** `src/games/werewolf`.
- **S2** `src/games/imposter`, `src/games/storyteller`, `src/lib/utils/turnAssignment.ts` (check its other callers).
- **P1** `src/games/drawpot`, `src/games/garticphone`, `src/games/guessart`.
- **T1** `src/games/tabletop/logic` reducers only.
- **T2** `src/games/tabletop/scripted/logic` (Cabo, Golf), `src/games/tabletop/logic/gameValidator.ts`.
- **M1** `src/games/melodiq`, `src/modules/music-score`, `src/modules/song-library`.
- **R1** `src/modules/party`, `src/modules/room-game`: host restart must not freeze guests (e.g. a host epoch in the state message that resets the guest's revision); no transport change.
- **SV** `server/src`, `server/test` (one agent, builds are not parallel-safe).
- **C1** `src/games/melodiq/logic/songParticipants.ts` and `queueParticipantUtils.ts`, `src/games/tabletop/logic/pcioParser.ts`, `src/lib/webrtc/trackerProtocol.ts`, `src/hooks/useWakeLock.ts`.
- **C2** `src/modules/audio/AudioUtils.ts`.
- **RM1** room files of `src/games/kniffel`, `src/games/knister`, `src/games/qwixx`.
- **RM2** `src/games/werewolf/logic/werewolfRoom.ts`, `src/games/guessart/logic`, `src/games/melodiq-notes/pult/logic`.
- **R2** `src/lib/storageCore.ts`, `src/modules/sharing`, `src/modules/player-management`.

## Questions for the maintainer

Product rules the finders could not decide. Answered on 2026-12-22 (#1175): [decisions per item](ISSUE-1175-game-rule-decisions.md#decisions).

1. Word Guess: should practice and duel wins count for the daily streak and statistics? Should a skipped day reset the streak?
2. Schwimmen: all remaining players drown in the same round — draw, or does the last one win? Is "Feuer" at 31 or only at 33?
3. Werewolf: should lovers and the White Werewolf be able to win (marked TODO in the code)? Does the Guardian's protection also block the witch's poison?
4. Imposter with several imposters: does voting out one of them end the round as a win for the others?
5. Storyteller: roulette word "ring" is accepted inside "string" — keep this leniency?
6. Draw & Guess: "Fisch" is accepted for "Tisch" (one letter off on 5–6 letter words) — typo tolerance or too lenient?
7. Gartic Phone: should a late joiner add a round and an empty book? Draw and guess time settings are never used — intended?
8. Kniffel: five of a kind counts as Full House without joker rules — intended? Should the room check a guest's reported score against the dice?
9. Qwixx: lock needs 5 crosses including the lock number (official: 5 before it) — keep? `docs/tech/qwixx-sheet-rules.md` disagrees with the code on stairs (11 vs 12 cells) and chain pairs.
10. Darts count-up has no end and no winner — intended?
11. Melodiq: support `B` BPM-change lines and `#RELATIVE:YES`? Rap notes are unscored — intended? Notes mode: combo ×2 from the 8th hit, section score can go negative — intended?
12. Game Table: moving a card that is still in a deck leaves it in the deck list; card rotation is not normalised; a player may show other hand cards than asked — intended?
13. Skat: in a hand game, do matadors count over hand plus skat (12 cards) or only the 10 dealt cards? Golf and Cabo name only the first of several tied winners in the end text — share the win?
14. Server: relay routes have no auth and any caller may overwrite a room's state; lyrics edit, video upload and library refresh need only a guest key; a signaling peer id can be taken over by a second connection; stored SVG assets are served inline — intended?
15. Melodiq Notes practice ladder: a pass slower than 25 % resets the ladder although it "does not count" — intended?
16. Hidden information: Draw & Guess sends the word and Gartic Phone sends all books to every device (readable with dev tools) — accept, or seal like Werewolf? Werewolf room: should the host get a "skip this player" control when someone drops out? Duplicate single roles (two seers) — allowed?
17. Party room: a merged roster keeps the highest score, so a score reset never spreads; two guests can briefly share a name — change?
