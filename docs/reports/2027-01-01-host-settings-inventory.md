---
type: Report
title: 'Host settings and actions: what the web app, Ludus and the desktop app offer (2027-01-01)'
description: 'Dated inventory of every host setting and host action in the three user interfaces, the server route each one uses, who may call it, and what exists in only one of them. Basis of ADR-0019.'
tags: [host, companion-server, settings, inventory, desktop, linux, web]
status: stable
generated:
  at: 2027-01-01T00:00:00Z
  by: claude-code
verified:
  by: claude-code
  at: 2027-01-01T00:00:00Z
  method: 'Read and grepped src/, server/src/, linux/ludus/ and desktop/ at commit bb59f45. Nothing was run.'
sources:
  - 'src/features/settings/components/ServerSettingsCategory.tsx'
  - 'src/components/connection/ServerConnection.tsx'
  - 'server/src/core/auth.ts'
  - 'linux/ludus/window.py'
  - 'linux/ludus/server/share_client.py'
  - 'desktop/internal/panel/panel.go'
---

# Host settings and actions (2027-01-01)

A **host** is every install of the server program (`server/`). Decision built on this: [ADR-0019](../adr/0019-host-control-page.md).

**Auth:** `none` = no token; `any` = `requireAuth` (master token or any API key); `mgmt` = `requireAuth` + `requireMasterToken`, which is the master token **or** an API key with `allowManagement` ([auth.ts](../../server/src/core/auth.ts)). Keys from the one-time pairing link have `allowManagement`. Ludus and the desktop app use the master token of the run they started; the web app uses its API key or a typed token. No route accepts only the master token proper.

**Web** paths are relative to `src/`; "–" = not offered.

## 1. Running the host (process and system)

| Action                                | Web                                                                         | Ludus (`linux/ludus/`)                 | Desktop (`desktop/internal/`)                | Route                          | Auth |
| ------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------- | ------------------------------ | ---- |
| Start, stop, restart the server       | –                                                                           | `window.py` `_on_switch`, `Supervisor` | `host/supervisor.go` `Start`; page and tray  | local process                  | –    |
| Start at login                        | –                                                                           | –                                      | `system` `SetStartsAtLogin`                  | local OS                       | –    |
| Port                                  | only typed into the address; `SetupAdvanced` writes 3000 into `config.json` | – (fixed 3000)                         | `app/app.go` `SetPort`                       | env `PORT`                     | –    |
| Server log                            | –                                                                           | `window.py` `show_log`, `log_page.py`  | `GET /api/log` of the panel (not the server) | **no server route**            | –    |
| Quit                                  | –                                                                           | app quit                               | page and tray                                | local                          | –    |
| Address in the local network, copy it | –                                                                           | `window.py` `_on_copy_address`         | –                                            | local (`server/interfaces.py`) | –    |
| State of direct party rooms           | connection card (`serverProbe.ts`)                                          | `window.py` `_ask_rooms`               | page                                         | `GET /api/room-listener`       | mgmt |
| Open the game, paired                 | –                                                                           | `game_launcher.py` `open_game`         | page and tray "Open game"                    | `POST /api/pair/code`          | mgmt |
| Tunnel                                | shows state; compose generator adds a tunnel container                      | –                                      | – (`ENABLE_TUNNEL` is dropped)               | env `ENABLE_TUNNEL`            | –    |

## 2. Access to the host

| Action                                                          | Web                                                                              | Ludus                      | Desktop                    | Route                                              | Auth       |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------- | -------------------------- | -------------------------------------------------- | ---------- |
| Connect this browser (address, token, pairing link, QR)         | `ServerConnectForm`, `ServerPairingCard`, `ServerSetupPrompt`, `SetupScanBanner` | –                          | –                          | `POST /api/pair`, `GET /api/status`                | none / any |
| API keys: list, create, change, revoke, QR and link             | `components/connection/admin/ServerAdminPanel.tsx`                               | –                          | –                          | `GET/POST /api/config/apikeys`, `PUT/DELETE …/:id` | mgmt       |
| Own rights (to show or hide controls)                           | `lib/companion/useServerRights.ts`                                               | –                          | –                          | `GET /api/auth/me`                                 | any        |
| New pairing code for another device                             | –                                                                                | only for the local browser | only for the local browser | `POST /api/pair/code`                              | mgmt       |
| Setup help: download links, Docker compose generator, new token | `ServerSetupWizard`, `setup/`                                                    | –                          | –                          | none (browser only)                                | –          |

## 3. Library and preferences

