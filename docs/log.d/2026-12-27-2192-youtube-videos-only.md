## 2026-12-27 — Song downloads fetch YouTube videos only (agent)

- `tech/server-security.md` §3, `tech/song-pipeline.md` §1: the server accepts only addresses that name a YouTube video, rebuilds them from the video id and says why it refused a job (#2192). Code outside `docs/` changed (`server/src/plugins/melodiq`, `games/melodiq/hooks/useSongActions.ts`).
