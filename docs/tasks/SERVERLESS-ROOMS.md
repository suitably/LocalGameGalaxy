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
  at: 2026-12-21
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

Background and decisions: [ADR-0014](../adr/0014-serverless-room-handshake.md). No GitHub issues exist for these slices yet. Path A (listener in the host app) is not part of this file: its spike is done ([report](../reports/2026-12-20-webrtc-direct-listener-spike.md)); the maintainer chose the pion (Go) helper, Linux first (ADR-0014 status).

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
- **Sender stamping.** The host stamps `from` only when the message has a `from` field. Marker and help events use `by`, so they are not stamped.
- **Ids.** `QrClientLink` takes a `deviceId`; it must be the party player id (`universalPartyManager.getMyPlayerId()`), because the star routes `to` by it.
- **Large messages.** `sendJson` does not send more than 65,536 characters. Gartic Phone keeps every drawing as Excalidraw JSON in the room state (`garticphone/types.ts`, `content`) and runs on `useRoomReducer`; GuessArt is a second suspect (**Unverified**). Not measured.
- **Other mailboxes in a party room.** Tabletop uses its own `lgg/tabletop` mailbox with the party room id (`useTabletopSync.ts`); GuessArt and Storyteller use their mailboxes for join links besides `useRoomReducer`. Done since: tabletop goes through `createStarAwareMailbox`. GuessArt's and Storyteller's own mailboxes serve only the "play over days" flow and join links, where players are not online together; they stay on the brokers by nature (ADR-0014, limits).

## Open slices (one PR each, in this order)

1. _(done, #1108)_ **Chunking for large messages** in `src/lib/webrtc/qrLink/` (split above a safe size, reassemble, tests). Before any game runs on the star, or Gartic Phone breaks silently.
2. _(done)_ **Room link registry and switch for room games.** A small registry in `src/modules/room-game/` (room id → host link or guest link). The factory behind `getRoomTransport()` returns: guest with an open link → `createClientPeerTransport`; host with a link → a transport that publishes to the star (`relay: true`, `selfId`) **and** to the existing BroadcastChannel + MQTT transport, and forwards between the two, so QR guests and broker guests can share a room (ADR-0014 path C as fallback); otherwise today's transport. Tests with `createMemoryTransport` and the fake peers. Watch for duplicates when a guest has both a link and a broker.
3. _(done)_ **Lobby seam.** Give `MultiChannelSyncCoordinator` the same choice (an adapter with the mailbox's `publish` / `subscribe` over the room transport of slice 2), and make `usePartyRoomHealth` treat an open link as "connected".
4. _(done; run end to end in Chromium only)_ **Screens:** offer QR in the host's invite block (`ShareLinkBlock.tsx`), answer QR page for the guest, host scanner (`QRScannerDialog.tsx`). Strings in `de` and `en`.
5. _(done; run end to end in Chromium only)_ **"Add a player" on a participant's phone** (the participant relays offer and answer over its channel).
6. _(done: notice above a running game when the direct link is lost and no broker answers; the browser asks before the host leaves the page while direct guests are connected)_ **Reconnect screens** for a guest that lost its link, and a leave warning on the host.
7. **Device run** (Android Chrome, iOS Safari, Firefox; home Wi-Fi and phone hotspot), written up in `docs/reports/`.

## Decided (maintainer, 2026-12-21)

- Host gone in a QR-linked room: no takeover, guests see "Waiting for the host to reconnect …".
- Mixed rooms: the host also publishes to the brokers while online and forwards between star and brokers (slice 2 as written).
