## 2026-12-27 — draw pot participant id per pot (Claude Code)

- [architecture](../tech/architecture.md), [persistence](../tech/persistence.md), [game catalog](../tech/game-catalog.md), [privacy notice](../tech/privacy-notice.md): the draw pot names a random id per pot and server (`DRAWPOT_PARTICIPANTS`) instead of the device id (#2216). Code outside `docs/` changed (`public/privacy.html`, `public/datenschutz.html`, `src/games/drawpot/`, `src/lib/deviceIdentity.ts`, `src/lib/storageKeys.ts`).
