## 2026-12-25 — WebRTC message handler errors are logged (agent)

- `tech/webrtc-signaling.md` §1: received messages go to each handler through `runMessageHandler`, which logs an exception and goes on (#1457).
