## 2026-12-21 — Docs follow the five deleted baselines; pre-push runs check:changelog (agent)

- Removed references to `architecture-baseline.json`, `i18n-parity-baseline.json`, `icon-button-label-baselines.json`, `legacy-component-baselines.json` and `viewport-unit-baselines.json` in `tech/architecture.md`, `tech/coding-conventions.md`, `tech/i18n-strategy.md`, `tech/pipeline-quality-gates.md`, `workflows/ci-cd-pipelines.md`, `index.md` and `.claude/agents/scout.md`: those rules now fail on any occurrence.
- `.husky/pre-push` also runs `check:changelog` (AGENTS.md §8 updated); `ci:gates` already covers every GitHub gate that needs no PR context or network (`check:docs` and `check:security` stay GitHub-only).
- AS-11 and AS-12 marked done in `tasks/ARCHITECTURE-AUDIT-2026-12.md`.
