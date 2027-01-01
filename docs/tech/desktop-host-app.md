---
type: Reference
title: 'Desktop host app (Nexumia Host)'
description: 'The Go app in desktop/ for Windows, macOS and Linux: how it runs the companion server, its control page and tray, where it keeps files, packages, CI, signing gaps, and what is not verified per system.'
resource: desktop/
tags: [desktop, windows, macos, linux, go, companion-server, pairing, packaging]
status: draft
generated:
  at: 2026-12-27T09:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-27
  method: 'Written with the code. Linux x64: go test -race, AppImage built and self-tested against the pkg server, tray driven over D-Bus with a stub watcher, control page driven in Chromium. Windows: cross-compiled, installer built with makensis, not run. macOS: only the packages without cgo compiled.'
sources:
  - 'desktop/main.go'
  - 'desktop/internal/host/command.go'
  - 'desktop/internal/host/supervisor.go'
  - 'desktop/internal/panel/panel.go'
  - 'desktop/internal/system/system.go'
  - 'desktop/packaging/build.sh'
  - 'desktop/packaging/stage-server.sh'
  - 'scripts/pipeline/smoke-desktop-app.sh'
  - '.github/workflows/desktop-app.yml'
  - '.github/workflows/desktop-package.yml'
  - '.github/workflows/macos-arm64.yml'
---

# Desktop host app (Nexumia Host)

Why it exists and why it is built this way: [ADR-0018](../adr/0018-desktop-host-app.md) (proposed). Slices and test steps per system: [task spec](../tasks/DESKTOP-HOST-APP.md). The app for Phosh phones is a different one: [linux-host-app](linux-host-app.md).

## 1. What it does

Starting the app starts the server and opens the **control page** in the default browser. The page shows the state ("Ready to play", "Starting…", "Stopped", "Could not start" with the reason) and one big button: **Open game**, Start or Try again. Below: song folder, whether direct party rooms are available, settings (start at login, port), server log, Quit. The tray or menu-bar icon has the same actions. German and English, by the language of the browser (page) and of the system (menu); texts in `desktop/internal/locales/`.

The server runs until "Quit". Closing the page changes nothing. Starting the app again shows the page of the running one.

Only one instance runs per user (`instance.lock` in the data folder); a second start asks the first through `instance.json` (address and key, readable by the user only).

## 2. The server process

