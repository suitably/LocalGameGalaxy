## 2026-12-23 — the offline copy of a server game stays a server game (agent)

- `tech/tabletop-engine.md` §6: `serverCopy` on records of `custom_games`, the origin `server` for such a copy, and what happens to a local template stored for it earlier (#1348).
- `tech/persistence.md`: the new field; no new database version, older records are told by their id.
