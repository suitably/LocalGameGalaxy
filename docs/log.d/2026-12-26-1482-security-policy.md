## 2026-12-26 — Security policy and security.txt (claude)

- `tech/deployment.md` §2: `/.well-known/security.txt`, how the build writes it and why its `Expires` needs no renewal by hand (#1482). `tech/pipeline-quality-gates.md`: the smoke test checks it.
- Code outside `docs/` changed: `SECURITY.md` (new), `.github/ISSUE_TEMPLATE/config.yml` (new), `vite.config.ts`, `.github/workflows/ci.yml`, `scripts/e2e/smoke.mjs`, `README.md`, `CONTRIBUTING.md`.
