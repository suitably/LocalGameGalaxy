## 2026-12-26 — One WebRTC wrapper: the maintained simple-peer fork (agent)

- ADR-0002 records the choice (#1522), the missing `close` of `@thaunknown/simple-peer` 10.1.2 and what was considered; `webrtc-signaling.md`, `architecture.md`, `sync-protocol.md`, `testing-guide.md`, `c4-diagrams.md` and `onboarding-faq.md` no longer name the old package.
- Code outside `docs/` changed: `src/lib/webrtc/`, `src/types/`, `vite.config.ts`, `package.json`, `scripts/e2e/webrtc-multiplayer.mjs` (a closed host is noticed at once and found again).
