## 2026-12-30 — the draw pot keeps its results per pot and server (Claude Code)

- [persistence](../tech/persistence.md), [game catalogue](../tech/game-catalog.md): entries of `DRAWPOT_HISTORY` are found, saved and removed by pot id and server; stored entries already name their server, so nothing is migrated (#2337). A participant link without `?server=` means the cloud and no longer takes the server from a stored entry. Code outside `docs/` changed (`src/games/drawpot/`).
