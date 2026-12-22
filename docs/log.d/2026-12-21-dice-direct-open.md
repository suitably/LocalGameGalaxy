## 2026-12-21 — dice games open without the play-mode sheet (agent)

- `tech/game-catalog.md` §1 and `tech/tabletop-engine.md` (Spieltisch lobby): dice games open directly via `directModeOf`; the sheet is for tabletop-engine games.
- Code outside `docs/` changed: `src/lib/catalog/tableCatalog.ts`, `useHubOpen`, `TabletopLobbyView`, `PlayModeSheet`.
