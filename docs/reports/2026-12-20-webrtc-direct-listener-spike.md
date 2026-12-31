---
type: Report
title: 'Spike: WebRTC listener a guest reaches after one QR scan (ADR-0014 path A)'
description: 'Result of the path A spike: a host-side WebRTC listener on one fixed UDP port accepts a browser that knows only address, port and certificate hash. Two working Linux prototypes (node-datachannel, pion), candidate stacks for Linux and Android, what was run and what is assumed, recommendation and open decisions.'
tags: [webrtc, transport, qr, signaling, offline, party, spike, linux, android]
status: draft
generated:
  at: 2026-12-20T23:59:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-20T00:00:00Z
  method: 'Built and ran both prototypes in tools/spikes/webrtc-direct-listener against headless Chromium 158 on one Linux x64 machine (results in §2). Library capabilities were read from the installed sources where marked "installed", otherwise looked up by a research agent at the URLs in §6. No phone, no Firefox, no Safari, no real Wi-Fi, no Android device, no arm64 machine.'
sources:
  - 'tools/spikes/webrtc-direct-listener/'
  - 'docs/adr/0014-serverless-room-handshake.md'
  - 'linux/ludus/server/command.py'
  - 'server/package.json'
  - 'https://raw.githubusercontent.com/libp2p/specs/master/webrtc/webrtc-direct.md'
---

# Spike: WebRTC listener a guest reaches after one QR scan

