## 2026-12-15 — Melodiq: plan for one TV path and one host state stream (agent)

- New `tasks/melodiq-simplify-tv-and-state.md`: PRs in dependency order to remove the popup TV window and the Cast/Presentation API path (network screen only), give the TV screen its state from the host instead of shared storage, merge the host state publisher and receivers into `logic/hostStateStream.ts`, and merge thin hooks.
- `open-questions.md`: maintainer decision recorded as Q28 (resolved 2026-12-15); Q4 and Q27 annotated. `tasks/index.md` lists the plan; `tech/melodiq-architecture.md` §3 links it.
- No code outside `docs/` changed.
