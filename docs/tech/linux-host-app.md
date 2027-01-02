---
type: Reference
title: 'Linux host app (Ludus, "Party Games")'
description: 'The GTK4/libadwaita app in linux/ for Phosh phones: how it runs the companion server as a child process (environment, per-run master token, readiness, log redaction), pairs the browser, shares the song library with another host, where it keeps files, how to run and test it, and what is not built yet.'
resource: linux/
tags: [linux, phosh, gtk, libadwaita, companion-server, pairing, melodiq]
status: draft
generated:
  at: 2026-12-11T09:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2027-01-01T00:00:00Z
  method: '2027-01-01: §1d written with the code; Linux tests and the page against server/dist with 1200 songs on Ubuntu 24.04. 2026-12-31: §1c (with remembered devices) written with the code; its tests and a copy between two servers on one computer run on Ubuntu 24.04. 2026-12-25: §4 and §7 against linux/ludus/{preferences,library,settings_file}.py, meson.build and the metainfo (tests not run); 2026-12-11: written with the code; app started against server/dist and screenshotted at 360x720 and 1000x700 on Ubuntu 24.04. Not run on the phone.'
sources:
  - 'linux/ludus/main.py'
  - 'linux/ludus/window.py'
  - 'linux/ludus/headline.py'
  - 'linux/ludus/i18n.py'
  - 'linux/po/de.po'
  - 'linux/ludus/restart_dialog.py'
  - 'linux/ludus/demo.py'
  - 'linux/ludus/downloads_monitor.py'
  - 'linux/ludus/downloads_page.py'
  - 'linux/ludus/songs_page.py'
  - 'linux/ludus/songs.py'
  - 'linux/ludus/songs_watch.py'
  - 'linux/ludus/server/library_client.py'
  - 'linux/ludus/preferences.py'
  - 'linux/ludus/share_rows.py'
  - 'linux/ludus/share_session.py'
  - 'linux/ludus/share_give.py'
  - 'linux/ludus/share_take.py'
  - 'linux/ludus/share_stems.py'
  - 'linux/ludus/share_lyrics.py'
  - 'linux/ludus/share_lyrics_box.py'
  - 'linux/ludus/share_stem_groups.py'
  - 'linux/ludus/share_devices.py'
  - 'linux/ludus/share_device_rows.py'
  - 'linux/ludus/server/share_client.py'
  - 'linux/ludus/library.py'
  - 'linux/ludus/server/client.py'
  - 'linux/ludus/server/links.py'
  - 'linux/ludus/server/command.py'
  - 'linux/ludus/server/supervisor.py'
  - 'linux/ludus/server/output.py'
  - 'linux/ludus/server/interfaces.py'
  - 'linux/ludus/game_launcher.py'
  - 'linux/de.nexumia.Ludus.yml'
  - 'linux/flatpak/check-npm-sources.py'
  - 'linux/flatpak/npm_platforms.py'
  - '.github/workflows/linux-app.yml'
  - '.github/workflows/linux-flatpak.yml'
  - '.github/workflows/linux-release.yml'
  - '.github/workflows/linux-update-check.yml'
  - 'linux/release.toml'
  - 'server/src/core/configSources.ts'
  - 'server/src/core/pairing.ts'
---

# Linux host app (Ludus)

Why it exists and why it is built this way: [ADR-0012](../adr/0012-linux-host-app.md). Open work: [task spec](../tasks/LINUX-HOST-APP.md). Agent rules for the folder: `linux/AGENTS.md` (imports the phosh-toolkit rules; the toolkit checkout sits next to the repository).

## 1. What it does

