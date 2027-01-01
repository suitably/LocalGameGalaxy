---
type: ADR
title: 'ADR-0016: One web origin — host devices do not serve the web app, and no in-app game view'
description: 'The web app is served only from the hosted HTTPS origin; the companion server serves no static app, neither to the host (localhost) nor to guests (http://<LAN-IP>). Offline hosting relies on the service worker precache. The WebRTC bridge for a game view inside the Linux app is rejected. Decides #1149 (Q35), #1167 and #1168.'
resource: vite.config.ts
tags: [adr, pwa, offline, service-worker, origin, secure-context, companion-server, linux, webrtc]
status: stable
generated:
  at: 2026-12-22T10:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-22T00:00:00Z
  method: 'scripts/e2e/offline-host.mjs run in headless Chromium against the production build and the built companion server: 7 of 7 checks passed. Named files grepped. No phone, no Firefox, no Safari, and not the real hosted origin.'
sources:
  - 'scripts/e2e/offline-host.mjs'
  - 'vite.config.ts'
  - 'src/modules/sync/roomCrypto.ts'
  - 'src/modules/room-game/sealed/sealCrypto.ts'
  - 'src/lib/webrtc/directLink/listenerHostLink.ts'
  - 'server/src/core/app.ts'
  - 'linux/ludus/game_launcher.py'
---

# ADR-0016: One web origin

## Status

