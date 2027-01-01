---
type: Architecture Decision Record
title: 'ADR-0009: End-to-end encrypted MQTT room payloads, key in the invite link'
description: 'Every MQTT mailbox payload of a room or "play over days" game is AES-GCM-256 encrypted with a key the host creates and shares only in the invite link #fragment; only last-state messages are retained; every other message is numbered and carried out once; without the key a device neither sends nor takes anything.'
resource: src/modules/sync/roomCrypto.ts
tags: [adr, sync, mqtt, privacy, encryption, party]
status: stable
generated:
  at: 2026-11-22T12:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2027-01-01T00:00:00Z
  method: 'Implemented with #662; read src/modules/sync/{MqttMailboxService,roomCrypto,roomKeys}.ts, src/modules/party/logic/{partyMailbox,partyRoutes,universalPartyManager}.ts, src/modules/room-game/roomTransport.ts, src/modules/sharing/{sessionLink,useSessionSharing,useGameJoinUrl}.ts, src/components/connection/connectionUrl.ts; unit tests with a fake broker (`src/modules/sync/testing/fakeMqttBroker.ts`)'
sources:
  - 'src/modules/sync/roomCrypto.ts'
  - 'src/modules/sync/roomKeys.ts'
  - 'src/modules/sync/MqttMailboxService.ts'
  - 'src/modules/sync/messageNumbers.ts'
  - 'docs/tech/sync-protocol.md'
  - 'docs/tech/privacy-notice.md'
---

# ADR-0009: End-to-end encrypted MQTT room payloads, key in the invite link

## Status

Accepted 2026-11-22. Maintainer decision 2026-11-07 on #662 (encrypt every payload end to end with Web Crypto AES-GCM; the host's key travels only in the invite link's `#fragment`; drop `retain` where not needed). The two open points of the issue were decided by best practice and are recorded below (decisions 4 and 5).

## Context

- `MqttMailboxService` sent party rosters, room-game state, drawings and stories as plain (LZ-compressed) JSON to public brokers (`broker.hivemq.com`, `test.mosquitto.org`) with `retain: true` on every message. Anyone who knew or guessed a topic could read it, and the brokers kept the last message per topic.
- Devices join through links and QR codes: the party lobby invite `#/party?room=<CODE>` (`buildPartyShareUrl`, Gartic Phone share dialog, `buildDeviceConnectionUrl` lobby links for Melodiq phones) and the "Play over days" player links of GuessArt and Storyteller (`buildSessionLink`). A URL fragment is never sent to a web server.
- There is no "type a room code" join screen for guests; a code can still be typed into the URL (`/party?room=<CODE>`), and old links and old clients exist.

## Decision

