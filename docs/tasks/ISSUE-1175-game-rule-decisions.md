---
type: Task
title: 'Game-rule decisions of the logic audit (#1175, Q36)'
description: 'Decision, reason and code area for each of the 17 rule questions of the December 2026 logic audit, plus the slices that implement them.'
tags: [audit, logic, rules, decisions]
status: stable
generated:
  at: 2026-12-22T09:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-22T00:00:00Z
  method: 'Read the rule code of every item before deciding; rule sources from web search excerpts (pages themselves not opened), listed in Sources.'
sources:
  - 'docs/tasks/LOGIC-AUDIT-2026-12.md'
---

# Game-rule decisions (#1175, Q36)

## Request

Answer the 17 questions in [LOGIC-AUDIT-2026-12](LOGIC-AUDIT-2026-12.md#questions-for-the-maintainer) and implement every "change". The maintainer delegated the decisions to the agent working on #1175 ("by best practice", 2026-12-22); any of them can be reverted by the maintainer.

## Decisions

| #   | Question                                             | Decision                                                                              | Reason                                                                                                   |
| --- | ---------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1a  | Word Guess: practice and duel wins in the statistics | **Change:** only the daily puzzle counts                                              | Wordle's statistics are daily-only; practice could farm a streak                                         |
| 1b  | Skipped day                                          | **Change:** resets the streak                                                         | A streak is consecutive days                                                                             |
| 2a  | Schwimmen: all remaining players go under together   | **Keep, shown:** draw, nobody wins                                                    | No source names a rule; all lost the same round, so no one is ahead                                      |
| 2b  | "Feuer" at 31 or three aces                          | **Keep:** three aces only (33 here); 31 ends the round normally                       | Common rule: three aces cost everyone else a life                                                        |
| 3a  | Werewolf: lovers, White Werewolf                     | **Change:** both can win                                                              | Werewolves of Miller's Hollow: mixed lovers win as the last two, the White Werewolf as the sole survivor |
| 3b  | Guardian against the witch's poison                  | **Change:** does not block it                                                         | The Defender protects against werewolves only                                                            |
| 4   | Imposter with several imposters                      | **Keep:** one vote decides the round; catching any imposter wins                      | The game has a single vote and reveals everything after it; a wrong vote ends it too                     |
| 5   | Storyteller: "ring" in "string"                      | **Change:** word start, or a compound part (target ≥ 5 letters after ≥ 3 letters)     | Keeps inflections and German compounds, drops accidental hits                                            |
| 6   | Draw & Guess: "Fisch" for "Tisch"                    | **Change:** exact up to 6 letters, 1 typo at 7–9, 2 from 10                           | In short words one letter is another word                                                                |
| 7a  | Gartic Phone late joiner                             | **Change:** waits for the next game                                                   | As in Gartic Phone; no extra round, no empty book                                                        |
| 7b  | Draw and guess time settings                         | **Change:** removed                                                                   | Never read or shown; the game waits for everyone                                                         |
| 8a  | Kniffel: five of a kind as Full House                | **Change:** 0, except as a joker (`international`)                                    | Official: three of one number and two of another                                                         |
| 8b  | Room checks a reported score                         | **Keep:** the host already rejects a score the dice do not give                       | Done in `kniffelRoom.ts`                                                                                 |
| 9a  | Qwixx lock                                           | **Change:** 5 crosses before the last number (Longo: 6); it cannot be crossed earlier | Official rule                                                                                            |
| 9b  | Stairs and chain pairs                               | **Keep code**, doc corrected                                                          | The sheets are the code's; the doc was wrong                                                             |
| 10  | Darts count-up                                       | **Change:** 8 rounds, highest total wins, a tie is a draw                             | Standard count-up                                                                                        |
| 11a | Melodiq `B` lines, `#RELATIVE:YES`                   | **Change:** supported                                                                 | Old songs use them; ignoring them breaks the timing                                                      |
| 11b | Rap notes                                            | **Change:** scored for singing at any pitch, golden rap double                        | UltraStar format (`R`, `G`)                                                                              |
| 11c | Notes combo ×2 from the 8th hit                      | **Keep**                                                                              | Deliberate multiplier step                                                                               |
| 11d | Negative section score                               | **Change:** at least 0                                                                | A share below 0 % means nothing                                                                          |
| 12a | Card moved out of a deck                             | **Change:** leaves the deck list                                                      | A card is in one place                                                                                   |
| 12b | Card rotation                                        | **Change:** stored as 0–359°                                                          | One value per orientation                                                                                |
| 12c | Showing other cards than asked                       | **Keep**                                                                              | The owner decides, as at a real table (#557)                                                             |
| 13a | Skat matadors in a hand game                         | **Keep:** hand plus skat (12 cards)                                                   | International Skat Order 2.3.2 counts the skat                                                           |
| 13b | Golf and Cabo ties                                   | **Change:** all tied players share the win                                            | Same total, no tie-break rule                                                                            |
| 14a | Relay routes                                         | **Change:** state writes need the room's host token, leaving a player's or host token | Room ids are guessable; anyone could overwrite                                                           |
| 14b | Lyrics edit, video upload with a guest key           | **Change:** new key flag `allowSongEditing`                                           | Guests should not change the owner's files                                                               |
| 14c | Library refresh with a guest key                     | **Keep**                                                                              | Only re-reads the disk                                                                                   |
| 14d | Signaling peer id takeover                           | **Keep**                                                                              | A reconnecting phone needs it; ids are random, only offers pass                                          |
| 14e | SVG assets inline                                    | **Change:** sandboxed by CSP, `nosniff`                                               | Images keep working, scripts in them do not run                                                          |
| 15  | Practice ladder pass below 25 %                      | **Change:** ignored, ladder unchanged                                                 | "Does not count"                                                                                         |
| 16a | Draw & Guess word, Gartic books on every device      | **Accept**                                                                            | Needs dev tools among friends; the mailbox mode has no host that could seal                              |
| 16b | Werewolf room: host skips a player                   | **Change:** added                                                                     | One lost phone must not end the evening                                                                  |
| 16c | Duplicate single roles                               | **Keep:** each special role once                                                      | As in the box; setup offers check boxes                                                                  |
| 17a | Party score after a merge                            | **Change:** the newer copy wins                                                       | The maximum made a reset impossible                                                                      |
| 17b | Two guests briefly share a name                      | **Keep**                                                                              | The host's next state renames one                                                                        |

## Slices

General: logic first (pure, `logic/`), regression test per changed item (extend the neighbouring `*.test.ts`), then the UI that shows it. UI texts in `de` and `en` where the game keeps them; `public/locales/*/translation.json` is edited by several slices at once, so change only your keys with one short scripted replace. Update tests that asserted the old rule. Do not edit `docs/`, `changelog.d/` or other slices' files.

- **A — `src/games/wordle`, `src/games/darts`:** 1, 10. `applyWordleRecord` ignores non-daily records and a date not later than `lastCompletedDate`; the streak continues only when that date is the day before. The shown streak is 0 when the last completed daily is older than yesterday. Darts: a round is one turn per player; after 8 full rounds the game ends, input is blocked, undo reopens it, saved states without new fields load; show round n/8, winner or draw.
- **B — `src/games/cards`, `src/games/tabletop`:** 2, 12a, 12b, 13. Schwimmen tracker shows a draw and stops the match; the scripted Schwimmen must not name seat -1. Golf and Cabo name all winners. Every reducer path that takes a card out of a deck (move, holder, stack, selection) removes it from `cardIds`; every path that writes a rotation normalises it. Add the 12-card hand-game test for Skat.
- **C — `src/games/werewolf`:** 3, 16b, 16c. `LOVERS` when exactly two linked players of different camps are the last alive (same camp: the camp wins). `WHITE_WEREWOLF` when the White Werewolf is the only one alive. While the White Werewolf or a mixed couple lives, werewolf parity does not end the game; the pack then wins only when no non-wolf is left, and never while a White Werewolf lives. Nobody alive ends the game without a winner (new winner value `NOBODY`). A night with no legal target must be skippable. Witch poison ignores `isProtected`. Room: host-only `SKIP_PLAYER` for whoever the room waits for (role card, night role, pack pick, ready, vote, hunter shot), with a confirm dialog that does not reveal the role: at night the button skips "the current call", never names who is called.
- **D — `src/games/storyteller`, `guessart`, `garticphone`, `kniffel`, `imposter`:** 4 (test only), 5, 6, 7, 8. Gartic: a player who joins after the start has no book and waits (`playing` = owns a book), sees a waiting text, and is in from `restart`; joining before the first step is submitted still seats them.
- **E — `src/games/qwixx`:** 9a. One rule function used by manual crosses, chain partners, bonus crosses, dice highlight, row layout and room; saved sheets with a lock under the old rule stay loadable. The last number stays blocked until enough crosses are there; help texts match.
- **F — `src/modules/music-score`, `src/games/melodiq`, `src/games/melodiq-notes`:** 11, 15. `B start bpm` lines: rescale beats after the change to the header BPM so consumers keep one BPM; `#RELATIVE:YES`: phrase offsets from the second number of `-` lines (or the first when alone), per track.
- **G — `server/`, `src/components/connection`:** 14. `allowSongEditing` follows `allowTabletopGameDeletion` (missing in an older config: copy `allowSongDeletion`); hide or disable the edit and upload buttons for keys without it, if the app already does so for deletion.
- **H — `src/modules/party`:** 17a (orchestrator).

## Sources

Search excerpts, 2026-12-22: Schwimmen ([pagat](https://www.pagat.com/commerce/schwimmen.html), [Wikipedia](https://en.wikipedia.org/wiki/Schwimmen)), Qwixx ([rules](https://cdn.shopify.com/s/files/1/0009/5698/9500/files/qwixx-rules-de.pdf), [Longo](https://rulespal.com/qwixx-longo/rulebook)), count-up ([DARTSLIVE](https://www.dartslive.com/beginner/en/countup/index.html)), Skat ([ISkO](https://dskv.de/app/uploads/sites/18/2020/08/ISKO.pdf)), Kniffel and Yahtzee ([Schmidt](https://www.spielezar.ch/modules/genzo_zar/views/pdf/spielregeln-kniffel-classic-line.pdf), [Wikipedia](https://solarspell-dls.sfis.asu.edu/mea/wikipedia/wp/y/Yahtzee.htm)), [UltraStar format](https://usdx.eu/format).

**Unverified:** items 1, 3, 7a and the UltraStar `B`/`#RELATIVE` semantics rest on general knowledge of the games, not on a page read for this task.

## Acceptance criteria

- Every "Change" has a test that fails on the old rule; `npm run ci:gates`, `npm run build` and the server tests pass.
- The owning docs name the decided behaviour; Q36 is resolved.

## Progress

- [x] A
- [x] B
- [x] C
- [x] D
- [x] E
- [x] F
- [x] G
- [x] H
- [x] Docs, gates, PR
