---
type: Task
title: 'Linux host app (Ludus): remaining slices'
description: 'Open work for the Phosh host app in linux/: Flatpak with Node, server, yt-dlp and ffmpeg, release channel, checks on the phone, download UI, and the later Android variant.'
tags: [linux, phosh, flatpak, melodiq, spec]
status: draft
generated:
  at: 2026-12-11T09:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-11T00:00:00Z
  method: 'Slice 1 implemented and tested (see tech/linux-host-app.md); the other slices are plans, with their unverified points marked.'
sources:
  - '../tech/linux-host-app.md'
  - '../adr/0012-linux-host-app.md'
  - 'https://github.com/nexumia-de/phosh-toolkit/blob/main/docs/flatpak-workflow.md'
---

# Linux host app (Ludus): remaining slices

Background: [ADR-0012](../adr/0012-linux-host-app.md), current state: [linux-host-app](../tech/linux-host-app.md). No GitHub issues exist for these slices yet.

## Done

- **Slice 1 (2026-12-11):** app skeleton, server supervisor, pairing and Open Game, song folder, log page, tests, CI test job.
- **Slice 2 (2026-12-11):** Flatpak manifest with Node, the server, yt-dlp; CI builds for x86_64 and aarch64 ([linux-host-app §6](../tech/linux-host-app.md#6-flatpak)).
- **Slice 3 (2026-12-11):** release channel: tags `ludus-v*`, nightly app, changelog fragments, publishing through nexumia-de/phosh-apps ([linux-host-app §7](../tech/linux-host-app.md#7-releases-and-the-app-repository)).
- **Step 2, downloads in the app (2026-12-21):** list of download jobs and free space; search and start stay in the web app ([linux-host-app §1a](../tech/linux-host-app.md#1a-downloads); #1165, #1166). Done before step 1, as it needs no phone; not tried on one.
- **Screenshots (2026-12-21, #1169):** demo mode and `[[screenshots.shot]]` in `linux/release.toml` ([linux-host-app §7](../tech/linux-host-app.md#7-releases-and-the-app-repository)).
- **Room listener in the Flatpak (2026-12-21, #1139):** module `nexumia-listener` ([linux-host-app §6](../tech/linux-host-app.md#6-flatpak)).
- **Module updates (2026-12-22, #1170, #1171):** CI checks `server-npm-sources.json` against `server/package-lock.json` ([linux-host-app §6](../tech/linux-host-app.md#6-flatpak)); the weekly update check reads the manifest's `x-checker-data` ([Module updates](../tech/linux-host-app.md#module-updates)).

## Next

1. **On the phone.** Install Party Games from the `nexumia` Flatpak remote, pair the browser, download a song, sing with a second phone. Record which browsers work (WebRTC, `http://localhost` from the HTTPS page), memory use, and whether the server survives the screen locking. Also open the game once, switch off internet access (keep the Wi-Fi), and check that Open Game still loads the app and connects ([ADR-0016](../adr/0016-one-web-origin.md)).
2. _(rejected 2026-12-22, #1167)_ **Offline web app** served by the companion server: a browser that opened the game once already hosts without internet ([ADR-0016](../adr/0016-one-web-origin.md)).
3. _(rejected 2026-12-22, #1168)_ **Game inside the app window** through a WebRTC bridge ([ADR-0016](../adr/0016-one-web-origin.md)).
4. **Room listener on the phone** (with step 1): check that the log shows `[RoomListener] ready on UDP 47800` and that a guest reaches the room directly. Open UDP 47800 in the phone's firewall if it has one.

## Later: Android host without the helper

The same goal for Android phones (the original request): a Capacitor plugin that stores and downloads songs on the device, USDB access in the client, and a third song source next to `server` and `local`. Not started; vocal separation stays off the phone. Open choices for the maintainer: yt-dlp bundle or NewPipeExtractor, APK-only distribution.
