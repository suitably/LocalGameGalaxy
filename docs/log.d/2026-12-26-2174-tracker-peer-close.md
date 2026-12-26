## 2026-12-26 — Tracker peers emit `close` (agent)

- `webrtc-signaling.md` §2 and ADR-0002: the `close` correction of the simple-peer fork sits on its prototype and covers tracker peers too, with a guard on `signal()` for a peer the browser refused; what host and phone do when a tracker peer closes (#2174).
- Code outside `docs/` changed: `src/lib/webrtc/`, `src/types/bittorrent-tracker.d.ts`, `vite.config.ts` (tests bundle `bittorrent-tracker` too).
