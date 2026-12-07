## 2026-12-07 — Killed vocal separation: clear error and retry (agent)

- `tech/song-pipeline.md` §2: failed separation (#944) — out-of-memory hint for a SIGKILL, partial output removed, `.separation-failure.json` mark, `separationFailure` on the song, retry in the song's action menu; §5 lists the hidden file.
- `tech/song-pipeline.md` §0 (job persistence): a separation given up after three restart interruptions (#943) also writes the failure mark.
