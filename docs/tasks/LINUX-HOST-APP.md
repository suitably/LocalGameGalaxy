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

## Next

1. **Release channel.** `linux/release.toml` with `tag-prefix = "ludus-v"`, `linux/changelog.d/`, then `suitably/LocalGameGalaxy ludus-v*` in `nexumia-de/phosh-apps` `apps.txt` (owner). Must not collide with this repository's own release flow (`changelog-release.yml`, tags `v*`).
2. **On the phone.** Install the bundle from the CI artifact (`flatpak install --user de.nexumia.Ludus-aarch64.flatpak`), pair the browser, download a song, sing with a second phone. Record which browsers work (WebRTC, `http://localhost` from the HTTPS page), memory use, and whether the server survives the screen locking.
3. **Downloads in the app** (after 2): list of download jobs (`GET /api/usdb/jobs`) and free space; search and start stay in the web app.
4. **Offline web app:** the server serves the built SPA, so hosting needs no internet for the app itself (songs still do). Needs a server change and a decision on CORS/origin for the pairing link.
5. **Game inside the app window** (proposed in ADR-0012): `RTCPeerConnection` bridge to the Node server; decide after step 2.
6. **Module updates:** the toolkit's `update-check.yml` for the manifest's `x-checker-data`, and a check that `server-npm-sources.json` matches `server/package-lock.json`.

## Later: Android host without the helper

The same goal for Android phones (the original request): a Capacitor plugin that stores and downloads songs on the device, USDB access in the client, and a third song source next to `server` and `local`. Not started; vocal separation stays off the phone. Open choices for the maintainer: yt-dlp bundle or NewPipeExtractor, APK-only distribution.