One window (`ludus/window.py`), from top to bottom: the headline (phosh-toolkit's `Headline` widget; `ludus/headline.py` holds the states: "Ready to Play", "Starting…" or "Stopped", with one line below), a "Run Server" switch, the server's address in the local network, a "Direct Party Rooms" row while the server runs (`GET /api/room-listener`), the songs (row with the number stored here; §1d), the song folder with its free space, the downloads (row with counts; §1a), library sharing (two rows; §1c), the server log (pushed page, `log_page.py`), and the bottom button **Open Game**. The app starts the server when its window first opens and stops it when the app ends (also on SIGTERM, SIGINT and SIGHUP).

A different song folder is stored at once, but the server reads its folders only at start. While it is starting or running, the app asks "Restart the Server Now?" (`ludus/restart_dialog.py`; it also says when a download would be interrupted). With "Later" the server keeps running and the "Song Folder" row says "Used after the next start".

The server log opens at the newest line, where the reason of a failed start is. It follows new lines while the end is on screen; after scrolling up, the text stays in place. The page drops its oldest lines like the stored log (`LOG_LINES`, 500).

The "Direct Party Rooms" row says "Friends on this Wi-Fi join with one scan" or, when the room listener is not installed or has not reported after 10 tries, "Not available on this system". Which of the two it was is a line in the server log; the UDP port is there too, printed by the server (`[RoomListener] ready on UDP <port>`).

The address row follows the network while the server runs (`Window._refresh_address`): it is read again when `phosh_toolkit.network.Watcher` reports a change (GLib's network monitor and NetworkManager, about 1.5 s after the last signal) and when the window becomes active or inactive, because a new address in the same network may send no signal. Without a network the row is hidden. GLib's netlink monitor alone sends nothing when a link goes down (tried in a network namespace), so hiding the row then depends on NetworkManager's signal, which the Flatpak may receive (§6). **Unverified:** a real change of Wi-Fi on the phone; the tests send the signals themselves.

## 1a. Downloads

The "Downloads" row of the "Songs" group shows the counts (e.g. "1 running, 2 waiting") and opens a page (`ludus/downloads_page.py`) with one row per job: "Artist – Title", its status, a progress bar for the running one, the error of a failed one; running first, then waiting, failed, done. Search and start stay in the web app. While the server is not running the row is insensitive and says so.

`ludus/downloads_monitor.py` asks `GET /api/usdb/jobs` every 3 s through `phosh_toolkit.tasks`, only while the server is running and the window is mapped and not suspended; the row and the open page share that one poll. After a failed request the last list stays.

**Separation on another host** ([ADR-0015 decision 4](../adr/0015-two-host-devices.md), scope `process`). On the finished downloads (every other song: §1d) a row whose song still lacks stems (`separable` in `GET /api/usdb/jobs`) has "Separate Vocals on <host>" for every remembered host that takes it, then the request's state with "Cancel Separation". With none, one line above the list says what is missing. `separation.py` (texts, no GTK), `separation_watch.py` (asks every 3 s, the hosts every 30 s, while the page is shown; the server does the work), `separation_box.py` (the row's buttons). **Unverified:** not tried on the phone.

**Automatic separation** ([server-security §3b](server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7)). The "Songs" group has the switch "Separate New Songs Automatically" (turning it on first says how many songs the backlog holds) and the row "Separation Queue" ("3 waiting, 1 running on <host>", and why nothing is sent), which opens a page with pause, remove, try again and, with several hosts, the device. Both are hidden while no host remembers the phone and on an older server. `auto_separation.py` (texts, no GTK), `auto_session.py` (asks every 4 s while the window is shown; the server does the work, also with the app in the background), `auto_rows.py`, `auto_page.py`. **Unverified:** not tried on the phone.

## 1b. Languages

English and German, after the system's language (`ludus/i18n.py`: Python's gettext, domain `ludus`, `linux/po/`). `use()` also tells phosh-toolkit's `i18n`, so its texts (Report a Problem, the Style row) follow. meson compiles the catalogue and merges German into the desktop file and the metainfo.

- **Adding or changing a text:** `_("…")` where it is shown, `N_("…")` around a module constant, `ngettext` for counts, placeholders filled afterwards (never an f-string); list a new module in `po/POTFILES.in` and add the German entry to `po/de.po`. `linux/tests/test_i18n.py` fails on a missing one.
- **Stays English:** the server log (server output, goes into problem reports), release notes in the metainfo, the name "Party Games".
- Run from the source tree the app is English: no catalogue is compiled there.

## 1c. Library sharing

Two rows in the "Songs" group (`ludus/share_rows.py`), insensitive while the server is not running. They use the server's share routes with the master token ([server-security §3b](server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7)); the flow and the wording follow the web app's `LibraryShareCard`.

