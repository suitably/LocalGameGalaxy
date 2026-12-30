## 2026-12-31 — A song counts for each of its languages and genres (Claude Code)

- `tech/melodiq-architecture.md` §2.12, `tech/song-pipeline.md` (Notes library) and `tech/architecture.md` §3.2: `songTags` splits a `#LANGUAGE` or `#GENRE` at commas for the filters of both games and the phone's library search (#2387). Code outside `docs/` changed (`src/modules/song-library/songTags.ts`, `src/games/melodiq/logic/songFilters.ts`, `src/games/melodiq/logic/librarySearch.ts`, `src/games/melodiq-notes/stage/logic/catalogSearch.ts`, tests).
