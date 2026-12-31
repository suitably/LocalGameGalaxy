---
type: Task
title: 'Party rooms without a server (ADR-0014): remaining slices'
description: 'State of the QR-signaled WebRTC star for party rooms: what is merged (handshake codec, host and guest link, late-joiner state, relay, broker failover), what the scout found in the party sync code, and the open slices (transport switch, large messages, QR screens, relay by a participant, device tests).'
tags: [party, webrtc, qr, transport, sync, spec]
status: draft
generated:
  at: 2026-12-21T00:45:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-21T00:00:00Z
  method: 'Done slices: merged PRs and their tests, run in Chromium 158 on one machine. Findings: read-only scout of origin/main on 2026-12-21, line numbers from that state. Open slices are plans.'
sources:
  - '../adr/0014-serverless-room-handshake.md'
  - 'src/lib/webrtc/logic/compactSdp.ts'
  - 'src/lib/webrtc/qrLink/qrHostLink.ts'
  - 'src/lib/webrtc/qrLink/qrClientLink.ts'
  - 'src/modules/room-game/peerTransport.ts'
  - 'src/modules/room-game/roomTransport.ts'
  - 'src/modules/party/logic/universalPartyManager.ts'
  - 'src/modules/sync/useMultiChannelSync.ts'
---

# Party rooms without a server: remaining slices

Background and decisions: [ADR-0014](../adr/0014-serverless-room-handshake.md). No GitHub issues exist for these slices yet. Path A (listener in the host app) has its own file: [ROOM-LISTENER](ROOM-LISTENER.md).

## Done (merged)

| PR    | What                                                                                                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------- |
| #1094 | `src/lib/webrtc/logic/compactSdp.ts`: handshake packed into about 95 base64url characters.                                             |
| #1098 | `src/lib/webrtc/qrLink/`: `QrHostLink` (`createOffer`, `acceptAnswer`), `QrClientLink` (`answer`), no STUN, lost-connection detection. |
| #1100 | `peerTransport.ts`: last state per channel for phones that connect later (`onPeerConnected`), `relay` option.                          |
| #1097 | `MqttMailboxService`: all brokers at once (path C fallback works when one broker is blocked).                                          |

