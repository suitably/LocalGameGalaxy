---
type: ADR
title: 'ADR-0013: The host device is the default transport; public brokers and trackers are the fallback'
description: 'Proposed: one companion server in three packagings (Linux app, Android app, Docker Compose); a client paired with it uses it for room sync and WebRTC signaling; public MQTT brokers and trackers only serve use without a host app.'
resource: src/modules/room-game/roomTransport.ts
tags: [adr, transport, mqtt, webrtc, signaling, android, linux, companion-server, proposed]
status: draft
generated:
  at: 2026-12-20T12:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-20
  method: 'Read ADR-0002, ADR-0009, ADR-0012, linux-host-app, secrets-management §4, server-runbook §5, webrtc-tracker §4; grepped the files named below. Nothing was run on a device.'
sources:
  - 'src/modules/room-game/roomTransport.ts'
  - 'src/modules/sync/MqttMailboxService.ts'
  - 'src/lib/webrtc/useWebRTCClient.ts'
  - 'src/components/connection/DeviceConnection.tsx'
  - 'linux/ludus/server/supervisor.py'
---

# ADR-0013: The host device is the default transport

## Status

**Proposed** 2026-12-20. The maintainer has to accept it ([open-questions Q30](../open-questions.md)). It states the maintainer's goal of 2026-12-20: in the end the host is an Android or Linux device running the host app, and the standard connection path goes through it. Docker Compose stays as an offer for people who run their own server, not as the default.

## Context

- **Today.** Party rooms and synced games use MQTT over public brokers (`DEFAULT_BROKER_URLS` in `src/modules/sync/MqttMailboxService.ts`: `broker.hivemq.com`, then `test.mosquitto.org`), end-to-end encrypted per [ADR-0009](0009-mqtt-end-to-end-encryption.md), behind the `RoomTransport` interface in `src/modules/room-game/roomTransport.ts`. Melodiq phone clients (microphone, remote, TV) use WebRTC data channels (`simple-peer`, `src/lib/webrtc/useWebRTCClient.ts`) with BitTorrent-tracker signaling ([ADR-0002](0002-bittorrent-tracker-signaling.md)). The companion server serves songs and the push relay.
- **Broker failover is weak.** `MqttMailboxService` advances its broker index in the `error` handler, but the already created `mqtt` client keeps reconnecting to the first URL, so a blocked first broker does not lead to the second one in a running session. Read from the code, not run.
- **Evidence ([UX audit round 10](../tasks/UX-AUDIT-2026-12.md)).** On a real phone a DNS filter blocked the first broker and the room silently stayed empty. All party games were tested against a small local MQTT-over-WebSocket broker in a test harness. An "offline-first" app's party room currently needs an internet broker. **Unverified:** the DNS-filter finding is not written in the audit file as such; it is the maintainer's account.
- **Constraint: secure context.** The hosted web app is an HTTPS page; browsers block `ws://` and `http://` to a LAN address from it (mixed content). A page served from `http://<LAN-IP>` is not a secure context: no microphone, service worker or wake lock ([secrets-management §4](../tech/secrets-management.md#4-https-for-phones)). The server has no TLS; the documented ways are a Cloudflare quick tunnel or a reverse proxy ([server-runbook §5](../operations/server-runbook.md#5-https), [webrtc-tracker §4](../operations/webrtc-tracker.md#4-security--mixed-content-restrictions)).
- **Hosts.** The Linux host app (Ludus) exists and starts the server as a child process ([ADR-0012](0012-linux-host-app.md), `linux/ludus/server/supervisor.py`). The Android host is open work ([LINUX-HOST-APP, later Android host](../tasks/LINUX-HOST-APP.md#later-android-host-without-the-helper)).

## Decision (proposed)

1. **One server, three packagings:** Linux host app, Android host app (open), Docker Compose for self-hosters. One protocol for all.
2. **A client paired with a host server uses it for everything:**
   - (a) Party-room and game sync through a relay on the server: an embedded MQTT-over-WebSocket broker or an equivalent WebSocket relay, plugged in behind the existing `RoomTransport`. The ADR-0009 end-to-end encryption stays, so the server is a blind relay.
   - (b) WebRTC signaling for Melodiq over the same server connection instead of a tracker.
   - (c) The Melodiq microphone and pitch stream stays on WebRTC data channels (latency), with a server-relayed fallback when no direct path exists.
3. **Public MQTT brokers and public trackers become the fallback** for use without a host app (pure web, ad-hoc rooms), with working broker failover and a visible connection error.
4. **No transport choice by default.** Selection is automatic: paired host server, else public services. At most one advanced setting "Connection: Automatic / Host device only / Internet services".

## Alternatives considered

- **MQTT over public brokers for the Melodiq mic stream:** latency and jitter, throttling, needs internet.
- **WebRTC data channels for all party games:** NAT traversal across networks, signaling is still needed, no retained state for late joiners.
- **Keep tracker and public brokers as the default:** depends on third-party availability, no offline play.
- **QR-code manual SDP exchange:** impractical beyond two devices.

## Consequences

- A party room works without internet when everyone reaches the host device.
- The server gains a relay (retained last-state per encrypted topic, as ADR-0009 uses) that must be tested against the same `RoomTransport` contract as the MQTT path.
- Public services remain code to maintain, but only as a fallback.

## Open points

1. **Secure context for guests on a LAN without internet.** Options: a tunnel (needs internet); guests use the installed Android app, which may talk cleartext to the LAN (**Unverified:** Capacitor/Android cleartext settings were not checked); a wildcard-DNS certificate scheme; or accept no microphone on plain http. Not decided.
2. **Android host runtime.** It needs an embedded server runtime and a foreground service (battery, background limits). **Unverified:** which runtime and what limits apply.
3. **Phone hotspot** as the party network: not tried.
4. **Host address in room keys and invite links.** The audit found loopback relay URLs leaking into links, fixed in PR #1089. The link format must say how a guest learns the host address.
5. **Migration order (suggested):** broker failover and a visible error state first; then the relay on the server behind `RoomTransport`; then signaling through the server; then the Android host.
