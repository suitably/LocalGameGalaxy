## 2027-01-01 — Storyteller imports a story whole or not at all (Claude Code)

- [persistence](/tech/persistence.md): an imported story and its turns are one transaction (`writeStoryWithEntries`, #2533). Code outside `docs/` changed (`src/games/storyteller/logic/engine.ts`, `repository.ts` and their tests).
