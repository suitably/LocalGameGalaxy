# Spike: WebRTC listener for ADR-0014 path A

Not product code and not part of any build. Findings: [`docs/reports/2026-12-20-webrtc-direct-listener-spike.md`](../../../docs/reports/2026-12-20-webrtc-direct-listener-spike.md).

A listener on one fixed UDP port accepts a browser that knows only address, port and certificate hash (one QR scan, no signaling).

| Path             | What                                                                                |
| ---------------- | ----------------------------------------------------------------------------------- |
| `node/`          | Listener on node-datachannel (libdatachannel), HTTP 47801                           |
| `go/`            | Same listener on pion/webrtc, ICE-lite, HTTP 47802                                  |
| `web/guest.html` | Stand-in for the hosted page: builds the host's description from the link           |
| `web/host.html`  | Stand-in for the host's game page (local WebSocket to the listener)                 |
| `test/run.mjs`   | 11 checks with Playwright Chromium (needs `playwright` resolvable, as in this repo) |

Both listeners use UDP 47800; run one at a time. They write `cert.pem` (and `key.pem`) into their directory; these are ignored by git.

```sh
# Node variant
cd node && npm ci && node listener.mjs &
node test/run.mjs node
node test/run.mjs node-v1 --query munge        # guest rewrites its ICE credentials

# Go variant (Go >= 1.24)
cd go && go run . &
node test/run.mjs go --http 47802 --query lite
```

On a real network pass the LAN address: `--host 192.168.x.y` (Node) or `-host 192.168.x.y` (Go), open the printed guest link on a phone in the same Wi-Fi. The page is served over plain HTTP by the listener here; in the product it is the hosted HTTPS page.
