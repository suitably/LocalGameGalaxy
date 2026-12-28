## 2026-12-28 — "Rescan" of the Game Table waits for the scan (Claude Code)

- `tech/tabletop-engine.md`, `tech/song-pipeline.md`: the refresh route answers when the scan is done, scans asked for during another one share the one after it, and the app waits for the end of the scan also with an older server (#2272). Code outside `docs/` changed (`server/src/utils/libraryScan.ts`, `src/lib/companion/tabletopRescan.ts`).
