## 2026-12-31 — Song searches ignore accents (Claude Code)

- [architecture](../tech/architecture.md) §3.2: new shared `queryMatcher` (`src/lib/utils/searchText.ts`), moved out of Melodiq Notes (#2437).
- [melodiq-architecture](../tech/melodiq-architecture.md), [song-pipeline](../tech/song-pipeline.md): the library search, the search of a phone and `GET /api/songs?search=` ignore accents. Code outside `docs/` changed (`src/lib`, `src/modules/song-library`, `src/games/melodiq`, `src/games/melodiq-notes`, `server/`).