`desktop/internal/host` mirrors [linux-host-app §2](linux-host-app.md#2-running-the-server); it knows no user interface.

- **Program:** `nexumia-server-*` in `server/` next to the app (macOS: `Contents/Resources/server/`); `NEXUMIA_SERVER_DIR` overrides the folder.
- **Environment** (`BuildLaunch`): `PORT`, `SECURITY_TOKEN` (32 random bytes, new for every start, never written to disk), `CONFIG_PATH`, `MUSIC_DIR`, `MODELS_DIR`, `NO_BROWSER=true`, `NODE_ENV=production`, `ROOM_LISTENER_BIN` and `ROOM_LISTENER_DIR` when the listener is there. `TOKEN`, `DIRECTORIES` and `ENABLE_TUNNEL` of the user's own environment are dropped. macOS adds the Homebrew folders to `PATH`, which apps started from Finder do not have.
- **Working folder:** the server's data folder, because the package may be read-only. `scripts/align_lyrics.py` is copied there on each start: the packaged server looks for it in its working folder.
- **Paired hosts:** the app passes no `HOST_LINK` setting, so the server opens TCP 47801 (its identity lies next to `config.json`). A firewall (Windows asks once) must allow it for other hosts to connect. Not tried on any of the three systems.
- **Readiness:** the port must be free first (checked by connecting, since listening would make the Windows firewall ask for the app). Then `GET /health` and `GET /api/room-listener` with this run's token, every 500 ms for up to 60 s. Another answer than this server's ends the start with "port taken".
- **End:** Linux and macOS send SIGTERM to the process group, SIGKILL after 5 s. Windows ends the job object at once, as a program without a console receives no signal; the server writes `config.json` by renaming a complete file.
- **The app is killed:** Linux (`Pdeathsig`) and Windows (job object) end the server too. macOS has no such means: the server keeps running and the next start says that the port is taken.
- **Log:** the last 500 lines in memory. `Redact` hides the token line, `code=`, `token=` and `apiKey=` in links and the run's token, and drops terminal colours.
- **yt-dlp, ffmpeg and Python are not bundled**, as in the server archives. The server finds them on `PATH`; `yt-dlp` also in the server's data folder.

A song folder with a comma in its path is refused: the server reads `MUSIC_DIR` as a list. The default folder is created; a chosen folder is not, as its drive may be missing.

## 3. Control page

`desktop/internal/panel` serves it on a random port of `127.0.0.1`.

- The app opens `/open?code=…`: a code for one use, valid for one minute, which sets a session cookie (`HttpOnly`, `SameSite=Strict`) and redirects. Without the cookie every other address answers 401.
- Requests with another `Host` than the page's own address are refused (DNS rebinding). Actions are POST requests with the header `X-Nexumia-Host`, which other web pages cannot send without a CORS permission; none is given.
- The page never receives the master token or a pairing code: "Open game" lets the app fetch the code and open the browser (`https://games.nexumia.de/settings/connectivity?pair=…&code=…`, [server-security §3a](server-security.md#3a-one-time-pairing-148)).
- Colours and shapes copy [DESIGN.md](../../DESIGN.md) tokens as CSS variables; the fonts are the system's.

Without a folder dialog (Linux without zenity, qarma, matedialog or kdialog) the page asks for the path in a text field.

## 4. Files

| What                                                                | Windows                              | macOS                                          | Linux                                                         |
| ------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------- |
| Data folder: `settings.json`, `instance.*`, `server/`               | `%LOCALAPPDATA%\Nexumia Host`        | `~/Library/Application Support/Nexumia Host`   | `$XDG_DATA_HOME/nexumia-host` (`~/.local/share/nexumia-host`) |
| `server/`: the server's config file (paired devices), models, state | in the data folder                   | in the data folder                             | in the data folder                                            |
| Default song folder                                                 | `Nexumia` in the user's Music folder | `~/Music/Nexumia`                              | `Nexumia` in the XDG music folder                             |
| Start at login                                                      | `HKCU\…\CurrentVersion\Run`          | `~/Library/LaunchAgents/de.nexumia.Host.plist` | `~/.config/autostart/de.nexumia.Host.desktop`                 |

Start at login passes `--background` (no page opens). The entry's path is corrected on every start, since an AppImage or an app from a disk image may move.

## 5. Build, packages, CI

```sh
cd desktop && go test ./...                                            # no server needed
cd server && npm ci                                                    # once
desktop/packaging/stage-server.sh linux amd64 desktop/build/server     # builds server and listener
desktop/packaging/build.sh linux amd64 desktop/build/server v0.0.0-dev # package in desktop/build/
scripts/pipeline/smoke-desktop-app.sh desktop/build/nexumia-host-linux.AppImage
```

`stage-server.sh` takes a release archive as fourth argument instead of building the server; a missing listener (ARM64 archives) is built. On macOS `build.sh` tries `hdiutil create` up to three times and shows its messages: it failed once in the `v1.7.0` run without a word and passed when started again (#2513).

| Package                             | Contents                                                                                    | Built on           |
| ----------------------------------- | ------------------------------------------------------------------------------------------- | ------------------ |
| `nexumia-host-windows-setup.exe`    | NSIS installer for the current user, no administrator rights, Start menu entry, uninstaller | `windows-2022`     |
| `nexumia-host-macos.dmg`            | `Nexumia Host.app` for Intel, macOS 13.5 or later                                           | `macos-15-intel`   |
| `nexumia-host-macos-arm64.dmg`      | the same for Apple silicon                                                                  | `macos-15`         |
| `nexumia-host-linux.AppImage`       | x64                                                                                         | `ubuntu-24.04`     |
| `nexumia-host-linux-arm64.AppImage` | ARM64                                                                                       | `ubuntu-24.04-arm` |

`.github/workflows/desktop-app.yml` runs the Go tests on the three systems (macOS on Intel), builds four packages on their own runners (`desktop-package.yml`) and starts each through `smoke-desktop-app.sh`. The Apple silicon package has a workflow of its own, `macos-arm64.yml`, which runs after a merge and for a release and which nothing waits for ([ci-cd-pipelines](../workflows/ci-cd-pipelines.md#macos-arm64-files-macos-arm64yml)); pull requests only compile the app for it. The script installs or mounts the download and runs `nexumia-host --self-test`: the bundled server starts in an empty folder, accepts the app's token, gives a pairing code, the listener is ready, the server ends. `release.yml` calls the same workflow with the server archives of its own run (`build-desktop-apps`) and `publish-desktop-apps` attests and attaches the packages; `publish-release` waits for it.

## 6. Signing

Nothing is signed with a certificate; nothing pretends to be. Consequences and what is missing:

- **Windows:** SmartScreen shows "Windows protected your PC"; the user needs "More info", then "Run anyway". Missing: a code-signing certificate (or Azure Artifact Signing) and `signtool` steps for `nexumia-host.exe`, the two server programs, the installer and the uninstaller.
- **macOS:** Gatekeeper blocks the first start; the user allows it under System Settings → Privacy & Security → "Open Anyway". `build.sh` puts an ad-hoc signature on the bundle, which only seals it. Missing: an Apple Developer ID, signatures with the hardened runtime for all three programs (the Node binary needs the JIT entitlement `com.apple.security.cs.allow-jit`), `notarytool` and `stapler`.
- **Linux:** the file must be made executable once. An AppImage needs FUSE (`fusermount`), which common desktops have.

## 7. Verified and not verified

Run on Linux x64 (Ubuntu 24.04, container, 2026-12-27): unit tests with the race detector; the AppImage's self-test, both from a server built here and from an archive laid out like the release's; the tray menu over D-Bus with a stub `StatusNotifierWatcher` (open game, start at login, stop, quit, second start); the control page in Chromium (German and English, dark and light, folder, port, port taken, server killed, quit); the server ends when the app gets SIGKILL.

- **Unverified:** everything on **Windows**. The program compiles and `makensis` builds the installer on Linux; neither was run (Wine does not work in the container). Open points: tray icon, folder dialog, job object, no console window, installer and uninstaller, firewall question for `nexumia-server-win.exe` and `nexumia-listener.exe`.
- **Unverified:** everything on **macOS**. The tray needs cgo and Cocoa, so the app was not even linked. Open points: build, icon, bundle signature, disk image, menu-bar icon, folder dialog, launch agent, local-network permission.
- **Unverified:** Linux ARM64 (compiles, not run), a real tray (KDE, GNOME with an extension), the zenity and kdialog dialogs, starting the AppImage through FUSE.
- **Unverified:** the workflow `desktop-app.yml` and the new jobs in `release.yml` have not run (checked with `actionlint`).
