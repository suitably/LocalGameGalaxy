---
type: ADR
title: 'ADR-0017: Signed room state and presence — who may host, and who may say so'
description: 'Room state and presence pings of a party room are signed with an ECDSA key of the open page, for which the device key of ADR-0015 §5 vouches. Only the host states the room; a handover is signed by the current host; a takeover counts only on a device that has itself stopped hearing the host; the backup it named takes over by itself, anybody else only when its person says so. Unsigned messages are never applied. Decides #1258 (Q48).'
resource: src/modules/party/logic/universalPartyManager.ts
tags: [adr, party, security, host, handover, takeover, presence, signature, stammtisch, tabletop]
status: stable
generated:
  at: 2026-12-22T20:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-22T00:00:00Z
  method: 'Revised twice after independent design reviews of PR #1263 (points 1 to 17, then 1 to 15); the rules about a second page of the host and about repeated states were found by simulating whole rooms with the logic of #1265. Design only; the logic is in #1265. The current behaviour was read in universalPartyManager.ts, partyRoster.ts, partySession.ts, partyDeviceKeys.ts, src/modules/room-game/sealed/, useTabletopSync.ts and privateHandChannel.ts. Signature size and time measured once with Node 24 on a desktop CPU, not on a phone.'
sources:
  - '0015-two-host-devices.md'
  - '../tasks/HOST-STATE-MIRROR.md'
  - 'src/modules/party/logic/universalPartyManager.ts'
  - 'src/modules/party/logic/partyDeviceKeys.ts'
  - 'src/games/tabletop/hooks/useTabletopSync.ts'
---

# ADR-0017: Signed room state and presence

## Status