1. **Envelope.** A channel with a room key is published as `{"v":1,"iv":"<base64 12 bytes>","ct":"<base64 AES-GCM-256 ciphertext + tag>"}` (`roomCrypto.ts`). The plaintext inside is the unchanged wire string (mailbox envelope JSON or its `LZ:` compression). Keys are 256-bit random, base64url (43 characters), imported non-extractable. Messages that are not an envelope of a known version, or fail to decrypt, are ignored; a keyed channel ignores plaintext.
2. **Key creation and transport.** The party host creates the key in `createParty` (session storage `galaxy_room_key_<ROOM>`, a reload keeps it); a "Play over days" game gets one at creation or when it is shared (local storage `galaxy_room_key_<gameId>`, the game spans days). Every invite link carries it as `key=` inside the fragment; `captureInviteKey()` stores it on the joining device and reads the key only from the fragment, never from the query string. Push / ntfy deep links carry no key (they pass third-party servers; the device already has the key).
3. **Scope.** All five mailboxes use it: `lgg/party` (`party_<room>`), `lgg/room` (the room of `getRoomTransport(roomId)`), `lgg/tabletop` (room code), `lgg/ga` and `lgg/storyteller/v1` (game id).
4. **No key, no messages (open point 1; the one-release transition ended 2027-01-01, #2520).** A channel without a key neither publishes nor takes anything: `publish` answers `false` at once and keeps nothing for later, and plaintext is ignored on every channel. Until then a room without a key (old link, old host) fell back to plaintext. New rooms and new games always have a key. What can still be without one is a "Play over days" game from before #662 that nobody shared since, or a device that opened a link without `key=`. Such a game says so on its screen (`ShareAgainNotice`): the host is led to the share dialog, which makes the key and publishes the state again, the others are told to ask the host for a new link. Only the host is led there, because two players who send each other a link at the same time would end up with each other's key. The stored game and its moves stay as they are, also moves the other device has not got: it gets them once both have the key.
5. **`retain` (open point 2).** Retained only where a late joiner needs the last state, and then encrypted: party room state, room-game `{kind: 'state'}`, GuessArt and Storyteller snapshots (a short QR link loads the game from it). Not retained: presence pings, room `hello` / `action`, every `_live` event, all tabletop traffic (a seat asks the host for a snapshot).
6. **Typed room code.** A device that joins an encrypted room without the key (typed code, link without `key=`) cannot read or write it; when it hears an encrypted message on the party channel the lobby shows a hint (`PartyEncryptedRoomNotice`, `party.encrypted_room_hint`) to open the host's invite link or scan the QR code. The host shares the key only via link / QR; the room code alone is not a credential. _(Since #1284 the lobby does not wait for a message: a guest without a key sees the hint at once, and only it. "Join a room" takes the QR code or the invite link and refuses a code.)_
7. **A recorded message cannot be repeated (added 2026-12-27, #2194).** The encryption proves that a message was made with the key, not that it is new, and anyone may subscribe at a public broker, record a move and send it again. Every message that is not retained therefore carries a number inside the encryption, counted per sender and channel, and is carried out once; receivers keep the highest number per sender in local storage, so that a host's reload does not forget it ([sync protocol](../tech/sync-protocol.md)). Messages without a number came from versions before 1.7.0 and were accepted for that one release; since #2225 they are dropped unless the mailbox retains them. One exception, `takesUnnumbered` on `lgg/party`: the unsigned presence ping of such a version, which is never applied ([ADR-0017](0017-signed-room-state.md)) and only makes the lobby name the player whose app is too old. No timestamp is compared: a phone with a wrong clock would lose its moves without a word. What remains: a device that never heard a sender (one that joined later and then becomes the host, or cleared its storage) can be sent that sender's old messages, once each; so can one that missed a message, until it hears a newer one of that sender and for 2 minutes after. Strangers can also still flood a topic.

## Alternatives considered

- **Key derived from the room code** (e.g. PBKDF2 of the code): no link change, but six-character codes are guessable, so it would hide nothing from someone scanning topics. Rejected.
- **Encryption only on the companion server or a private broker**: needs infrastructure, does not cover the public-broker default. Rejected.
- **Hard cut without transition**: breaks running rooms and every old link the day the release ships. Rejected in favour of one transition release.
- **Key in local storage for party rooms**: would let the key outlive the party; session storage matches the host role (`PARTY_HOST_ID` is session-scoped too).
- **Against repeated messages (#2194): refusing old timestamps**, with a tolerance of some minutes: needs no storage, but a repeat within the tolerance works after a reload and a wrong clock shuts a player out. **A run id of the host that every action names**: every protocol on the mailbox would need it, and a move sent while the host reloads would be lost.

## Consequences

**Positive**: brokers see only ciphertext, topic names, timing and IP addresses; retained data shrinks to one encrypted last state per topic; no new dependency (Web Crypto).

**Negative**: invite links are 48 characters longer; a device that lost the link (new tab of a guest, cleared storage) must open it again; "Play over days" games created before this release get a key when shared again, so guests holding an old link need a fresh one, and until then nothing is exchanged (#2520); topic names (room code, game id) and message timing stay visible; what an older version left at a broker in plaintext stays there until the game is shared again and its state replaced.

**Follow-up**: consider hashing topic names so room codes are not visible to brokers.
