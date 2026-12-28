## 2026-12-28 — files from a silent server end (Claude Code)

- `tech/architecture.md` (companion server), `tech/melodiq-architecture.md`, `tech/tabletop-engine.md`: requests that load files have the limit on silence too, which ones have a longer one, and why many files are asked for a few at a time (#2290). Code outside `docs/` changed (`src/lib/companion/companionRequest.ts` and the callers of `fetchWhole` and `fetchUnread`; `src/lib/companion/fileTurns.ts` for the turns, also of a song's files for TV screens).
