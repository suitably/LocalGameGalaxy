## 2026-12-27 — A key cancels only its own jobs (Claude Code)

- `tech/server-security.md` §3 and `tech/song-pipeline.md` §2: `DELETE /api/usdb/jobs/:jobId` and `DELETE /api/separator/jobs/:jobId` cancel a job only for the key that queued it or with management rights (#2236). Code outside `docs/` changed (`server/src/plugins/melodiq/services/jobOwner.ts`, `queueManager.ts`, `download.ts`, `routes/usdb.ts`, `routes/separator.ts`).
