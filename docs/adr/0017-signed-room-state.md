---
type: ADR
title: 'ADR-0017: Signed room state and presence — who may host, and who may say so'
description: 'Room state and presence pings of a party room are signed with an ECDSA key of the open page, for which the device key of ADR-0015 §5 vouches. Only the host states the room; a handover is signed by the current host; a takeover counts only on a device that has itself stopped hearing the host. Unsigned messages are never applied. Decides #1258 (Q48).'
resource: src/modules/party/logic/universalPartyManager.ts
tags: [adr, party, security, host, handover, takeover, presence, signature, stammtisch, tabletop]
status: active
generated:
  at: 2026-12-22T20:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-22
  method: 'Sections 1 to 6 compared with signingKeys.ts, partyWire.ts, hostClaims.ts, hostWatch.ts and universalPartyManager.ts; the attacks of the Context on room state and presence have tests in partyAttacks.manager.test.ts, the changes of the host in hostChange.manager.test.ts. The fingerprint of section 2 and section 8 are not built yet. Signature size and time measured once with Node 24 on a desktop CPU, not on a phone.'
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

Four defaults wait for the maintainer's word and are built so that they are easy to change: a contested host shows a line with an action, not a dialog (§4); an older app is shut out with a note (§5); invite links carry no key of the host (out of scope); a host phone that is silent for 20 s can lose the room to the named backup first, then to others (§4).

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

WebCrypto refuses to sign with an ECDH key, and the stored private keys cannot be exported, so signing needs a second key pair. It is **not a second identity** and is never stored: each page makes a new one when it enters a room, and the device key vouches for it.

- **A signature alone proves nothing about the player.** Anyone can name a victim's public device key next to their own signing key. So a message counts only once the device key has vouched for the signing key, also on first contact:
  1. The receiver keeps the message aside and asks: `PARTY_KEY_ASK { from, to, seal, sign, nonce }`, with its own public device key, the signing key in question and a new random value.
  2. The owner answers only for the signing key of its own page: `PARTY_KEY_PROOF` with a box (ECDH of the two device keys, as in `deviceSeals.ts`) that holds the random value, the signing key and its last counters. The box also names room, sender and receiver.
  3. The receiver opens it with the device key the message named, and then judges the message it kept.
- **Trust on first use covers the device key only.** The key book (`partyDeviceKeys.ts`) learns a device key when its owner proved it this way, not when somebody mentions it.
- **The box is also a sign of life.** It repeats a random value of this very page, so a device that is gone cannot pass it, and recordings of it are worth nothing on a page that was just opened or reloaded.
- **A new box always counts**, because the device key is the root. A page that reloads has a new signing key and is asked again; nothing can be locked out by losing one. A device may have several pages open; each has its own key, and the counters are kept per signing key. Nothing changes in the stored records, so a tab with an older app cannot destroy anything.
- **Another device key** for a known player: as before, a person decides (`PartyDeviceNotice`), and the device code still covers the device key.
- **A page without a party player** (TV) asks in the same way. The key it asks with belongs to nobody the others know, which does not matter: the answer holds nothing secret.

### 2. What is signed

Every party message except the two above carries `proof: { by, seal, sign, at, sig }`. The signature covers a fixed label, the message kind, the canonical JSON (sorted keys, without `undefined` fields) of the whole message including `roomId`, and `by`, `seal`, `sign` and `at`. The message itself stays readable for older apps. `proof` is taken off before a state is merged.

- **Only the host states the room.** Guests no longer publish a room state. What a guest may say about itself travels in its own ping: name, watching, help grant, `hostJoin`, leaving the room, and the name when it saves the room as a Stammtisch. A state counts only if its signer is the host it names, or the host before it in a handover. `launchGame`, `returnToLobby`, removing and seats are host-only.
- **A ping speaks only for its signer**, and says which host (`id`, `hostEpoch`) that device follows.
- **The host's state names the device it knows for each player** (a short fingerprint). Only this signed word makes a device show "the host does not recognize this device".

### 3. Replay protection

