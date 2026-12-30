---
type: ADR
title: 'ADR-0018: Desktop host app for Windows, macOS and Linux'
description: 'Proposed: a small Go program in desktop/ runs the companion server on a computer; tray icon plus a control page in the browser on 127.0.0.1, no own web engine; packed around the existing server archives.'
resource: desktop/
tags: [adr, desktop, windows, macos, linux, go, companion-server, packaging]
status: draft
generated:
  at: 2026-12-27T09:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-27
  method: 'Linux x64 package built and run (self-test, tray over D-Bus, control page in Chromium); Windows program and installer cross-built on Linux, not run; macOS not built.'
sources:
  - 'desktop/main.go'
  - 'desktop/internal/host/supervisor.go'
  - 'desktop/internal/panel/panel.go'
  - 'desktop/packaging/build.sh'
  - '.github/workflows/desktop-app.yml'
---

# ADR-0018: Desktop host app for Windows, macOS and Linux

## Status

**Proposed** (2026-12-27). The maintainer asked for host apps as the first way to host, with a permanently running server as the fallback; the stack below is the agent's choice and waits for confirmation ([open questions](../open-questions.md), Q51).

## Context

- Phosh phones have a host app ([ADR-0012](0012-linux-host-app.md)), Android phones one of their own. A computer has only the server archives with terminal launchers ([deployment §4c](../tech/deployment.md#4c-standalone-binaries)): a black window, a port check in English, a token in the output.
- The game runs in the user's browser on the hosted HTTPS page ([ADR-0016](0016-one-web-origin.md)). The app is a supervisor and needs no web engine for games.
- One server, several packagings ([ADR-0013](0013-host-device-as-default-transport.md)): no second server build.
- Go is an accepted toolchain (room listener, [ADR-0014](0014-serverless-room-handshake.md)).

## Options

| Option                                         | For                                                                                                        | Against                                                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Go, tray icon, control page in the browser** | One static program of about 10 MB; toolchain exists; the page is testable on Linux and the same everywhere | No window of its own: the page is a browser tab                                                                                    |
| Go with Fyne                                   | Real window and tray from one library                                                                      | Needs cgo and OpenGL on all three systems, so no cross-build and no test run here; its own widgets look foreign on each system     |
| Go with Wails                                  | Real window with the system's web view                                                                     | v2 has no tray, v3 is still published as nightly builds; needs WebKitGTK on Linux, a library the AppImage could not assume         |
| Tauri                                          | Real window and tray, small                                                                                | Rust and its build chain are new to the repository; same WebKitGTK dependency                                                      |
| Electron                                       | Real window, one language                                                                                  | A second Chromium (over 100 MB) for a status page, next to the browser that runs the game                                          |
| Extend Ludus (`linux/`)                        | Exists                                                                                                     | GTK4/libadwaita and phosh-toolkit are made for Phosh; shipping GTK and Python on Windows and macOS is more work than the whole app |

## Decision

1. **Go program in `desktop/`.** `fyne.io/systray` for the icon and menu, `ncruces/zenity` for the system's folder dialog. No other user interface library.
2. **Control page instead of a window.** The app serves one page on a free port of `127.0.0.1` and opens it in the default browser. It works where no tray exists (GNOME without an extension). Security: [desktop-host-app §3](../tech/desktop-host-app.md#3-control-page).
3. **Behaviour as in Ludus:** child process, new master token per run in memory only, readiness proven with that token, redacted log, one-time pairing link for "Open game". No terminal, no token to copy.
4. **Packages wrap the release archives.** `desktop/packaging/stage-server.sh` takes the server binary, the room listener and the script from `nexumia-server-*`; only the terminal launchers stay out.
5. **One download per system and CPU:** a per-user installer for Windows, a disk image for macOS, an AppImage for Linux.

## Consequences

- The game opens in whatever browser is the default, next to the control page. A closed page comes back by starting the app again or from the tray menu.
- The server binary is about 75 MB unpacked; the download is about 35 MB.
- Windows and macOS show a warning for unsigned programs until the maintainer has certificates ([desktop-host-app §6](../tech/desktop-host-app.md#6-signing)).
- Updates are manual downloads.
- Two supervisors of the same server exist (Python in `linux/`, Go here). They share no code; the contract is the server's environment and routes. A change to `PORT`, `SECURITY_TOKEN`, `CONFIG_PATH`, `MUSIC_DIR`, `MODELS_DIR`, `NO_BROWSER`, `ROOM_LISTENER_*`, `/health`, `/api/room-listener` or `/api/pair/code` concerns both.