| Action                                       | Web                                                               | Ludus                           | Desktop                                    | Route                                                             | Auth                             |
| -------------------------------------------- | ----------------------------------------------------------------- | ------------------------------- | ------------------------------------------ | ----------------------------------------------------------------- | -------------------------------- |
| Song folder (one, by environment)            | –                                                                 | `window.py` `_on_choose_folder` | `app/app.go` `PickMusicDir`, `SetMusicDir` | env `MUSIC_DIR`, applies at the next start                        | –                                |
| Song folders add/remove, folder browser      | `ServerDirectoryManager`, `ServerDirectoryBrowser`                | –                               | –                                          | `/api/config/directories`, `GET /api/browse`                      | read any, change and browse mgmt |
| Download folder                              | `ServerDirectoryManager`                                          | –                               | –                                          | `/api/config/download-dir`                                        | any / mgmt                       |
| Warning: folder not mounted                  | `DataFolderWarning`                                               | –                               | –                                          | `GET /api/config/data-folders`                                    | any                              |
| Download mode, separate vocals automatically | `ServerPreferences`                                               | –                               | –                                          | `/api/config/preferences`                                         | any / mgmt                       |
| USDB account                                 | `ServerUsdbConfig`                                                | –                               | –                                          | `/api/config/usdb-credentials`                                    | any / mgmt                       |
| Tabletop folders, rescan, status             | `features/settings/components/server/TabletopCompanionConfig.tsx` | –                               | –                                          | `/api/tabletop/config*`, `/api/tabletop/games/refresh`, `/status` | folders mgmt, rest any           |
| Install AI tools                             | – (a download installs yt-dlp by itself)                          | –                               | –                                          | `POST /api/separator/install`, `GET /api/separator/status`        | mgmt / any                       |
| Rescan songs                                 | Notes only: `LibraryRescanButton`                                 | –                               | –                                          | `POST /api/songs/refresh` has no caller                           | any                              |
| Download and separation jobs: view           | in Melodiq (`useDownloads`, `useDownloadSync`)                    | `downloads_page.py`             | –                                          | `GET /api/usdb/jobs`, `GET /api/separator/jobs`                   | any                              |
| Cancel or clear jobs                         | –                                                                 | –                               | –                                          | `DELETE /api/usdb/jobs/:jobId?`, `…/separator/jobs/:jobId?`       | any (owner of the job or mgmt)   |

The `server/` routes with no user interface anywhere: AI tools install and status, cancel and clear of jobs, `POST /api/songs/refresh`.

## 4. Sharing between hosts

All under `/api/share/`; all `mgmt` except `GET /api/share/remote` (any).

| Action                                                    | Web (`features/settings/components/server/`)                        | Ludus                                           | Desktop | Route                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------- | ------- | ----------------------------------------------- |
| Open, close, show a one-time share                        | `LibraryShareCard`, `LibraryShareGive`                              | `share_page.py`, `share_give.py`                | –       | `open`, `close`, `status`                       |
| My devices: list, check code, revoke                      | `MyDevices`, `DeviceRows`, `CheckCodeDialog`                        | `share_device_rows.py`                          | –       | `grants`, `grants/:id`, `…/confirm`             |
| **Allow a device to separate here**                       | `MyDevices`                                                         | **– (its texts send the user to "My devices")** | –       | `PUT grants/:id {process}`                      |
| Remembered hosts: connect, forget, show songs, check code | `RememberedHosts`                                                   | `get_page.py`                                   | –       | `pull/hosts*`, `pull/connect`                   |
| Connect by code, pick and copy items, cancel              | `LibraryPullConnect`, `LibraryPullList`                             | `get_page.py`, `share_take.py`                  | –       | `pull/*`                                        |
| Separated versions of songs that are here                 | `LibraryStemOffers`                                                 | `share_stem_groups.py`                          | –       | `pull/stems`                                    |
| Automatic separation on another host                      | `AutoSeparationSection`, `AutoSeparationQueue`                      | `auto_page.py`, `auto_rows.py`                  | –       | `pull/auto*`                                    |
| Separate one song on another host                         | in Melodiq: `RemoteSeparationEntry`                                 | `separation_box.py` (finished downloads)        | –       | `pull/process*`                                 |
| Songs of remembered hosts, copy one                       | in Melodiq: `RemoteDownloadEntry`                                   | –                                               | –       | `GET remote`, `POST remote/download`            |
| Send a share's address and code to a party guest          | party room; `features/party/components/PartyLibraryOfferNotice.tsx` | –                                               | –       | `open`, then `pull/connect` on the guest's host |

## 5. In the game (stays a game feature)

USDB and YouTube search, download, replace video, separate vocals, delete and edit songs, song files, scores, tabletop Workshop import, games and saves, Draw Pot, feedback: all in the web app only, all `any` (deletion and editing need the key's permission). "Queue priority" (`useSeparationPriority`, `PUT pull/auto/priority`, mgmt) is sent by the host page by itself.

## 6. Exists in only one

- **Web only:** API keys, song folders beyond one, download folder, preferences, USDB account, tabletop folders, "allow to separate here", setup wizard and compose generator.
- **Ludus only:** LAN address with copy button.
- **Desktop only:** start at login, port.
- **Nowhere:** installing AI tools, cancelling jobs, server log over HTTP, a pairing code for another device.

## 7. Stored settings and deep links of the web app

- Keys ([storageKeys.ts](../../src/lib/storageKeys.ts)): `HELPER_URL`, `HELPER_TOKEN`, `HELPER_ACTIVE` (the connection); `SETUP_TOKEN_DRAFT`, `COMPOSE_GENERATOR` (setup); `LIBRARY_SHARE_NOTE_SEEN`; `SHARE_WEBAPP_URL` (only `ServerAdminPanel`); `SIGNALING_URL`, `SIGNALING_DETECTED`, `WEBRTC_*`, `MELODIQ_HOST_BASE_URL` (network settings of the browser).
- Links ([settingsRoutes.ts](../../src/lib/settingsRoutes.ts), [setupLink.ts](../../src/lib/companion/setupLink.ts)): `/settings/connectivity?pair=&code=`; `#serverUrl=&token=`; `?highlight=setup | usdb | library-share | companion | signaling` (`companion` and `signaling` have no in-app caller).
- Desktop stores `settings.json` (folder, port); Ludus `settings.ini` (style, folder, share note).

## 8. Not checked

- **Unverified:** whether Hono's `/api/tabletop/config/*` middleware also covers `GET /api/tabletop/config`.
- **Unverified:** the Android app has no server program; its on-device song store and room listener are settings of that app and are not in this inventory.
- The two supervisors (Python and Go) are compared in [linux-host-app §2](../tech/linux-host-app.md#2-running-the-server) and [desktop-host-app §2](../tech/desktop-host-app.md#2-the-server-process).
