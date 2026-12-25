---
type: Task
title: 'Room listener (ADR-0014 path A): design and slices'
description: 'Design of the room listener, the Go helper a guest reaches after one QR scan: handshake, channel protocol between guests, listener and host page, how the companion server starts it, and the slices to build it.'
tags: [party, webrtc, qr, transport, listener, go, spec]
status: draft
generated:
  at: 2026-12-21T12:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-21T00:00:00Z
  method: 'Design. The handshake was run in the spike (report 2026-12-20, Chromium 158, one machine); the protocol below is new and not built. File names of existing code were grepped on main.'
sources:
  - '../adr/0014-serverless-room-handshake.md'
  - '../reports/2026-12-20-webrtc-direct-listener-spike.md'
  - 'tools/spikes/webrtc-direct-listener/go/main.go'
  - 'src/modules/room-game/peerTransport.ts'
  - 'src/modules/room-game/roomStar.ts'
  - 'server/src/core/pairing.ts'
  - 'linux/ludus/server/command.py'
---

# Room listener (ADR-0014 path A)

Decisions: [ADR-0014](../adr/0014-serverless-room-handshake.md) (path A, stack: pion helper, Linux first). Evidence: [spike report](../reports/2026-12-20-webrtc-direct-listener-spike.md). Path B and the star transport it plugs into: [SERVERLESS-ROOMS](SERVERLESS-ROOMS.md).

## 1. Parts

| Part             | Where                                     | Job                                                                                                              |
| ---------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Room listener    | `listener/` (Go, pion), one static binary | Owns the UDP port and the certificate, accepts guests, forwards between guests and the host page. No game logic. |
| Companion server | `server/`                                 | Starts the listener as a child process when configured and tells a paired host page how to reach it.             |
| Host page        | web app on the host device                | Connects to the listener over a WebSocket on `localhost`, admits guests, is the star's hub (`PeerHostLike`).     |
| Guest page       | web app on a phone                        | Builds the listener's description from the invite link and connects (`PeerClientLike`).                          |

The listener is not bound to Ludus: any device that runs the companion server with the binary gets path A. Ludus ships the binary (slice 5). The Android app has no companion server: it starts the same binary itself and a Capacitor plugin takes the place of the WebSocket (§6).

## 2. Handshake (guest ↔ listener)

Version 2 of libp2p's `webrtc-direct` handshake without its Noise step, as run in the spike:

1. Join data in the invite link's fragment query: `wd=<address>:<port>:<base64url sha-256 of the certificate>`, 62 characters for IPv4. Several addresses: repeat the address part separated by `,` before the port (`wd=192.168.1.20,10.42.0.1:47800:<hash>`), at most 4. IPv6 addresses stand in brackets (`wd=192.168.1.20,[fd00::1]:47800:<hash>`; the link escapes them as `%5B` `%5D` so messengers do not cut it); link-local ones (`fe80::/10`) are not allowed, they need a zone.
2. The guest creates a data channel and an offer and applies the offer unchanged.
3. It builds the answer itself: the address(es) as host candidates, IPv4 and IPv6 side by side, `IN IP4` or `IN IP6` after the first one, the fingerprint, `a=setup:passive`, `a=ice-lite`, and as ICE user name and password of the host `wd1/<guest's own ICE password>`.
4. The listener reads `USERNAME = <host name>:<guest name>` from the first STUN packet, derives the guest's password from the host name and creates the connection. It does not check the guest's fingerprint.

The listener binds the UDP port for both families (two sockets, `listener/mux.go`); without IPv6 it logs a warning and serves IPv4 only. The IPv6 path is covered by Go tests over `[::1]`; **Unverified:** a browser over IPv6 and a real IPv6-only Wi-Fi (the build container has no IPv6).

A web app from before the IPv6 change rejects a `wd` value with an IPv6 address as a whole and joins over the brokers.

No STUN or TURN server, no SDP rewriting, nothing travels from guest to host before the connection.

## 3. Channel protocol

All frames are text. The listener does not read game messages.

Guest ↔ listener (data channel):

