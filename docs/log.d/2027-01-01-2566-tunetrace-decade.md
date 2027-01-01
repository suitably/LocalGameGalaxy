## 2027-01-01 — TuneTrace: handicap "decade is enough", #2566 (Claude Code)

- [architecture](../tech/architecture.md), [game-catalog](../tech/game-catalog.md): `hooks/useDecadePlayers.ts`, `components/DecadeCard.tsx`, and `isSameDecade` and `positionOf` in `logic/timeline.ts`.
- Decision: a song that is right only by its decade goes to its year, not into the chosen gap. Otherwise the timeline would lose its year order, and with it the normal rule for the next songs.
- Tests: the harness of the timeline game moved to `testing/timelineHarness.ts`; the decade has its own test files.
- Decision: a decade is 1980 to 1989, as people say "the eighties".
- Decision: the marks last as long as the timeline game is open, like the target, and are not stored: the list of players is shared with other games. They follow a renamed player, also when somebody joins or leaves in the same "Players" dialog of a running game.
- Decision: a team (#2563) has the handicap when all its members are marked (`giveDecade` in `logic/teams.ts`): in a mixed team somebody without the handicap helps to find the place.
- Decision: in the mode `together` the mark of the player on turn decides, on the shared timeline too; the best result does not tell games with marked players from others.
