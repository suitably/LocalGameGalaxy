---
type: Task
title: "Melodiq phones on the room's star: design"
description: "How Melodiq phones pair and send their microphone pitch over the party room's direct connection instead of a tracker: decisions, measurements, parts, and what is still open."
tags: [melodiq, webrtc, transport, party, listener, spec]
status: stable
generated:
  at: 2026-12-22T00:00:00Z
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-22T00:00:00Z
  method: 'Unit tests; one run in headless Chromium against the built companion server and the real room listener (see Verification). No phone and no real Wi-Fi.'
sources:
  - 'src/lib/webrtc/logic/lineLink.ts'
  - 'src/modules/room-game/starLines.ts'
  - 'src/games/melodiq/hooks/usePhoneConnection.ts'
  - 'src/games/melodiq/hooks/useStarPhones.ts'
---

# Melodiq phones on the room's star

Issue #1143, slice 9 of [ROOM-LISTENER](ROOM-LISTENER.md), open point 4 of [ADR-0014](../adr/0014-serverless-room-handshake.md). Before, phones found the host through a WebRTC tracker, so without internet or a local tracker they could not join as microphones or remotes, although the party room itself works without any server.

## Measurements

Phones have sent no audio since #882: they detect the pitch themselves and send it as JSON (`logic/pitchFrames.ts`). One singing phone sends 10 messages per second of about 320 bytes (3 detections each).

Echo round trip of these messages, phone page to host page and back, 150 messages each, headless Chromium, all on one machine:

| Connection                                  | Median | 95 % | 99 % |
| ------------------------------------------- | ------ | ---- | ---- |
| Through the listener (path A)               | 1.7 ms | 2.6  | 4.1  |
| Data channel between both browsers (path B) | 1.4 ms | 2.0  | 3.6  |

This shows the cost of the extra hop on an idle connection, not the delay on a real Wi-Fi or next to other traffic.

## Decisions

| Question              | Decision                                                                                 | Reason                                                                                                                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What phones send      | Pitch data as text, unchanged                                                            | 3 kB/s per singer; far below the listener's limits                                                                                                                                                       |
| Extra hop on path A   | Accepted                                                                                 | 0.3 ms round trip. The host corrects each pitch by half the measured round trip, so a constant delay does not shift the score (varying delay does, see Limits)                                           |
| Extend the listener   | No (no binary frames, no unreliable channel, no second peer connection)                  | Nothing to gain at these sizes, and one star per room stays the only direct transport. An unordered channel would help only with packet loss; whether that matters is for the device test                |
| Tracker               | Stays, as fallback                                                                       | Standalone Melodiq has no party room, guests outside the Wi-Fi have no star, and a browser host loses its star on reload                                                                                 |
| How it joins the star | Melodiq's existing protocol runs over the star in its own envelope, not as room messages | Pitch and song requests are between host and one phone and must not be relayed or kept for late joiners. The host manager treats such a phone like any other, so queue, roles and scoring did not change |

## Parts

- `roomStar.ts` `followRoomStar`, `starLines.ts`: a game's own lines over the current star, also after a reload or host handover.
- `lineLink.ts`: pairing and goodbye without a channel of its own (`serveLinkedPhones`, `connectLinkedHost`); `WebRTCHostManager.serveLink` adds the phones.
- `usePhoneConnection.ts` with `logic/phonePath.ts` (phone: star first, tracker after 4 s without a host), `useStarPhones.ts` (host).
- `useLobbyDirectJoin.ts`: the QR codes inside Melodiq carry the listener's join data in a lobby room.

Messages: [sync-protocol §4.1](../tech/sync-protocol.md#41-signaling-handshake-tracker-peer-srclibwebrtc).

## Limits

- **Late frames.** The host dates a frame `arrival - round trip / 2 - dt`, and `dt` only covers capture to send. A frame held up on the way (a retransmission on the reliable channel) therefore counts as sung later than it was.
- **Round trip.** Pings share the channel with large host-to-phone messages. One delayed ping raises the smoothed round trip and dates the following frames too early until later pings correct it. The tracker connection has the same two limits. If the device test shows them: use the minimum of recent round trips, or send the phone's own timestamps.
- **Trust.** On the star the host takes the device id from the connection. A device on the tracker can still claim any device id and replace a star phone, and on the star anyone with the room key can claim another player's id in the listener's hello. Both were possible before.

## Verification

2026-12-22, headless Chromium, built companion server with the real listener, brokers and public trackers unreachable, a fake microphone playing 220 Hz.

- Lobby to Melodiq, phone reload, host reload: the phone is connected each time (within 4 s) and opened no tracker socket.
- The phone joined a running song; all 104 pitch messages reached the host over the listener and the host scored them.
- A second phone without a star joined the same host over the local tracker.

## Open

- **Real devices** (owner): delay and scoring on a real Wi-Fi with Android Chrome and iOS Safari, several singers at once, one phone loading the library while another sings, weak Wi-Fi, path B with a browser host.
- **Network TV screen**: it is no party guest, so it has neither the room key nor join data and still needs the tracker (`useTvScreenLink.ts`). It also gets song files in chunks, which the listener would have to carry.
