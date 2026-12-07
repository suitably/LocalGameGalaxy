## 2026-12-07 — Job queues survive server restarts (agent)

- `tech/song-pipeline.md`: paragraph "Jobs survive a server restart (#943)" (`melodiq-jobs.json`, restore at start, restart limit, partial-file cleanup).
- `tech/persistence.md` §3: row `melodiq-jobs.json`; `services/stateDir.ts` holds the config-folder lookup.
