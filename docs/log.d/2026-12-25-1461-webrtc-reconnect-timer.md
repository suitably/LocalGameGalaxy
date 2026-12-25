## 2026-12-25 — WebRTC client: reconnect timer and autoConnect default (agent)

- `tech/webrtc-signaling.md` §4: auto-reconnect also applies when the caller omits `autoConnect`; what cancels its timer (also a connection that comes back during the delay). TV app pairing room: the phone sends `tvpair.open` again after a dropped link (#1461).
