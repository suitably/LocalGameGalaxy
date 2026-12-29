## 2026-12-29 — Notes migrations run one after the other (Claude Code)

- `tech/song-pipeline.md`: the migration of the old Notes library and its confirmation wait for each other per `NOTES_DIR`, so two re-scans at the same time copy each piece once (#2302). Code outside `docs/` changed (`server/src/plugins/melodiq/services/notesMigration.ts`, `server/test/notes_migration_parallel.test.js`).
