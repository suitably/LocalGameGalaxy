## 2027-01-01 — TuneTrace: game with timelines, #2561 (Claude Code)

- [architecture](../tech/architecture.md), [game-catalog](../tech/game-catalog.md), [data-models](../tech/data-models.md): `logic/timeline.ts`, `useTimelineGame` and the `Timeline…` components beside the playlist round. [persistence](../tech/persistence.md): the players come from the shared list under the name `TUNETRACE_PLAYERS`.
- Decision: the running game is lost on a reload, like a playlist round; leaving and restarting ask first. One device only; a room version is #2569.
- Decision: a game needs players × target songs with a year. It ends early, with the ranking as it stands, before a round the playlist is too short for, because no song comes twice.
- Decision: a song whose solution was shown before a gap was chosen does not count, and the same player gets another one. The button for another song shows only when YouTube does not play the video; skipping at will is #2571. Code outside `docs/` changed.
