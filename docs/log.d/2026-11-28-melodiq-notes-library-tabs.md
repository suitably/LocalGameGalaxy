## 2026-11-28 — Melodiq song library shared with Melodiq Notes (agent)

- `docs/tech/architecture.md` §3.2: new shared module `song-library`.
- `docs/tech/melodiq-architecture.md` §2.12 and ADR-0010: paths moved to `src/modules/song-library/`.
- `docs/tech/melodiq-notes-architecture.md` §5: library tabs, favourites and playlists in the Notes song picker.
- Code outside `docs/` changed (`src/modules/song-library/*`, Melodiq library imports, Notes `ScoreLibraryList`, `CatalogEntryCard`, `CatalogLibraryView`, `useNotesLibrary`, `CompanionSong.album`, locales).
