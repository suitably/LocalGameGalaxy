## 2026-12-26 — Server image without root (agent)

- `operations/server-runbook.md` §2, `tech/deployment.md` §4b: which user the container runs as and what happens to the ownership of the data folders (#1473).
- Code changed: `server/docker-entrypoint.sh`, `server/Dockerfile`, `server/src/core/dataFolders.ts`, smoke test in `docker-publish.yml`.
