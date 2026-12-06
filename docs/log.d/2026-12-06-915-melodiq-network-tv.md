## 2026-12-06 — Melodiq network TV screen (agent)

- `docs/tech/sync-protocol.md` §4.3: the third TV transport, a network screen over the WebRTC data channel (`?role=screen`, `screen-` device ids kept out of the roster, `melodiq.tv` frames and chunks, replay of the running song, first `SONG_ENDED` wins); transport table row updated (#915).
- `docs/tech/game-catalog.md`: Melodiq TV paragraph points to the network screen and to #916 for local-folder media.
- Code outside `docs/` changed (`src/lib/webrtc/`, `src/games/melodiq/`, `src/components/common/ShowOnTvDialog.tsx`).
