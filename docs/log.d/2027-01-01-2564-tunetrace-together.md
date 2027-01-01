## 2027-01-01 — TuneTrace: timeline together, #2564 (Claude Code)

- [architecture](../tech/architecture.md), [game-catalog](../tech/game-catalog.md), [data-models](../tech/data-models.md): a game with timelines has a `mode`, `versus` or `together`; both share `logic/timeline.ts`, `useTimelineGame` and the round view. [persistence](../tech/persistence.md): new key `TUNETRACE_TOGETHER_BEST`.
- Decision: the best result is kept per playlist, because the number of songs and the spread of their years differ between playlists. It counts the songs on the timeline, the first one included, as the target of the other mode does.
- Decision: three lives are a constant (`LIVES`), not a setting, until the number was tried out. The last life ends the game at once; the round is not finished.
- Decision: together, a playlist needs one song more than there are players; it ends early when all its songs were played. Code outside `docs/` changed.
