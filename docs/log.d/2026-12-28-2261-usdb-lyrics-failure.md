## 2026-12-28 — a download without lyrics from USDB fails (Claude Code)

- `tech/song-pipeline.md` §1: a download job with a USDB id and a saved login ends as `error` when USDB gives no notes, before the song folder is made; a job whose request names a song of the library (`songId`) goes on, one that only lands in the folder of a song without `.txt` does not (#2261). Code outside `docs/` changed (`server/src/plugins/melodiq/services/downloadTxt.ts`, `download.ts`, `queueManager.ts`, `usdb.ts`).