- **Share My Library** (`share_page.py`, `share_give.py`): opens a share, shows the other device's two entries (the server's address and the one-time code in groups of four), how long the code and the share last, and who joined; "New Code" and "Stop Sharing". The server tells the code only once, so the app keeps it in memory; a code of a share that the web app opened on the same server is not shown.
- **Get Songs from Another Host** (`get_page.py`, `share_items.py`, `share_take.py`): address and code, then the other host's items (songs and tabletop games) with sizes, search, "Select All / None", the copy with progress, "Cancel Copy", the result per item (with the names of files that were left out because this phone's differ) and "Disconnect". The list builds 100 rows at once ("Show More"). A list that could not be read is asked for again every second while the page is shown: the code is used up, so the user could not simply connect again.
- **Their lyrics** (`share_lyrics.py`, `share_lyrics_box.py`, `share_items.py`): a row of the other host's list whose song is here with the same recording and other lyrics says who AI-synced them and when each file was changed, and has "Take Lyrics"; those rows come first. Above the list, one button takes all that are AI-synced there and not here. Rules: [server-security §3b](server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7). **Unverified:** not tried on the phone.
- **Separated versions of songs you have** (`share_stem_groups.py`, `share_stems.py`): the top section of the connected "Get Songs" page, as in the web app: "Add" per song and "Add to All" for the same recording; another recording is listed apart, and "Take Theirs" asks first. Routes and rules: [server-security §3b](server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7).
- **My devices** (ADR-0015 decision 4, amendment): the switch "Remember This Device" applies to the next code; the group "My Devices" lists name, date added and last use, with "Revoke". On "Get Songs", "Remembered Devices" connects on a tap, without a code, over the encrypted connection, and has "Forget"; an address typed into the address row is kept and tried first. Both removals ask first, as they cannot be undone (`share_device_rows.py`, `share_devices.py`). No secret is stored: the pinned keys stay in the server's files (§3).
- **Songs of other devices:** under each remembered device on "Get Songs", the switch "Show its songs in my library" (on by default). The phone's server then lists that device's songs in the karaoke library and passes them through while they are sung; the game in the browser marks them and can download one. The app's song list (§1d) names the device and offers the download.
- **Note.** Before the first share or copy the app says that passing recordings on is the user's responsibility ([ADR-0015 decision 4](../adr/0015-two-host-devices.md), `share_note.py`); "Understood" is stored as `[share] note_seen`.
- **State.** The server holds the share and the copy, so leaving a page changes nothing. The pages ask while they are shown (share every 4 s, copy every 1 s); a running copy is followed with the page closed too, so the row says "Copying…" and the restart question (§1) warns. Stopping the server ends both.
- **Errors.** The server answers in English; `share_errors.py` turns its known messages into the app's language and shows an unknown one as it is. **A changed message in `server/src/plugins/share/` needs its entry there.**

Code split: `share.py` and `share_devices.py` (data and decisions, no GTK), `server/share_client.py` (calls), `share_session.py` (what both pages need of one server run).

**Unverified:** tried with two servers on one computer (loopback; songs, a tabletop game, cancelling, a share closed meanwhile), not between two devices and not on the phone; a phone's firewall may block the other host from reaching port 3000.

