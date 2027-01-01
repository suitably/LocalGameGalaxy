## 2027-01-01 — TuneTrace: "Skip song" on every turn with a timeline, #2571 (Claude Code)

- [architecture](../tech/architecture.md): `canSkip` in `logic/timeline.ts` and `components/SkipSong.tsx`.
- Decision: a song that plays can be skipped only until a gap is chosen. With chips the others may already object, and a skip would take their veto away. A song that does not play can go until the solution.
- Decision: against each other, a song cannot be skipped when the playlists would then lack one for a player whose turn still comes in this round; the game would end with unequal turns.
- Decision: the app takes no chip for a skip. The price is agreed aloud and paid with the chip counter, as the issue asks; "How to play" suggests 1 chip.
- With a time limit (#2567) the clock starts anew with the song that replaces the skipped one.
- Decision: a skipped song does not go to the discard pile, which shows title and year: nobody heard its solution. Code outside `docs/` changed.
