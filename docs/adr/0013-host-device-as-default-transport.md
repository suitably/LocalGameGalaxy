---
type: ADR
title: 'ADR-0013: The host device is the default transport; public brokers and trackers are the fallback'
description: 'Accepted as amended by ADR-0014: the host device (Linux or Android host app) is the hub of a WebRTC star for room sync; guests stay plain browsers on the hosted HTTPS page; an encrypted rendezvous carries only the handshake; public brokers and trackers are the fallback.'
resource: src/modules/room-game/roomTransport.ts
tags: [adr, transport, mqtt, webrtc, signaling, android, linux, companion-server]
status: stable
generated:
  at: 2026-12-20T12:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-20T00:00:00Z
  method: 'Read ADR-0002, ADR-0009, ADR-0012, linux-host-app, secrets-management §4, server-runbook §5, webrtc-tracker §4; grepped the files named below. Nothing was run on a device.'
sources:
  - 'src/modules/room-game/roomTransport.ts'
  - 'src/modules/sync/MqttMailboxService.ts'
  - 'src/lib/webrtc/useWebRTCClient.ts'
  - 'src/components/connection/DeviceConnection.tsx'
  - 'src/modules/room-game/peerTransport.ts'
  - 'linux/ludus/server/supervisor.py'
---

# ADR-0013: The host device is the default transport

## Status

**Accepted as amended by [ADR-0014](0014-serverless-room-handshake.md)** on 2026-12-20: the star with the host as hub and browser guests are accepted; decision 2(b) (project-run rendezvous) and decision 3 (fallback order) are replaced by ADR-0014, which also answers open point 1. It states the maintainer's goal of 2026-12-20: in the end the host is an Android or Linux device running the host app, and the standard connection path goes through it. Docker Compose stays as an offer for people who run their own server, not as the default. Constraints set the same day: no Cloudflare tunnel in the default path, and a guest is a browser on the hosted HTTPS page, never forced to install an app.

## Context

