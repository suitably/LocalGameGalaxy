## 2026-12-06 — Melodiq local-folder songs on a network TV screen (agent)

- `docs/tech/sync-protocol.md` §4.3: local-folder files reach a network screen with the cast TV's transfer (`WAIT_FOR_DOWNLOAD`, `MEDIA_START` / chunks / `MEDIA_END`, `MEDIA_ACK` every 64 chunks), chunks as base64 `melodiq.tv.media` frames, videos above 64 MiB stay on the host, a screen that joins during the transfer gets the files before `PLAY_SONG` too (#916); `verified.method` lists the new files.
- `docs/tech/game-catalog.md`: Melodiq TV paragraph no longer says network screens lack local-folder media.
- Code outside `docs/` changed (`src/games/melodiq/`).
