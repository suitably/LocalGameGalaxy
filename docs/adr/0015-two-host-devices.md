---
type: ADR
title: 'ADR-0015: Two host-capable devices in one party — handover, shared history, library sharing'
description: 'Accepted direction: one active host per room; a second device with the host app is a standby host. Host handover over the room star, a synced "played tonight" list (recipes, not files), and explicit library sharing server to server on the LAN. Built in this order after ADR-0014 path A.'
resource: docs/tasks/TWO-HOSTS.md
tags: [adr, party, host, handover, library, sharing, companion-server, transport]
status: stable
generated:
  at: 2026-12-22T00:30:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-21T00:00:00Z
  method: 'Decision 4 "Manifest first" and open point 3 corrected against server/src/plugins/share/ (slice 7, built and tested). The rest: design only. Grepped the files named below for existence (`server/src/core/pairing.ts`, `roomStar.ts`, `universalPartyManager.ts`); nothing was run. Every mechanism below is a plan.'
sources:
  - '0014-serverless-room-handshake.md'
  - '../tasks/ROOM-LISTENER.md'
  - 'server/src/core/pairing.ts'
  - 'src/modules/room-game/roomStar.ts'
  - 'src/modules/party/logic/universalPartyManager.ts'
---

# ADR-0015: Two host-capable devices in one party

## Status