**Accepted** 2026-12-22. The maintainer delegated the decisions of [#1258](https://github.com/suitably/LocalGameGalaxy/issues/1258) to the agent ("by best practice"). Built: slices 1 to 3 (party room). Each slice below corrects this ADR where the code disagrees. It extends [ADR-0015 §5](0015-two-host-devices.md#5-a-device-is-known-by-its-key) and replaces its rejection of signatures.

The maintainer accepted these four defaults on 2026-12-22 (former Q51): a contested host shows a line with an action, not a dialog (§4); an older app is shut out with a note (§5); invite links carry no key of the host (out of scope); a silent host is replaced by its named backup without a question, by anybody else only after that person confirms (§4).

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
  1. The receiver keeps the message aside and asks that device: "which signing key does your page use?" The question names the asker, its public device key, a new random value and the players it asks. It does **not** name a signing key, so inventing signing keys causes no further questions.
  2. The owner answers with a box (ECDH of the two device keys, as in `deviceSeals.ts`) that holds the random value, the signing key of its own page and its last counters. The box also names room, sender and receiver.
  3. The receiver opens it with the device key the message named. What it kept from that signing key is judged now; the rest is forgotten.
- **Trust on first use covers the device key only.** The key book (`partyDeviceKeys.ts`) learns a device key when its owner proved it this way, not when somebody mentions it.
- **The box is also a sign of life.** It repeats a random value of this very page, so a device that is gone cannot pass it, and recordings of it are worth nothing on a page that was just opened or reloaded.
- **A new box always counts**, because the device key is the root. A page that reloads has a new signing key and is asked again; nothing can be locked out by losing one. A device may have several pages open: each answers the question for itself, and the counters are kept per signing key. Nothing changes in the stored records, so a tab with an older app cannot destroy anything.
- **Another device key** for a known player: as before, a person decides (`PartyDeviceNotice`), and the device code still covers the device key.
- **A page without a party player** (TV) asks in the same way. The key it asks with belongs to nobody the others know, which does not matter: the answer holds nothing secret.

**Bounds.** Questions and answers are for everybody and are collected, so their number does not depend on what an attacker claims:

- A page sends at most one question every 2 s, for all players it needs an answer from. Half a second is enough after one that brought a new signing key; without one the gap doubles up to 10 s. A page that enters asks everybody at once.
- A page answers at most once per second, with the boxes for all who asked since then in one message: first for the players it knows, then for at most 8 unknown ones. The host answers at once, and so does everybody to a question for at most three players; the others at a random moment within a second, so that a whole room does not answer together. The answer can carry a question of its own.
- For each player only the newest state and the newest ping are kept, for 30 s. Known players have their own places; unknown ones share 16, and when these are full, new ones wait. Longer messages than 100,000 characters are dropped unread.
- A kept message can be lost to an invented one. That costs a few seconds: the host repeats its state, and everybody pings every 3 s.

**What a device shows until then.** After a reload the room it has stored, marked as connecting and without actions; a newcomer an empty waiting screen. After 10 s without a host both say that the host's device is not reachable.

### 2. What is signed

Every party message except the two above carries `proof: { by, seal, sign, at, sig }`. The signature covers a fixed label, the message kind, the canonical JSON (sorted keys, without `undefined` fields) of the whole message including `roomId`, and `by`, `seal`, `sign` and `at`. The message itself stays readable for older apps. `proof` is taken off before a state is merged.

- **Only the host states the room.** Guests no longer publish a room state. What a guest may say about itself travels in its own ping: name, watching, help grant, `hostJoin`, leaving the room, and the name when it saves the room as a Stammtisch. A state counts only if its signer is the host it names, or the host before it in a handover. `launchGame`, `returnToLobby`, removing and seats are host-only.
- **A ping speaks only for its signer**, and says which host (`id`, `hostEpoch`) that device follows.
- **The host's state names the device it knows for each player** (a short fingerprint). Only this signed word makes a device show "the host does not recognize this device".

### 3. Replay protection

- `roomId` is inside the signature.
- `at` counts up within one page, separately for states and pings. The box sets the start: the first message after it counts if its `at` is **equal to or above** the box's counter, from then on only a higher one. Equal is the owner's current state, which the host repeats unchanged, so a newcomer gets the room at once; everything recorded earlier is lower.
- No clock is involved, and nothing has to survive a reload: a new page has a new signing key, and the old one no longer counts.
- An unchanged state is sent again with the same signature and is not checked twice.
- `hostEpoch` rises by exactly one in a handover. A takeover may skip some, because a device can miss changes, but it must be a safe integer and at most 1,000 above the higher of two values: what the receiver knows, and the current time in seconds. A person's "follow" (§4) lifts the 1,000, for a receiver whose clock is far behind. A new room starts at its creation time in seconds.

**An accepted state replaces the known one.** `at` orders the states of one page and §4 decides about a change of host, so nothing is merged by the times inside. Only the device's own entry stays local until the host has taken it over. Its seat, its score and whether it could host are the host's word also then, so that the named backup knows that it is the backup. Times in the future (`statusAt`, `updatedAt`, `left`) are cut to the current time when a device becomes host, so whoever hosted for a moment cannot leave anything behind that a later host is unable to change.

**Two pages of the host's device** both state the room. The newer state counts on both, also a handover and also when it is only repeated: first by epoch, then by `updatedAt`, which comes from the same clock and only grows, then by the signed text. The others keep the newer state against an older one while the page that gave it still says that it hosts (15 s); if it is gone, what the remaining page says is the room. A page that follows another host treats its device's other page like any claim. A repeated state is skipped only from the page whose state this device has; after a handover the new host's state may have been heard before.

### 4. Who may become host

A device **says that it hosts** when its signed ping names itself as host. Only that counts below as hearing a host, not any ping of its device. A second page of the host's device may have met somebody else first, or be closed. So a ping that follows another host, and a farewell, count for a device only while none of its other pages has said within 15 s that it hosts.

**Handover:** a state with the next `hostEpoch`, naming the new host, signed by the current one. Accepted at once, but only by a device that already follows the signer: a newcomer cannot know whether the signer was the host, and waits for the new host itself.

**Takeover:** no message can prove that a device is gone, and whoever claims it is the one who profits. So the claim is signed by the claimant, but the evidence is **what each receiving device observed itself**. The claim names, signed, the host and the `hostEpoch` it replaces.

_Who claims._ The backup the host named (`standby` in the state the host signed) takes over by itself after 20 s without the host (`HOST_TIMEOUT_MS`), or at once when the host left the room. It does so only while it hears somebody else; alone it cannot tell whose connection failed, and its person decides. Anybody else sees "take over hosting" and has to confirm.

_Who follows._ A claim counts if the claimant is here and was already in the room, and one of these holds:

1. The old host's own live ping says that it follows exactly this claimant at exactly this `hostEpoch`, or that it left the room at the epoch this device knows.
2. This device has not heard the old host say that it hosts for 20 s, although it was connected itself; after its own outage the time starts again. While the named backup is heard, only its claim counts for another 20 s. There is no further order: the claims of others are decisions of people, and the first one counts.

Until then the claim is held, and the device keeps following the host it knows, whatever the `hostEpoch` of the claim.

_The old host_ uses the same rules for itself. It steps down only if it was away for 15 s or more (it sent no ping, or heard nobody although somebody had been there); if its named backup is heard, another claim needs an absence of 35 s. When it last pinged and heard others survives a reload. The limit is shorter than the guests' 20 s, so that an outage in between does not leave two hosts. A host that comes back this way takes the current state from the new one, so the newer game goes on. This includes a room of two devices.

**A device that knows no host yet** follows the first live one. For the first 5 s that host is provisional: the device shows the room but sends no moves, and gives it nothing sealed. If a second device says in that time that it hosts, nothing is preselected. The person sees both names **with their device codes** (`deviceCode.ts`; the host's room menu shows its own to compare) and chooses, because names can be copied. In a saved Stammtisch only the devices of its members are offered. A TV, where nobody can answer, shows both codes and waits until only one of them hosts. It also takes no copy of a running game yet, so a host that is lost within 5 s of its backup's arrival takes the game with it.

**Two hosts at the same time** heal without a person in two cases only:

- _The replaced host was there all the time._ Example: its internet connection dropped, the guests on the direct connection still heard it, and the others took over. The new host gives the room back when it hears the replaced one say for 10 s that it hosts. It does so **once** per replaced host, only within 2 minutes after the takeover, and never after that host followed somebody else. The two games cannot be merged: what was played since the takeover, at most these 2 minutes, is lost.
- _Two claims replace the same host and the same `hostEpoch`._ The named backup wins, then the lower seat in the last state of that host, which assigned the seats. This counts only for 20 s after a device took over or followed.

If two devices follow each other because their messages crossed, the one that is followed at the higher `hostEpoch` hosts again (if equal, the one that wins by the order just named).

**In every other case the person decides.** While a second device says that it hosts, for more than 30 s, the room shows one line with an action ("follow"), not a dialog; doing nothing means staying. "Stay" hides the line for that device. The room menu keeps an entry "Who hosts?" with the codes, so a later change of mind is possible and invented players cannot use the choice up. A majority vote is no option, because invented players cost nothing.

**The host with a new device key** (cleared storage): as before, its pings keep the room until somebody decided about the unknown device (§1).

**Stammtisch:** the members' device keys saved on a device decide who is who. An unknown device is not a member, and what the host decided about a device is still not adopted by the others (ADR-0015 §5). "Take over hosting" is offered only while the host is away; a host who is there hands over.

### 5. Unsigned or badly signed messages, and older apps

- **An unsigned party message is never applied** on a device with WebCrypto. There is no compatibility mode and no switch, so there is nothing to downgrade to. Encrypted rooms cannot be opened without WebCrypto anyway ([ADR-0016](0016-one-web-origin.md)). Only a page without it, in a room without a key, works unproven as before. Such a room splits if it mixes HTTPS and plain-HTTP pages, because the HTTPS side ignores the unsigned one; with a key they could not meet before either.
- **A bad signature, an old counter or a signing key nobody vouched for:** dropped without a notice. A notice would be a tool for the attacker.
- **An older app:** its player does not join, and the others see a note with the name: update the app or reload the page there. An unsigned message can be forged, so the note appears only for ids that never signed on this page, never replaces anything, and goes away 90 s after the last such message (a hidden tab may send only once a minute). A new app in a room whose host has an older one shows the same note and waits.
- **Rollout:** a browser gets the update with the next page load. The Android app bundles the web build, so it needs a new APK, released before or together with the web version; until then it is shut out of the whole lobby, not only of games with secrets. The Linux app opens the browser and the room listener passes text on unread: neither needs a change.

### 6. Screens

A TV here is a page without a party player, whatever its `role` in the address: a page with `role=screen` can belong to a player and even take over the table. A TV announces nothing and signs nothing. It asks for signing keys like a guest and never claims the room. The public table of sealed games stays unproven there (ADR-0015 §5).

### 7. Cost

- 64 bytes of signature, about 86 characters; the whole `proof` is about 330 characters. The ping grows from about 350 to about 700 characters every 3 s per device.
- Questions and answers are collected, but not perfectly. Measured on 2026-12-22 with `RoomSimulation` (all pages open in the same moment, up to 150 ms delay, no loss): a reload costs 25 messages in a room of 10 devices and about 60 in one of 30. When all arrive together it is about 40 for 10 devices. For 30 it is 340 to 375 messages (about 600,000 characters), up to 90 per second for 5 s, then none: an answer covers at most 8 unknown askers, so the room needs several rounds, and the next question follows after half a second. With the 2 s gap that slice 2 had, it was about 220. **Unverified:** a public broker with 30 real devices.
- Signing took 0.13 ms and checking 0.21 ms for 4,000 characters (Node 24, desktop). **Unverified:** phones, expected in the low milliseconds. With 12 players a device checks about 4 pings per second.
- The state is signed once per change, although the host repeats it as an answer to pings.

### 8. The free Spieltisch

It uses the same keys and signatures. The host seals a hand for the device it knows for the player in that seat, never for an announced key. Intents, snapshots, deltas and "back to lobby" are signed; the host takes the seat from its roster by signer, and a guest follows only the room's host or, during a host change, the one before.

## Limits

- **Silence can be made.** Whoever can keep a host's messages from arriving for 20 s can take the room. One way was built in: the MQTT client id stood in every message, and a broker disconnects a client when another one connects with its id. The id is secret since #1266. Flooding a broker or the local network remains.
- **A locked host phone** can lose the room. For the host itself the limit is an absence of 15 s, for guests 20 s of silence. A named backup is trusted with taking over; while it is heard, others need 15 to 20 s more. That a person confirmed a claim is a rule of the app, not something others can check: a member with a modified app can repeat a claim all evening and gets the room in the first such gap, if no backup is named or here.
- **In a room of two** the guest can fall silent and then claim: the host, which heard nobody, follows. With a third device it does not.
- **Handing back loses a little.** Within 2 minutes after a takeover, a returning host that was connected all the time gets the room back once, and what was played since is lost.
- **A wrong answer.** Who chooses between two hosts can choose the wrong one, and any member can cause this question for every newcomer, or the line in the room, by saying that it hosts.
- **An unknown device that poses as the host** keeps the room waiting for it until each person has refused the device, and again with each new key, up to `MAX_REFUSED`.
- **Invented players** can fill the player list, and an unsigned message can cause the note "update the app" for an invented id.

## Out of scope

- **First contact.** Whoever proves a device key for an id first is that player. An invite link could name the host's key as a hint, but links and printed codes outlive hosts; the maintainer can still ask for it.
- **What a host may do.** Whoever hosts sees everything, decides the game and can lie about it.
- **Games without secrets** (dice, drawing) on the shared room engine: their game messages still only claim a sender (`roomPeer.ts`). A member with a modified client can send a state as the host or a move as another player, without hosting the room: one forged state with a high epoch replaces the game for all guests. Noted in [open questions](../open-questions.md).
- **Flooding, and closing connections on the star.** A member can always disturb a room. The app cannot change the key of a room; the remedy is a new room code.
- Players on pages without WebCrypto, Melodiq's phone connection (own WebRTC pairing), and the "played tonight" list.

## Alternatives considered

- **A lasting signing key, kept with the device key** (the first version of this ADR): then it is an attribute that can be lost, replaced or announced by somebody else, needs counters that survive reloads on both sides, and a recorded ping counts on every device that has just arrived. Rejected after the review.
- **Boxes for every receiver instead of signatures:** no second key pair, but see the table in 1.
- **Asking about one signing key** (the second version): every invented signing key caused a question to everybody. Replaced by "which one does your page use?".
- **An order of all players for the takeover:** it rested on what devices say about themselves (`hostJoin`, watching) and needed rules for devices that rank differently. Replaced by the named backup and a person's confirmation.
- **Giving the room back whenever the old host returns, or merging both games:** a member who once hosted could take the room at any time, and games have no merge. Limited to one short time.
- **A list of successors signed by the host, or a chain of certificates per host change:** every present member would be on the list, so it proves nothing about the host being gone, and the chain grows with every Stammtisch evening. Rejected.
- **Only the named backup may take over:** rooms without one would end with their host's tab. Rejected.
- **Accepting unsigned messages with a warning:** then the attacker sends unsigned messages. Rejected.

## Consequences

- A guest who wants to change something for everybody needs the host; a room without a host cannot start a game until the takeover (20 s).
- A room whose host names no backup no longer gets a new host by itself: somebody has to confirm.
- A message of a device counts only after one question and answer, so whoever joins or reloads is there a moment later. A room whose host is not reachable shows a newcomer nothing.
- A device that opens a Stammtisch after the host changed on an earlier evening waits up to 20 s before it follows the new host.
- `mergeIncomingState` goes: a state is taken as a whole or not at all. `resolveHostId` no longer decides by epoch alone.
- Signing and checking are asynchronous. Messages go through one ordered queue in each direction, so that counters rise in the order of sending, and leaving a room waits until the signed farewell is out before the connection closes.
- Rooms with mixed app versions do not work until all devices have reloaded.

## Slices

1. This ADR. 2. Pure logic with tests: signature, key book, host claims. 3. Party manager, with a test for each attack above. 4. Free Spieltisch. 5. Notices, "Who hosts?" in the room menu. 6. Review leftovers of #1257. The secret MQTT client id was its own fix (#1266).

Besides the tests of single rules, slices 2 and 3 need:

- **A property test of the whole protocol** (seeded, fake clock, 3 to 6 devices): loss, duplicates, reordering, delay, one-way links, partitions, suspended pages, reloads, two pages of one device, and an attacker who replays everything and signs with own keys. Always: no state is applied without a vouched signer; no counter goes back; a host heard without a gap of 15 s keeps its guests, apart from handover and a person's choice. When the network is whole again: nobody follows a device that does not host, the honest devices agree on one host or show the line, and a guest's state equals its host's.
- Targeted: a newcomer with an unchanged state; a permanent claim with the host away for 14, 16 and 21 s, with and without a backup; the old host back after 1 minute and after 1 hour, and repeatedly; both hosts yielding at once; future times; invented signing keys in a room of 30 devices; a host change through a partition with a running sealed and a running open game; a retained state of a closed page.
- Fuzz tests for reading `proof`, questions, answers and canonical JSON, over both channels.
