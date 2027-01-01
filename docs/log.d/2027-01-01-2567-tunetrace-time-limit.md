## 2027-01-01 — TuneTrace: short play time and time limit per turn, #2567 (Claude Code)

- [architecture](../tech/architecture.md), [game-catalog](../tech/game-catalog.md), [data-models](../tech/data-models.md): the setup of the game with timelines has a `Pace` (`logic/pace.ts`); a turn can end with the gap `late`, which `verdictOf` always reads as wrong. Code outside `docs/` changed.
- Decision: both are off by default. 30 and 15 seconds of a song and 90, 60 or 30 seconds per turn are starting values until they were tried out.
- Decision: the short part is the start of the song and can be heard again. `useSongPlayer` looks at the player's time five times a second and jumps back to the start; YouTube's own `end` parameter is ignored after a jump, and would still stop the song after the solution.
- Decision: the clock starts when the song plays, so loading costs nobody time; it goes on while the song is paused and starts anew when the video does not play here. A gap chosen but not confirmed does not count when the time is up.
- Decision (with the chips of #2562): the time limit ends with the choice of the gap, the others have as long as they like for a veto. A turn that ran out of time has no gap to object to, so the song goes to the discard pile without a veto. With "decade is enough" (#2566) it is wrong too.
- Not proven by the tests: the behaviour of the real YouTube player, which they replace. An advertisement before the song may use up time of the turn.
