## 2026-12-29 — the draw pot names the device id only where an earlier draw is possible (Claude Code)

- [architecture](../tech/architecture.md), [persistence](../tech/persistence.md): a pot without an own id is asked without a participant first (#2234); the device id follows only for stored draws or a hosted pot from before 2026-12-28. Code outside `docs/` changed (`src/games/drawpot/`).
