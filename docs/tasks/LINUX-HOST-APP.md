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

## Next

1. **Flatpak (`linux/de.nexumia.Ludus.yml`).** Modules: phosh-toolkit (pinned tag), Node 24 for x86_64 and aarch64, the built server with its production `node_modules` (offline npm sources generated from `server/package-lock.json`), yt-dlp, ffmpeg (check what the GNOME runtime already ships), then the app with `-Dserver_entry=/app/lib/nexumia-server/dist/index.js`. Permissions: network, `xdg-music`, Wayland/fallback X11. Licence texts per module and `docs/tech/dependencies.md` rows; call the toolkit's reusable `flatpak.yml` with `manifest: linux/de.nexumia.Ludus.yml` and `metadata: linux/data/*`. **Unverified:** the reusable workflow with a manifest in a sub-folder of a repository whose own tags are `v*`; the server's yt-dlp lookup (`services/ytdlp.ts`) inside the sandbox, where its pip and download fallbacks must not run.
2. **Release channel.** `linux/release.toml` with `tag-prefix = "ludus-v"`, `linux/changelog.d/`, then `suitably/LocalGameGalaxy ludus-v*` in `nexumia-de/phosh-apps` `apps.txt` (owner). Must not collide with this repository's own release flow (`changelog-release.yml`, tags `v*`).
3. **On the phone.** Install the bundle, pair the browser, download a song, sing with a second phone. Record which browsers work (WebRTC, `http://localhost` from the HTTPS page), memory use, and whether the server survives the screen locking.
4. **Downloads in the app** (after 3): list of download jobs (`GET /api/usdb/jobs`) and free space; search and start stay in the web app.
5. **Offline web app:** the server serves the built SPA, so hosting needs no internet for the app itself (songs still do). Needs a server change and a decision on CORS/origin for the pairing link.
6. **Game inside the app window** (proposed in ADR-0012): `RTCPeerConnection` bridge to the Node server; decide after slice 3.

## Later: Android host without the helper

The same goal for Android phones (the original request): a Capacitor plugin that stores and downloads songs on the device, USDB access in the client, and a third song source next to `server` and `local`. Not started; vocal separation stays off the phone. Open choices for the maintainer: yt-dlp bundle or NewPipeExtractor, APK-only distribution.