Also done: frames for large messages (`qrLink/chunking.ts`, #1108) and the star-aware room transport (`room-game/roomStar.ts`, `setRoomStar`): open slices 1 and 2 below. The lobby seam is done too (`party/logic/partyLobbyLink.ts`, open slice 3). The screens exist too (open slice 4): the host's invite QR carries an offer, the guest's lobby shows the answer code, the host scans it (`features/party/components/PartyDirectScan.tsx`, `PartyDirectLinkCard.tsx`). Run end to end in Chromium 158 with a fake camera and no reachable broker; not on phones. Not tested: phones, Firefox, Safari, a real Wi-Fi.

## Findings for the switch (scout, 2026-12-21)

- **Room games** have one switch point: `getRoomTransport()` / `setRoomTransportFactory` in `roomTransport.ts`. `hello` and `action` go guest → host, `state` and sealed `views` go host → all. Phone-to-phone traffic exists only in `useRoomEvents`: marker events (addressed with `to`) and help events (field `for`, read by all phones). So the host transport needs `relay: true`.
- **The lobby has no switch point.** `universalPartyManager.subscribeToParty` builds a `MultiChannelSyncCoordinator` with `mailbox: partyMailbox` (`universalPartyManager.ts`, about line 343). `partyMailbox` is also used directly in `usePartyRoomHealth.ts` (`reconnect`, `disconnectedSince`) and `PartyEncryptedRoomNotice.tsx` (`onLockedChannel`).
- **The lobby is a mesh.** Every device reads every device's messages; presence pings every 3 s feed `lastSeen` and host takeover (`checkHostTakeover`). Over the star this needs the relay, and host takeover cannot work: when the host is gone, the star is gone. Decide what the lobby shows then (see open questions).
- **Sender stamping.** _(done, #1150)_ The host overwrites `from` and `by` (marker and help events) with the sender's id (`stampSender`, `peerTransport.ts`). On the brokers every device can still send in another name.
- **Ids.** `QrClientLink` takes a `deviceId`; it must be the party player id (`universalPartyManager.getMyPlayerId()`), because the star routes `to` by it.
- **Markers to everyone** (found in #1150, not fixed): a marker with `to: 'all'` (`useRoomMarkers`) is treated as addressed to a peer named `all`, so over the star it reaches no other phone (`targetOf` in `roomMessages.ts`, `peerTransport.ts`).
- **Large messages.** Measured in #1150, see [Large room states](#large-room-states-measured-2026-12-21).
- **Other mailboxes in a party room.** Tabletop uses its own `lgg/tabletop` mailbox with the party room id (`useTabletopSync.ts`); GuessArt and Storyteller use their mailboxes for join links besides `useRoomReducer`. Done since: tabletop goes through `createStarAwareMailbox`. GuessArt's and Storyteller's own mailboxes serve only the "play over days" flow and join links, where players are not online together; they stay on the brokers by nature (ADR-0014, limits).

## Large room states (measured 2026-12-21)

The star sends one message in at most 256 frames of 16,000 characters, about 4.1 M characters (`qrLink/chunking.ts`). Each state change sends the whole state to every phone.

Method: `DrawingCanvas` in Chromium 159, pencil strokes of 40 mouse moves each, size of the submitted payload. The escaped size (as a string inside the state's JSON) is about 3 % larger. A finger on a real screen may give more points per stroke (**Unverified**).

| Drawing     | Points | Characters in the state |
| ----------- | ------ | ----------------------- |
| 10 strokes  | 415    | 26 k                    |
| 40 strokes  | 1,675  | 95 k                    |
| 150 strokes | 6,282  | 350 k                   |

Until #1229, Gartic Phone kept all drawings in the state: N players give N × floor(N/2) drawings by the last round. Calculated from the table:

| Players (drawings) | 40 strokes each | 150 strokes each |
| ------------------ | --------------- | ---------------- |
| 4 (8)              | 0.8 M           | 2.8 M            |
| 6 (18)             | 1.7 M           | **6.3 M**        |
| 8 (32)             | 3.0 M           | **11 M**         |
| 10 (50)            | **4.8 M**       | **17 M**         |

So a Gartic Phone state can exceed the limit. The canvas also offers Excalidraw's image tool; an inserted photo travels as base64 inside the drawing and can exceed it alone. GuessArt keeps one drawing (the active round), so only a picture brings it near the limit (**Unverified**: no picture measured).

Time over a data channel (`sendJson` to `createMessageReader`, two peers in one Chromium, no real Wi-Fi): 0.1 M 2 ms, 1 M 22 ms, 2 M 40 ms, 4 M 76 ms. Sending 4 M messages back to back throws `OperationError` at the fifth (send buffer full); `sendJson` reports that as `refused`.

Decision: the limit stays. A refused message shows a notice (`party.status.tooLarge`, `usePartyRoomHealth`) in the lobby, Gartic Phone, GuessArt, Imposter and Werewolf. Gartic Phone sends its drawings by reference since #1229 (`roomBlobs.ts`, [sync-protocol](../tech/sync-protocol.md)): the state holds only names, and each drawing travels on its own, in parts, so the sizes above no longer apply to it. GuessArt still keeps its one drawing in the state.

## Open slices (one PR each, in this order)

1. _(done, #1108)_ **Chunking for large messages** in `src/lib/webrtc/qrLink/` (split above a safe size, reassemble, tests). Before any game runs on the star, or Gartic Phone breaks silently.
2. _(done)_ **Room link registry and switch for room games.** A small registry in `src/modules/room-game/` (room id → host link or guest link). The factory behind `getRoomTransport()` returns: guest with an open link → `createClientPeerTransport`; host with a link → a transport that publishes to the star (`relay: true`, `selfId`) **and** to the existing BroadcastChannel + MQTT transport, and forwards between the two, so QR guests and broker guests can share a room (ADR-0014 path C as fallback); otherwise today's transport. Tests with `createMemoryTransport` and the fake peers. Watch for duplicates when a guest has both a link and a broker.
3. _(done)_ **Lobby seam.** Give `MultiChannelSyncCoordinator` the same choice (an adapter with the mailbox's `publish` / `subscribe` over the room transport of slice 2), and make `usePartyRoomHealth` treat an open link as "connected".
4. _(done; run end to end in Chromium only)_ **Screens:** offer QR in the host's invite block (`ShareLinkBlock.tsx`), answer QR page for the guest, host scanner (`QRScannerDialog.tsx`). Strings in `de` and `en`.
5. _(done; run end to end in Chromium only)_ **"Add a player" on a participant's phone** (the participant relays offer and answer over its channel).
6. _(done: notice above a running game when the direct link is lost and no broker answers; the browser asks before the host leaves the page while direct guests are connected)_ **Reconnect screens** for a guest that lost its link, and a leave warning on the host.
7. **Device run** (Android Chrome, iOS Safari, Firefox; home Wi-Fi and phone hotspot), written up in `docs/reports/`.
8. _(done, #1229)_ **Drawings by reference**: Gartic Phone sends each drawing once and the state only names it.

## Decided (maintainer, 2026-12-21)

- Host gone in a QR-linked room: no takeover, guests see "Waiting for the host to reconnect …". Rooms with a standby host differ since #1146 ([TWO-HOSTS](TWO-HOSTS.md) slice 4).
- Mixed rooms: the host also publishes to the brokers while online and forwards between star and brokers (slice 2 as written).
