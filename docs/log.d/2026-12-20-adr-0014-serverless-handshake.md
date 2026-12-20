## 2026-12-20 — proposed ADR-0014 party rooms without any server (agent)

- New `adr/0014-serverless-room-handshake.md` (status draft, maintainer has to accept) and its row in `adr/index.md`: QR handshake for the WebRTC star (one scan with a host app, two scans with a browser host, relay by a connected participant), reload and late-joiner behaviour, the list of what cannot work without a server, and the results of a Chromium handshake spike.
- `adr/0013-host-device-as-default-transport.md`: status line points to ADR-0014, which replaces its decisions 2(b) and 3.
- `open-questions.md`: Q31–Q35 added (accept ADR-0014, internet fallback, Cloudflare worker routes, build order, app over plain HTTP on the LAN).
- Maintainer accepted ADR-0014 the same day: both ADRs marked accepted (ADR-0013 as amended), Q30–Q34 removed from `open-questions.md` with the answers recorded in ADR-0014's status; Q35 stays open.
- ADR-0014 path B step 2 corrected: the answer includes the guest's host candidates (implementation in `src/lib/webrtc/qrLink/`).
- No code outside `docs/` changed.
