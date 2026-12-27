## 2026-12-27 — replacing a recording by download needs a right (Claude Code)

- `tech/server-security.md` §3, `tech/song-pipeline.md` §1 and §4: `POST /api/usdb/download` needs `allowSongEditing` when the target folder has a `.txt`, a recording or a video; a song without `.txt` keeps its title and artist (#2227). Code outside `docs/` changed (`server/src/plugins/melodiq/services/existingSong.ts`, `queueManager.ts`, `downloadTxt.ts`, `games/melodiq`, `games/melodiq-notes/stage`, locales).
