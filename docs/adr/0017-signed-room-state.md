---
type: ADR
title: 'ADR-0017: Signed room state and presence — who may host, and who may say so'
description: 'Room state and presence pings of a party room are signed with an ECDSA key that belongs to the device key of ADR-0015 §5. Only the host states the room; a handover is signed by the current host; a takeover counts only on a device that has itself stopped hearing the host. Unsigned messages are never applied. Decides #1258 (Q48).'
resource: src/modules/party/logic/universalPartyManager.ts
tags: [adr, party, security, host, handover, takeover, presence, signature, stammtisch, tabletop]
status: active
generated:
  at: 2026-12-22T20:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-22
  method: 'Sections 1 to 6 compared with partyWire.ts, hostWatch.ts, hostClaims.ts and universalPartyManager.ts; each attack of the Context on room state and presence has a test in partyAttacks.manager.test.ts that fails on the code before. Sections 2 (fingerprint) and 8 are not built yet. The behaviour before was read in universalPartyManager.ts, partyRoster.ts, partySession.ts, partyDeviceKeys.ts, src/modules/room-game/sealed/, useTabletopSync.ts and privateHandChannel.ts. Signature size and time measured once with Node 24 on a desktop CPU, not on a phone.'
sources:
  - '0015-two-host-devices.md'
  - '../tasks/HOST-STATE-MIRROR.md'
  - 'src/modules/party/logic/universalPartyManager.ts'
  - 'src/modules/party/logic/partyDeviceKeys.ts'
  - 'src/games/tabletop/hooks/useTabletopSync.ts'
---

# ADR-0017: Signed room state and presence

## Status