**Hosts on this network** ([server-security §3d](server-security.md#3d-finding-hosts-on-the-local-network-adr-0015-amendment); `share_found.py`, `share_found_group.py`): "Get Songs" lists the hosts the phone's server heard of above the address row, paired ones marked; a tap fills in the address. "Share My Library" has the switch "Show This Phone on the Network". The Flatpak needs no further permission. **Unverified:** on the phone and its firewall (UDP 5353).

**Pairing check code** (ADR-0015, [server-security §3c](server-security.md#3c-host-link-the-tls-port-for-paired-hosts-adr-0015-amendment)): each entry of "My Devices" and "Remembered Devices" says whether it is paired for the encrypted connection, waits for the check code or needs pairing again. Both phones ask once by themselves to compare the code (again with "Compare"); "Does Not Match" is the default and removes the entry. The phone that enters a code remembers the other one only with "Remember This Device" on "Get Songs", and uses it only after its own confirmation. The app sets no `HOST_LINK` variable, so the server opens TCP 47801 for paired hosts; the sandbox already has network access. A firewall on the phone must allow TCP 47801 so that another host can reach it. An entry that cannot be reached shows "Away"; one from before the encrypted connection offers "Pair Again".

## 1d. Song list

The "Songs" row of the "Songs" group says how many songs are stored on this phone (`ludus/songs_row.py`; total of `GET /api/songs?limit=1`, every 10 s while the window is shown) and opens `ludus/songs_page.py`: title, artist and a state per song, sorted by artist, with a search over both (accents ignored, ß æ œ ø ł đ equal ss ae oe o l d, as in the list of "Get Songs from Another Host"; `filter_items` in `ludus/share.py`, same letters as `src/lib/utils/searchText.ts`). Nothing is edited, deleted or played there.

| State                                          | Actions                                                                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Vocals separated                               | none                                                                                                             |
| Not separated                                  | "Separate Vocals on <host>" per remembered host that takes it, only for a song with a recording in its folder    |
| Request under way                              | "Cancel Separation", or "Remove from Queue" when the automatic queue sent it                                     |
| In the automatic queue                         | "Remove from Queue"                                                                                              |
| Failed, with the reason                        | "Try Again" (the queue's retry; a direct request while the queue is off), "Remove from Queue" for an entry of it |
| On another host (listed here, not stored; §1c) | "Download to This Device" (`POST /api/share/remote/download`, one at a time)                                     |

When no remembered host takes a request, one line above the list says what is missing and no separation button is shown.

The list is read whole, in pages of 500 (`server/library_client.py`, `songs.parse_songs` drops the media links, which carry the token), with the sendable ids from `GET /api/share/pull/process/songs`; rows are built 100 at a time ("Show More"). While the page is shown, the number of songs and `GET /api/share/remote` are asked every 3 s and the list is read again when either changed, a request finished or the queue's entries changed. Requests and their states are those of §1a (`separation_watch.py`), the queue is the window's `auto_session.py`. Code: `songs.py` (states and actions, no GTK), `songs_watch.py`, `song_row.py`. Tests: `test_songs.py`, `test_songs_page.py`.

**Unverified:** not tried on the phone. Against a real server only the list of 1200 local songs was shown; requests, the queue and the download were run against the stand-in server only, not between two devices.

## 2. Running the server

| Job                      | File                                                  | Notes                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What to run              | `ludus/server/command.py`                             | `node <entry>`; entry is `$LUDUS_SERVER_ENTRY`, else meson option `server_entry`, else `server/dist/index.js` of the source tree; node is `$LUDUS_NODE`, else `node` in `PATH`                                                                                                                                                                             |
| Room listener            | `ludus/server/command.py`                             | `find_listener`: `$LUDUS_LISTENER`, else `nexumia-listener` next to the server's entry file, in `PATH`, or `listener/` of the source tree. When found, the server gets `ROOM_LISTENER_BIN` and starts it (direct party rooms, [ROOM-LISTENER](../tasks/ROOM-LISTENER.md)); without it nothing changes. The Flatpak installs it next to the entry file (§6) |
| Process and state        | `ludus/server/supervisor.py`                          | `Gio.Subprocess`; states `stopped`, `starting`, `running`, `failed`; `running` once the server of this run answers (`client.readiness`, polled every 0.5 s, 120 tries)                                                                                                                                                                                     |
| Log lines                | `ludus/server/output.py`                              | last 500 lines; token line, `code=` / `token=` / `apiKey=` in links and the run's token are replaced by `[hidden]`                                                                                                                                                                                                                                         |
| HTTP calls to the server | `ludus/server/client.py`                              | `127.0.0.1`, never through a proxy: health, readiness, pairing code, room listener state, download jobs (`download_jobs`, without the jobs' log lines, error texts redacted); sharing: `ludus/server/share_client.py` (§1c), the library: `ludus/server/library_client.py` (§1d)                                                                           |
| Downloads and space      | `ludus/downloads.py`, `ludus/library.py`              | counts per status and the running job (`summary`); bytes free for the song folder (`free_space`)                                                                                                                                                                                                                                                           |
| Addresses                | `ludus/server/links.py`, `ludus/server/interfaces.py` | pairing link; LAN address: which interface's address the row shows (below)                                                                                                                                                                                                                                                                                 |

**Address for other devices** (`interfaces.choose`). A phone that hosts is often the hotspot or has mobile data as its default route, so the default route does not decide alone. In this order: a private (RFC 1918) address of a Wi-Fi interface, of two the one without the default route (the hotspot); a private address of a cable, first the one with the default route; else the default route's address, unless it belongs to mobile data or a VPN. Otherwise the row is hidden. The kind of an interface comes from `/sys/class/net` (`DEVTYPE`, link type, `device`); bridges such as Waydroid's count only through the default route. The server follows the same rule for its log lines, the library share address and the tabletop URLs (`chooseLanAddress` in `server/src/utils/lanInterface.ts`, #1808): Linux as above; on Windows, macOS and where `/sys/class/net` cannot be read, the kind comes from the interface's name. Where this app hides the row, the server still names a cable's public address or a bridge that carries the LAN, else `localhost`. **Unverified:** not tried on a phone with a hotspot or a modem.

Environment of the server process ([config sources](../../server/src/core/configSources.ts)): `PORT` (3000), `SECURITY_TOKEN`, `CONFIG_PATH` and `MODELS_DIR` in the app's data folder, `MUSIC_DIR` (song folder), `NO_BROWSER=true`, `NODE_ENV=production`. The working directory is the data folder.

**Master token.** The app creates a new random master token for every server start and keeps it in memory only. It is never written to a file, a setting or the log. Paired browsers keep working across restarts because they hold their own API keys, which the server stores in its `config.json`.

**Readiness.** `GET /health` needs no token, so any server on the port answers it. `client.readiness` therefore also asks `GET /api/room-listener` with this run's master token: only an answer to that makes the run `running`. When another program answers (401 from another Nexumia server, 404 or a body that is not ours), the app writes "Port 3000 is used by another program" to the log, ends its own process and the run fails with "The server could not start" (#1440).

A failed run shows an `AdwBanner` with a "Start Again" button: "The server could not start" (it never became ready) or "The server stopped unexpectedly" (it had been running). The reason (missing Node, missing server, the spawn error, no answer in time, a busy port, the exit code or signal) is a line in the server log that starts with `[Party Games]` (`Supervisor.note`), next to what the server printed.

## 3. Opening the game

`ludus/game_launcher.py`: every **Open Game** asks the server for a one-time code (`POST /api/pair/code` with the master token) and opens `https://games.nexumia.de/settings/connectivity?pair=http://localhost:<port>&code=…` in the default browser. The web app decides what the link means ([server-security §3a](server-security.md#3a-one-time-pairing-148)): a browser that already holds a key the server accepts goes straight to the hub and the code expires unused; any other browser trades the code for an API key without asking, because the server is on the same device, and then goes to the hub as well. The app therefore keeps no "paired" state (0.1.0–0.1.2 did, and a browser that lost or never got its key stayed unpaired until "Pair Browser Again").

**Without internet.** The page comes from the browser's service worker cache, so Open Game works offline once the game was opened in that browser with internet; the companion server does not serve the web app ([ADR-0016](../adr/0016-one-web-origin.md), `npm run e2e:offline-host`). **Unverified:** measured only in desktop Chromium with a `localhost` page as the hosted site, not on the phone or with the real one.

**Unverified:** pairing from a browser on the phone itself (the page is HTTPS, the server `http://localhost`); browsers treat `localhost` as secure, but this was not tried on the phone.

## 4. Files

| What         | Where                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| App settings | `$XDG_CONFIG_HOME/de.nexumia.Ludus/settings.ini` (style, song folder, sharing note seen)                  |
| Server data  | `$XDG_DATA_HOME/de.nexumia.Ludus/` (`config.json`, job and library state, `models/`)                      |
| Songs        | the chosen folder, default `<Music>/Party Games` ([folder layout](song-pipeline.md#5-song-folder-layout)) |

## 5. Run, test, build

- From the source tree and tests: `linux/README.md`. Tests use a stand-in server (`linux/tests/fake_server.py`) on a real GLib main loop; CI job "Linux app tests" (`.github/workflows/linux-app.yml`, phosh-toolkit pinned to v0.34.0).
- `meson setup build linux && meson install -C build` installs the package, launcher, desktop file, metainfo and icon.
- Design: libadwaita defaults; accent "Sun" `#ffc233` with `#17141c` text ([DESIGN.md](../../DESIGN.md)), set in `ludus/style.css`.

## 6. Flatpak

`linux/de.nexumia.Ludus.yml` (GNOME runtime 51), built for x86_64 and aarch64 by the workflow "Linux app Flatpak" (`.github/workflows/linux-flatpak.yml`, phosh-toolkit's reusable workflow v0.34.0; runs when `linux/**`, `server/**` or `listener/**` changes). The bundles are workflow artifacts `de.nexumia.Ludus-<arch>`; published builds: §7.

| Module             | What it puts into the bundle                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phosh-toolkit`    | the shared Python package, installed by the toolkit's own `scripts/install-lib.sh`, which knows the files of the package                                                                                |
| `nodejs`           | Node 24 (official binaries); npm is removed after the build                                                                                                                                             |
| `yt-dlp`           | yt-dlp and yt-dlp-ejs wheels; `/app/bin/yt-dlp` is `linux/flatpak/yt-dlp`, which adds `--js-runtimes node`, because yt-dlp enables only Deno by default. The build fails if the runtime has no `ffmpeg` |
| `nexumia-server`   | `server/` built in the sandbox (`npm ci --offline`, `tsc`, production `node_modules`) to `/app/lib/nexumia-server`                                                                                      |
| `nexumia-listener` | `listener/` built with the SDK extension `golang` (`CGO_ENABLED=0`), installed as `nexumia-listener` next to the server's `dist/index.js`, where `find_listener` looks                                  |
| `ludus`            | the app, with `-Dserver_entry=/app/lib/nexumia-server/dist/index.js`                                                                                                                                    |

- **Offline npm.** The sandbox has no network during the build; `linux/flatpak/server-npm-sources.json` lists the packages of `server/package-lock.json` that Linux on x86_64 or aarch64 installs. **Regenerate it whenever that lockfile changes** (two commands in `linux/README.md`); a stale file fails the `nexumia-server` build. The second command, `linux/flatpak/trim-npm-sources.py`, removes the optional packages of other platforms: untrimmed, each source bundle was 315 MB, about 260 MB of it such packages, and with stable and nightly for two architectures that pushed the shared Flatpak site past what GitHub Pages deploys (publish run of 2026-12-11). `linux/flatpak/check-npm-sources.py` (a step of the CI job "Linux app tests", also run when only `server/package-lock.json` changes) fails when the two files differ and prints the missing and extra downloads; which packages count as another platform's is decided for both scripts by `linux/flatpak/npm_platforms.py`.
- **Offline Go.** `linux/flatpak/listener-go-sources.json` lays out the modules of `listener/go.sum` as a module proxy on disk (`GOPROXY=file://…`; `go.sum` verifies them). **Regenerate it whenever `listener/go.sum` changes** (`linux/README.md`; `linux/tests/test_flatpak_sources.py` checks it). `linux/flatpak/collect-go-licences.sh` copies the licence files of Go and the linked modules.
- **Permissions:** network (phones reach the server, song downloads, the listener's UDP port 47800), NetworkManager on the system bus (only to notice that the network changed, §1), `xdg-music` (song library), Wayland/X11, DRI. A song folder chosen elsewhere reaches the sandbox through the file chooser portal.
- **Licences:** inventory in [dependencies §5](dependencies.md#5-modules-bundled-in-the-linux-app-flatpak); `linux/flatpak/collect-node-licences.sh` copies the npm packages' licence files.
- The server finds `yt-dlp` in `PATH` (`services/ytdlp.ts`), so its pip and download fallbacks do not run. Vocal separation and alignment are not available (no Python ML stack in the bundle).

**Unverified:** the bundle was not installed or run on the phone (the phone's firewall may need a rule for UDP 47800); a YouTube download inside the sandbox (yt-dlp with Node as runtime, the runtime's ffmpeg and its codecs) was not tried.

### Module updates

The workflow "Linux app update check" (`.github/workflows/linux-update-check.yml`, Mondays and by hand) calls the toolkit's `update-check.yml`. It reads the `x-checker-data` blocks of the manifest and opens one pull request with the new URLs and checksums; a second job opens an issue when Flathub has a newer GNOME runtime.

- **Token.** `RELEASE_TOKEN` is passed as `UPDATE_TOKEN`, so CI runs on the pull request. Without the secret the workflow falls back to `GITHUB_TOKEN`: the pull request then starts no workflow and needs the repository setting _Allow GitHub Actions to create and approve pull requests_.
- **Reviewing the pull request.** Update the versions in [dependencies §5](dependencies.md#5-modules-bundled-in-the-linux-app-flatpak). The check "Changelog" asks for a `linux/changelog.d/` fragment (or the label `no-changelog`). A `phosh-toolkit` module update must move the toolkit commit pinned in the five workflows too (`linux-*.yml` and `changelog-release.yml`); `python3 ../phosh-toolkit/scripts/check_pins.py --strict linux/de.nexumia.Ludus.yml` says whether all agree. Check that `yt-dlp-ejs` is the version the new `yt-dlp` expects: the checker updates each on its own and the build installs with `--no-deps`.

## 7. Releases and the app repository

The app reaches the phone through the shared Flatpak repository `flatpak.nexumia.de` ([nexumia-de/phosh-apps](https://github.com/nexumia-de/phosh-apps), line `suitably/LocalGameGalaxy ludus-v*` in its `apps.txt`), as two apps side by side:

| Channel | App                                              | Fed by                                                                                            |
| ------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Stable  | Party Games (`de.nexumia.Ludus`)                 | a tag `ludus-v<version>`; bundles on the GitHub Release of that tag                               |
| Nightly | Party Games (Nightly) (`de.nexumia.Ludus.Devel`) | every push to `main` that changes `linux/`, `server/` or `listener/`; pre-release `ludus-nightly` |

- **Own tag prefix.** This repository's `v*` tags are the Nexumia releases (`release.yml`), so the app uses `ludus-v` (`linux/release.toml`, input `tag-prefix` of the toolkit's `flatpak.yml`). `ludus-*` tags start only "Linux app Flatpak".
- **Changelog.** User-visible changes to the app add `linux/changelog.d/<slug>.<feature|improvement|fix>.md` (`linux/changelog.d/README.md`); the check "Changelog" of the workflow "Linux app release" asks for one on pull requests that change `linux/` (label `no-changelog` for internal changes). The repository's root `changelog.d/` is the Nexumia changelog and stays separate.
- **Releasing.** Actions → "Linux app release" → Run workflow opens the pull request "Release ludus-v<version>" (version bump in `linux/meson.build` and `ludus/__init__.py`, `<release>` in the metainfo, fragments deleted). Merging it tags the commit; the tag build publishes the stable app. The current version is in `linux/meson.build`; the released versions are the `<release>` entries of the metainfo.
- **Nightly variant.** `-Dprofile=development` (meson) builds the app as `de.nexumia.Ludus.Devel` with its own desktop file, metainfo and icon name (`linux/build-aux/nightly.py`) and a striped header bar. Stable and nightly keep separate settings and server data, but both use port 3000, so run one at a time; the second one fails to start (§2, Readiness).
- **With every Nexumia release.** The Nexumia release pull request (`changelog-release.yml`, job `release-pr`) adds the fragment "The built-in Nexumia server is updated to version X.Y.Z." and runs `release.py prepare` for `linux/`, so merging it also tags `ludus-v<version>` (patch bump, or minor when `feature` fragments are waiting). "Linux app release" by hand stays for releases in between and for a version chosen by hand.
- **Screenshots.** `linux/release.toml` lists two shots, the main window and the server log (opened by the action `app.server-log`, Ctrl+L). "Linux app Flatpak" takes them from the built x86_64 stable app (artifact `de.nexumia.Ludus-screenshots`), which is also its smoke test; a pull request takes each once at phone size. `release.py prepare` writes the `<screenshots>` element with the captions and the tag's asset URLs into the metainfo.
- **Demo mode.** The shots set `LUDUS_DEMO=screenshots` (`ludus/demo.py`): fixed address, song folder, free space and downloads (never polled), direct party rooms shown as on, a server shown as running that is never started, no token or pairing code, no settings written (`settings_file.py`), Open Game and the folder chooser disabled. Only that exact value switches it on.
- **Latest release.** A published `ludus-v*` release would become GitHub's "latest" release and break `releases/latest/download/nexumia-server-*`; the job `keep-nexumia-latest` (`linux-flatpak.yml`, tag runs only) marks the newest `v*` release as latest again.
- **Secrets** (repository settings): `RELEASE_TOKEN` (shared with `changelog-release.yml`; release pull request and tag, update pull request) and `PUBLISH_TOKEN` (tells phosh-apps to publish at once; without it its daily run does).

## 8. Not built yet

No slice is waiting to be built; the checks on the phone are open: [task spec](../tasks/LINUX-HOST-APP.md).
