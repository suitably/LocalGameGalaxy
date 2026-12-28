## 2026-12-28 — large song lists reach a phone (Claude Code)

- `tech/sync-protocol.md`, `tech/webrtc-signaling.md`, `tech/melodiq-architecture.md`: answers to a phone go out with flow control, a refused part ends the request with an error, and the host's song list has no `data:` thumbnails (#2270). Code outside `docs/` changed (`src/games/melodiq/logic/apiResponseSender.ts`, `src/lib/webrtc`, `src/modules/room-game`).
