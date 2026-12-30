## 2026-12-30 — the draw pot keeps its host keys per pot and server (Claude Code)

- [persistence](../tech/persistence.md), [game catalogue](../tech/game-catalog.md): entries of `DRAWPOT_HOSTED` are found, saved and removed by pot id and server, so the host page sends a stored key only to the server of its entry (#2350). The servers are compared normalised, because a new pot is stored with the address as the host typed it; nothing is migrated. A host link without `?server=` means the cloud and no longer takes the server from a stored entry. Code outside `docs/` changed (`src/games/drawpot/`).
