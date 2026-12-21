---
type: Task
title: 'Linux host app (Ludus): remaining slices'
description: 'Open work for the Phosh host app in linux/: Flatpak with Node, server, yt-dlp and ffmpeg, release channel, checks on the phone, download UI, offline web app, the WebRTC bridge for an in-app game view, and the later Android variant.'
tags: [linux, phosh, flatpak, melodiq, spec]
status: draft
generated:
  at: 2026-12-11T09:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-11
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

## Next

1. **On the phone.** Install Party Games from the `nexumia` Flatpak remote, pair the browser, download a song, sing with a second phone. Record which browsers work (WebRTC, `http://localhost` from the HTTPS page), memory use, and whether the server survives the screen locking.
2. **Offline web app:** the server serves the built SPA, so hosting needs no internet for the app itself (songs still do). Needs a server change and a decision on CORS/origin for the pairing link.
3. **Game inside the app window** (proposed in ADR-0012): `RTCPeerConnection` bridge to the Node server; decide after step 1.
4. **Screenshots:** `[[screenshots.shot]]` in `linux/release.toml` with demo data (fixed address and folder), so the metainfo shows the app and the release run smoke-tests the built Flatpak.
5. **Module updates:** the toolkit's `update-check.yml` for the manifest's `x-checker-data`, and a check that `server-npm-sources.json` matches `server/package-lock.json`.
6. **Room listener in the Flatpak:** a manifest module that builds `listener/` (Go; `org.freedesktop.Sdk.Extension.golang`, modules vendored for the offline build) and installs `nexumia-listener` next to the server's entry file, where the app already looks for it (`find_listener`). Open the UDP port in the phone's firewall if it has one, and check it on the phone with step 1.

## Later: Android host without the helper

The same goal for Android phones (the original request): a Capacitor plugin that stores and downloads songs on the device, USDB access in the client, and a third song source next to `server` and `local`. Not started; vocal separation stays off the phone. Open choices for the maintainer: yt-dlp bundle or NewPipeExtractor, APK-only distribution.
