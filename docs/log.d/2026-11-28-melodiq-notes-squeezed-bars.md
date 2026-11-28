## 2026-11-28 — Alignment cuts bars the recording lacks instead of squeezing them (agent)

- `docs/tech/song-pipeline.md` §5: `collapseSqueezedBars` after `clampEdgeBars`, `ALIGN_VERSION` 3.
- `docs/tech/architecture.md` §3.2: `collapseSqueezedBars` in the `music-score` row.
- Code outside `docs/` changed (`src/modules/music-score/markQuality.ts`, `alignment.ts`, tests).
