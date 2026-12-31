---
type: ADR
title: 'ADR-0014: Party rooms without any server — QR handshake for the WebRTC star'
description: 'Accepted: the WebRTC star of ADR-0013 is set up without a rendezvous server. A host app answers a one-scan QR; a plain browser host needs two scans (offer QR, answer QR), and a connected participant can do the second scan for a host without a camera. Lists what cannot work without a server.'
resource: src/modules/room-game/peerTransport.ts
tags: [adr, transport, webrtc, qr, signaling, offline, party]
status: stable
generated:
  at: 2026-12-21T12:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-20T00:00:00Z
  method: 'Grepped the files named below. Ran a two-context handshake spike in headless Chromium 158 on one machine (results in §Verification). No phone, no Firefox, no Safari, no real Wi-Fi was tested.'
sources:
  - 'src/modules/room-game/peerTransport.ts'
  - 'src/modules/room-game/roomTransport.ts'
  - 'src/modules/party/logic/partyMailbox.ts'
  - 'src/lib/webrtc/WebRTCHostManager.ts'
  - 'src/lib/webrtc/iceServers.ts'
  - 'src/lib/webrtc/turnRelay.ts'
  - 'src/components/connection/QRScannerDialog.tsx'
  - 'src/modules/sharing/ShareLinkBlock.tsx'
---

# ADR-0014: Party rooms without any server

## Status

**Accepted** by the maintainer on 2026-12-20 (answers to the former open questions Q31–Q34), with these decisions:

- Paths A and B are both accepted. Path B is built in slices now; path A starts with a spike in parallel (open point 1).
- Path C stays as an automatic fallback when a device is online, never as the default; broker failover gets fixed.
- The Cloudflare worker routes (`cloudflare/turn.ts`, web push, DrawPot) stay as optional extras; no party-room path depends on them.
- **Path A stack** (2026-12-21, former Q37 and Q38, after the [spike](../reports/2026-12-20-webrtc-direct-listener-spike.md)): one helper program on pion (Go) for both host apps; Go becomes a fourth toolchain. Linux (Ludus) is built first, Android later with the same helper.
- **Host gone in a QR-linked room** (2026-12-21, former Q39): no host takeover; guests see the existing "Waiting for the host to reconnect …" state. Takeover stays for rooms on the brokers.
- **Mixed rooms** (2026-12-21, former Q39): while the host is online it also publishes to the brokers and forwards between both, so guests outside the Wi-Fi can play in the same room.

It amends [ADR-0013](0013-host-device-as-default-transport.md): the star topology, the host as hub and "guests are browsers" stay; ADR-0013's decision 2(b) (a rendezvous the project operates) and its fallback order (decision 3) are replaced by this ADR, and its open point 1 is answered here. The former Q35 (app over plain HTTP on the LAN) is decided: no, [ADR-0016](0016-one-web-origin.md).

## Context

Maintainer's wishes of 2026-12-20: Cloudflare only hosts the frontend; no tunnel; a guest never has to install an app; everything should work without any server. The host shows the game anyway, so it can always show a QR code and usually has a camera; if not, a participant may do the handshake.

Facts the design rests on:

- **WebRTC needs data in both directions.** Each side must know the other's DTLS certificate fingerprint and ICE credentials. A browser cannot import or share a certificate, so between two browsers the guest's fingerprint (32 bytes) has to reach the host. One QR scan by the guest carries data only from host to guest.
- **That rule has one exception:** a host that is _not_ a browser can accept a peer it knows nothing about, because it can read the ICE user name from the first packet and skip the fingerprint check (identity is then proven inside the channel). The libp2p `webrtc-direct` transport works this way. **Unverified** here: known from its specification, not run.
- **What exists.** `peerTransport.ts` is a `RoomTransport` over a star, with `PeerHostLike` / `PeerClientLike` as the only things it needs from a connection. The only implementation is `WebRTCHostManager` / `useWebRTCClient`, bound to tracker signaling (`simple-peer`, `trickle: true`). QR display (`qrcode.react` in `ShareLinkBlock.tsx`) and camera scanning (`html5-qrcode` in `QRScannerDialog.tsx`) exist. The party lobby itself (roster, presence) uses its own MQTT mailbox `lgg/party` (`partyMailbox.ts`), not `getRoomTransport()`.
- **Constraints from ADR-0013:** an HTTPS page cannot open `ws://` / `http://` to the LAN; `http://<LAN-IP>` is not a secure context.

## Decision

Three connection paths, chosen automatically. All end in the same star transport behind `getRoomTransport()`; games do not know which one was used.

### Path A — host app answers one scan (standard path, being built)

