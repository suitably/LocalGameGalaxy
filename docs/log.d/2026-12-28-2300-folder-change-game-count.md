## 2026-12-28 — the Game Table settings follow the scan after a changed folder (Claude Code)

- `tech/tabletop-engine.md`: after adding or removing a folder, and when opened during a scan, the settings wait for the end of the scan and show its number of games (#2300). Code outside `docs/` changed (`src/features/settings/components/server/useTabletopCompanion.ts`, `src/lib/companion/tabletopRescan.ts`).