- `roomId` is inside the signature.
- `at` counts up within one page, separately for states and pings. A receiver takes only a higher one. It starts from the counters in the box, so a recording from before it asked is refused as well.
- No clock is involved, and nothing has to survive a reload: a new page has a new signing key, and the old one no longer counts.
- An unchanged state is sent again with the same signature and is not checked twice.
- `hostEpoch` rises by exactly one in a handover. A takeover may skip some, because a device can miss changes, but at most 1,000 above what the receiver knows or the current time in seconds. A new room starts at its creation time in seconds.

### 4. Who may become host

**Handover:** a state with the next `hostEpoch`, naming the new host, signed by the current one. Accepted at once, but only by a device that already follows the signer: a newcomer cannot know whether the signer was the host, and waits for the new host itself.

**Takeover:** no message can prove that a device is gone, and whoever claims it is the one who profits. So the claim is signed by the claimant, but the evidence is **what each receiving device observed itself**. It follows the claim only if one of these holds:

1. the old host's own live ping says that it follows exactly this claimant at exactly this `hostEpoch`, or that it left the room at the epoch this device knows;
2. this device heard no signed ping of the old host for `HOST_TIMEOUT_MS` (20 s) while it heard others. After this device's own outage the time starts again. On a device that has just opened the room and never heard that host, 10 s are enough, so a Stammtisch evening does not wait long.

Until then the claim is held, and the device keeps following the host it knows. A claim with a lower `hostEpoch` is no exception: an old state cannot pass for a live one (§1), and a host that was there all the time must be able to get its guests back. Consequences:

- **A member cannot take the room from a host that is heard.** Silence is evidence, not proof: see Limits.
- **The backup the host named** (`standby` in the state the host signed) goes first: while it is heard, a claim by anybody else is held for another 20 s. Without a named backup the order is seated players before spectators, then seat, because otherwise closing the host's tab would end every room without a backup. The host assigns the seats. `hostJoin` is self-declared, so it puts a player first only in a room whose host itself uses a room listener (the signed state says so): there the others may not reach anybody else.
- **The old host itself** steps down only if it knows that it was away: it did not ping for 15 s (page suspended, or reloaded after a while) or heard nobody for 15 s although at least two others had been there, and the claimant was in the room before that. The limit is shorter than the guests' 20 s, so an outage in between does not leave two hosts. When it last pinged and heard others survives a reload. A quick reload is not enough.

**A device that knows no host yet** follows the first live one, provisionally. If a second live device says that it hosts, neither the epoch nor the order decides: the person sees both names after 5 s and chooses.

**Two hosts at the same time heal** without a person where it is clear who yields. That one follows the other, and its ping says so, so its guests follow too (rule 1):

- _The replaced host is still hosting._ Example: its internet connection dropped, the guests on the direct connection still heard it, and the others took over. When the new host hears the live pings of the replaced one for 10 s, it follows that one again, however long ago the takeover was. A host that was really away steps down before that.
- _Two devices took over from the same host_ (same `hostEpoch`). The one later in the order above yields: within 20 s, or whenever it first hears the other if it did not hear it when it took over.

**In every other case the person decides.** When a claim is held for 30 s although its device and the host are here, the room shows a line with an action ("follow"), not a dialog; doing nothing means staying. Turning it down counts for that device, and after three refusals no more are shown for this host, because invented players cost nothing. A majority vote is no option for the same reason.

**The host with a new device key** (cleared storage): as before, its pings keep the room until somebody decided about the unknown device (§1).

**Stammtisch:** the members' device keys saved on a device decide who is who. An unknown device is not a member, and what the host decided about a device is still not adopted by the others (ADR-0015 §5). "Take over hosting" is offered only while the host is away; a host who is there hands over.

### 5. Unsigned or badly signed messages, and older apps

- **An unsigned party message is never applied** on a device with WebCrypto. There is no compatibility mode and no switch, so there is nothing to downgrade to. Encrypted rooms cannot be opened without WebCrypto anyway ([ADR-0016](0016-one-web-origin.md)). Only a page without it, in a room without a key, works unproven as before. Such a room splits if it mixes HTTPS and plain-HTTP pages, because the HTTPS side ignores the unsigned one; with a key they could not meet before either.
- **A bad signature, an old counter or a signing key nobody vouched for:** dropped without a notice. A notice would be a tool for the attacker.
- **An older app:** its player does not join, and the others see a note with the name: update the app or reload the page there. An unsigned message can be forged, so the note appears only for ids that never signed on this page, never replaces anything, and goes away 90 s after the last such message (a hidden tab may send only once a minute). A new app in a room whose host has an older one shows the same note and waits.
- **Rollout:** a browser gets the update with the next page load. The Android app bundles the web build, so it needs a new APK, released before or together with the web version; until then it is shut out of the whole lobby, not only of games with secrets. The Linux app opens the browser and the room listener passes text on unread: neither needs a change.

