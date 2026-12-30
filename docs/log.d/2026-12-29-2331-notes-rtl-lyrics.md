## 2026-12-29 — Melodiq Notes shows Hebrew and Arabic lyrics in the right order (Claude Code)

- `tech/melodiq-notes-architecture.md` §6: how the lyrics strip orders and colours a line, and its limits (#2331). `tech/melodiq-architecture.md` §2.2 and `tech/architecture.md` §3.2: `lineDirection` and `syllableDisplay` moved to `src/modules/music-score/lyricsDirection.ts`, new there `visualRuns`. Code outside `docs/` changed (that file, `src/games/melodiq-notes/stage/render/{lyricLine,vocalStrip}.ts`, imports in `src/games/melodiq/gameplay/`).
