## 2026-12-20 — Path A spike: WebRTC listener reached after one QR scan (agent)

- New `reports/2026-12-20-webrtc-direct-listener-spike.md`: ADR-0014 open point 1 answered. Two Linux prototypes (node-datachannel, pion) pass 11 checks in headless Chromium 158; no SDP rewriting needed; candidate stacks for Linux and Android; recommendation pion as one helper; untested: phones, Firefox, Safari, Android, real Wi-Fi.
- Prototype under `tools/spikes/webrtc-direct-listener/` (outside `docs/`, in no build).
- `open-questions.md`: Q37 (Go toolchain for the helper), Q38 (Android host in the first build).
