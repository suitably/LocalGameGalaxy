## 2026-12-30 — Shadow of the Start bar (Claude Code)

- `tech/styling.md` §7, `tech/architecture.md`: the shadow of `StartGameBar` is there only while content is behind the bar (`useContentBehindBar.ts`, #2382).
- `tech/pipeline-quality-gates.md`: the browser smoke test compares that shadow with the layout of six setup screens (`scripts/e2e/startBarShadow.mjs`).
