## 2027-01-01 — boundaries of the companion server, #2602 (Claude Code)

- [architecture](../tech/architecture.md) §3.6, [coding-conventions](../tech/coding-conventions.md) §2, [pipeline-quality-gates](../tech/pipeline-quality-gates.md), [persistence](../tech/persistence.md): `check:architecture` covers `server/src` (rule 19 and the cycle rule); state folder, state files and LAN addresses moved to `server/src/core/`. Code outside `docs/` changed.
- Decision: a plugin's entry for other plugins is `api.ts`, not `index.ts`. `index.ts` loads all its routes, so importing it from `share` would close an import cycle.
- Decision: the count per file is a baseline that may only shrink, and type imports count, as most of the crossings in `core/types.ts` are types.