| Direction        | Frame                                    | Meaning                                                                    |
| ---------------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| guest → listener | first frame, at most 2,000 bytes (UTF-8) | The hello. Opaque to the listener; handed to the host page, which decides. |
| listener → guest | `{"t":"welcome"}`                        | Always the first frame the guest receives: the host page admitted it.      |
| both             | any text                                 | After the welcome: forwarded unchanged to or from the host page.           |

A guest that is not admitted within 20 s, or whose hello the host page rejects, is closed. A closed guest's ICE user name is ignored for 60 s (browsers keep sending STUN).

A guest that falls silent (Wi-Fi gap, phone asleep) keeps its place for about 35 s: ICE's "disconnected" after 10 s can recover and is ignored, "failed" 25 s later ends the connection.

Host page ↔ listener (WebSocket `ws://127.0.0.1:<control port>/host?token=<host token>`, JSON frames):

| Direction       | Frame                                       | Meaning                                                                                 |
| --------------- | ------------------------------------------- | --------------------------------------------------------------------------------------- |
| listener → host | `{"t":"hello","peer":7,"data":"…"}`         | A guest sent its hello. Pending hellos are sent again when a host page connects.        |
| host → listener | `{"t":"admit","peer":7,"id":"<device id>"}` | Admit under this id. A connected guest with the same id is closed first (guest reload). |
| host → listener | `{"t":"drop","peer":7}`                     | Reject.                                                                                 |
| listener → host | `{"t":"roster","ids":["…"]}`                | Sent when a host page connects: the admitted guests (host page reload).                 |
| listener → host | `{"t":"left","id":"…"}`                     | An admitted guest is gone.                                                              |
| listener → host | `{"t":"msg","from":"<id>","data":"…"}`      | A frame from an admitted guest.                                                         |
| host → listener | `{"t":"send","to":["<id>"],"data":"…"}`     | A frame for these guests; without `to` for all admitted guests.                         |

Rules:

