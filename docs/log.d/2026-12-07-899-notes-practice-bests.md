## 2026-12-07 — Melodiq Notes practice bests per speed (agent)

- `docs/tech/melodiq-notes-architecture.md` §4: `SongResult` has `mode` (`perform` / `practice`) and `speed`; practice runs without a loop are kept per player, song and speed (`resultModeOf`, `stage/logic/practiceBests.ts`, `PracticeBestsTable`); learn mode is not kept; the leaderboard and the pults' board rank rated runs only (owner answers on #899: 1a, 2a, 3a).
- `docs/tech/melodiq-notes-architecture.md` §4: a run is kept only when it played the whole song (`StageEngine.partial`, `runBegun`): no loop, also none that ended mid-song (guided practice), no jump past or back over notes, no change of mode or speed after the first judged note.
- `docs/tech/persistence.md`: `MELODIQ_NOTES_RESULTS` also holds practice bests.
- Code outside `docs/` changed (`src/games/melodiq-notes/`, `src/lib/storageCore.ts`, `public/locales/`).
