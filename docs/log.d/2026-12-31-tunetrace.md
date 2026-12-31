## 2026-12-31 — TuneTrace as a music game (Claude Code)

- [game-catalog](../tech/game-catalog.md), [architecture](../tech/architecture.md), [data-models](../tech/data-models.md), [persistence](../tech/persistence.md): new game `tunetrace`, database `TuneTraceDB`, shared module `src/modules/youtube` (moved out of Melodiq). Card decks are third-party content, so the device loads them from GitHub on request and they are not stored in the repository.
- [privacy-notice](../tech/privacy-notice.md) and both public notices: TuneTrace loads its songs from YouTube after the same permission as Melodiq. Code outside `docs/` changed.