**Accepted** 2026-12-22. The maintainer delegated the decisions of [#1258](https://github.com/suitably/LocalGameGalaxy/issues/1258) to the agent ("by best practice"). Slices 1 to 3 are built; each slice below corrects this ADR where the code disagrees. It extends [ADR-0015 §5](0015-two-host-devices.md#5-a-device-is-known-by-its-key) and replaces its rejection of signatures.

## Context

Since #1228 a device is known by its key, but only the boxes of games with secrets use it. Room state (`PartyRoomState`) and presence (`PARTY_PRESENCE`) only claim a sender. Everyone in the room holds the room key, so end-to-end encryption does not help against a member with a modified client, who can today:

- publish a state with their own `hostId` and a higher `hostEpoch`. The host steps down, the running game ends, the guests follow the new host;
- publish a state that starts or ends a game, removes a player or renames one, without claiming to be host;
- ping as somebody else, so an absent player or a lost host looks present;
- announce any key for a seat of the free Spieltisch and receive that hand;
- cause the notices "device not recognized" and "another app version" on other devices.

## Decision

### 1. ECDSA signatures, with a signing key that belongs to the device key

Room state and presence go to everybody, are passed on by others (the retained copy on the broker, the star's replay) and must stay checkable for a device that arrives later. That needs a signature:

|                                  | ECDH boxes (existing key)                       | ECDSA P-256 signature        |
| -------------------------------- | ----------------------------------------------- | ---------------------------- |
| One message for 12 devices       | 11 boxes of about 100 characters                | one signature, 86 characters |
| Device the sender does not know  | nothing it can check                            | can check                    |
| TV that announces no key         | nothing it can check                            | can check                    |
| Handover shown to a third device | not possible, a box convinces only its receiver | possible                     |

WebCrypto refuses to sign with an ECDH key, and the stored private keys cannot be exported, so signing needs a second key pair. It is **not a second identity**: it is stored in the same record (`lgg_device_keys`), and the key book (`partyDeviceKeys.ts`) keeps it as an attribute of the same device.

- **First contact:** a device announces both public keys in one signed message, and they are kept together (trust on first use, as before).
- **The device key is known, the signing key is not, or another one is announced:** the message does not count. The device asks, and the owner answers with a box (existing ECDH key) that names its signing key. Only the real device can make that box. So keys saved for a Stammtisch before this change stay valid, and nobody can add their own signing key to a member's public device key. The last signing key the device vouched for counts; the box carries a time, so an old one sent again changes nothing.
- **Another device key:** as before, a person decides (`PartyDeviceNotice`), and the device code still covers the device key.

### 2. What is signed

Every party message carries `proof: { by, seal, sign, at, sig }`: player id, both public keys, a counter and the signature over a fixed label, the message kind and the canonical JSON (sorted keys) of the whole message including `roomId`. The message itself stays readable for older apps.

- **Only the host states the room.** Guests no longer publish a room state. What a guest may say about itself travels in its own ping: name, watching, help grant, `hostJoin`, leaving the room, and the name when it saves the room as a Stammtisch. A state counts only if its signer is the host it names, or the host before it in a handover. `launchGame`, `returnToLobby`, removing and seats are host-only.
- **A ping speaks only for its signer**, and says which host (`id`, `hostEpoch`) that device follows.
- **The host's state names the device it knows for each player** (a short fingerprint). Only this signed word makes a device show "the host does not recognize this device".

### 3. Replay protection

- `roomId` is inside the signature.
- `at` is a counter per device and message kind: its clock, but always higher than the last one. A receiver takes only a higher one. An unchanged state is sent again with the same signature and is not checked twice.
- `hostEpoch` rises with each host change, as before. A new room starts at its creation time in seconds instead of 0, so an old recording from the same room code is always lower.
- **Limit:** a device that has just arrived has no last counter, so a member can replay recorded pings to it and make an absent player look present there. It gains neither the role nor secrets by this. Checking against the wall clock would lock out phones with a wrong clock.

### 4. Who may become host

**Handover:** a state with the next `hostEpoch`, naming the new host, signed by the current one. Accepted at once.

**Takeover:** no message can prove that a device is gone, and whoever claims it is the one who profits. So the claim is signed by the claimant, but the evidence is **what each receiving device observed itself**. It follows the claim only if one of these holds:

1. the old host's own signed ping says that it follows another host, or that it left;
2. this device heard no signed ping of the old host for `HOST_TIMEOUT_MS` (20 s) while it heard others. After this device's own outage the time starts again. On a device that has just opened the room and never heard that host, 10 s are enough, so a Stammtisch evening does not wait long.

Until then the claim is held, and the device keeps following the host it knows. Consequences:

- **A member cannot take the room from a host that is there.**
- **The backup the host named** (`standby` in the state the host signed) goes first: while it is heard, a claim by anybody else is held for another 20 s. Without a named backup the order of `rankHosts` applies as before, because otherwise closing the host's tab would end every room without a backup.
- **Two claims at the same time:** within 20 s the better-ranked one wins, later the first one stays.
- **The old host itself** steps down only if it knows that it was away: its page was suspended or heard nobody for 20 s, and the claimant was in the room before that. A quick reload is not enough. Hearing nobody counts only if at least two others had been here: with one, that one may have been away, and only its word would say otherwise. Otherwise it goes on hosting.
- **A device that took over by mistake** (only it stopped hearing the host) hands the room back when the old host still says, 10 s after the takeover, that it hosts. The others need no decision then.
- **When devices disagree** (a claim is held for more than 30 s because the host is still heard), the person sees who claims the room and decides, with "stay" as the default. A majority vote is no option: a member can invent players. The answer is remembered for that device.

**Stammtisch:** the members' keys saved on a device decide who is who, including the signing key once it is proven. An unknown device is not a member, and what the host decided about a device is still not adopted by the others (ADR-0015 §5). "Take over hosting" is offered only while the host is away; a host who is there hands over.

### 5. Unsigned or badly signed messages, and older apps

- **An unsigned party message is never applied** on a device with WebCrypto. There is no compatibility mode and no switch, so there is nothing to downgrade to. Encrypted rooms cannot be opened without WebCrypto anyway ([ADR-0016](0016-one-web-origin.md)). Only a page without it, in a room without a key, works unproven as before.
- **A bad signature, an old counter or a foreign signing key:** dropped without a notice. A notice would be a tool for the attacker.
- **An older app:** its player does not join, and the others see "<name>'s app is older; reload the page there". An unsigned message can be forged, so the note appears only for ids that never signed in this room, never replaces anything, and goes away 90 s after the last such message (a hidden tab may send only once a minute). A new app in a room whose host has an older one shows the same note and waits.
- The update reaches a device with the next page load (service worker), so mixed rooms last minutes.

### 6. Screens

A TV (`role=screen`, or any page that is no player) announces nothing and signs nothing. It checks the host's signatures like a guest, with the first host key it hears, and never claims the room. The public table of sealed games stays unproven there (ADR-0015 §5).

### 7. Cost

- 64 bytes of signature, about 86 characters; the whole `proof` is about 330 characters. The ping grows from about 350 to about 700 characters every 3 s per device.
- Signing took 0.13 ms and checking 0.21 ms for 4,000 characters (Node 24, desktop). **Unverified:** phones, expected in the low milliseconds. With 12 players a device checks about 4 pings per second.
- The state is signed once per change, although the host repeats it as an answer to pings.

### 8. The free Spieltisch

It uses the same keys and signatures. The host seals a hand for the device it knows for the player in that seat, never for an announced key. Intents, snapshots, deltas and "back to lobby" are signed; the host takes the seat from its roster by signer, and a guest follows only the room's host or, during a host change, the one before.

## Out of scope

- **First contact.** Whoever announces a key for an id first is that player, and a device that has just opened the room for the first time follows the first host it hears, also one a member made up on the broker. An invite link could name the host's key, but links and printed codes outlive hosts.
- **What a host may do.** Whoever hosts sees everything, decides the game and can lie about it.
- **Games without secrets** (dice, drawing) on the shared room engine: their game messages still only claim a sender (`roomPeer.ts`). A member can disturb such a game without being host. Noted in [open questions](../open-questions.md).
- **Flooding, and closing connections on the star.** A member can always disturb a room; removing them and a new room key are the answer.
- Players on pages without WebCrypto, Melodiq's phone connection (own WebRTC pairing), and the "played tonight" list.

## Alternatives considered

- **Boxes for every receiver instead of signatures:** no second key pair, but see the table in 1.
- **A list of successors signed by the host, or a chain of certificates per host change:** every present member would be on the list, so it proves nothing about the host being gone, and the chain grows with every Stammtisch evening. Rejected.
- **Only the named backup may take over:** rooms without one would end with their host's tab. Rejected.
- **Accepting unsigned messages with a warning:** then the attacker sends unsigned messages. Rejected.

## Consequences

- A guest who wants to change something for everybody needs the host; a room without a host cannot start a game until the takeover (20 s).
- A device that opens a Stammtisch after the host changed on an earlier evening waits up to 10 s before it follows the new host.
- `mergeIncomingState` gets only states whose signer was accepted; `resolveHostId` no longer decides by epoch alone.
- Rooms with mixed app versions do not work until all devices have reloaded.

## Slices

1. This ADR. 2. Pure logic with tests: signing key, signature, key book, host claims. 3. Party manager, with a test for each attack above. 4. Free Spieltisch. 5. Notices. 6. Review leftovers of #1257.
