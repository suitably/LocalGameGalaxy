---
type: ADR
title: 'ADR-0012: Linux host app (Ludus) manages the companion server; the game stays in the browser'
description: 'A GTK4/libadwaita app for Phosh phones, built with phosh-toolkit and kept in linux/ of this repository, runs the companion server on the phone. The games are neither rewritten natively nor shown in a WebKitGTK view, because WebKitGTK has no WebRTC.'
resource: linux/
tags: [adr, linux, phosh, gtk, flatpak, companion-server, webrtc]
status: stable
generated:
  at: 2026-12-11T09:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-11T00:00:00Z
  method: 'WebRTC probe run on 2026-12-11 in WebKitGTK 2.52.6 (Ubuntu 24.04, gir1.2-webkit-6.0); gnome-build-meta branch gnome-49 elements/sdk/webkitgtk-6.0.bst and webkitgtk.inc read on GitHub; the app run against server/dist with tests in linux/tests.'
sources:
  - 'linux/ludus/server/supervisor.py'
  - 'linux/ludus/window.py'
  - 'server/src/core/pairing.ts'
  - 'https://github.com/GNOME/gnome-build-meta/blob/gnome-49/elements/sdk/webkitgtk.inc'
  - 'https://github.com/nexumia-de/phosh-toolkit'
---

# ADR-0012: Linux host app (Ludus)

## Status

Accepted 2026-12-11 by the maintainer (name "Ludus / Party Games", location in this repository, song scope "download and play"). The step "game inside the app window" (below) was rejected on 2026-12-22 by [ADR-0016](0016-one-web-origin.md).

## Context

The maintainer's Melodiq backend (a companion server on another machine) failed. The goal is a host that needs no second machine: the phone that runs the party also downloads, stores and plays the songs. The first target is the maintainer's Linux phone (Fairphone 6, postmarketOS, Phosh, aarch64, 8 GB RAM); apps for it are built with [phosh-toolkit](https://github.com/nexumia-de/phosh-toolkit) (Python, GTK4, libadwaita, Flatpak).

Facts that shaped the decision:

- Nexumia is about 122,000 lines of game code (`src/games`, without tests and data) plus the room protocols; the phones in the room stay web clients.
- The Melodiq host needs WebRTC data channels: phones send pitch frames and network TV screens connect over them ([melodiq-architecture §2.3](../tech/melodiq-architecture.md#23-network--synchronization)).
- **WebKitGTK has no WebRTC.** A loopback data-channel test in a `WebKit.WebView` with `enable-webrtc` set reported that `RTCPeerConnection` does not exist (WebKitGTK 2.52.6, Ubuntu 24.04). The GNOME runtime's build file for WebKitGTK 2.54.1 (branch `gnome-49`) sets no `ENABLE_WEB_RTC` option. **Unverified:** the GNOME runtime build itself was not run (Flathub was not reachable from the agent session).
- The companion server already does everything needed for songs (USDB, yt-dlp, media serving, signaling at `/signaling`) and pairs a browser with a one-time link ([server-security §3a](../tech/server-security.md#3a-one-time-pairing-148)).

## Decision

1. **A native manager, not a second game.** `linux/` holds Ludus (app id `de.nexumia.Ludus`, visible name "Party Games"): a libadwaita app that starts and stops the companion server as a child process, chooses the song folder, shows the server's address and log, and opens the game in the browser, the first time through a one-time pairing link. Details: [linux-host-app](../tech/linux-host-app.md).
2. **The games stay web code.** No GTK rewrite (a second implementation of every game and protocol, against [AGENTS.md §3](../../AGENTS.md)), and no WebKitGTK view (no WebRTC).
3. **In this repository.** The app is versioned with the server it runs. This departs from phosh-toolkit's "one repository per app"; its release tooling supports several apps in one repository through a tag prefix (`ludus-v*`), as `domus` does.
4. **No vocal separation on the phone** in the first version: downloaded songs play in `original` mode; stems copied into the song folder are used.

## Alternatives considered

- **WebKitGTK view of the web app plus bundled server**: one window, but Melodiq cannot receive phones without WebRTC.
- **Own WebKitGTK build with WebRTC in the Flatpak**: hours of CI per build on aarch64 and an experimental GStreamer backend.
- **Electron**: WebRTC works, but it does not use the toolkit and adds a second UI stack.
- **Native GTK rewrite of the games**: see decision 2.
- **Own repository `nexumia-de/ludus`**: follows the toolkit rule, but the Flatpak would pin a commit of this repository, and server changes for the app would span two repositories.

## Rejected next step: the game inside the app window

**Rejected 2026-12-22** ([ADR-0016](0016-one-web-origin.md), #1168): the room listener already is the native WebRTC endpoint behind a local WebSocket. The original proposal:

`simple-peer` accepts a replacement WebRTC implementation (`wrtc` option). A bridge could give a WebKitGTK view an `RTCPeerConnection` for data channels that really runs in the bundled Node server, reached over a local WebSocket. It is extra code to keep working, so it is decided only after the first version has been used on the phone.

## Consequences

- The host uses two windows on the phone: Party Games and the browser.
- The browser must support WebRTC. **Unverified:** which browsers on the phone do.
- The repository gains a Python/GTK part with its own tests and CI job (`.github/workflows/linux-app.yml`); the JavaScript gates do not cover it.
- The Android variant ([open work](../tasks/LINUX-HOST-APP.md#later-android-host-without-the-helper)) is a separate decision.