**Accepted** by the maintainer on 2026-12-21 as direction and build order ("Ja passt", then "auch umsetzen lassen"). The mechanisms are not built or tested; each slice verifies its part and corrects this ADR where the code disagrees. Depends on [ADR-0014](0014-serverless-room-handshake.md) path A (the host app's listener).

## Context

The maintainer's question: what if two devices in a party both run the host app (Linux or Android)? Can one copy things from the other, and can what was just played end up in the second device's own backend?

- A party room has one star with the host as hub (ADR-0013, ADR-0014). Host takeover does not work on the star: without the host the guests have no connection to each other (ADR-0014, status).
- With path A a guest needs only address, port and certificate hash of a host's listener to connect, and nothing has to travel from guest to host first ([spike report](../reports/2026-12-20-webrtc-direct-listener-spike.md)).
- Each host app has its own companion server with its own library (songs, stems, tabletop games). Two servers on one LAN can reach each other over plain HTTP; the mixed-content rule only binds browsers.
- The server already has one-time pairing codes (`POST /api/pair`, `POST /api/pair/code` in `server/src/core/pairing.ts`).

## Decision

### 1. One active host per room; the second device is a standby host

Two hubs in one room would split it (two game states, two stars). A second device with the host app joins as a normal player and announces in its lobby presence that it could host ("standby host", with its listener's join data). Nothing else changes for it.

### 2. Host handover instead of takeover

The active host hands the room over on purpose (button in the lobby), or a standby host asks for it when the host is gone.

1. The old host publishes the room state with the new `hostId` and a higher `hostEpoch` (`handOverHost` in `src/modules/party/logic/hostHandover.ts`), then stops hosting. The new host's join data (`wd` value: address, port, certificate hash) is already known to everyone from its presence (`PartyPlayer.hostJoin`), so no extra message is needed.
2. Guests connect to the new host's listener with that data, without a new scan.
3. The new host becomes `hostId` (higher epoch, as the lobby's takeover does today on the brokers).

- **Planned handover** works with no internet as long as the old host is still there to send step 1.
- **Host gone without warning:** guests already know the standby host's join data from its presence, so they can connect to it; the standby host takes over with the last lobby state it has. A running room game goes on from the new host's copy of the state: every device has one in games without secrets, the standby host the host chose gets a sealed mirror in games with secrets (open point 1). Melodiq and Melodiq Notes restart in the lobby (Melodiq's queue can be taken over, #1241).
- Path B guests (QR handshake with a browser host) cannot be handed over silently: they scan again or use the brokers.

### 3. "Played tonight": recipes are synced, files are not

While both are in the room, hosts keep one small shared list of what was used: song (id, title, artist, source reference), tabletop game definition (id, version), playlists touched, scores. It travels over the room transport like any room message and is merged by item id (append-only, union).

- Afterwards a host can add an item to its own backend. **Default: its own server fetches the media from the original source** using the recipe.
- A file copy from the other host is a deliberate action (decision 4), for sources that are gone.
- Own content (self-made tabletop games, note charts, playlists, Stammtisch statistics) has no such limit and can be copied directly.

### 4. Library sharing: explicit, server to server, on the LAN

- **Not over the room star.** It carries small messages; media goes server to server over HTTP on the LAN.
- **Explicit consent, pull only.** The owner opens a share for one other device ("Share my library with this device", one-time code, time-limited, read-only). The other device's server then lists and pulls. Nothing is pushed, nothing is shared by default.
- **Manifest first.** The sharing server lists items with file counts and sizes; an item's files with content hashes (SHA-256) come from a route per item, because hashing a whole library for one list would read every media file. The puller chooses items, downloads with resume, verifies the hash, and skips what it already has.
- **Copyright stays with the user.** The app copies only what a user picked; it never copies foreign media automatically, and the UI says once that sharing recordings is the user's responsibility.

**Offer in the party** (maintainer decision 2026-12-31): the host can send a share's address and one-time code to one guest who has a host of their own, so nobody types them. Sharing stays deliberate on both sides: the owner taps to offer, the guest taps to look and picks what to pull. The share mechanism is unchanged. Code and address travel only sealed for the guest's known device (decision 5); without a key the action is not offered. [TWO-HOSTS](../tasks/TWO-HOSTS.md) slice 11.

#### Amendment 2026-12-31 (by maintainer instruction): "My devices"

The one-time code stays the default, and is the only way for other people's hosts. In addition, the owner can mark the redeeming host as one of their own devices ("Remember this device", off by default). This serves the product direction without a central server: every host has its own library, and one person's phone and computer pull from each other without a new code each time.

- **Lasting grant.** When the share was opened with "remember", redeeming its code gives the other server a grant for that host. No expiry. The owner lists the devices (name, created, last use) and revokes each one; revoking ends its open access at once.
- **Secret** _(removed by the second amendment below)_. No lasting secret exists; the grant is tied to the other host's key.
- **Limits:** the share routes only, on the TLS port; read-only except for scope `process`. A grant is not an API key.
- **Scopes.** A grant carries a list of scopes: `pull` (read the library) and `process` (ask this host to separate the vocals of a song, below).
- **Streaming is reading** (maintainer decision 2026-12-31): scope `pull` also lets a host show the other host's songs in its own library and play them without copying them. Its own server passes the files through (the web app, an HTTPS page, may not ask `http://` on the LAN itself); nothing is stored. The owner of the listing host can switch this off per device. A copy stays an explicit action. Guests of the listing host can play these songs: the host distributes.
- **Scope `process`** (maintainer decision 2026-12-31). No central server and no separate, stateless worker: the processing host is a normal host and keeps the song in its library.
  - Off by default; the owner of the processing host allows it per device. Removing it, or revoking the grant, ends that device's open requests and stops their jobs.
  - The host tells a grant holder whether it can separate, and why not.
  - The asking host names the song with the content hash of its recording. The same recording there means no upload, and existing stems are returned without a run. Otherwise it uploads recording, `.txt`, `song.json` and pictures, and the song is imported as a normal song. The stems are always made from the asking host's exact recording, never from a download of the processing host.
  - The ordinary separation queue runs the job; size and open requests are limited. A lost connection does not end it: the asking host asks again later.
  - The stems come back through the pull path, merged file by file; nothing is replaced.
  - A request has a `type`; only `separate` exists, AI lyrics sync can become the second one.
  - The asking host can do this by itself (off by default): it keeps a queue and pushes one song at a time when the processing host is reachable and has room. The processing host never pulls, and its limits stay as they are.
- **The puller can forget** a remembered host. That removes its pinned fingerprint; the entry on the granting host stays until revoked there.
- **Earlier accepted limit** (ended by slice 3): the lasting secret travelled unencrypted on the plain port.

#### Amendment 2026-12-31 (by maintainer instruction): paired hosts talk over mutual TLS

The limit above ended with the slices: the lasting secret travelled unencrypted, and the address check refused the owner's own hosts over Tailscale-style VPN addresses or a forwarded port.

- **Mutual TLS with pinned keys.** Every host (every install of the server program) has a lasting key pair and a self-signed certificate. Paired hosts talk over a second port (TLS 1.3, both sides present a certificate, no certificate authority, no host name check). Identity is the SHA-256 fingerprint of the public key (SPKI), so a certificate is renewed without a new pairing.
- **The sender's address plays no role on that port.** A proxy must pass the connection through untouched (raw TCP, e.g. Pangolin). Proxies that end TLS and pass the certificate on in a header are not supported.
- **One-time shares between different people stay as they are:** plain port, LAN only.
- **The browser is not part of this.** It keeps talking to the host on its own device.
- **Pairing** (built, slice 2; tightened after the security review of slice 3): remembering is chosen on both devices. The hosts exchange fingerprints over the plain port and each stores the other's. A short code alone does not stop somebody in the middle, so both devices show a twelve-letter check code (a slow hash over both fingerprints) and **each** owner confirms it; "does not match" is the default and removes the entry. Until then the entry is unusable on that side; on the granting host it lapses after 10 minutes. The hash also takes a random value the granting host makes for each pairing, so that two keys with equal codes cannot be searched for ahead of time. The two directions are separate entries: pinning a host gives it no right. A new pairing starts with `pull` and replaces the earlier entry only once confirmed; the owner's scopes stay only for the same key.
- **State:** built (slices 1–3), see [server-security §3c](../tech/server-security.md#3c-host-link-the-tls-port-for-paired-hosts-adr-0015-amendment). A host keeps several addresses of the other one; a host that answers none of them is shown as away. Revoking ends the other host's open connections. Not tried between two devices or through a proxy.

#### Amendment 2026-12-31 (by maintainer instruction): discovery finds addresses only

- Hosts on the same local network find each other with multicast DNS service discovery (`_nexumia-host._tcp`): a host picks another one from a list, and a paired host with a new address is found again.
- **Discovery only finds addresses. It never grants anything:** trust stays with the pinned fingerprint and the pairing with its check code on both devices. A record carries the two ports, the public fingerprint and a display name, nothing else.
- **Local network only.** Over a VPN or a forwarded port the address is still typed once.
- The announcement can be switched off; it is on by default while the host runs.
- **State:** built, [server-security §3d](../tech/server-security.md#3d-finding-hosts-on-the-local-network-adr-0015-amendment). Not tried between two devices.

### 5. A device is known by its key

Decided with #1228 (2026-12-22, by the agent on the maintainer's instruction). Every message in a room only claims a player id. In games with secrets the claim has to be proven:

- Each device has one lasting key pair per player id (built for the mirror, open point 1). The others keep the first public key they hear for an id (`src/modules/party/logic/partyDeviceKeys.ts`). There is no second key system.
- **Host side:** a view, a mirror and a card help view are sealed for the known device of the player. An action or help grant counts only if that device sealed it, for the running host run, once.
- **Guest side:** only the known device of the party's host can show a guest a game.
- **Stammtisch:** a device that saved the Stammtisch keeps the members' keys for good, so another device cannot pose as an absent member: it does not count as present, gets no view and no mirror.
- **A second key for an id changes nothing** until a person decides. The host (about the host: each guest) sees who claims to be whom, with a twelve-letter device code to compare (`deviceCode.ts`: a slow hash over room, player and key, so that nobody can search for a key with the code of another one). The question stays the same until it is answered, and after five refusals nobody is asked about that player again (see below). "Allow" puts the new device in the place of the old one, "Keep the known device" ends the question. The default button is the refusal.

What a user meets:

| Event                                                   | Effect                                                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Reload                                                  | Nothing: the key pair is in IndexedDB, or in session storage where IndexedDB fails                                       |
| New tab, other browser, reinstall, all app data cleared | The device gets a new player id and joins as a new player. In a Stammtisch the old entry stays until the host removes it |
| Only the key is lost, the player id is not              | The device says that the host does not recognize it and shows its code; the host allows it                               |
| The host's key is lost                                  | Each guest is asked once. Until they answer, the host's pings count, so nobody takes the room over                       |
| An app in the room is older than the device keys        | The game does not start there; the updated devices say that all need the same version                                    |

What stays open, on purpose ([ADR-0017](0017-signed-room-state.md) closes the points about room state, presence, the free Spieltisch and the notices; not built yet):

- **First contact.** Whoever announces a key for an id first is that player to this device. A second key then makes it visible. A member who saves the Stammtisch today knows only the devices met since then.
- **Whoever hosts sees everything**, and any member can still take the host role **under their own name**: the room state (roster, host, names) and presence pings are not signed. That does not hand over a running game's secrets, but it can **end the running game**: the real host gives way to the claimed one and drops its state, the others see whatever table the new host shows, and moves they make then are sealed for that host. Players see who hosts. Someone who repeats a member's public key can make them look present; they can neither read nor play.
- **Each device decides for itself.** A new device the host allowed is still unknown to the other guests of a Stammtisch, who show the player as away. They are asked when that player hosts.
- **The code shows which device it is, not who holds it.** If the real player is away, an impostor's screen shows the matching code, so the question also asks to check who holds the device, and that all twelve characters match.
- **Five refusals are final for that player id on that device**, so nobody can be asked without end. A player who then really loses the key stays out until the host removes them and they join again; a guest who refused the host five times has to leave the room and join again. Nobody with a working key is locked out.
- **Nuisance a member can cause:** ask the host up to five times about a player (which pauses that player's backup copies while a question is open), show another device the note that the host does not recognize it, show a page that has just reloaded an older view of the same game until the next one arrives, or cause the note about another app version (it goes away 30 s after the last such message). Invented player ids make the `views` message longer by at most 20 boxes (`MAX_ONLOOKERS`); a real onlooker who joins after them sees nothing then, players and helpers always do.
- **Pages without WebCrypto** (plain HTTP) prove nothing, as before.
- **The free Spieltisch** (hands of imported games, `privateHandChannel.ts`) has its own protocol and still takes the key a device announces for a seat.

## Alternatives considered

- **Signatures (ECDSA) on every message:** would also prove the public table and the room state, but needs a second key per device. Rejected for now; since decided for the room state in [ADR-0017](0017-signed-room-state.md).
- **Let the newest key win:** a lost key would repair itself, and so would an impersonation. Rejected.
- **Block a player while two keys claim the id:** anyone could lock out anyone. Rejected; only the mirror waits.

- **Two active hosts with merged state:** needs conflict-free merging for every game; no gain for a party in one room. Rejected.
- **Automatic full library sync between paired hosts:** large, slow, and copies copyrighted media without anyone choosing it. Rejected.
- **Media over the WebRTC star:** blocks game traffic and the microphone stream; chunking exists for large states, not for hundreds of megabytes. Rejected.
- **Sharing through a cloud relay:** contradicts "no server" (ADR-0014).

## Consequences

- Host handover gives serverless rooms the resilience the broker rooms have through takeover, for parties with two host-app devices.
- The companion server gets read-only share routes and a pull client; the server-security doc has to cover them (token scope, time limit, LAN only).
- The lobby presence message gains optional host capability data; older clients must ignore it.

## Open points

1. ~~Mirroring a running game's host state~~ **Decided and built (#1147, 2026-12-22, by the agent on the maintainer's instruction):** all games on the shared room engine survive a host change. Games without secrets need no mirror, because every guest already receives the whole state. Games with secrets (Imposter, Werewolf, scripted cards) send it after each action to **one** device, the standby the host's player chose (or the player the host hands the room to), sealed for that device's known key and kept in memory only. **Accepted trade-off:** the app never shows the copy, but the owner of that device can read every role, word and hand with developer tools, as can whoever hosts; the lobby says so before the host confirms the choice. In games without secrets the new host's own copy becomes authoritative without a check. States are 0.6 to 2.1 thousand characters, so there is no debounce. Melodiq and Melodiq Notes restart in the lobby (a Melodiq phone that becomes host can take the queue over, #1241); the free Spieltisch does not any more (#1214, 2026-12-22): the backup or handover target gets the whole table once, then changes. Reasons, sizes and limits: [HOST-STATE-MIRROR](../tasks/HOST-STATE-MIRROR.md).
2. ~~Which sources a recipe can name~~ **Answered (slice 5, 2026-12-21):** the server kept no USDB id, so a song recipe could only name a USDB search by artist and title and the stream URL in `#VIDEO`; the other server cannot always fetch from that. Maintainer decision 2026-12-21: a download now stores `source` (`usdbId`, `youtubeUrl`) in `song.json` and recipes carry it; songs downloaded earlier stay with the search. Stored Workshop games carry `workshopId`; other tabletop games are own content. Recipe ids come from content names, not server ids. [sync-protocol](../tech/sync-protocol.md), [song-pipeline §4](../tech/song-pipeline.md)
3. ~~Share token scope~~ **Decided (slice 7, 2026-12-21):** a separate share token, in memory only and bound to the redeeming device's address. API keys have no read-only scope (any valid key may create songs and upload files), so `/api/pair` keys are not reused. [server-security §3b](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7)
4. **Android:** both mechanisms need the Android host (ADR-0014 path A, later).

## Slices

In [TWO-HOSTS](../tasks/TWO-HOSTS.md). Order accepted by the maintainer: path A first, then host handover, then the "played tonight" list, then library sharing.
