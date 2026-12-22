## 2026-12-22 — One web origin: no app served by host devices (Claude)

- New [ADR-0016](../adr/0016-one-web-origin.md): no app over `http://<LAN-IP>` (#1149, Q35), the companion server does not serve the web app (#1167), no WebRTC bridge in the Linux app (#1168). [ADR-0012](../adr/0012-linux-host-app.md), [ADR-0014](../adr/0014-serverless-room-handshake.md), the [Linux task spec](../tasks/LINUX-HOST-APP.md) and [linux-host-app](../tech/linux-host-app.md) point to it.
- Outside `docs/`: new manual check `npm run e2e:offline-host` (`scripts/e2e/offline-host.mjs`) and a note on playing without internet in `linux/README.md`. No app or server code changed.
