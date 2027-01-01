## 2027-01-01 — TuneTrace: timeline game in teams, #2563 (Claude Code)

- [architecture](../tech/architecture.md), [game-catalog](../tech/game-catalog.md), [data-models](../tech/data-models.md): `logic/teams.ts`, `useTimelineTeams` and `TeamCard`; a team is a `TimelineSide` with `members` and takes the place of a player in `logic/timeline.ts`, whose rules did not change. No game had team helpers to reuse.
- Who is in which team stays as shown when players join, leave or are renamed: `LocalPlayersDialog` now also hands on the old name of each player.
- Decision: the teams are called "Team 1" to "Team 4" and are not kept over a reload; the players are, in the shared list.
- Decision: a game together (#2564) has no teams, because everybody shares one timeline anyway; the setup hides the card and keeps the choice for the next game against each other.
- Decision: the limit stays at 8 players, in teams too, because the same list also serves the game without teams. Code outside `docs/` changed.
