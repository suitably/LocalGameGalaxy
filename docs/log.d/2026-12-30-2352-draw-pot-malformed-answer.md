## 2026-12-30 — the draw pot checks what a server answers (Claude Code)

- [persistence](../tech/persistence.md), [game catalogue](../tech/game-catalog.md): answers of a pot server are checked in `logic/answers.ts` before they are shown or stored, and entries of `DRAWPOT_HISTORY` and `DRAWPOT_HOSTED` the start page cannot show are skipped (#2352). Every version so far stored the checked fields, so nothing is migrated. Code outside `docs/` changed (`src/games/drawpot/`).