- One host page at a time; a new WebSocket replaces the old one. While no host page is connected, guests stay connected and their frames are dropped.
- Frames to the host page wait in a queue of 256 (`listener/hostlink.go`), so a host page that does not read never holds up the guests or the UDP port. When the queue is full, further frames are dropped; once the host page has read the rest it gets the `roster` and the waiting hellos again, as after a reconnect. A WebSocket that takes no data for 5 s is closed and the page connects again.
- The hello carries what the host page needs to decide: `{ room, id, proof }`. `id` is the party player id (the star routes by it). `proof` is a short text encrypted with the room key (`encryptPayload` in `src/modules/sync/roomCrypto.ts`); the host page decrypts it with the key of that room. `src/lib` may not import `src/modules`, so the party wiring passes both functions into the links (slice 5).
- A guest sends its hello again if no welcome came within 1 s (#1255): listeners from before that fix lose about 30 % of the first ones, because the message could be handled before the channel's open event. A listener drops the repeat while the guest waits, and the host page ignores it afterwards.
- Chromium under load sometimes refuses the guest's own offer (`Fingerprint provided but no identity available`, 7 of 400 attempts with eight guests at once). That attempt ends within milliseconds and the next one follows after 1 s.
- A guest retries a failed or lost connection after 1, 2, 4, 8 s, then every 8 s. A link that was never open slows to one attempt per 60 s after 3 failures, without giving up, and the lobby says the host is probably not in this Wi-Fi (`listenerNotice.ts`). A wrong room key looks the same to the guest.
- Limits: 64 connections, 16 of them not yet admitted. Before its data channel opens, a connection counts separately: at most 16, at most 4 per source address, for at most 10 s, because one packet from any device in the network starts one. A frame is at most 65,536 bytes (larger game messages are split by `src/lib/webrtc/qrLink/chunking.ts` before they reach the link).
- The late-joiner state stays in the host page (`peerTransport.ts`, `onPeerConnected`). The spike's state cache in the listener is not built: a guest that reloads while the host page is reloading gets the state when the host page is back.

## 4. Process and configuration

- `nexumia-listener --udp 47800 --control 0 --data <dir>`: `--control 0` picks a free loopback port. The certificate (`listener-cert.pem`, ECDSA P-256, 10 years) is created in `<dir>` on first start.
- On start it prints one JSON line to stdout: `{"ready":true,"udp":47800,"control":41234,"certHash":"…","hostToken":"…"}`. The host token is random per start, so after three failed attempts in a row the host page asks `GET /api/room-listener` again for the control URL and the join data (`ListenerHostLink` `findControlUrl`, #1774). It exits when stdin closes, so it never outlives the server.
- Companion server: the environment variables `ROOM_LISTENER` (`off` disables), `ROOM_LISTENER_BIN` (path; default next to the server or in the working directory), `ROOM_LISTENER_UDP_PORT` and `ROOM_LISTENER_DIR`. When the binary exists, the server starts it, restarts it after a crash with a delay, and serves `GET /api/room-listener` (API key required): `{ available, udpPort, certHash, addresses, controlUrl }`. `addresses` are the server's LAN addresses (`server/src/core/lanAddresses.ts`): IPv4 first, then unique local IPv6 (`fc00::/7`), then global IPv6; no link-local, and on Linux no temporary privacy addresses (`/proc/net/if_inet6`; other systems do not tell them apart). The invite link takes the first 4, so on a device with 4 or more IPv4 addresses no IPv6 address reaches the guest; `controlUrl` contains the host token and is only useful on the same device.
- The host page's WebSocket to `127.0.0.1` falls under Chrome's Local Network Access check: Chromium 158 refused it from a page that is not local (`ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`) and allowed it from a `localhost` page. The hosted page needs the same browser permission it already needs for the paired server at `http://localhost`; **Unverified** whether one grant covers both. Fallback if it does not work in a browser: the host page connects to the listener as a WebRTC peer. The guest's WebRTC connection was not blocked.
- The UDP port must be reachable from the Wi-Fi. A firewall on the host device needs a rule for it (**Unverified** for postmarketOS).

## 5. Slices (one PR each)

1. _(done, #1120)_ ADR-0014 update and this file.
2. _(done, #1121)_ **Listener**: `listener/` with the handshake, the protocol of §3, limits, tests (Go, a pion client as the guest), CI job that tests and builds linux x64 and arm64.
3. _(done, #1122)_ **Server**: start and supervise the listener, `GET /api/room-listener`, config, tests with a fake binary.
4. _(done, #1125; run in Chromium against the real binary)_ **Web links**: pure logic for the join data and the answer (`src/lib/webrtc/logic/`), `DirectClientLink` (`PeerClientLike`, reconnect with backoff, join data in session storage) and `ListenerHostLink` (`PeerHostLike` over the WebSocket), tests against fakes.
5. _(done; run end to end in Chromium only)_ **Party wiring**: `src/modules/party/logic/partyDirectLinks.ts` (host and guest objects, `resumePartyDirectLinks` called from `universalPartyManager.subscribeToParty`, so a reload on any page of the room takes the connection up again), `partyDirectHello.ts` (room-key proof), `hooks/usePartyDirectJoin.ts`, `src/lib/companion/roomListenerApi.ts` (only a server on `localhost` counts). The host's invite QR carries `wd=` instead of the two-scan offer (157 characters with room and key); a connected guest's QR carries the same `wd=`. The guest keeps the join data in session storage (`party_direct_join_<room>`) until it leaves. The copied invite link carries the same `wd=` (#1135; `inviteUrlFor` in `src/modules/party/logic/inviteUrl.ts`), never the two-scan offer.
   5a. _(done; run end to end in Chromium with two servers on one machine, not on two devices)_ **Host handover** ([ADR-0015](../adr/0015-two-host-devices.md), [TWO-HOSTS](TWO-HOSTS.md)): `partyDirectHandover.ts`, started by `universalPartyManager.subscribeToParty`. Every device whose paired server has a listener announces its `wd` value as standby host (`setHostJoin`). On a host change: the new host opens its own listener, the others connect to it (`startPartyDirectGuest` with the announced join data), and without a listener on the new host the direct connection is dropped. A guest that missed the change (offline, reload) reconnects when the join data in the host's first live presence ping differs from the remembered one (#1137).
6. _(done: #1127, #1139; the check on the phone is open, see [LINUX-HOST-APP](LINUX-HOST-APP.md) step 4)_ **Ludus**: ship the binary with the app and switch the listener on in the server it starts; show the state in the window.
7. _(built, #1144; emulator test in CI, **not yet run on a real device**)_ **Android**: the same binary behind a Capacitor plugin, §6.
8. _(done by the path B work, PR #1118)_ **Tabletop on the star**: `createStarAwareMailbox` (`src/modules/room-game/starAwareMailbox.ts`) gives `useTabletopSync.ts` the room star when one exists; tracked in [SERVERLESS-ROOMS](SERVERLESS-ROOMS.md).
9. _(done, #1143)_ **Melodiq (karaoke) on the star**: phones, including their microphone pitch, use the room's star; no change to the listener was needed. [MELODIQ-ON-THE-STAR](MELODIQ-ON-THE-STAR.md).

Shipping (#1138): the server's Docker image and its x64 release archives contain the listener ([deployment §4](../tech/deployment.md#4-companion-server)); the ARM64 archives do not yet.

Scope until slice 6: the party lobby and the room games on `getRoomTransport()`. Tabletop rides on the same star (slice 8); Melodiq phones too (slice 9).

End-to-end run of slice 5 (2026-12-21, headless Chromium 158, Vite dev server, the built server with the real listener, host and guest in separate browser contexts, both public brokers unreachable): the QR carries `wd=` and no offer; the guest is connected and both lobbies list both players; guest reload reconnects, also without `wd=` in the address bar; after a host page reload the guest is still counted and listed. 10 of 10 checks.

Committed, repeatable run (#1142): `npm run e2e:room-listener` ([`scripts/e2e/README.md`](../../scripts/e2e/README.md); not in CI). 2026-12-21, headless Chromium, two built servers with the real listener on one machine, no host name but `localhost` resolvable: **34 of 34 checks** pass.

- Lobby (13): as the run above.
- Room game (9, Dice Grid): the guest's roll reaches both, each sees the other's progress, the guest gets its sheet back after a reload inside the game, the host's next move reaches it.
- Handover (12): a device with its own server joins as a guest, the host hands over, the old host and a third guest follow to the new listener, all three stay listed.

Found by the run and fixed with it: a guest that joined by QR code dropped its direct connection when the first state from the host arrived, because the empty host id before it counted as a handover (`logic/partyDirectHandover.ts`). Also seen: a new connection after a reload usually takes about 1 s, sometimes about 12 s because the first attempt runs into the 10 s connect timeout (2 of 25 guest reloads in a row; cause not investigated). Seen and left as it is: after a handover the old host's lobby shows no "Connected directly to the host" notice although it is connected (`PartyDirectLinkCard` decides at its first render).

Open for all slices: the device run on a real Wi-Fi (Android Chrome, iOS Safari, Firefox, the Phosh phone), shared with path B ([SERVERLESS-ROOMS](SERVERLESS-ROOMS.md) slice 7).

## 6. Android app (#1144)

The app is the host device and has no companion server. Code: `RoomListenerPlugin.java`, `RoomListenerHelper.java`, `RoomListenerService.java`, `LanAddresses.java` in `android/app/src/main/java/com/localgamegalaxy/melodiq/`; web side `src/lib/companion/nativeRoomListener.ts`.

| Question     | Decision                                                                                                                                                            | Why                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Packaging    | The executable as `jniLibs/<abi>/libnexumia_listener.so`, started as a child process; not `gomobile bind`                                                           | Same binary, protocol and tests as on Linux, no fifth tool chain, a crash does not take the app down. Android 10+ runs executables only from the native library folder, so the APK unpacks them at install (`useLegacyPackaging`). |
| ABIs         | `arm64-v8a`, `armeabi-v7a`, `x86_64`                                                                                                                                | An APK with native code installs only on devices with one of its ABIs; many TVs are 32-bit. 32-bit x86 devices can no longer install the app.                                                                                      |
| Bridge       | Frames as lines on stdin and stdout (`listener/stdio.go`), plugin events to the page; no loopback WebSocket                                                         | No port and no token other apps could reach, no Local Network Access prompt, no exception from Android's ban on clear-text connections. The process ends with the app because its stdin closes.                                    |
| Join data    | `fetchRoomListener` asks a paired server on this device first, then the plugin (`describe`); same `RoomListenerAccess`, with `createSocket` for the plugin          | Lobby, QR code and handover need no second path.                                                                                                                                                                                   |
| Lifetime     | Process and foreground service (type `connectedDevice`) run while the page has a connection: from opening the room as host until leaving it or swiping the app away | `describe` starts the process only to read the certificate hash and stops it again: every app in a room asks, because it could become the standby host (ADR-0015).                                                                 |
| Page reload  | The process stays 60 s for the page to come back; the same after a crash of the listener                                                                            | Guests stay connected; after a crash the page connects again (`ListenerHostLink` retry) and guests reconnect to the same port and certificate.                                                                                     |
| Notification | "Party room open"; the app does not ask for the notification permission                                                                                             | From Android 13 the service runs without it and only the notification is hidden.                                                                                                                                                   |
| Certificate  | In `noBackupFilesDir`                                                                                                                                               | It holds a private key; `allowBackup` is on for the app.                                                                                                                                                                           |
| Addresses    | Wi-Fi, hotspot, cable, tethering; never mobile data or VPN; IPv6 only without IPv4                                                                                  | Those often look private but no guest reaches them, and an invite link holds four addresses at most. Android does not tell an app which IPv6 addresses are temporary.                                                              |

- **Size:** the three binaries add 15 MB to the APK (4.7 to 5.2 MB each, compressed); the debug APK is 37.6 MB. A device unpacks only its own ABI (11 to 13 MB).
- **Interface list:** from Android 11 an app may not list network interfaces the way Go does. The dependency `wlynxg/anet` has another way but finds the Android version only in cgo builds, and `arm64-v8a` is built without cgo. The app passes `--android-sdk`; without it no guest could connect.
- **Invite link:** the app runs on `https://localhost`, so links for others name the hosted app (`shareOrigin` in `src/lib/secondScreen.ts`).
- **Android 17:** the app targets API 37 and needs `ACCESS_LOCAL_NETWORK` to reach guests; `LocalNetworkPrompt` asks at app start ([deployment](../tech/deployment.md)). Without the permission `describe` answers `available: false`, so the QR code falls back to two scans. A room that was already open when the permission was given keeps two scans until it is opened again.
- **Crash:** if the listener dies, the service stays up to 60 s, also when the first reconnect fails, because Android may refuse to start it again from the background.
- **Google Play:** there is no listing today. The executable is part of the APK and nothing is downloaded, which is what Play's rule on downloaded code is about, but a review may still question a bundled executable. A listing also needs a declaration for the foreground service type `connectedDevice`. **Unverified:** no Play review was tried. If it fails, `gomobile bind` is the way out: `hub.go` and `rtc.go` stay, `stdio.go` and `RoomListenerHelper` go.
- **Checked:** Go tests for `--stdio`; Java unit tests against the real Linux binary; in CI (`android.yml`) `RoomListenerDeviceTest` on Android 14 and Android 17 emulators (x86_64; on 17 also without the local network permission): the app's web view hosts over the plugin and joins as a guest, the service runs exactly while the room is open, and it survives a killed listener with a failed first reconnect.
- **Open (real device, [owner checks](../owner-checks.md)):** the `arm64-v8a` binary, a second phone over Wi-Fi and over the phone's hotspot, screen off and app in the background for longer, battery use, vendor battery savers. Known limits: the web view may be slowed down in the background, and Android 12+ may end child processes of apps in the background (`PhantomProcessKiller`); then the page connects again.