### 6. Screens

A TV here is a page without a party player, whatever its `role` in the address: a page with `role=screen` can belong to a player and even take over the table. A TV announces nothing and signs nothing. It asks the host for its signing key like a guest and never claims the room. The public table of sealed games stays unproven there (ADR-0015 §5).

### 7. Cost

- 64 bytes of signature, about 86 characters; the whole `proof` is about 330 characters. A page that enters or reloads exchanges one question and one box with every other device (two each way). The ping grows from about 350 to about 700 characters every 3 s per device.
- Signing took 0.13 ms and checking 0.21 ms for 4,000 characters (Node 24, desktop). **Unverified:** phones, expected in the low milliseconds. With 12 players a device checks about 4 pings per second.
- The state is signed once per change, although the host repeats it as an answer to pings.

### 8. The free Spieltisch

It uses the same keys and signatures. The host seals a hand for the device it knows for the player in that seat, never for an announced key. Intents, snapshots, deltas and "back to lobby" are signed; the host takes the seat from its roster by signer, and a guest follows only the room's host or, during a host change, the one before.

## Limits

- **Silence can be made.** Whoever can keep a host's messages from arriving for 20 s can let the next device in the order take the room. One way was built in: the MQTT client id stood in every message, and a broker disconnects a client when another one connects with its id. The id is secret since #1258. Flooding a broker or the local network remains.
- **A locked host phone** is silent for 20 s. It can lose the room, first to the named backup, then to the next in the order, also if that one has a modified app. A named backup is trusted with this.
- **A wrong answer.** The person who chooses between two hosts can choose the wrong one.

## Out of scope

- **First contact.** Whoever proves a device key for an id first is that player. An invite link could name the host's key as a hint, but links and printed codes outlive hosts; the maintainer can still ask for it.
- **What a host may do.** Whoever hosts sees everything, decides the game and can lie about it.
- **Games without secrets** (dice, drawing) on the shared room engine: their game messages still only claim a sender (`roomPeer.ts`). A member with a modified client can send a state as the host or a move as another player, without hosting the room: one forged state with a high epoch replaces the game for all guests. Noted in [open questions](../open-questions.md).
- **Flooding, and closing connections on the star.** A member can always disturb a room. The app cannot change the key of a room; the remedy is a new room code.
- Players on pages without WebCrypto, Melodiq's phone connection (own WebRTC pairing), and the "played tonight" list.

## Alternatives considered

- **A lasting signing key, kept with the device key** (the first version of this ADR): then it is an attribute that can be lost, replaced or announced by somebody else, needs counters that survive reloads on both sides, and a recorded ping counts on every device that has just arrived. Rejected after the review.
- **Boxes for every receiver instead of signatures:** no second key pair, but see the table in 1.
- **A list of successors signed by the host, or a chain of certificates per host change:** every present member would be on the list, so it proves nothing about the host being gone, and the chain grows with every Stammtisch evening. Rejected.
- **Only the named backup may take over:** rooms without one would end with their host's tab. Rejected.
- **Accepting unsigned messages with a warning:** then the attacker sends unsigned messages. Rejected.

## Consequences

- A guest who wants to change something for everybody needs the host; a room without a host cannot start a game until the takeover (20 s).
- A message of a device counts only after one question and answer, so whoever joins or reloads is there a moment later. A room whose host is not reachable shows a newcomer nothing.
- A device that opens a Stammtisch after the host changed on an earlier evening waits up to 10 s before it follows the new host.
- `mergeIncomingState` gets only states whose signer was accepted; `resolveHostId` no longer decides by epoch alone.
- Rooms with mixed app versions do not work until all devices have reloaded.

## Slices

1. This ADR. 2. Pure logic with tests: signature, key book, host claims (and, as its own fix, the secret MQTT client id). 3. Party manager, with a test for each attack above. 4. Free Spieltisch. 5. Notices. 6. Review leftovers of #1257.