- **Today.** Party rooms and synced games use MQTT over public brokers (`DEFAULT_BROKER_URLS` in `src/modules/sync/MqttMailboxService.ts`: `broker.hivemq.com`, then `test.mosquitto.org`), end-to-end encrypted per [ADR-0009](0009-mqtt-end-to-end-encryption.md), behind the `RoomTransport` interface in `src/modules/room-game/roomTransport.ts`. Melodiq phone clients (microphone, remote, TV) use WebRTC data channels (`simple-peer`, `src/lib/webrtc/useWebRTCClient.ts`) with BitTorrent-tracker signaling ([ADR-0002](0002-bittorrent-tracker-signaling.md)). The companion server serves songs and the push relay.
- **Broker failover is weak.** `MqttMailboxService` advances its broker index in the `error` handler, but the already created `mqtt` client keeps reconnecting to the first URL, so a blocked first broker does not lead to the second one in a running session. Read from the code, not run. _Fixed after this ADR: the service now uses all listed brokers at once ([sync-protocol](../tech/sync-protocol.md#brokers-and-connection))._
- **Evidence ([UX audit round 10](../tasks/UX-AUDIT-2026-12.md)).** On a real phone a DNS filter blocked the first broker and the room silently stayed empty. All party games were tested against a small local MQTT-over-WebSocket broker in a test harness. An "offline-first" app's party room currently needs an internet broker. **Unverified:** the DNS-filter finding is not written in the audit file as such; it is the maintainer's account.
- **Constraint: secure context.** The hosted web app is an HTTPS page; browsers block `ws://` and `http://` to a LAN address from it (mixed content). A page served from `http://<LAN-IP>` is not a secure context: no microphone, service worker or wake lock ([secrets-management §4](../tech/secrets-management.md#4-https-for-phones)). The server has no TLS; the documented ways are a Cloudflare quick tunnel or a reverse proxy (neither is acceptable as the default path, see constraints above) ([server-runbook §5](../operations/server-runbook.md#5-https), [webrtc-tracker §4](../operations/webrtc-tracker.md#4-security--mixed-content-restrictions)).
- **Hosts.** The Linux host app (Ludus) exists and starts the server as a child process ([ADR-0012](0012-linux-host-app.md), `linux/ludus/server/supervisor.py`). The Android host is open work ([LINUX-HOST-APP, later Android host](../tasks/LINUX-HOST-APP.md#later-android-host-without-the-helper)).

- **A WebRTC star transport already exists.** `src/modules/room-game/peerTransport.ts` implements `RoomTransport` over a host-and-phones star (`createHostPeerTransport` with `PeerHostLike`, `createClientPeerTransport` with `PeerClientLike`): phones publish to the host only, the host overwrites `from` with the sender's id. Today only Melodiq uses it (`src/games/melodiq/hooks/useMelodiqRoomTransport.ts`). `getRoomTransport()` in `roomTransport.ts` is the single switch point (`setRoomTransportFactory` replaces the choice; the default is the BroadcastChannel plus MQTT transport).
- **Late joiners today** get state from MQTT retained messages: `roomMailbox` retains only the host's last state (`retain: isStateMessage`).
- **Existing host RPC.** Melodiq already has request/response logic that does not need HTTP to the LAN: `src/games/melodiq/logic/hostSettingsRpc.ts` (via `useHostSettingsRpc` in `hooks/useHostRoomServices.ts`) and `feedbackRpc.ts` (via `useFeedbackRelay.ts`). **Unverified:** that both travel over the data channel; only the file names were checked.

## Decision (2(b) and 3 replaced by ADR-0014)

1. **One server, three packagings:** Linux host app, Android host app (open), Docker Compose for self-hosters. One protocol for all.
2. **When a room has a host device, room and game sync default to the WebRTC star transport** (`peerTransport.ts`, selected in `getRoomTransport()`), with the host as hub. The ADR-0009 end-to-end encryption stays. WebRTC data channels are allowed from HTTPS pages, are encrypted, run directly on the LAN and need no certificate on the host.
   - **Late joiners:** the host re-sends its current state to a joining peer. This replaces MQTT retained state; today no game does it over the star, so each game's join path must be checked (open point 5).
   - **(b) Signaling** needs only a rendezvous both sides reach over HTTPS/WSS: a small signaling/relay endpoint under the project's own domain, self-hostable through the Compose stack. No tunnel, no third-party public brokers. The existing MQTT mailbox with ADR-0009 encryption can carry the SDP exchange, so the rendezvous sees only ciphertext. Internet is needed for the handshake only; game traffic stays on the LAN.
   - **(c)** The Melodiq microphone and pitch stream stays on WebRTC data channels.
   - The host app's server stays the song and library backend of the host device (guest access: open point 3).
3. **Fallback order:** WebRTC direct, then relayed through the rendezvous (encrypted mailbox, today's behaviour) when no direct path exists (different networks, strict NAT; no TURN by default), then a visible connection error. Public MQTT brokers and trackers serve use without a host app, with working broker failover.
4. **No transport choice by default.** Selection is automatic. At most one advanced setting "Connection: Automatic / Host device only / Internet services".

## Alternatives considered

- **WebRTC data channels for all party games: chosen (earlier rejected).** The objections were NAT traversal, signaling and no retained state. What changed: a party room always has a host device, so the topology is a star and not a mesh; signaling goes through the encrypted rendezvous; retained state is replaced by the host re-sending state; the transport already exists.
- **Cloudflare tunnel per host:** rejected by the maintainer (external dependency, needs internet).
- **Guests install the app:** rejected by the maintainer; a guest is a browser.
- **Wildcard-DNS certificates** (a public name resolving to the LAN address, with a certificate): rejected. DNS still needs internet, and routers with DNS-rebind protection refuse public names that resolve to private addresses. **Unverified:** the router behaviour (for example Fritz!Box) is not in the repo docs.
- **Plain `ws://` / `http://` to the LAN from the hosted page:** blocked as mixed content; serving the app from `http://<LAN-IP>` loses the secure context (no microphone, service worker, wake lock).
- **MQTT over public brokers for the Melodiq mic stream:** latency and jitter, throttling, needs internet.
- **Keep tracker and public brokers as the default:** third-party availability, no offline play.
- **QR-code manual SDP exchange as the main path:** impractical beyond a few devices (still an option for offline, open point 1).

## Consequences

- Game traffic stays on the LAN; a party room needs internet only for the handshake.
- Every game's room code must work on the star transport (host publishes to all, phones to the host only). Games that rely on peer-to-peer or retained state need changes.
- The rendezvous becomes a small piece of infrastructure the project operates.
- Public services remain code to maintain, but only as a fallback.

## Open points

1. **No internet at all.** Options: a two-way QR handshake (host shows the offer, guest shows the answer) for a few devices, or accept that the first handshake needs internet. Not decided.
2. **Android host runtime.** It needs an embedded server runtime and a foreground service (battery, background limits). **Unverified:** which runtime and what limits apply. Phone hotspot as the party network: not tried.
3. **Server-backed features for guests** (song search, queue from a guest phone) without HTTP to the LAN. Options: RPC over the data channel to the host browser (extending `hostSettingsRpc.ts` / `feedbackRpc.ts`), or a WebRTC endpoint inside the host server.
4. **Host address and room key in invite links.** The audit found loopback relay URLs leaking into links, fixed in PR #1089 (**Unverified:** PR not checked from this session). With the star, the link needs the room id and key, not a host address.
5. **Late-joiner state per game:** which games rely on MQTT retained state, and how the host re-send fits each join path.
6. **Migration order (suggested):** broker failover and a visible error state first; then the rendezvous and star transport behind `getRoomTransport()` for one game; then the other games; then the Android host.
