## 2026-12-27 — A phone proves its device id to the Melodiq host (agent)

- `tech/webrtc-signaling.md` §3 and §4, `tech/sync-protocol.md` §4, `tech/melodiq-architecture.md`, `tech/persistence.md`: `identify` carries a secret per party, the host accepts a device id and its role only with it (#2190). Code outside `docs/` changed (`lib/webrtc/logic/deviceSecrets.ts`, `games/melodiq/audio/createMicManager.ts`).
