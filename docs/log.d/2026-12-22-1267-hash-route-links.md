## 2026-12-22 — Melodiq lobby links open the lobby, not the hub, #1267 (agent)

- `tech/webrtc-signaling.md`: the lobby link is `/party#/party?room=…`; `/#/party?…` is resolved in `App.tsx` (`src/lib/hashRoute.ts`).