Accepted 2026-12-22. The maintainer delegated these decisions to the agent ("by best practice"); they can be reopened under the conditions below. Decides [#1149](https://github.com/suitably/LocalGameGalaxy/issues/1149) (former open question Q35), [#1167](https://github.com/suitably/LocalGameGalaxy/issues/1167) and [#1168](https://github.com/suitably/LocalGameGalaxy/issues/1168). It closes the last open item of [ADR-0014](0014-serverless-room-handshake.md)'s status and the "proposed next step" of [ADR-0012](0012-linux-host-app.md).

## Context

Three proposals would each run the web app from a second place: from the host device for guests (`http://<LAN-IP>`), from the companion server for the host itself (`http://localhost:<port>`), and in a web view inside the Linux app. The reason given for all of them was "it should work without internet" or "in one window".

Facts:

1. **An opened app already hosts without internet.** The service worker precaches the whole build except three things cached on first use: the Excalidraw fonts (a drawing game may show fallback fonts offline), since #2496 Tesseract (TuneTrace cannot read a card offline before) and, since #2597, the parts of Excalidraw in `assets/on-demand/`: its font subsetting (a drawing with text exported as SVG offline names its font instead of containing it) and its texts in languages the app does not have. It answers every navigation with `index.html` (`navigateFallback` in `vite.config.ts`). Measured: open the app once, stop the web host, then open the host app's pairing link. The page loads from the cache, pairs with the companion server on `localhost`, and games that were never opened before load. So #1167's premise, "hosting from the phone still needs internet to load the game itself", holds only for a browser that has never opened the app, or whose site data was deleted.
2. **A page on `http://<LAN-IP>` cannot join an encrypted party room.** Measured: no secure context, no service worker, no microphone and no `crypto.subtle`; a WebRTC data channel does open. Room payloads are encrypted with `crypto.subtle` ([ADR-0009](0009-mqtt-end-to-end-encryption.md), `roomCrypto.ts`) and so are private hands (`sealCrypto.ts`). Q35 listed only microphone, install and storage as costs; this one is worse.
3. **Browser storage is per origin, and the port is part of it.** A page on `http://localhost:<port>` starts without names, settings, saved rooms, room keys and service worker of the hosted app, and loses its own when the port changes.
4. **The host page needs no `RTCPeerConnection` for party rooms with the room listener.** It talks to the listener over a local WebSocket (`listenerHostLink.ts`, [ROOM-LISTENER](../tasks/ROOM-LISTENER.md)). What still needs WebRTC in the page: rooms without the listener (QR link), the pairing of the TV app, Melodiq's network TV screen, and Melodiq phones that are not on the room's star (phones in a party room use it since #1143, [ADR-0014](0014-serverless-room-handshake.md) open point 4). A view without `RTCPeerConnection` would also need the check in `resumePartyDirectLinks` (`partyDirectLinks.ts`) relaxed for hosts.

## Decision

1. **Guests: no app over `http://<LAN-IP>` (#1149, Q35: no).** The invite link always points to the hosted HTTPS origin. A guest who has never opened the app loads it once, mobile data is enough. Weakening the room encryption or shipping a JavaScript replacement for WebCrypto to a page that anyone on the Wi-Fi can alter is not an acceptable way around fact 2.
2. **Host: the companion server does not serve the web app (#1167: no).** Offline hosting uses the installed or once opened app. Answers to the issue's questions:
   1. A second origin for the host is not acceptable: split storage for a gain that exists only before the first load.
   2. Neither for the host nor for guests.
   3. Pairing stays as it is; there are no same-origin requests to exempt.
   4. No web build in the Flatpak, so no second offline npm source list and no second version of the app to keep in step.
3. **Linux app: no WebRTC bridge (#1168: no),** whatever the device run says. The bridge would add a native WebRTC library for Node on two architectures and an emulated `RTCPeerConnection` that both `simple-peer` and the plain connections of the QR link must accept, although the listener already is the native WebRTC endpoint behind a local WebSocket (fact 4). A web view would also have its own storage, separate from the phone's browser. The game stays in the browser.

## What stays open

- **Whether the phone's browser is good enough** (pairing, `http://localhost` from the HTTPS page, WebRTC, screen lock). Only the owner can find out: [#1164](https://github.com/suitably/LocalGameGalaxy/issues/1164). Its result does not revive the bridge.
- **Unverified:** the offline start in Firefox and Safari and on a real phone; how long browsers keep the cache of an app that is not installed (browsers may evict site data); Chromium's Local Network Access permission for requests from the hosted page to `http://localhost` ([ROOM-LISTENER §4](../tasks/ROOM-LISTENER.md#4-process-and-configuration)). The measurement used a `localhost` page as the hosted origin, where that check does not apply.

## When to reopen

- **Decision 2:** #1164 shows that the browsers on the phone cannot reach `http://localhost` from the hosted page at all, even with permission given. Then a page served on loopback is the fix, for the host only, and the constraints are: answer only requests with a loopback `Host` header (the Cloudflare tunnel also arrives from loopback), keep a fixed port, keep invite links on the hosted origin.
- **Decision 1:** browsers offer a way to give a LAN address a trusted certificate without an account, domain or manual installation.
- **Decision 3:** #1164 shows that the browser path fails for another reason. Then examine a plain web view whose rooms run over the listener's WebSocket, as a new issue.

## Alternatives considered

- **HTTPS on the LAN address:** a self-signed certificate shows a full-page warning on every guest phone; a public certificate for a private address needs a domain, DNS records and renewal, that is internet and a project-run service, against ADR-0014.
- **Serve the app on the LAN for games without microphone only:** those rooms are encrypted too (fact 2).
- **Serve on `localhost` only when offline:** the host would find an empty app exactly when there is no internet to fix it.
- **Download page in the Linux app that prepares the browser's cache:** an app cannot fill another program's service worker cache; opening the game once does it.

## Consequences

- No new server route, no new origin in CORS or pairing, no change to the Flatpak.
- The one requirement has to be known: open the game once with internet before a party without internet, on the host and on every guest phone. It is stated in `linux/README.md`.
- The precache is now a promise, not an optimisation. A change to `globPatterns`, `navigateFallback` or `maximumFileSizeToCacheInBytes` in `vite.config.ts` must keep `npm run e2e:offline-host` passing (CI job `e2e-smoke`, [`scripts/e2e/README.md`](../../scripts/e2e/README.md)).
