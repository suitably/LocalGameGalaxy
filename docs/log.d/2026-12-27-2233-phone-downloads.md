## 2026-12-27 — phones that may only download cannot replace a song (Claude Code)

- `tech/server-security.md` §3, `tech/song-pipeline.md` §1, `tech/sync-protocol.md` (`api_request`), `tasks/ANDROID-SONG-HOST.md` §2: the host marks the downloads of a phone without `manage_songs` as `newSongsOnly`; the server and the Android app as song host then refuse a song that is already there, older servers ignore the mark (#2233). Code outside `docs/` changed (`games/melodiq/logic/phoneApiPolicy.ts`, `lib/deviceSongs`, `server/src/plugins/melodiq/services/queueManager.ts`).
