---
type: Technical Specification
title: WebRTC Signaling & Connection Architecture
description: Peer-to-peer signaling state machine, BitTorrent tracker communication, ICE candidate exchange, and auto-reconnect logic.
resource: src/lib/webrtc/
tags: [webrtc, signaling, bittorrent-tracker, simple-peer, p2p]
status: stable
generated:
  at: 2026-09-27T10:00:00Z
  by: previous-agent
verified:
  by: claude-code
  at: 2026-12-19T00:00:00Z
  method: '2026-12-07: TV app pairing room checked against src/features/tv and a two-browser pairing run over the public trackers; 2026-12-02: file layout, message types and symbol names re-read after the typing refactor (#849); 2026-10-18 audit: paths, links and identifiers resolved against code, content spot-checked; §6 checked against src/lib/webrtc/iceServers.ts on 2026-10-21; §3–§4 checked against useWebRTCClient.ts and a multi-browser run on 2026-11-06; §3–§5 and the built-in tracker checked against code and a host + 3 phones run on 2026-11-14'
---

# WebRTC Signaling & Connection Architecture

This document details the WebRTC peer-to-peer communication stack, signaling flow, peer discovery, connection establishment, and retry/recovery mechanics utilized in LocalGameGalaxy.

Melodiq phones in a party room with a direct connection to the host do not use any of this: [sync-protocol §4.1](sync-protocol.md#41-signaling-handshake-tracker-peer-srclibwebrtc).

---

## 1. Signaling & Discovery Layer

LocalGameGalaxy operates in a local-network environment but supports internet-based discovery via WebRTC. Standard WebRTC requires a signaling server to exchange connection offers, answers, and ICE candidate metadata. To avoid hosting dedicated signaling servers, the application leverages the **BitTorrent Tracker Protocol** over WebSockets.

### Announce InfoHash Mapping

Rather than exchanging hashes of torrent files, the game maps the active **Room ID / Party ID** to a unique 20-byte InfoHash. Host and client share one implementation in `src/lib/webrtc/trackerProtocol.ts` (`stringToInfoHash`, `generatePeerId`):

```typescript
const stringToInfoHash = (partyId: string): Uint8Array => {
  const hash = new Uint8Array(20);
  const encoder = new TextEncoder();
  const strBuf = encoder.encode(partyId);
  for (let i = 0; i < 20; i++) {
    hash[i] = strBuf[i % strBuf.length];
  }
  return hash;
};
```

Both the **Host** and **Phone Clients** announce themselves to the WebSocket tracker (`announce` URLs) under this shared InfoHash. The tracker server then returns a list of connected peers sharing the same InfoHash.

### Wire format and tracker URL filter (`trackerProtocol.ts`)

- Messages on the tracker and data channels are newline-delimited JSON. `decodeNdjsonChunk(data)` decodes one received chunk: blank lines and non-object values are skipped, malformed lines are reported but do not abort the rest of the chunk. Partial lines are **not** buffered across chunks.
- `filterTrackerUrls(urls, { isSecure, hostname })`: on https pages `ws:` is upgraded to `wss:`; local trackers (`localhost`, `127.0.0.1`, port `8000`) are only used when the page itself runs on localhost; duplicates are removed. Host and client both call `filterTrackerUrlsForPage()`.

### Message types and code layout

Both sides decode with `decodeNdjsonChunk` into `WireMessage` (`trackerProtocol.ts`: known fields typed, the rest is app payload) and send with `encodeLine` (`logic/wireMessages.ts`). The protocol messages are typed there: `HostHelloMessage`, `ClientProbeMessage`, `IdentifyMessage`, `WrappedSignal`; ping/pong are in `heartbeat.ts`. Decisions and host bookkeeping without peer / tracker objects live in `src/lib/webrtc/logic/` (leaf files, tested): `messageRouting.ts` (`classifyHostDataMessage`, `classifyClientMessage`, `startsNewConnection`, `isForwardableSignal`, `trackerPeerKey`), `hostHeartbeat.ts` (`HostHeartbeat`: last-seen, RTT, ping timer of the host), `peerIdentity.ts` (`applyPeerIdentity`: identity and replacing a reconnected device's old peer; it stores only what `parsePeerIdentity` in `parsePeerIdentity.ts` lets through, §3; the manager then drops the replaced peers' heartbeat state).

Host: `WebRTCHostManager.ts` (peer bookkeeping, data peers, broadcast), `hostTrackerChannel.ts` (`attachTrackerChannel`: one tracker channel), `hostManagerTypes.ts` (`RemotePeerBase`, callbacks, `HostMessageListener`). Application messages reach listeners as `WireMessage`; `sendToPeer` / `broadcast` take `unknown` (serialized with `JSON.stringify`); `sendToPeer` returns `false` when the message was not sent, and `bufferedAmount(peerId)` says how many bytes still wait for a peer (`null`: not connected), also for a phone over the room's star. Whoever sends much checks it: the browser refuses messages when about 16 MB wait (#2270). `useWebRTCClient<TMessage>` forwards the same messages typed as the caller's `TMessage` (the one unchecked cast, at `onAppMessage`: the wire carries any JSON object). Every message handler of a received chunk runs through `runMessageHandler` (`logic/messageHandlers.ts`): an exception is logged as `[…] Message handler failed:` with the message type (never the payload), and the other handlers and the following messages still run (#1457). Tracker and peer objects are typed in `src/types/bittorrent-tracker.d.ts` (`TrackerPeer`) and `src/types/simple-peer-lite.d.ts`.

---

## 2. Dual-Connection Handshake Flow

WebRTC negotiation utilizes two distinct connection types:

1. **Tracker Peer (Signaling Channel)**: A virtual signaling connection established through the WebSocket tracker. This channel is used solely to exchange SDP signals (wrapped in `{ connectionId, signal }` JSON packages). The host ignores a package whose `connectionId` is not 1–64 letters, digits, `_` or `-` (`asWrappedSignal`), because it passes the id on to every phone with the roster.
2. **Data Peer (Application Channel)**: The actual peer-to-peer WebRTC connection, an `RtcPeer` (`rtcPeer.ts`), which exchanges high-frequency gameplay data (DataChannel only). `RtcPeer` is `@thaunknown/simple-peer/lite.js`, the wrapper the tracker client uses too, with one correction: the fork (10.1.2) reports a lost connection without `close`; `rtcPeer.ts` corrects that on the fork's prototype, so data peers and tracker peers both emit it ([ADR-0002](../adr/0002-bittorrent-tracker-signaling.md#webrtc-wrapper-1522)).

When a tracker peer closes (the other side went away, ICE failed), the host destroys the data peer that is still connecting over it (`hostTrackerChannel.ts`); the phone ends its candidate and goes on with the next tracker peer at once instead of after the 10 s timeout (`clientCandidatePeer.ts`), and forgets the tracker peer, so the same host found through another channel is probed again (`useWebRTCClient.ts`). A data peer that is already connected does not depend on it (#2174).

```
       Host Browser                          BitTorrent Tracker                       Phone Client
            │                                         │                                    │
            │── Announce (InfoHash) ─────────────────►│                                    │
            │                                         │◄── Announce (InfoHash) ────────────│
            │                                         │                                    │
            │◄── Peer List (includes Phone info) ─────│                                    │
            │                                         │── Peer List (includes Host info) ─►│
            │                                         │                                    │
            │◄================== Establish Tracker Peer (Signaling Channel) =============►│
            │                                         │                                    │
            │── Create Data Peer (initiate: false)    │                                    │
            │   (Host waits for Phone's offer)        │                                    │
            │                                         │── Create Data Peer (initiate: true)│
            │                                         │   (Phone sends WebRTC Offer)       │
            │                                         │                                    │
            │◄── Wrapped SDP Offer (via Tracker) ─────│◄── send({connectionId, offer}) ────│
            │                                         │                                    │
            │── send({connectionId, answer}) ────────►│── Wrapped SDP Answer ─────────────►│
            │                                         │                                    │
            │◄================== WebRTC ICE Candidate Exchange (STUN) ===================►│
            │                                         │                                    │
            │◄================== Direct WebRTC P2P Data Connected =======►│
```

---

## 3. WebRTC Client Lifecycle (`useWebRTCClient.ts`)

The phone client manages its connection via the `useWebRTCClient` React hook. The hook owns the state and refs; the work per tracker peer sits in `clientDiscovery.ts` (`probeTrackerPeer`: `client_probe`, wait for `host_hello`) and `clientCandidatePeer.ts` (`startCandidatePeer`: one candidate data peer with its signalling, heartbeat, timeout and close handling), `useRetryOnResume.ts` handles the foreground retry:

- **State Gating**: A connection attempt is triggered automatically on mount if `autoConnect` is enabled, or manually via `reconnect()`.
- **Status** (`HostLinkStatus`, #2454): the hook returns `connecting`, `connected`, `reconnecting` (it had reached the host of this party before) or `failed` (the search could not start; nothing goes on by itself), never a sentence. Error messages of the browser and the trackers go to `console.warn` only; a tracker error does not change the status, because the search goes on. In Melodiq `phoneLinkStatus` (`logic/phonePath.ts`) joins it with the star, and `ConnectionOverlay` shows a translated heading for each.
- **No media stream**: the phone sends only data (pitch frames, `src/games/melodiq/logic/pitchFrames.ts`); the hook requests no microphone and attaches no `MediaStream` to the peer.
- **Race Condition Handling**: Multiple tracker peers might be returned. The client initiates up to `MAX_CANDIDATES` (4) connections concurrently. The first connection to fire the `connect` event "wins the race" and becomes the active peer (`peerRef.current`). The other candidates are immediately destroyed to conserve battery and CPU.
- **Identification Handshake**: Upon connection, the client sends an `identify` message containing the player's profile (name, avatar color hue, and persistent device ID). The host checks it at runtime (`parsePeerIdentity`), because anyone with the party code can send one: `name` must be a string and is trimmed and cut to 40 characters, `hue` a finite number (values outside 0–360 wrap), `deviceId` 1–64 letters, digits, `_` or `-`. A field that fails is ignored; the peer keeps its earlier name.
- **Proof of the device id** (`src/lib/webrtc/logic/deviceSecrets.ts`, #2190, #2214): every phone sees the others' device ids in `roster.update`, so an id alone proves nothing. On the tracker the host is not certain either: whoever knows the party code can answer `host_hello`. So what the phone sends there must be of no use to a false host.
  - **Certificate** (`partyCertificate.ts`): the phone keeps one WebRTC certificate per party code (IndexedDB, valid for a year, the private key cannot be read) and opens its data peer with it. The host reads the fingerprint from the offer (`certificateIn`); DTLS lets the connection open only with the private key to it. `RTCPeerConnection.generateCertificate` also exists on plain-HTTP LAN pages, `crypto.subtle` does not.
  - **Secret** (`ownSecret`, `WEBRTC_PARTY_SECRETS`): random, one per party code. It proves the phone over the party room's star (`linkProof`), where the game has no connection of its own. Over the tracker the phone sends only its SHA-256 (`trackerProof`), so that the host knows it again when it changes between star and tracker. A browser that cannot keep a certificate (or does not answer within 3 s) sends the secret itself on the tracker, as before #2214; for such a phone a false host is still a danger. It goes on sending the secret for that party code, next to its certificate once it has one: the host may know it by the secret alone, and would refuse it otherwise.
  - Neither is ever in `client_probe`.
  - The host takes the device id from the **data channel** only (`applyPeerIdentity`): whoever passed a phone's offer on holds the tracker channel. For the same reason it drops a later offer that names another certificate than the first (`keepsCertificate`), and an offer that names several proves nothing.
- **What the host makes of a claim** (`claimDevice`, `WEBRTC_KNOWN_DEVICES`): it keeps secret hash and certificate of the phone that first proved an id (trust on first use, per party code) and answers with:
  - `known` (one of the two is proven, the other does not differ): the phone gets the id, its role and the place of its older connection.
  - `new` (nobody proved the id yet, or the other mark differs, because somebody mixed this phone's marks with their own): it gets the id, but the game forgets what it kept for it (`onNewDevice`; Melodiq drops the role in `audio/createMicManager.ts`). Roles given before #2214 therefore have to be given again once.
  - `refused` (the id belongs to another phone): the phone stays connected under its peer id as a guest and nobody is dropped. The host's own address `host` and another phone's peer id are always refused.
  - A phone that proves nothing (an app from before #2190, a TV screen) may use an id nobody proved and is `new` on every connection.
  - Limits: whoever proves an id first owns it for that party code. A phone that lost its certificate (expired after a year, database cleared) is refused on the tracker until it comes over the star or the host has a new code.
- **Leaving the swarm**: once connected, the client stops and destroys its tracker client (`leaveSwarm`). A WebSocket tracker forwards each announce (at most 5 offers, `websocket-tracker.js`) to **random** peers of the swarm, so connected phones in the swarm would soak up the offers of later phones. With only the host and searching phones left, a new or returning phone reaches the host on its first announce. The tracker peer and the data peer stay open.
- **Re-announce while searching**: until a host answers, the client calls `trackerClient.update()` after 3 s, then 1.5× longer, at most every 15 s (`discoveryRetryDelay` in `src/lib/webrtc/discoveryRetry.ts`); the tracker's own interval is 2 minutes.

---

## 4. Reconnection and Resiliency

Local WebRTC connections can drop due to phone sleep states, network switches, or temporary physical interference. The following retry mechanics are implemented:

- **Signaling Timeout**: If a connection attempt takes longer than `CONNECTION_TIMEOUT_MS` (`clientCandidatePeer.ts`, 10 seconds; ICE over mobile data or a TURN relay takes several seconds), the candidate peer is automatically destroyed, triggering `processNextPendingPeer` to try another tracker peer.
- **Auto-Reconnect**: On connection loss, if `autoConnect` is active (the default, also when the caller omits it), the client schedules a new `connect()` after 1.5 seconds (`RECONNECT_DELAY_MS`). `cleanup()` clears that timer, so unmounting, switching `autoConnect` off, another party or a manual `reconnect()` cancels it, and so does a connection that comes back during the delay (a late `host_hello` on a tracker channel that is still open); after unmount `connect()` does nothing (#1461). Only the `close` handler resets state and reconnects; `RtcPeer` emits `close` right after `error`, and the `error` handler only keeps the error for the console (before, an `error` such as an ICE failure reset the state first, so `close` skipped the reconnect).
- **Back in the foreground / back online**: on `visibilitychange` (visible) and `online`, a phone that is not connected starts a fresh search at once, unless one started less than 5 s ago. Timers are paused in the background and dead tracker sockets retry only after a long backoff.
- **Heartbeat**: the host pings every connected phone every `PING_INTERVAL_MS` (5 s) and the phone answers with `pong`; both sides check every second. A peer silent for `PEER_TIMEOUT_MS` (15 s) is dropped by the host (`removePeer`), and a phone that gets no ping for that long destroys its peer and takes the auto-reconnect path, so a closed tab leaves the roster within about 16 s. Timing and message types: `src/lib/webrtc/heartbeat.ts`; ping/pong never reach game message handlers.
- **Stale State Recovery**: If a client reconnects using an identical `deviceId` and proves it (§3), the host matches it to the existing player record and updates the session references rather than instantiating a new player slot.
- **Who takes part** (`src/lib/webrtc/logic/hostPeers.ts`, #1458): `WebRTCHostProvider` lists a phone in `activePeers` once its connection opened or it identified itself, unless it was switched off (`togglePeerActive`, message `roster.toggle`). Switched off is kept by device id, so the phone stays off when it reconnects, and ends when the manager stops. Nothing of it is stored: peer ids are random per connection.

---

### One party code (#647, #1268)

A Melodiq host has one code, that of the device's party room (`HOST_ROOM_CODE`). `WebRTCHostProvider` takes it as `partyId` from the game (`src/games/melodiq/audio/WebRTCContext.tsx`):

- **Opened from the hub** it uses the code before the room is open. Only the trackers are asked, no party service (Q26). The score board's QR code is the direct phone link `/games/melodiq?role=client&party=<CODE>[&tracker=…]`.
- **"Connect phones"** (`MelodiqConnection.tsx`) opens the room for Melodiq (`openRoomForGame`, `modules/party/logic/openRoom.ts`; a lost room key is replaced) and puts `?room=<CODE>` into the route. The code stays the same, so the manager is not restarted: connected phones and the queue stay. If the host ended the game in the room while the page stayed in the background, a button there opens the room again. The page shows the lobby's `PartyShareCard`, the players with the Melodiq role of each phone, and the direct link as the way in without the party services (it opens by itself when no broker answers, `unreachable` of `usePartyRoomHealth`).
- **In a room** (from the lobby or after "Connect phones"; `useHostRoom`) the QR codes open the lobby (`/party#/party?room=<CODE>&tracker=…`, `buildDeviceConnectionUrl({lobby: true})`; the old form `/#/party?…` works too, `App.tsx` opens the page a fragment names at `/`, `src/lib/hashRoute.ts`; localhost trackers are rewritten to the invite address), and the lobby sends a guest to the phone route (`getGameRoute`). `PhoneClientEngine` then plays under the party's name and device id (`isPartyRoomCode`). A room without its key (new session) cannot be joined (`canInviteToRoom`): the score board shows the direct link until "Connect phones" renews it. A TV opened with the host's screen link shows the same invite: the host sends it (`HOST_SESSION_INFO.roomUrl`, #1278, [sync-protocol §4.3](sync-protocol.md#43-tv-control-network-screen)).

**Own room, hosted elsewhere**: while this device is in its room and another device hosts it (handover, takeover), Melodiq serves nobody under the code, also when opened from the hub (`useHostedElsewhere`), and "Connect phones" leaves the room to its host.

**Former codes** (`src/lib/webrtc/hostForwarding.ts`): Melodiq had a code of its own until #1268 (`MELODIQ_PARTY_ID`, now only read, `logic/hostCode.ts`). A device without a room code keeps it as its room code. Otherwise the host also announces the old one and answers there with `host_hello` `{partyId, movedTo}`; the phone or TV reopens its page with the new code. The same brings phones along when the host opens a room with another code, e.g. one it took over. Phones with an app from before #1268 ignore `movedTo` and connect after their app has updated.

**Invite address** (`src/lib/inviteOrigin.ts`): invite links of the lobby and Melodiq start with `shareOrigin()` or the address set in Settings > Connectivity > Advanced: network. Loopback addresses are never used from storage: older versions stored the default there, on Android `https://localhost`.

### TV app pairing room (#917)

The Nexumia app on an Android TV has no browser to open a screen URL in, so it gets the route over a short-lived WebRTC room (`src/lib/tvPairing.ts`). The TV start page (`/tv`, `TvStartScreen.tsx`) draws a 6-character code (alphabet without 0/O/1/I) and runs a plain `WebRTCHostManager` in the room `nexumia-tv-pair-<CODE>` (`useTvPairingReceiver.ts`). The host phone types or scans the code in "Show on TV" (`src/components/common/TvAppPairing.tsx`) and joins that room with `useWebRTCClient` (`useTvAppPairing.ts`). Both sides use only `DEFAULT_PUBLIC_TRACKERS` (`PAIRING_TRACKERS`): the TV app knows nothing of the host's tracker settings. The screen route itself still carries the game's own trackers (Melodiq `tracker=`).

| Message                       | Direction  | Meaning                                                                                                                   |
| ----------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| `tvpair.open` `{route}`       | phone → TV | open this screen route                                                                                                    |
| `tvpair.opened` / `.rejected` | TV → phone | the TV opens the route (after 400 ms, so the answer leaves first) / refused it: only `/games/…` routes with `role=screen` |

The phone gives up after 30 s without an answer (wrong code, TV app closed, trackers blocked). When the link drops before the answer, it reconnects within that time and sends `tvpair.open` again (#1461). The QR code on the TV holds the text `nexumia-tv:<CODE>` for the in-app scanner (`QRScannerDialog`), not a URL. Closing the scanner turns the camera off in any state, also while it is still starting (#1303). When the camera does not open, `cameraFailureOf` (`src/components/connection/cameraFailure.ts`) reads the browser's error name: `denied`, `missing` or `failed`, one sentence each, the raw error only in the console; the caller names another way with `withoutCamera` (invite link, TV code), and _Try again_ is offered unless there is no camera (#2455).

---

## 5. Signaling Tracker Orchestration & Companion Server Coexistence

The signaling infrastructure manages multiple trackers with distinct classifications and precedence rules:

1. **Self-Hosted Backend Tracker**: Resolved via `getSignalingUrl()` (`src/lib/webrtc/signalingSettings.ts`), in this order: an explicit custom signaling URL; the tracker **built into the companion server** (`ws(s)://<helper host>[:port]/signaling`, see below); the dedicated signaling microservice on port `8000` of the helper's host.
2. **Default Free Public Fallback Trackers**: Reliable public BitTorrent WebTorrent trackers (`wss://tracker.openwebtorrent.com`, `wss://tracker.webtorrent.dev`).
3. **Custom User Trackers**: Manually added by users in the Device Connection settings.

The host reads the resulting list with `useTrackerConfig`; code outside that hook uses `activeTrackerUrlsFromStorage(gameId)` (`src/lib/webrtc/storedTrackers.ts`), such as a Melodiq phone or TV opened without `?tracker=` (#1520). Never read the stored custom URLs as if they were the whole list.

### Tracker built into the companion server

The companion server serves the WebSocket tracker protocol itself on its HTTP port at `/signaling` (`server/src/core/signaling.ts`: `SignalingHub` routes announces, offers and answers; `attachSignaling` handles the `upgrade` requests). A reverse proxy or tunnel that exposes the server therefore exposes signaling too — no second port or certificate. The server pings every socket each 30 s (proxies such as Cloudflare close idle WebSockets after 100 s, which would silently take the host out of the swarm) and tells clients to re-announce every 60 s. It needs no token: like the standalone tracker it only passes offers and answers between peers that know the party code.

The server reports the path in `GET /api/info` (`signaling`). `detectHelperSignaling()` reads it (from `useTrackerConfig`, on mount and on settings events), stores `{ helperUrl, url }` in `STORAGE_KEYS.SIGNALING_DETECTED` (`galaxy_signaling_detected`) and fires `SIGNALING_DETECTED_EVENT`, so every `useTrackerConfig` instance re-reads the trackers. Without a server that was set up (`companionConnection()`) nothing is asked (#2598). An unreachable server keeps the last answer; a server without the field (older version) clears it and the port-`8000` rule applies again. A helper on `localhost` is not asked from a non-local page. The host's QR code carries the tracker URL, so phones need no detection.

### Coexistence and Default Activation Rules

- **No Backend Configured**: Free public trackers are **enabled by default** to ensure out-of-the-box phone connectivity without setup hurdles.
- **Backend Configured**: When a self-hosted signaling microservice or companion server is present, the self-hosted tracker is enabled by default, while free public trackers remain listed in the UI but are **deactivated by default**. This ensures local/private signaling takes precedence without leaking data to public trackers, while avoiding accidental tracker removal. Users can explicitly reactivate individual public fallback trackers at any time via the UI toggle switch.
- **Unreachable Backend**: A backend tracker the page cannot use counts as no backend (`usableBackendTrackerUrl` in `src/lib/webrtc/trackerLogic.ts`, applying `filterTrackerUrls`): `localhost`, `127.0.0.1` and any port-`8000` tracker are dropped on non-local pages. Without this, the default helper URL (`http://localhost:3000` → `ws://localhost:8000`) on the hosted https PWA disabled the public trackers and left the host with zero trackers, so phones could never join.
- **Preferences Persistence**: Explicit user overrides per tracker URL are persisted in `${gameId}_tracker_preferences` via `storage.ts`.

---

## 6. ICE / STUN Servers

All four peer constructions (tracker client and data peer in `WebRTCHostManager.ts`, tracker client in `useWebRTCClient.ts`, data peer in `clientCandidatePeer.ts`) take `iceServers: getIceServers()` from `src/lib/webrtc/iceServers.ts`.

- **Per device, not per party.** STUN only tells a device its own public address; host and phones may use different servers. Only the tracker (§5) has to be shared.
- **Built-in list** (`DEFAULT_STUN_SERVERS`): `stun:stun.cloudflare.com:3478` and `stun:global.stun.twilio.com:3478` enabled, `stun:stun.l.google.com:19302` listed but **disabled by default**.
- **Custom servers**: `stun:`/`stuns:` URLs (`isValidStunUrl`), enabled when added.
- **Persistence**: `STORAGE_KEYS.WEBRTC_STUN_CUSTOM_URLS` (`galaxy_stun_custom_urls`) and `WEBRTC_STUN_PREFERENCES` (`galaxy_stun_preferences`, explicit on/off per URL). Malformed stored values are ignored.
- **All disabled** → empty `iceServers`: only host candidates, so connections work on the same LAN only.
- **Nexumia relay (default on)**: phones off the host's Wi-Fi need a TURN relay. `src/lib/webrtc/turnRelay.ts` fetches short-lived Cloudflare TURN credentials from the hosted worker's `GET /api/turn` (`cloudflare/turn.ts`; base URL via `hostedApiOrigin()` in `src/lib/hostedApi.ts`, shared with the draw pot API so Capacitor and dev call the public site) and caches them in memory. Response `{ iceServers, expiresAt }` (`expiresAt` = ms epoch, TTL 4 h, at most 30 requests per minute and client, #1778). `prefetchTurnRelay()` keeps one request in flight, refreshes within 1 h of expiry and swallows errors; a running host checks every 10 minutes (`keepTurnRelayFresh()`) and reads the servers anew for each phone, so phones that join late get valid credentials; `awaitTurnRelay()` (max 3 s) runs before peers are created in `WebRTCHostManager.start()` and `useWebRTCClient.connect()`, so `getIceServers()` stays synchronous. Switch: `STORAGE_KEYS.WEBRTC_DEFAULT_RELAY` (`galaxy_default_relay`, boolean, default true), UI in `TurnServerSettings.tsx`. The user's own TURN (below) wins. Route answers 503 without worker secrets (then STUN only); see [deployment §2](deployment.md#2-web-spa) and the [privacy notice](privacy-notice.md).
- **Own TURN (optional, #652)**: off by default. One relay per device (`TurnServer`: `turn:`/`turns:` URL checked by `isValidTurnUrl`, username, credential) in `STORAGE_KEYS.WEBRTC_TURN_SERVER` (`galaxy_turn_server`); `getIceServers()` appends it via `withTurn`. UI: `TurnServerSettings.tsx` below the relay switch.
- **Settings UI**: `src/components/connection/StunServerSettings.tsx` (state in `useStunServerSettings.ts`, edits via `addCustomStunUrl` / `removeCustomStunUrl`) below the tracker list in `SignalingSettingsCard.tsx` (Settings > Connectivity > Advanced: network, collapsed and checked only once opened, `?highlight=signaling` opens it; the trackers are those of the Melodiq host, `useTrackerConfig('melodiq')`, and a running host follows a change at once). Both lists render through the shared `ServerUrlList.tsx`. Changes apply to new peer connections.
