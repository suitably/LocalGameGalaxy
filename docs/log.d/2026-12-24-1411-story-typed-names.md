## 2026-12-24 — Storyteller: a name typed before the newest turn arrived is kept (agent)

- `tech/sync-protocol.md` §3 "Games over days": `unsentNames` moved from GuessArt to `src/modules/player-management/` and Storyteller uses it too (#1411); the gap noted with #1400 is closed. A name typed just before the app closes can still lose.
- `tech/architecture.md` (row of `player-management`) and `tech/data-models.md` (`ahead`) name it.
