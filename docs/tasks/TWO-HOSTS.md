---
type: Task
title: 'Two host-capable devices (ADR-0015): slices'
description: 'Build order for host handover between two host-app devices, the synced "played tonight" list and explicit library sharing server to server.'
tags: [party, host, handover, library, sharing, spec]
status: draft
generated:
  at: 2026-12-22T00:30:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-21T00:00:00Z
  method: 'Slices 1-4 checked against src/modules/party/logic (unit tests, no device run). The other slices keep the notes of the changes that built them.'
sources:
  - '../adr/0015-two-host-devices.md'
  - 'ROOM-LISTENER.md'
  - 'SERVERLESS-ROOMS.md'
---

# Two host-capable devices: slices

Decisions: [ADR-0015](../adr/0015-two-host-devices.md). No GitHub issues exist for these slices yet. One PR per slice (AGENTS.md §3); each slice first reads the code it touches and corrects the ADR where it is wrong.

**Blocked by:** [ROOM-LISTENER](ROOM-LISTENER.md) (ADR-0014 path A) up to the guest's `DirectClientLink` and the host's listener link. Slices 5–8 need only the companion server and can start earlier.

## A. Host handover

1. _(done: `PartyPlayer.hostJoin`, `universalPartyManager.setHostJoin`, `logic/hostJoin.ts`)_ **Standby host in presence** (logic + tests): optional `hostCapable: { wd: … }` on the lobby's presence message; older clients ignore it. Pure helpers in `src/modules/party/logic/`.
2. _(logic done: `logic/hostHandover.ts`, `universalPartyManager.handOverHost`; simpler than planned — no extra messages, the room state with the new `hostId` and a higher `hostEpoch` is the handover, and the new host's join data is already in its player entry. The reaction of the connections, `hostChangeFor`, is wired with path A's party wiring.)_ **Handover protocol** (logic + tests): messages `handover-offer` (old host → all: room state, new host id, its join data, epoch) and `handover-done`; guest side re-links to the new listener and names the new star (`setRoomStar`); host side `addRoomStarHost`. Fake links from `src/lib/webrtc/qrLink/fakePeerConnection.ts` or the path A equivalents.
3. _(done for the planned handover: `PartyHostHandover.tsx`, connections follow through `logic/partyDirectHandover.ts` (built by the path A session; grace period, relink skip and listener retry added here); a "Take over" button was not needed, the automatic takeover already prefers a standby host; the planned handover runs in the browser test `scripts/e2e/room-listener.mjs`)_ **Lobby UI:** "Hand over host" on the host for a standby host; "Take over" on a standby host when the host is gone (`usePartyRoomHealth` `hostAway`). Strings in `de` and `en`.
4. _(done, #1146; browser test `scripts/e2e/room-listener.mjs` scenario 5, not run on two real devices)_ **Unplanned loss:** `logic/partyHostLoss.ts`: after `HOST_TIMEOUT_MS` of host silence with the direct connection down for `LINK_DOWN_MS` (10 s), every directly connected device goes through the same steps of `RELINK_STEP_MS` (30 s): each standby host in `rankHosts` order, then the old host. The standby opens its listener on its step and takes over by the takeover rule once it hears a player who came over, so a standby that is itself cut off takes nothing; in a room of only host and standby its user has to confirm the takeover (as on the brokers). Rooms without a standby host are left alone. Running room games go on ([HOST-STATE-MIRROR](HOST-STATE-MIRROR.md)); if the new host has no usable mirror of a sealed game (only the standby the host chose gets one), or the game is not on the room engine, the takeover sets `PartyRoomState.lostHost`, and `PartyRoomNotices` (lobby, Imposter, Werewolf) says so. Open: a device run with two host apps.

## B. "Played tonight"

5. **Recipe model** (logic + tests): item types (song, tabletop game, playlist, score), ids, merge by union. Read the server's song and tabletop metadata first (ADR-0015 open point 2). **Built** (PR #1130): `src/modules/party/logic/playedTonight.ts` and `playedTonightMerge.ts`. Finding: the server stores no USDB id, so a download now writes `source` into `song.json` and recipes name the exact USDB id (PR #1134); older songs keep the USDB search; details in [sync-protocol](../tech/sync-protocol.md).
6. **Sync and screen:** hosts publish additions over the room transport; a "Played tonight" list on host devices with "Add to my library" (own server fetches from the source). **Built** (#1148): [sync-protocol](../tech/sync-protocol.md). Not yet collected: playlists and scores (the model supports both). Not tried on two real host phones.

## C. Library sharing

7. **Server:** read-only share (one-time code, time limit, LAN only), manifest route with hashes and sizes, ranged file download. Server tests; update `docs/tech/server-security.md`. Decide the token scope (ADR-0015 open point 3). **Built** (PR #1126): `server/src/plugins/share/`, routes and decisions in [server-security §3b](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7).
8. **Server pull client and UI:** list the other server's manifest, choose, download with resume and hash check, skip existing. The copyright note in the UI. **Built** (PR #1128): `/api/share/pull/*` and the card `LibraryShareCard` in Settings → Connectivity; a file that exists with other content is reported, never overwritten. Since 2026-12-31 the rest of such an item is still copied, so stems reach a song that is already there.
9. **Remembered devices** (ADR-0015 decision 4, amendment of 2026-12-31): lasting, revocable grants for the owner's own hosts, in the server, the web app and Ludus. **Built:** [server-security §3b](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7). Not tried between two devices. Open: finding a host whose address changed.
10. **Separation on another of the owner's hosts** (grant scope `process`): server, web app (switch in "My devices", action in the song menu) and Ludus (finished downloads). **Built:** [server-security §3b](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7). Open: AI lyrics sync as a second request type; a run with the real ML stack between two devices.
11. **The host offers its library to a guest** (maintainer decision 2026-12-31): for a guest who announces a host of their own (`hostJoin`), "Share my library with <name>" in the lobby and in "Played tonight". It opens an ordinary one-time share and sends address and code sealed to that guest; the guest's notice hands them to the guest's own host and opens the pull page. Nothing is pulled by itself; the reverse direction stays manual. **Built:** `logic/libraryOffer.ts`, `libraryOfferRoom.ts`, `PartyLibraryOffer*` in `src/features/party/components/`, [sync-protocol](../tech/sync-protocol.md). No server change. Limits:
    - The server has one share at a time. While a device has joined it, a new offer first asks the host, naming the device; keeping it is the default. "New code" in Settings still ends it without asking.
    - Only a host with a library is offered to (`PartyPlayer.hostLibrary`, set for a companion server, not for the Android app's own listener).
    - **Open:** the guest's notice shows in the party lobby only, not over a running game (accepted for now).
    - A host page that reloads forgets the offer; the card still shows the open share and can stop it.
    - Not tried between two devices.
12. **Separated versions of songs both hosts have** (maintainer decisions 2026-12-31): after connecting to any share, offer the stems of songs that are here without them; `add` for the same recording, "Take their version" after a question for another one; nothing is fetched unasked. **Built** in the server, the web app (`LibraryStemOffers`) and Ludus: [server-security §3b](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7). Not tried between two devices. Open: songs filed under another folder or file name are not matched.

13. **Their lyrics for songs both hosts have** (maintainer request 2027-01-01): for the same recording and other notes or timing, "Take their lyrics" per song, off until chosen, and one action for all that are AI-synced there and not here. The AI sync records its host in `#AISYNC`. **Built** in the server, the web app and Ludus: [server-security §3b](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7). Not tried between two devices or on a phone. Open: syncs made before the header existed are unknown; the hidden backups are not listed or cleaned up anywhere.

## D. Mutual TLS between paired hosts

Decided by the maintainer on 2026-12-31 ([ADR-0015](../adr/0015-two-host-devices.md) decision 4, second amendment). One PR per slice. Wording in docs and texts: every install of the server program is a "host"; "AI tools" is a capability some hosts have; no separate "server" product in user-facing text.

12. **Identity, port, fingerprint check, trust store.** **Built:** `server/src/core/hostLink/`, tests `server/test/host_link.test.js`, [server-security §3c](../tech/server-security.md#3c-host-link-the-tls-port-for-paired-hosts-adr-0015-amendment). The trust store is empty: nothing adds to it yet. Not tried between two devices or through a proxy.
13. **Pairing exchanges fingerprints.** **Built:** `server/src/plugins/share/pairing.ts`, `server/src/core/hostLink/{checkCode,entryState}.ts`, web app and Ludus, tests `server/test/host_pairing.test.js`; [server-security §3c](../tech/server-security.md#3c-host-link-the-tls-port-for-paired-hosts-adr-0015-amendment). The granting host's owner confirms the check code. Scopes still hang on the grant; the trust entry mirrors them. Clients still use the bearer secret on the plain port. Not tried between two devices.
14. **Clients move to the new port.** **Built:** `server/src/core/hostLink/client.ts`, `server/src/plugins/share/{pairedShare,linkRoutes,readRoutes}.ts`, the bearer secret and its routes removed, several addresses per device, "away" and "pair again" in the web app and Ludus, port published by compose; tests `server/test/host_link_clients.test.js`, `host_link_interop.test.js`, `listener/hostcert_test.go`; [server-security §3c](../tech/server-security.md#3c-host-link-the-tls-port-for-paired-hosts-adr-0015-amendment). After a security review: both sides confirm and choose to remember, limits on what a host may send, revoking closes connections (`host_link_review.test.js`). A second review added: pulled `.txt` files are checked, limits on copies and requests (`host_link_review2.test.js`). Not tried between two devices, through a proxy or VPN, or with the real ML stack.
15. **Hosts find each other on the local network.** **Built:** `server/src/core/discovery/`, "Hosts on this network" and the announcement switch in the web app and Ludus, tests `server/test/host_discovery.test.js`; [server-security §3d](../tech/server-security.md#3d-finding-hosts-on-the-local-network-adr-0015-amendment). Discovery finds addresses only. Not tried between two devices.

## Later

- _(done, #1147: [HOST-STATE-MIRROR](HOST-STATE-MIRROR.md))_ Mirroring a running game's host state to the standby host.
- Android host: the app has a room listener since #1144 ([ROOM-LISTENER](ROOM-LISTENER.md) §6) and announces itself like any standby host; not run on devices.