For the Linux and Android host app (the maintainer's standard host). Design, protocol and slices: [ROOM-LISTENER](../tasks/ROOM-LISTENER.md).

1. A helper program, the room listener (Go, pion), runs next to the companion server, which starts it: fixed UDP port, a certificate created once, no check of the peer's fingerprint.
2. The join QR is the normal invite link plus `wd=<address>:<port>:<certificate hash>` in the fragment (62 characters for IPv4). It never changes during a party and can stay on screen.
3. The guest scans it with the phone's camera app, the hosted page opens, builds the host's description locally from the QR and connects. It does not change its own offer: it names the host `wd1/<its own ICE password>`, and the listener reads that from the first packet. No second scan, no host camera, no internet (if the page is cached, see limits).
4. Reload: the guest keeps the join data in session storage and reconnects silently. A late joiner scans the same QR.
5. The guest proves it belongs to the room with the room key from the link (ADR-0009 key, checked in the first message), because the listener accepts any certificate. The host page does the check; the listener only forwards.
6. The host page reaches the listener over a WebSocket on `localhost` (the paired companion server tells it where) and is the hub of the star, as in path B.

### Path B — browser host, two scans (works with what exists)

For any host that is only the web app (laptop, tablet, phone, the Android app's web view until path A exists).

1. **Host shows the join QR:** invite link plus a packed offer in the fragment. Packed = fingerprint, ICE user name and password, host candidates; everything else of the SDP is rebuilt from a fixed template on the other side. Measured: 95 characters instead of 560.
2. **Guest scans it with the camera app.** The page opens, creates the answer and shows it as a full-screen QR ("show this to the host"). Measured: 86 characters without candidates. The answer works without candidates, but the implementation includes the guest's host candidates (95 characters), so the host can reach a guest even when the guest cannot resolve the host's mDNS names.
3. **Host scans the answer** with its camera (`QRScannerDialog`). The channel opens; the host QR switches to a fresh offer for the next guest.
4. **Host without a camera, or host screen out of reach — a participant relays.** A connected participant taps "Add a player": the phone gets a fresh offer from the host over its data channel and shows it as QR; the new guest scans it; the participant scans the guest's answer QR in the app; the answer goes to the host over the participant's channel. Both phones are held next to each other; several participants can add players at the same time.
5. An offer is single-use. If two guests scan the same QR, the second answer fails and that guest is asked to scan again.

Cost: about 15–20 s per guest (**assumption**, not timed with people). This is why ADR-0002 rejected QR as the only way for six or more players, and why path A is the standard path.

### Path C — internet services (existing code)

MQTT mailbox and tracker signaling as today. It stays as an automatic fallback when the device is online, for the cases path A and B cannot cover (see limits), and fix broker failover (ADR-0013 context). Not the default.

### Common rules

- **Star only.** Phones talk to the host; the host forwards. `createHostPeerTransport` relays a phone's publish to the other phones when its `relay` option is set (marker and help events, lobby presence need it).
- **Party lobby too.** The `lgg/party` mailbox gets the same switch as `getRoomTransport()`, otherwise the lobby still needs a broker.
- **Late joiners.** The host transport keeps the last `kind: 'state'` message per channel and sends it to every peer that connects. This mirrors today's `retain: isStateMessage` and needs no change per game.
- **No STUN in the QR paths.** Peer connections are created with `iceServers: []` and a short gathering timeout (see verification), so a party without internet does not wait for STUN timeouts.
- **Local addresses.** Desktop Chrome hides LAN addresses behind mDNS names unless the page has camera or microphone permission. The host asks for the camera when the room opens (it scans anyway), so its offers carry real addresses. One reachable side is enough.
- **Security.** DTLS encrypts the channel; the fingerprint in the QR authenticates the host to the guest. The room key stays in the link. A relaying participant (path B step 4) could swap in its own answer and sit between guest and host; this is the same trust every participant already has with the shared room key (ADR-0009). A scan by the host camera has no such risk.

### Reload and reconnect

| Case                    | Path A (host app)                                                                                                                                      | Path B (browser host)                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Guest reloads or sleeps | Silent reconnect from stored join data.                                                                                                                | Connection is gone. The page shows "ask the host or a player to add you again" and the two scans repeat (path C if allowed and online).                |
| Late joiner             | Same QR.                                                                                                                                               | Host QR or "Add a player" on any participant.                                                                                                          |
| Host page reloads       | The listener is its own process; guests stay connected (run in the spike). The host page gets the roster again and must restore its game state itself. | All guests are disconnected and must be scanned again; host game state is in memory only (UX audit round 10). Mitigations: wake lock, a leave warning. |
| Host address changes    | Guests need the new QR.                                                                                                                                | As guest reload.                                                                                                                                       |

A browser cannot keep or resume a peer connection across a reload: ports are new on every connection and peer connections do not exist in service workers.

## What cannot work without any server

1. **Guests outside the host's network** (mobile data, another Wi-Fi). Their phone cannot reach a private address. STUN is a server and fails for carrier NAT; TURN is a relay server.
2. **Wi-Fi with client isolation** (guest networks, hotels, many public hotspots): devices cannot reach each other. A phone hotspot should work (**Unverified**).
3. **A guest who has never opened the app, with no internet at all.** The hosted page has to load once (mobile data is enough); afterwards the PWA cache serves it. The host does not serve the app over `http://<LAN-IP>`: such a page has no WebCrypto and could not join the encrypted room ([ADR-0016](0016-one-web-origin.md)).
4. **Browser host without a camera and without the host app: the first guest.** Nothing can carry the answer to the host. Needs path A or path C. From the second guest on, a participant relays.
5. **Silent reconnect after a reload on a browser host** (table above).
6. **Games played over days** (`lgg/ga`, `lgg/storyteller/v1`): players are not online together, so something has to store messages.
7. **Push notifications, the TURN relay (`cloudflare/turn.ts`), the hosted DrawPot API:** servers by nature. They stay as optional extras.
8. **Song library and stems:** need the host's server; that is the host device, not a third party (ADR-0013 open point 3).

## Verification

Run on 2026-12-20: headless Chromium 158, two separate browser contexts on one machine, `iceServers: []`, data channel only, SDP rebuilt from the packed form on both sides.

| Check                                                         | Result                                                                                   |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Packed offer / answer connects, a message arrives             | Yes                                                                                      |
| Size raw vs. packed (base64url)                               | Offer 560 → 95 characters; answer 537 → 86; with an mDNS candidate 111                   |
| Answer without any candidate                                  | Connects                                                                                 |
| Host applies the answer 45 s after the guest created it       | Connects                                                                                 |
| mDNS candidates on both sides (Chromium default)              | Connects on one machine; says nothing about a real Wi-Fi                                 |
| ICE gathering without STUN                                    | Candidates after < 1 s, but the state did not reach `complete` within 8 s: use a timeout |
| `setLocalDescription` with changed ICE user name and password | Accepted (needed by path A if the listener is not ICE-lite)                              |
| One certificate from `generateCertificate` for several offers | Same fingerprint; expires after 30 days                                                  |

**Assumptions, not verified:** Firefox and Safari accept the template SDP; phones resolve each other's mDNS names on home Wi-Fi; iOS opens the scanned link in the browser that holds the cached app; QR size (a link with key and packed offer is about 200 characters, QR version 10, 57×57 modules, by the capacity table, not rendered); Chrome's Local Network Access permission does not block WebRTC to LAN addresses from the hosted page; scan times.

## Alternatives considered

- **Rendezvous server of the project (ADR-0013 2(b)):** contradicts "no server"; replaced.
- **Raw SDP in the QR:** 560 bytes, QR version 18 or more, slow to scan from a phone screen. Packed instead.
- **Guest types a code instead of the second scan:** at least 32 bytes of fingerprint, about 52 characters. Not usable.
- **Sound, NFC or Bluetooth for the answer:** Web NFC and Web Bluetooth are missing on iOS; data over sound is unreliable at a party.
- **Guest creates the offer:** three optical steps instead of two.
- **Guests connect to each other (mesh):** more handshakes, and the star already exists.
- **Host serves the app over `http://<LAN-IP>` as the default:** loses the secure context (ADR-0013).

## Consequences

- A party on one Wi-Fi works with no broker, tracker, STUN or tunnel.
- A second implementation of `PeerHostLike` / `PeerClientLike` (QR-signaled, plain `RTCPeerConnection`) sits next to the tracker one; `peerTransport.ts` stays as is apart from the state cache and relay option.
- Path B puts a camera permission prompt on the host and a two-scan routine in front of every guest.
- Path A adds a native component to both host apps.

## Open points

1. _(answered)_ **Listener stack for path A**: pion (Go), see status and the [spike report](../reports/2026-12-20-webrtc-direct-listener-spike.md). Still **Unverified:** Firefox, Safari, real phones and Wi-Fi, Android.
2. **Device matrix for path B** before UI work: Android Chrome, iOS Safari, Firefox; laptop host and phone host; home Wi-Fi and phone hotspot.
3. **Which room games need phone-to-phone messages** (grep `useRoomEvents` users); decides the relay option.
4. _(answered 2026-12-22, #1143)_ **Melodiq** phones in a party room use the star, microphone pitch included; the tracker is the fallback. Design and measurements: [MELODIQ-ON-THE-STAR](../tasks/MELODIQ-ON-THE-STAR.md). The network TV screen still pairs over the tracker.

## Slices

Slices 1 and 2, the late-joiner state and the relay option are merged. State and the remaining slices: [SERVERLESS-ROOMS](../tasks/SERVERLESS-ROOMS.md). Path A: [ROOM-LISTENER](../tasks/ROOM-LISTENER.md).
