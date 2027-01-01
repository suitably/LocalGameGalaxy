---
type: Reference
title: 'Deployment and packaging'
description: 'How each artifact is built and shipped: the SPA on Cloudflare Workers static assets, the Capacitor Android APK, the companion server as Node process or Docker image (base/full), the push relay worker, the signaling tracker, and the currently broken standalone server binaries.'
tags: [deployment, cloudflare, capacitor, android, docker, pwa]
status: stable
generated:
  at: 2026-10-18T15:00:00+02:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-15T00:00:00Z
  method: 'compose generator table checked against composePlugins.ts on 2026-12-19; read wrangler.jsonc, capacitor.config.ts, android/app/build.gradle, server/Dockerfile, server/docker-compose*.yml, .github/workflows/{ci,release,docker-publish,deploy-push-relay}.yml, server/package.json'
sources:
  - 'wrangler.jsonc'
  - 'capacitor.config.ts'
  - 'server/Dockerfile'
  - '.github/workflows/release.yml'
---

# Deployment and packaging

## 1. Artifacts at a glance

| Artifact                           | Built by                                                                                              | Shipped to                                                                                                                                                                                                                                                                                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web SPA + PWA                      | `npm run build` → `dist/`                                                                             | Cloudflare Workers static assets `nexumia` (`ci.yml` → `deploy-cloudflare`): `main` = production (`nexumia.de`), PRs = preview with bot comment                                                                                                                                                                     |
| Android APK `nexumia.apk`          | `release.yml` → `build-android`                                                                       | GitHub Release asset                                                                                                                                                                                                                                                                                                |
| Companion server image             | `docker-publish.yml` (targets `base`, `full`)                                                         | Docker Hub `nexumia/nexumia-server` and `ghcr.io/suitably/nexumia-server`, with provenance (old alias `nexumia/melodiq-server` ends at 1.2.0). `latest` and `base` (base target) and `full` follow every server push to main; releases add `X.Y.Z` / `X.Y` (and `-full`); `sha-<commit>` (and `-full`) pins a build |
| Server binaries (Linux/Win/macOS)  | `release.yml` → `build-server-binaries`                                                               | GitHub Release assets — see §4c                                                                                                                                                                                                                                                                                     |
| Push relay worker                  | `deploy-push-relay.yml` (`wrangler deploy --config wrangler.toml` in `server/cloudflare-push-relay/`) | Cloudflare Workers                                                                                                                                                                                                                                                                                                  |
| Signaling tracker                  | `signaling/Dockerfile`                                                                                | image `nexumia/galaxy-signaling` (fixed namespace, matches the compose files; also `ghcr.io/suitably/galaxy-signaling`), built and pushed by `docker-publish.yml` → `build-and-push-signaling` (on `signaling/**` changes on main and in releases)                                                                  |
| Desktop host app (Win/macOS/Linux) | `release.yml` → `build-desktop-apps` (`desktop-app.yml`)                                              | GitHub Release assets — see [desktop-host-app §5](desktop-host-app.md#5-build-packages-ci)                                                                                                                                                                                                                          |

CI details and secrets: [workflows/ci-cd-pipelines.md](../workflows/ci-cd-pipelines.md).

## 2. Web SPA

```bash
npm run build      # tsc -b && vite build → dist/
npm run preview    # serve dist/ locally
```

- `wrangler.jsonc`: worker `nexumia`, assets from `./dist`, `not_found_handling: "single-page-application"` (deep links fall back to `index.html`). Only `/api/steam/*`, `/api/push/*`, `/api/turn` and `/api/drawpot*` run worker code first (`run_worker_first`): `cloudflare/worker.ts` proxies Steam's `GetPublishedFileDetails` (only a numeric Workshop id is forwarded) and `GET /api/steam/file?url=` downloads from Steam's user-content CDN (allow-listed hosts, 60 MB limit), so Workshop import works without a companion server. Both `file` and `GET /api/steam/image?url=` (allow-listed image hosts, 25 MB, raster types only, no SVG) answer with `nosniff` and a `sandbox` policy, files always as `application/octet-stream`, and break the stream off at the limit when the host names no length (#1780). `/api/push/*` is the stateless Web Push sender (`cloudflare/webPushSend.ts`, crypto in `cloudflare/webPush.ts`, see [sync-protocol §5](sync-protocol.md#5-web-push-and-ntfy)); it needs the worker secrets `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (optional `VAPID_SUBJECT`, default the site origin), created with `node scripts/generate-vapid-keys.mjs` and stored with `npx wrangler secret put …` or in the Cloudflare dashboard (worker `nexumia` → Settings → Variables and Secrets). Without them `/api/push/*` answers 503 and devices fall back to ntfy. `GET /api/turn` (`cloudflare/turn.ts`) returns short-lived Cloudflare TURN credentials for the Nexumia relay (`{ iceServers, expiresAt }`, no-store, CORS `*`): it needs the worker secrets `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` (`npx wrangler secret put TURN_KEY_ID --name nexumia`, same for `TURN_KEY_API_TOKEN`; create the TURN key in the Cloudflare dashboard → Realtime → TURN). Relay egress costs about $0.05/GB, so credentials last 4 h and the rate limiting binding `TURN_RATE_LIMITER` (`ratelimits` in `wrangler.jsonc`) allows 30 requests per minute and client address (IPv6: /64), counted per Cloudflare location, else 429 (#1778); without the binding there is no limit. Set a spending alert for the TURN key in the Cloudflare dashboard. Without the secrets the route answers 503 and clients fall back to STUN only; an upstream failure gives 502. See [webrtc-signaling §6](webrtc-signaling.md#6-ice--stun-servers). `/api/drawpot*` is the draw pot API (`cloudflare/drawPot/routes.ts`, rules in `logic.ts`): one SQLite-backed Durable Object `DrawPotObject` per pot (binding `DRAW_POTS`, migration tag `v1-draw-pots` in `wrangler.jsonc`), which serialises requests so draws are atomic; it is the only stored data, deleted by an alarm 60 days after creation. Creating needs no key there, so the binding `DRAWPOT_RATE_LIMITER` allows 10 new pots per minute and client address (same key and counting as TURN, `cloudflare/rateLimit.ts`), else 429 with the code `unavailable`, which the app shows as "try again later"; viewing, drawing and host actions are not counted, and without the binding there is no limit (#2197). CORS is open (`*`) because the Android app and dev servers call the hosted API. The API and pot rules live in `server/src/plugins/drawpot/core/` and are shared with the companion server plugin `drawpot`. Without the binding the routes answer 503. PR previews run `wrangler preview`, which isolates Durable Objects per preview (Cloudflare Previews); **Unverified** until the first preview deploy with the binding has run. Local test: `npx wrangler@<pinned> dev` after `npm run build`. Everything else is plain static assets.
- **Response headers (#1395):** `public/_headers` is copied into `dist/` and read by Cloudflare's static assets: a Content-Security-Policy, `nosniff` and a `Referrer-Policy`. Scripts come only from the app itself and YouTube's player (`youtubeApi.ts`), `'wasm-unsafe-eval'` is for the Lua runtime of imported tables and for Tesseract, with which TuneTrace reads cards, `worker-src blob:` for `steadyTicker.ts`, and no other page may frame the app. `connect-src`, `img-src` and `media-src` stay open because the user's server, brokers and trackers can have any address. Code from a new host, or a new kind of worker or frame, needs an entry there; check with `npm run e2e:csp` (not in CI). The drawing canvas embeds nothing (#2142): a pasted link stays text (`validateEmbeddable` in `ExcalidrawLazy.tsx`), a link embed in an older drawing shows as a box without a frame, and `iframe` elements are dropped (`excalidrawScene.ts`). Excalidraw's second font source `esm.sh` is blocked on purpose (#645), which logs one console message per font. An installed app keeps the headers of the build it has cached until it loads the next one. Other static hosts and the Android app do not read the file.
- `vite-plugin-pwa` generates the service worker; `public/sw-push.js` adds push handling.
- **`/.well-known/security.txt` (#1482, RFC 9116)** names the private channels of [SECURITY.md](../../SECURITY.md). The plugin `securityTxt` in `vite.config.ts` writes it at build time with `Expires` 360 days ahead, so every deploy renews it; without a deploy for a year it expires. The service worker leaves `/.well-known/` to the network (`navigateFallbackDenylist`), and `ci.yml` uploads `dist/` with `include-hidden-files`, without which the folder would be missing in the deploy.
- **Update policy (#1456, #2500).** The browser looks for a new build when the app is opened, the app itself when it comes back into view (not twice within a minute) and once an hour while it is in view; the build is downloaded in the background (`registerType: 'prompt'`). No page is ever reloaded without a tap. `src/lib/appUpdate.ts` holds the new build, `src/features/appUpdate/useAppUpdate.ts` asks:
  - **Hub:** a toast with "Reload" that stays until it is answered. It leaves when a game or another page is opened, and is back on the next return to the hub.
  - **Games and party rooms (`/games/…`, `/party…`):** nothing; the hub asks afterwards.
  - **TV views (Melodiq `/games/melodiq/tv`, tabletop `role=screen`) and `/tv`:** nothing, nobody operates them; the next start has the new build.
  - **Anywhere else (settings and the like):** the same toast once, for ten seconds.
  - Without a tap, the new build runs when the app is opened again after all its tabs were closed. A reload by the browser is not enough: it shows the old build and asks again.
  - **Settings → About → "Check for updates"** (`AppVersionSection.tsx`, `findAppUpdate()`) looks at once and downloads the build; the button then reads "Reload" and loads it, so this page shows no toast. Whoever leaves it meanwhile is asked by the toast. On a page without a service worker (`http://` on the LAN) it compares the entry script of the server's start page with its own. The Android app does not look, because its web build comes with the APK.
  - **Several tabs** share one worker: when one loads the new build, the others keep running and ask too. The old precache is gone then, so a part of the old build that such a tab has not loaded yet fails, and `src/lib/chunkReload.ts` reloads that tab once (not when session storage refuses the note that it did, #1460).
  - Checked with the real worker by `npm run e2e:app-update` (not in CI).
- **Version of a web build.** `__APP_VERSION__` (`vite.config.ts`) tells the builds between two releases apart, because every push to `main` is deployed: `1.6.0+57 (21877518)` is the version of the last release, the number of commits on `main` since its tag `v1.6.0`, and, in GitHub Actions, the first 8 characters of the commit (#2502). The higher number is the newer build; the commit finds the code and is in problem reports. Settings → About adds the date of the commit (`__APP_BUILD_DATE__`), not of the build, so the same commit gives the same build. `scripts/lib/build-version.mjs` asks git for both. The number is missing in a build of the tag itself, before the tag exists and in a checkout without history or tags, so the job `build` in `ci.yml` fetches both; without git the date is missing, too. A pull request's preview counts as one commit after `main`, so previews can share a number and only the commit tells them apart. What such a build has on top of its release is at the top of "What's New" under "Since version 1.6": the plugin `unreleasedChanges` in `vite.config.ts` bundles the user lines of the fragments still in `changelog.d/` as `virtual:unreleased-changes` (#2503). A build of a release tag has no fragments left and no such section. Releases are cut daily when a user notices something; how they get their number: [ci-cd-pipelines §2.6](../workflows/ci-cd-pipelines.md#26-changelog-release-pr--tag-changelog-releaseyml).
- **A part of the app that cannot be loaded while offline** (first visit, precache still running) causes no reload (#1718): `ChunkErrorNotice` says so and offers "Try again" once connected, which reloads the page, and the way to the hub.
- `dist/` can be served by any static host; the companion server does **not** serve it.

## 3. Android (Capacitor)

`capacitor.config.ts`: `appId` `com.localgamegalaxy.melodiq`, `appName` `Nexumia`, `webDir` `dist`, plugins `SystemBars` (`insetsHandling: 'css'`), `SplashScreen`, `StatusBar`; safe areas via `capacitor-plugin-safe-area` (see [styling](styling.md)). `android/app/build.gradle`: `versionName` `1.1.0`, `versionCode` 2.

```bash
npm run build
npx cap sync android
listener/build-android.sh                     # room listener for all ABIs; needs Go and the Android NDK (ANDROID_NDK_HOME)
cd android && ./gradlew assembleDebug        # local; needs Android SDK (android/local.properties → sdk.dir)
```

**Toolchain (Capacitor 9, #965).** `minSdk` 26 (Android 8), `compileSdk` / `targetSdk` 37, AGP 9.4, Gradle 9.9, JDK 21, Node 24 (`android/variables.gradle`). Release builds run R8 (`minifyEnabled true`; Capacitor's consumer rules keep the plugin classes). `android.yml` builds the debug APK and a debug-signed release APK (`-PdebugSignedRelease`, artifact `nexumia-test-apks`) on pull requests that touch `android/`, `listener/`, `capacitor.config.ts` or `package-lock.json`, and runs the room listener test on Android 14 and 17 emulators.

**Local network (Android 17).** `ACCESS_LOCAL_NETWORK` is a runtime permission from API 37. `LocalNetworkPrompt` (`src/features/localNetwork/`) explains it once at app start, then `LocalNetworkPlugin.java` requests it (`src/lib/localNetwork.ts`).

**Saving files (#2518, #2558).** The app's WebView ignores downloads (no `DownloadListener`, in Capacitor neither). `SaveFilePlugin.java` opens Android's file picker (`ACTION_CREATE_DOCUMENT`, no permission) and writes the file to the chosen place, in Base64 pieces of 1 MiB. `saveFile` (`src/lib/saveFile.ts`) uses it in the app for everything that is saved; files of the companion server (songs, ZIP of a song folder) are loaded by the page first (`useFileLink`, `src/hooks/useSaveFile.ts`). When writing fails, an incomplete file stays at the chosen place. **Unverified:** it has not run on a device.

**Backup (#1478).** The WebView storage holds the server token and the GitHub token and cannot be split per key, so no app data goes into Android's cloud backup; a direct transfer to a new phone copies everything. Android 12+ reads `res/xml/data_extraction_rules.xml`, Android 9 to 11 `res/xml-v28/backup_rules.xml` (`requireFlags="deviceToDeviceTransfer"`), Android 8 `res/xml/backup_rules.xml`, which excludes everything from both: that version knows no such flag and rejects a file that uses it. `allowBackup` stays `true`, because `false` also stops the transfer up to Android 11 and does not reliably stop it from 12 on. Files that must not move to another device either go into `getNoBackupFilesDir()` (the room listener's key). `scripts/lib/android-backup-rules.test.mjs` pins the rules; the check on a device: [android-release](../operations/android-release.md#testing-backup-and-transfer-1478).

**Android TV (#917).** The same APK installs on Android TV: `AndroidManifest.xml` adds the `LEANBACK_LAUNCHER` category, `android:banner` (`res/drawable-xhdpi/banner.png`, 320×180, the lock-up on ink) and declares `android.software.leanback`, touchscreen, camera and microphone as not required. `TvDevicePlugin.java` (registered in `MainActivity`) tells the web layer whether it runs on a TV (`src/lib/tvDevice.ts`); then the app starts on the "Use as screen" page (`/tv`) and pairs with a host phone ([webrtc-signaling](webrtc-signaling.md#tv-app-pairing-room-917)). There is no store listing; sideloading: [operations/android-release.md §6](../operations/android-release.md#6-install-on-an-android-tv-sideload).

**Room listener (#1144).** `listener/build-android.sh` puts the helper of [ADR-0014](../adr/0014-serverless-room-handshake.md) path A for `arm64-v8a`, `armeabi-v7a` and `x86_64` into `android/app/src/main/jniLibs/` (git-ignored). Without that step the app builds and runs, but it hosts rooms like a browser (two scans). `scripts/pipeline/check-apk-listener.sh` fails a release or CI build whose APK lacks an ABI: with only some of them the APK would not install on the other devices. Design: [ROOM-LISTENER §6](../tasks/ROOM-LISTENER.md).

**Songs without a server.** `SongStorePlugin.java` bundles yt-dlp with Python (`youtubedlAndroidVersion` in `android/variables.gradle`), about 14 MB per ABI and 45 MB in the APK; `abiFilters` leaves out its fourth ABI, `x86`. `libpython.zip.so` has to be unpacked at the install (`useLegacyPackaging`) and not be stripped. yt-dlp renews itself once a week from its GitHub releases. **Unverified:** no build of it has run on a device; open points before a release: [ANDROID-SONG-HOST §5](../tasks/ANDROID-SONG-HOST.md#5-what-is-checked-and-what-is-not).

Release signing (CI): secret `ANDROID_KEYSTORE_BASE64` is decoded to `android/app/release.jks`; `build.gradle` signs with it when `ANDROID_KEYSTORE_PASSWORD` is set (`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` optional). Without the secret the release is published without `nexumia.apk` (warning in the run); the job then builds `nexumia-debug.apk` as a workflow artifact only, never as a release asset (#590). Keystores (`*.jks`, `*.keystore`, `*.p12`, `keystore.properties`) are blocked by `scripts/check-repo-hygiene.mjs`. Runbook: [operations/android-release.md](../operations/android-release.md).

## 4. Companion server

### 4a. Node process

```bash
npm run host                 # = cd server && npm start → node dist/index.js (build first: cd server && npm run build)
cd server && npm run build   # tsc
```

Env: see [architecture §3.6](architecture.md#36-companion-server-server-optional). Tunnel: `ENABLE_TUNNEL=true` or `--tunnel` (needs `cloudflared`).

Stopping (`core/shutdown.ts`, #1529): on SIGTERM and SIGINT the server takes no new connections, gives running requests 2 s, saves the job queues, stops the programs it started (yt-dlp, audio-separator, pip, cloudflared, the room listener) and exits. An interrupted job runs again after the next start.

### 4b. Docker

`server/Dockerfile` stages: `listener-build` (`golang:1.26`, cross-compiles the room listener), `builder` (tsc), `base` (`node:24-slim` + ffmpeg, python3, `yt-dlp`, `dist/nexumia-listener`; ports 3000/tcp, 47800/udp and 47801/tcp), `full` (`base` + CPU PyTorch, `audio-separator`, `whisper-timestamped` for separation/alignment). One volume per plugin: `/app/config`, `/app/music` + `/app/models` (melodiq), `/app/tabletop` (tabletop, saved games in `saved/`), `/app/notes` (notes); `PLUGINS` defaults to all four.

**Python packages (#1474).** The image installs pinned versions only: `server/requirements-base.txt` (`yt-dlp`) and `server/requirements-full.txt` (the whole AI stack, torch as CPU build; the file's header says how to regenerate it). Dependabot proposes the updates. It does not check that the versions fit together, so `ignore` in `.github/dependabot.yml` holds back those that `audio-separator` and `sympy` refuse, and `librosa` (pinned per Python version); CI does not install the file on pull requests either, so resolve it with `uv pip compile server/requirements-full.txt --python-version 3.11` (and 3.12, 3.13) before merging a change to it (#2132). A new `yt-dlp` release therefore reaches the image only through such a pull request.

**Room listener in the image (#1138).** `listener/` lies outside the build context `server/`, so every build passes it as the named context `listener`: `docker build --build-context listener=../listener .` in `server/`, `additional_contexts` in `docker-compose.dev.yml`, `build-contexts` in `docker-publish.yml` (which also runs on `listener/**` changes and requires the listener to be ready in its smoke test). The licence texts of the Go binary are in `dist/nexumia-listener.LICENSES.txt` (`listener/notices.sh`). In a bridge network the listener reports the container's addresses: direct party rooms need `network_mode: host`, otherwise `ROOM_LISTENER=off` ([server README](../../server/README.md)). The compose generator in the app publishes TCP 47801 (paired hosts) but not UDP 47800.

**No root at run time (#1473).** The image has no `USER`: `server/docker-entrypoint.sh` starts as root, gives root's files in the data folders to the user the server runs as (owner of `config.json` or its folder, else of another data folder, else `node`), then drops root with `setpriv --no-new-privs`. A plain `USER node` would have left every install without write access, as Docker creates missing bind mount folders as root. Folders known only from `config.json` are not touched, since the server itself can write that file; `warnReadOnlyDataFolders` (`server/src/core/dataFolders.ts`) logs folders the server cannot write to. Tests: `server/test/docker_entrypoint.test.js` (needs root or `sudo`, else skipped), the smoke test in `docker-publish.yml`. For operators: [runbook](../operations/server-runbook.md#user-and-file-ownership-in-docker).

**Data folders off a volume (#942).** In a container (`/.dockerenv` or `/run/.containerenv`) the server checks every folder it writes to (`directories`, `downloadDir`, notes, tabletop folders and save root, models, the `config.json` folder, the draw pot folder `drawPotDir()`) against `/proc/self/mountinfo` (`server/src/core/dataFolders.ts`, list in `ConfigManager.dataFolders`). A folder whose deepest mount is the container root `/` or a `tmpfs` lives in the writable layer and is lost when the container is recreated (image update, compose change), e.g. a stale `config.json` with `"downloadDir": "/music"` while compose mounts `/app/music`. The server logs a warning per such folder at start and when a library folder, tabletop folder or `downloadDir` is set; `GET /api/config/data-folders` returns `{ container, unmounted: [{ kind, path }] }`, which Settings → Server (library card) and Melodiq's online search (download folder only, host) show as a warning (`src/components/connection/DataFolderWarning.tsx`). Such folders are not refused; outside a container nothing is checked.

| Compose file                    | Purpose                                                                                                                           |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `server/docker-compose.yml`     | signaling (8000) + server (3000) + optional `cloudflared`; `SECURITY_TOKEN=` empty → auto-generated                               |
| `server/docker-compose.dev.yml` | local build, services `nexumia-server-dev`, `galaxy-signaling-dev` — [dev-compose-workflow](../workflows/dev-compose-workflow.md) |

All server setup lives in one place, the setup screen "Where should your games run?" (`src/components/connection/ServerSetupWizard.tsx` in `setup/ServerSetupDialog.tsx`, opened by "Set up" / "Set up differently" in Settings → Connectivity and by the "server needed" states of Melodiq and Melodiq Notes). It is app first, a permanent server is the fallback:

| Choice                 | Variants (`HOST_VARIANTS`)           | Content                                                                                                                              |
| ---------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| On a phone or tablet   | Linux phone, Android, iPhone / iPad  | Linux phone: Party Games from flatpak.nexumia.de ([linux-host-app](linux-host-app.md)); Android, iPhone: party rooms only, no server |
| On a computer          | Windows, macOS, Linux                | Release archive and start script (§4c)                                                                                               |
| On an always-on server | Docker Compose, terminal (one-liner) | Compose generator below, `quick-install.sh` / `.ps1`; master token and `config.json` download under "Advanced"                       |

Every variant shows the same three steps (get, start, pair; `setup/SetupSteps.tsx`). A new app or platform is one entry in `HOST_VARIANTS` (`setup/hostOptions.ts`) plus its texts under `server.setup` when no existing guide fits. `detectHostVariant` preselects the option of the device in hand and gives it the "recommended" badge, never the always-on server; the scan for a server on `localhost` (`setup/useServerAutoDetect.ts`) is shown last, and not on Android or iPhone. The screen links no `nexumia.apk`, because releases without the signing secret do not contain one (§3).

The Docker variant is the only compose generator; the selectable games and their `PLUGINS` come from one table, `COMPOSE_PLUGINS` in `src/components/connection/setup/compose/composePlugins.ts` (`src/components/connection/setup/compose/composeYamlGenerator.ts`, state in `useComposeGenerator.ts`, choices kept in `STORAGE_KEYS.COMPOSE_GENERATOR` without the token): the signaling tracker (optional, own port) plus one companion container (`nexumia/nexumia-server`, `:full` when the AI image is chosen) whose `PLUGINS` and volumes follow the selected games (Melodiq, Melodiq Notes, Tabletop), with host folders and server port, the wizard's token, and an optional Cloudflare quick tunnel. It downloads the file and can point this device at `http://localhost:<port>` with that token. The terminal one-liner and the `config.json` download use the same token; on Android, iPhone and iPad nothing connects the app to `localhost`: the last step asks for the computer's address instead, and the connect form offers the token of what was saved or copied ([server-security §3a](server-security.md#3a-one-time-pairing-148)). `server/docker-compose.ai.yml` and `docker-compose.tunnel.yml` were removed: they pulled a non-existent `:ai` tag and mounted the music folder read-only. There are no separate tabletop or push containers: tabletop is a server plugin, push runs via ntfy or the Cloudflare worker. The standalone tracker stays because the companion server has no WebSocket tracker of its own (#342).

The Dockerfile uses Node 24 like the rest of the repo (was Q10).

### 4c. Standalone binaries

```bash
cd server
npm run bundle     # esbuild src/index.ts → dist/nexumia-server.cjs (CJS bundle; needed because music-metadata 12 is ESM-only)
npm run package    # bundle + @yao-pkg/pkg → dist/nexumia-server-{linux,win.exe,macos} (node24-*-x64)
```

`release.yml` → `build-server-binaries` runs `npm run package` (x64) and packs each binary with its launcher from `server/release-scripts/` (`start-server.sh` + `NexumiaServer.desktop`, `start-server.bat`, `start-server.command`) and `scripts/align_lyrics.py`. It also builds the room listener for the three x64 targets with the runner's Go (`CGO_ENABLED=0`) and puts `nexumia-listener(.exe)` next to each server binary, its licences appended to `THIRD_PARTY_LICENSES.txt`; the ARM64 archives do not ship it. The launchers `cd` into their folder, so the binary finds `config.json`, `scripts/` and the empty data folders `music/`, `tabletop/`, `notes/` there; they check nothing themselves and keep the window open after the server ends, so its last line can be read. `server-arm64.yml` builds `nexumia-server-{linux,macos}-arm64.tar.gz` natively (pkg cannot cross-compile bytecode), for Linux in the release run, for macOS in `macos-arm64.yml`, which attaches its file later (#2297); the binary keeps the x64 file name so the launchers work unchanged. `quick-install.sh` picks the ARM archive from `uname -m`; the setup screen links it for macOS and Linux. Separation/alignment still need Python and `ffmpeg` on the host.

The same archives are the input of the [desktop host app](desktop-host-app.md), which runs the server without a terminal.

First start without `config.json`: the server generates its token, prints a one-time pairing link and opens it in the browser, which pairs the app automatically (Settings → Server, [server-security §3a](server-security.md#3a-one-time-pairing-148)). Melodiq's "Set up" button opens Settings → Connectivity with the setup screen (`highlight=setup`), which detects the OS and links the matching release archive.

Restored in PR #394 (the `package` script had been removed on 2026-09-13).

**Smoke tests (#591).** `scripts/pipeline/smoke-health.sh <port> <command>` starts a binary in a temporary directory with `PORT` set, polls `GET /health` for 30 s (`SMOKE_TIMEOUT`) and fails without `"status":"ok"`. Every server target is started on its own OS before the release gets it:

| Target                                        | Where                                                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Linux x64                                     | `build-server-binaries` (`ubuntu-24.04`)                                                                                             |
| Linux arm64                                   | `build-server-binaries-arm64` (`ubuntu-24.04-arm`)                                                                                   |
| macOS arm64                                   | `macos-arm64.yml` (`macos-15`), attached later ([ci-cd-pipelines](../workflows/ci-cd-pipelines.md#macos-arm64-files-macos-arm64yml)) |
| Windows x64, macOS x64 (cross-built on Linux) | `smoke-server-binaries-cross` (`windows-2022`, `macos-15-intel`)                                                                     |
| Docker base image                             | `docker-publish.yml`, before the push                                                                                                |
| Docker signaling image                        | `docker-publish.yml`, before the push                                                                                                |

The room listener is checked too: `scripts/pipeline/smoke-room-listener.sh <port> <archive>` unpacks the Linux x64 archive, starts the server in it and needs `"available":true` from `GET /api/room-listener`; `smoke-server-binaries-cross` requires the ready line of the Windows and macOS listener.

`build-server-binaries` keeps the x64 archives as a workflow artifact; `publish-server-binaries` attests and uploads them only after `smoke-server-binaries-cross` passed. `ci.yml` → `deploy-cloudflare` requests the deployed URL after the deploy and fails without the app root (`id="root"`). **Unverified:** these jobs have not run yet (the script was checked locally against `node dist/nexumia-server.cjs`).

## 5. Signaling tracker

```bash
npm run tracker                      # scripts/start-tracker.js → signaling/src/index.js
cd signaling && docker compose up    # image nexumia/galaxy-signaling
```

Runbook: [operations/webrtc-tracker.md](../operations/webrtc-tracker.md).
