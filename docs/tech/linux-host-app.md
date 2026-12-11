---
type: Reference
title: 'Linux host app (Ludus, "Party Games")'
description: 'The GTK4/libadwaita app in linux/ for Phosh phones: how it runs the companion server as a child process (environment, per-run master token, readiness, log redaction), pairs the browser, where it keeps files, how to run and test it, and what is not built yet.'
resource: linux/
tags: [linux, phosh, gtk, libadwaita, companion-server, pairing, melodiq]
status: draft
generated:
  at: 2026-12-11T09:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-11
  method: 'Written with the code; linux/tests (21 tests) pass; the app was started against server/dist (health, pairing code, stop, SIGTERM) and screenshotted at 360x720 and 1000x700 through phosh-toolkit scripts/screenshot.sh on Ubuntu 24.04. Not run on the phone, not built as a Flatpak.'
sources:
  - 'linux/ludus/main.py'
  - 'linux/ludus/window.py'
  - 'linux/ludus/server/command.py'
  - 'linux/ludus/server/supervisor.py'
  - 'linux/ludus/server/output.py'
  - 'linux/ludus/game_launcher.py'
  - 'server/src/core/configSources.ts'
  - 'server/src/core/pairing.ts'
---

# Linux host app (Ludus)

Why it exists and why it is built this way: [ADR-0012](../adr/0012-linux-host-app.md). Open work: [task spec](../tasks/LINUX-HOST-APP.md). Agent rules for the folder: `linux/AGENTS.md` (imports the phosh-toolkit rules; the toolkit checkout sits next to the repository).

## 1. What it does

One window (`ludus/window.py`): a "Run Server" switch with the state, the server's address in the local network, the server log (pushed page, `log_page.py`), the song folder, and the bottom button **Open Game**. The app starts the server when its window first opens and stops it when the app ends (also on SIGTERM, SIGINT and SIGHUP).

## 2. Running the server

| Job                      | File                         | Notes                                                                                                                                                                          |
| ------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| What to run              | `ludus/server/command.py`    | `node <entry>`; entry is `$LUDUS_SERVER_ENTRY`, else meson option `server_entry`, else `server/dist/index.js` of the source tree; node is `$LUDUS_NODE`, else `node` in `PATH` |
| Process and state        | `ludus/server/supervisor.py` | `Gio.Subprocess`; states `stopped`, `starting`, `running`, `failed`; `running` after `GET /health` answers `ok` (polled every 0.5 s, 120 tries)                                |
| Log lines                | `ludus/server/output.py`     | last 500 lines; token line, `code=` / `token=` / `apiKey=` in links and the run's token are replaced by `[hidden]`                                                             |
| HTTP calls to the server | `ludus/server/client.py`     | `127.0.0.1`, never through a proxy                                                                                                                                             |
| Addresses                | `ludus/server/links.py`      | pairing link, LAN address                                                                                                                                                      |

Environment of the server process ([config sources](../../server/src/core/configSources.ts)): `PORT` (3000), `SECURITY_TOKEN`, `CONFIG_PATH` and `MODELS_DIR` in the app's data folder, `MUSIC_DIR` (song folder), `NO_BROWSER=true`, `NODE_ENV=production`. The working directory is the data folder.

**Master token.** The app creates a new random master token for every server start and keeps it in memory only. It is never written to a file, a setting or the log. Paired browsers keep working across restarts because they hold their own API keys, which the server stores in its `config.json`.

A failed start or a crash shows an `AdwBanner` with the reason (missing Node, missing server, or the server's last log line) and a "Start Again" button.

## 3. Opening the game

`ludus/game_launcher.py`: the first **Open Game** asks the server for a one-time code (`POST /api/pair/code` with the master token) and opens `https://nexumia.de/settings/connectivity?pair=http://localhost:<port>&code=…` in the default browser; the web app trades the code for an API key ([server-security §3a](server-security.md#3a-one-time-pairing-148)). The app then remembers that the browser is paired and opens `https://nexumia.de` directly. Menu → "Pair Browser Again" forgets this (after clearing the browser's data, or for another browser).

**Unverified:** pairing from a browser on the phone itself (the page is HTTPS, the server `http://localhost`); browsers treat `localhost` as secure, but this was not tried on the phone.

## 4. Files

| What         | Where                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| App settings | `$XDG_CONFIG_HOME/de.nexumia.Ludus/settings.ini` (style, song folder, "browser paired")                   |
| Server data  | `$XDG_DATA_HOME/de.nexumia.Ludus/` (`config.json`, job and library state, `models/`)                      |
| Songs        | the chosen folder, default `<Music>/Party Games` ([folder layout](song-pipeline.md#5-song-folder-layout)) |

## 5. Run, test, build

- From the source tree and tests: `linux/README.md`. Tests use a stand-in server (`linux/tests/fake_server.py`) on a real GLib main loop; CI job "Linux app tests" (`.github/workflows/linux-app.yml`, phosh-toolkit pinned to v0.9.1).
- `meson setup build linux && meson install -C build` installs the package, launcher, desktop file, metainfo and icon.
- Design: libadwaita defaults; accent "Sun" `#ffc233` with `#17141c` text ([DESIGN.md](../../DESIGN.md)), set in `ludus/style.css`.

## 6. Not built yet

No Flatpak manifest (Node, the built server, yt-dlp and ffmpeg inside the sandbox), no release channel, no screenshots in the metainfo, and nothing was run on the phone. Order and details: [task spec](../tasks/LINUX-HOST-APP.md).