Answers open point 1 of [ADR-0014](../adr/0014-serverless-room-handshake.md#open-points). Prototype and test: [`tools/spikes/webrtc-direct-listener/`](../../tools/spikes/webrtc-direct-listener/README.md) (not product code, in no build).

## 1. Result

- **Feasible.** A listener outside the browser accepts a guest it has never heard of. The guest page needs only address, UDP port and certificate hash; nothing travels from guest to host before the connection. Measured with two different stacks.
- **The join data is 62 characters** for an IPv4 address (`wd=192.0.2.2:47800:<43 characters hash>`), constant for the life of the certificate.
- **Guest reload:** reconnects silently from session storage (70–75 ms to an open channel on one machine).
- **Host page reload:** guests stay connected; the listener keeps their connections and the last state message.
- **No SDP rewriting is needed** (variant v2 below). ADR-0014 assumed the guest must change its ICE user name; Chrome plans to forbid that (§4).
- **Recommendation:** build path A on **pion (Go)** as one small helper for Linux and Android (§5). Decisions for the maintainer: [Q37, Q38](../open-questions.md).

## 2. What was run

Setup: headless Chromium 158.0.8127.88 (pre-installed Playwright), one Linux x64 container, IPv4 only, every guest and the host page in its own browser context. `iceServers: []`. The listener's HTTP port stands in for the hosted page.

How it works (both prototypes):

1. The listener owns one UDP socket and one certificate (file, created on first start; the fingerprint was identical over all restarts).
2. The guest page creates a normal offer and applies it unchanged. It then builds the host's answer itself: address, port and fingerprint from the link, and as the host's ICE user name and password the string `wd1/<guest's own ICE password>`.
3. The guest's first STUN packet carries `USERNAME = <host name>:<guest name>`. The listener reads both names from it, so it knows the guest's ICE user name and password, and creates the connection for that guest. It does not check the guest's DTLS fingerprint.
4. The guest's first message in the channel is the room key; the listener drops the connection otherwise.
5. A local WebSocket stands in for the host page. The listener forwards between it and the guests and keeps the last message marked as state.

This is version 2 of libp2p's `webrtc-direct` handshake with a different prefix and without libp2p's Noise step [1]. Variant v1 (guest rewrites its own ICE user name and password) was run too.

| Check (`test/run.mjs`, 11 checks per run)                              | node-datachannel 0.33.7 | pion/webrtc 4.2.30 (ICE-lite) |
| ---------------------------------------------------------------------- | ----------------------- | ----------------------------- |
| Guest joins from link data only                                        | Yes, 64 ms              | Yes                           |
| Messages host page → guest and guest → host page                       | Yes                     | Yes                           |
| Second guest on the same UDP port, receives the cached state           | Yes                     | Yes                           |
| Guest reload without link data (session storage), same player id       | Yes, 75 ms              | Yes                           |
| Old connection of the reloaded guest is removed from the roster        | Yes                     | Yes                           |
| Host page reload: both guests stay connected, messages flow afterwards | Yes                     | Yes                           |
| Wrong room key                                                         | Dropped                 | Dropped                       |
| Wrong certificate hash in the link                                     | Does not connect        | Does not connect              |
| Variant v1 (rewritten ICE credentials)                                 | 11/11                   | 11/11                         |
| Answer without `a=ice-lite` although the listener is ICE-lite          | n/a                     | 11/11                         |
| Listener address `127.0.0.1` (a host page on the same device)          | 11/11                   | not run                       |

Also measured:

- The guest's own candidates were mDNS names (`….local`). The listener never resolved them; it answers to the address the packet came from. The mDNS problem of path B does not exist in path A.
- Go helper, static, stripped: linux/amd64 11.0 MB, linux/arm64 10.4 MB (4.0 MB gzipped), android/arm64 11.6 MB. The Android binary was only built, not run; with Go 1.24 it needs `-ldflags=-checklinkname=0` (dependency `wlynxg/anet`).
- node-datachannel: 13 MB native addon for linux-x64 on disk; 14 MB with `ws`.

Found while building (each costs a follow-up in a product listener):

- **node-datachannel, garbage collection.** An `IceUdpMuxListener` that nothing references is collected after a few seconds and the port closes without an error. The prototype keeps a reference.
- **node-datachannel, IPv6.** The default socket is dual-stack and failed on the IPv4-only container; the prototype binds `0.0.0.0`. A product listener must handle both families. IPv6 was not tested at all.
- **node-datachannel** needs `disableAutoNegotiation: true`, otherwise it answers on its own and the ICE credentials cannot be set.
- **Dropped guests come back.** A browser keeps sending STUN for about 15–30 s, so a guest dropped for a wrong key gets a new connection object again and again. Needs a short deny list and a cap on pending connections; every device on the Wi-Fi can make the listener allocate a connection (libp2p's spec asks for rate limiting for the same reason [1]).
- **pion** drops the first packet of an unknown guest (`OnUnhandledPacket` only reports it); the browser's retransmission connects. No visible delay in the test.

## 3. Not tested (assumptions)

| Topic                                                        | State                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Firefox, Safari (desktop and iOS)                            | **Unverified.** v2 uses only standard calls (unchanged offer, locally built answer). The `/` in the host's ICE user name is a legal character; libp2p uses the same form.                                                                                                                             |
| Real phones, real Wi-Fi, phone hotspot, client isolation     | **Unverified.** All runs were on one machine.                                                                                                                                                                                                                                                         |
| Android host                                                 | **Unverified.** Only cross-compiled. No Capacitor plugin, no run on a device, no check of battery or background limits.                                                                                                                                                                               |
| Linux arm64 (Phosh phone), postmarketOS firewall             | **Unverified.** An inbound UDP port may need a firewall rule on the phone.                                                                                                                                                                                                                            |
| Chrome Local Network Access for a public HTTPS page → LAN IP | **Unverified.** A probe with `--ip-address-space-overrides` and the `LocalNetworkAccessChecks*` features still connected, but nothing confirmed that the switch moved the test page into the public address space. A libwebrtc change that asks for this permission for local candidates exists [10]. |
| Host page ↔ listener from the hosted HTTPS page              | **Unverified.** The test page was `http://localhost`. See §5 for a bridge that avoids `ws://`.                                                                                                                                                                                                        |
| Listener restart while guests are connected                  | Not run. The certificate and port persist, so the stored join data stays valid; the guest page needs a retry loop (**inference**).                                                                                                                                                                    |
| Guest sleep, Wi-Fi change, long sessions                     | Not run.                                                                                                                                                                                                                                                                                              |
| node-datachannel inside the `pkg` single binary of `server/` | Not run. `pkg` unpacks `.node` files to a cache directory at first start [9].                                                                                                                                                                                                                         |
| IPv6, several host addresses in one QR                       | Not run.                                                                                                                                                                                                                                                                                              |

## 4. Candidate stacks

Needed: (a) hook for packets of unknown guests on one fixed port, (b) set the local ICE credentials per connection, (c) skip the fingerprint check, (d) certificate from a file. "installed" = read from the installed package in this spike; other rows are from the URLs in §6.

| Stack                                 | a–d                                                                                                                                                                                                            | Licence (repo is AGPL-3.0-or-later) | Latest             | Linux                                                                                               | Android                                                                                                        |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **pion/webrtc** (Go)                  | All, plus ICE-lite. `ice.UDPMuxParams.OnUnhandledPacket`, `SettingEngine.SetICEUDPMux`, `SetICECredentials`, `SetLite`, `DisableCertificateFingerprintVerification`, `CertificateFromPEM` (installed, **ran**) | MIT, compatible                     | 4.2.30, 2026-12-13 | Static binary beside the server, 10–11 MB, no runtime dependency                                    | Same code via gomobile (`.aar`) or as an executable in the APK. Built for android/arm64, **not run** [2][3][4] |
| **node-datachannel** (libdatachannel) | All, no ICE-lite. `IceUdpMuxListener.onUnhandledStunRequest`, `setLocalDescription(type, {iceUfrag, icePwd})`, `disableFingerprintVerification`, `certificatePemFile` (installed, **ran**)                     | MPL-2.0, compatible                 | 0.33.7, 2026-11-29 | Inside the Node server. Prebuilt for linux x64/arm64, glibc and musl, 12–17 MB                      | Its `android-arm64` build is for Node on Android (Termux), not for an app                                      |
| libdatachannel via JNI                | The C++/C API has b–d [6]; `libdatachannel-java` exposes the mux switch but not b–d or the listener [8]                                                                                                        | MPL-2.0                             | 0.25.0             | —                                                                                                   | Needs a fork or own JNI code                                                                                   |
| `@libp2p/webrtc`                      | Its Node listener is node-datachannel with exactly these calls [5]                                                                                                                                             | Apache-2.0 or MIT                   | 8.0.3              | Not usable alone: needs libp2p's upgrader, Noise, peer ids (28 dependencies). Good template to read | —                                                                                                              |
| werift (TypeScript)                   | ICE-lite yes; no mux, no hook, no switch for the fingerprint check found                                                                                                                                       | MIT                                 | 0.29.4             | Would need patches                                                                                  | —                                                                                                              |
| str0m, webrtc-rs (Rust)               | str0m: all (you own the socket). webrtc-rs: b–c yes, hook not confirmed                                                                                                                                        | MIT / Apache-2.0                    | 0.26.0 / 0.21.4    | Possible; a third language with no gain over pion                                                   | Possible via JNI, not looked at further                                                                        |
| Google libwebrtc (`org.webrtc`)       | None of a–c in the Java API [7]                                                                                                                                                                                | BSD                                 | —                  | —                                                                                                   | Cannot be the listener                                                                                         |
| aiortc (Python, Ludus is Python)      | No mux, no hook, fingerprint check has no switch                                                                                                                                                               | BSD-3                               | 1.17.2             | Not suitable                                                                                        | —                                                                                                              |

Browser side:

- **Chrome and rewritten ICE credentials.** libp2p's spec says a Chromium field trial (`WebRTC-NoSdpMangleUfrag`) blocks rewriting the ICE user name and so breaks v1; it added v2 for that reason [1]. v1 worked in Chromium 158 here, but path A should use v2 only.
- **Certificate lifetime.** The listener's certificate is a file, so the QR can stay valid for years (a browser certificate expires after 30 days, ADR-0014 §Verification).

## 5. Recommendation

**Build path A. Stack: pion, as one helper program ("room listener") for both host apps.**

- One implementation of the listener and its channel protocol for Linux and Android. With node-datachannel on Linux, Android needs a second stack anyway, because the Android app has no Node server and `org.webrtc` cannot listen.
- The server stays free of native addons (the `pkg` bundle and the Docker image do not change). On Linux the helper is a child process, started like the server by Ludus' supervisor or by the server itself.
- ICE-lite and static linking; the licence is MIT.
- Cost: Go becomes a fourth toolchain in the repository and CI (build for linux x64/arm64 and android arm64). This is the maintainer's call (Q37).
- If the Android host is not wanted soon, node-datachannel inside `server/` is the smaller step for Linux alone: no new language, about 130 lines in the prototype. It would be replaced or duplicated when Android comes (Q38).

Design points for the build (not decisions for the maintainer):

- **v2 handshake only**, prefix `wd1/`, room key (ADR-0009) as first message, then the existing transport messages.
- **Host page as a peer.** The host's game page can connect to the listener on `127.0.0.1` through the same WebRTC path, with a host secret instead of the room key. That needs no `ws://` from an HTTPS page and works the same in a browser and in the Capacitor web view (**inference**; the loopback run in §2 used a guest, the host role was a WebSocket).
- **State stays in the page.** The listener only keeps the last state message per channel, as ADR-0014 "Late joiners" describes for the host transport. After a host page reload the game itself must restore from that; whether each game can is not part of this spike.
- **Hardening:** deny list for dropped guests, cap on pending connections, timeout for guests that never send the key (15 s in the prototype).
- **QR content:** `wd=<address>:<port>:<base64url sha-256>`; several addresses (IPv4 and IPv6, hotspot and Wi-Fi) need a list. Not designed here.

Suggested order: (1) device run of the prototype on a real Wi-Fi with Android Chrome, iOS Safari and Firefox, and on the Phosh phone — this is the remaining risk and needs no product code; (2) ADR-0014 update (v2, stack, bridge); (3) helper with tests; (4) `PeerClientLike` for path A in the web app; (5) Ludus integration and QR; (6) Android plugin.

## 6. Sources

1. libp2p `webrtc-direct` specification (v1, v2, server rules): <https://raw.githubusercontent.com/libp2p/specs/master/webrtc/webrtc-direct.md>
2. go-libp2p listener (pion settings used in production): <https://raw.githubusercontent.com/libp2p/go-libp2p/master/p2p/transport/webrtc/listener.go>
3. pion/webrtc and pion/ice API: <https://pkg.go.dev/github.com/pion/webrtc/v4>, <https://pkg.go.dev/github.com/pion/ice/v4>
4. Release dates: <https://proxy.golang.org/github.com/pion/webrtc/v4/@latest>, npm registry (`npm view node-datachannel`)
5. js-libp2p Node listener: <https://raw.githubusercontent.com/libp2p/js-libp2p/main/packages/transport-webrtc/src/private-to-public/listener.ts>
6. libdatachannel configuration and C API: <https://raw.githubusercontent.com/paullouisageneau/libdatachannel/master/include/rtc/configuration.hpp>, <https://raw.githubusercontent.com/paullouisageneau/libdatachannel/master/include/rtc/rtc.h>
7. `org.webrtc.PeerConnection` (Stream's build): <https://raw.githubusercontent.com/GetStream/webrtc/main/sdk/android/api/org/webrtc/PeerConnection.java>
8. libdatachannel-java: <https://raw.githubusercontent.com/pschichtel/libdatachannel-java/main/README.md>
9. `pkg` and native addons: <https://raw.githubusercontent.com/yao-pkg/pkg/main/docs-site/guide/native-addons.md>
10. Chrome Local Network Access (search results only, pages not readable from the spike environment): <https://developer.chrome.com/blog/local-network-access>

Not confirmed by the lookup (hosts blocked or nothing found): rollout date of Chrome's ban on rewritten ICE credentials; current Firefox and Safari behaviour; size of a gomobile `.aar`; whether Local Network Access already applies to WebRTC in shipped Chrome.
