## 2026-12-28 — a song library that cannot be saved answers an error (Claude Code)

- `tech/song-pipeline.md` §3 and `tech/persistence.md` §3: a change to favourites or playlists that cannot be written is undone and answers `507` (disk full) or `500` (#2263). Code outside `docs/` changed (`server/src/plugins/melodiq/services/songLibrary.ts`, `routes/songLibrary.ts`).
