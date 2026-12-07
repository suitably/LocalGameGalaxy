## 2026-12-07 — Job queues survive server restarts (agent)

- `tech/song-pipeline.md`: paragraph "Jobs survive a server restart (#943)" (`melodiq-jobs.json`, restore at start, restart limit, partial-file cleanup).
- `tech/persistence.md` §3: row `melodiq-jobs.json`; `services/stateDir.ts` holds the config-folder lookup.
- `tech/song-pipeline.md`: partial downloads are also deleted when a job is not started again (review of PR 963).
- `.gitignore`: `melodiq-library.json` and `melodiq-jobs.json*` (state files a server run from `server/` writes there).
