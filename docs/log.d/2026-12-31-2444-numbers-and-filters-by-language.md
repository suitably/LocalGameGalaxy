## 2026-12-31 — Numbers and filter lists follow the language (Claude Code)

- [i18n-strategy](../tech/i18n-strategy.md) §6: numbers inside a text are written with `toLocaleString(i18n.language, …)`, names are sorted with a collator (#2444).
- [melodiq-architecture](../tech/melodiq-architecture.md): the filter values are sorted with `libraryCollator`. Code outside `docs/` changed (`src/modules/audio/latency`, `src/modules/song-library`, `src/games/melodiq`, `src/games/melodiq-notes`).
