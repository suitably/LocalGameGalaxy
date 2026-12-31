## 2026-12-31 — A port taken on localhost only (Claude Code)

- [architecture](/tech/architecture.md) §3 (companion server): the item on a port the server cannot open says how a program on `127.0.0.1` or `::1` only is noticed (#2480). Code outside `docs/` changed (`server/src/core/listenError.ts`, `server/src/index.ts`).
