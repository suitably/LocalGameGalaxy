## 2027-01-01 — TuneTrace: chips, veto and discard pile, #2562 (Claude Code)

- [architecture](../tech/architecture.md), [game-catalog](../tech/game-catalog.md), [data-models](../tech/data-models.md): `logic/chips.ts` and the phase `vetoing` of the game with timelines; the verdict moved from `logic/timeline.ts` to `logic/gaps.ts`, which both use.
- Decision: next to a song of the same year two gaps are right. When two vetoes mark them, the one called first gets the song.
- Decision: a song that does not count (skipped, or without a year) gives the chips on the gaps back with the next song.
- Decision: the discard pile opens before the gap is confirmed and after the solution, not while vetoes are called, because a song taken then would move the gaps the chips lie on.
- Decision: a game for one player skips the veto step.
- Decision: chips are only in the mode `versus`. Together (#2564) nobody has an interest in a veto against the shared timeline, so the setup hides the switch there. In teams (#2563) a team has chips as a player has. Code outside `docs/` changed.
- Decision: with "decade is enough" (#2566) a veto is judged by the mark of the player who calls it, not of the player on turn. Of several right vetoes the first one still wins.
- `isSameDecade` and `positionOf` of #2566 moved to `logic/gaps.ts` with the verdict.
