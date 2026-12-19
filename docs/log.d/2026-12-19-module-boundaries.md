## 2026-12-19 — Architecture gate: layer direction and module entry points (agent)

- `scripts/check-architecture.mjs` rules 14 (`layerDirection`) and 15 (`moduleDeepImports`), logic in `scripts/lib/layer-rules.mjs`; code changed outside `docs/`.
- Documented in `tech/coding-conventions.md`, `tech/architecture.md` §3.2, `tech/game-catalog.md` (`party.route`), `tech/pipeline-quality-gates.md` and AGENTS.md §4.
- Rules 13-15 now read imports from the whole source (`scripts/lib/import-specifiers.mjs`: multi-line and dynamic imports, comments and string literals ignored), report each import once and treat a trailing slash like none; baseline entries of these rules carry a `count` and may only go down (`tech/coding-conventions.md`, `tech/pipeline-quality-gates.md`).
