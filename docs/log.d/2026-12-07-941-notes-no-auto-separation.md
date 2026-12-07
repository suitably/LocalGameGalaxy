## 2026-12-07 — Melodiq Notes downloads skip auto vocal separation (agent)

- `tech/song-pipeline.md` §1 step 5: a download request with `autoSeparate: false` queues no separation job even with `autoVocalSeparation` on; Melodiq Notes (`startSongDownload`) always sends it (#941). § Replacing the recording: auto separation no longer runs there.
- Code outside `docs/` changed: `server/src/plugins/melodiq/services/{download,queueManager}.ts`, `server/src/core/types.ts`, `src/lib/companion/songDownloadApi.ts`, tests.
