---
type: Task
title: 'Desktop host app: slices and test steps'
description: 'Task spec for the host app in desktop/ (Windows, macOS, Linux): goal, slices with status, what is not built, and how to test each system.'
resource: desktop/
tags: [task, desktop, windows, macos, linux, companion-server]
status: draft
generated:
  at: 2026-12-27T09:00:00+01:00
  by: claude-code
verified:
  at: 2026-12-27
  method: 'Status per slice from the code and the runs listed in desktop-host-app §7'
sources:
  - 'desktop/README.md'
  - '.github/workflows/desktop-app.yml'
---

# Desktop host app: slices and test steps

**Goal:** a person without technical knowledge downloads one file, starts it and hosts games from their computer: no terminal, no token, no server to look after. Decision: [ADR-0018](../adr/0018-desktop-host-app.md) (proposed). How it works and what is verified: [desktop-host-app](../tech/desktop-host-app.md).

## Slices

1. **Supervisor** (`desktop/internal/host`): **built**, unit-tested, run on Linux.
2. **App** (control page, tray, settings, start at login, one instance): **built**; run on Linux, compiled for Windows, not built for macOS.
3. **Packages and CI** (`desktop/packaging/`, `desktop-app.yml`, release jobs): **built**; the Linux x64 package was run, the workflow has not run.
4. **First run on real computers:** open, steps below. Until a release has the packages, no link to them works.
5. **Setup screen of the web app offers the app first:** open, after slice 4.
6. **Signing** for Windows and macOS: open, needs certificates of the maintainer ([desktop-host-app §6](../tech/desktop-host-app.md#6-signing)).

## Not built

- Updates from the app. A new version is a new download over the old one; settings and paired devices stay.
- Bundled yt-dlp, ffmpeg and the Python tools for stems and lyrics.
- The server's address in the local network, free space and downloads, which Ludus shows.
- Windows on ARM, `.deb`, `.rpm`, Flatpak, stores.
- macOS: ending the server when the app is killed; opening the page when the running app is started again from Finder (the menu-bar icon does it).

## How to test

Get the package from the artifacts of the workflow run "Desktop host app". On every system:

1. Start it. A browser tab opens and shows "Ready to play" within a minute; an icon is in the tray or menu bar.
2. **Open game:** the web app opens and says that it is connected, without asking for an address or a token.
3. Choose a song folder with **Change…**; the server restarts and Melodiq finds the songs.
4. Host a party room; a phone on the same Wi-Fi joins with one scan.
5. Close the tab, start the app again: the page returns.
6. Switch on "Start when I sign in", sign out and in: the icon is there, no tab opens.
7. **Quit:** the icon disappears and `http://localhost:3000/health` no longer answers.
8. Start another program on port 3000 first: the page says so, and another port under Settings works.

| System  | In addition                                                                                                                                                                                                                                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Windows | SmartScreen: "More info", "Run anyway". No black window appears. Allow private networks when the firewall asks (it may ask twice: server and room listener). End `nexumia-host.exe` in the Task Manager: `nexumia-server-win.exe` and `nexumia-listener.exe` are gone too. Install over a running app. Uninstall: songs and settings stay. |
| macOS   | Drag the app to Applications, start it, allow it under Privacy & Security. The icon is readable in the light and the dark menu bar. Allow the local network when asked.                                                                                                                                                                    |
| Linux   | Make the file executable. KDE: tray icon. GNOME without an extension: no icon, everything works from the page. Folder dialog with zenity (GNOME) and kdialog (KDE).                                                                                                                                                                        |
