---
type: Task
title: 'Host control page: slices'
description: 'Task spec for ADR-0019: one pull request per slice, in order, with files, tests, what must not change and which slices wait for a maintainer decision.'
resource: server/hostui/
tags: [task, host, companion-server, security, desktop, linux, web]
status: draft
generated:
  at: 2027-01-01T00:00:00Z
  by: claude-code
verified:
  by: claude-code
  at: 2027-01-01T00:00:00Z
  method: 'Existing paths grepped or listed; new paths are proposals. Nothing built.'
sources:
  - '../adr/0019-host-control-page.md'
  - '../reports/2027-01-01-host-settings-inventory.md'
---

# Host control page: slices

**Goal:** host settings and actions live in one page that every host serves itself; the web app holds the games. Decision: [ADR-0019](../adr/0019-host-control-page.md) (proposed). Starting point: [inventory](../reports/2027-01-01-host-settings-inventory.md).

## Rules for every slice

- One pull request, in the order below, with a changelog fragment and the owning docs updated.
- **Never changes:** existing routes, their auth level and answers (additions only); pairing and connection links; stored keys of the web app; the host link (TCP 47801) and share permissions; the main port's CORS and PNA behaviour.
- The page calls existing routes. A slice that needs a new route says so.
- Page texts in German and English; untrusted strings only through `textContent`.
- Tests: `cd server && npm run build && npm test`; web slices `npm run quality-gates`; `desktop/`: `go test ./...`; `linux/`: its tests ([linux/AGENTS.md](../../linux/AGENTS.md)).
- Paths marked _(new)_ do not exist yet.

## Decisions first

| Slice | Waits for                                                                                  |
| ----- | ------------------------------------------------------------------------------------------ |
| 1     | [Q54](../open-questions.md): accept ADR-0019 (own loopback port, plain page, no web build) |
| 10    | [Q56](../open-questions.md): Ludus keeps native pages                                      |
| 13    | [Q57](../open-questions.md): removing web screens                                          |
| 14    | [Q55](../open-questions.md): access from another device and Docker                         |

## Slices

### 1. Listener, session, status page with "Pair a device"

Useful alone: a host started from a terminal (standalone binary, `npm run host`, a service without Docker) gets a page with its state, and the owner can pair a browser again without a restart or `curl`. A Docker host cannot reach the page before slice 14.

- **Files:** `server/src/core/hostUi/` _(new: listener, session, guard)_; `server/hostui/` _(new: page, de/en texts)_; `server/tsconfig.hostui.json` _(new)_; `server/src/index.ts` (start after the main port, print the one-time link); `server/src/core/app.ts` (`POST /api/host-ui/code`, `hostUi` in `GET /api/info`); `server/package.json` (build and `pkg`), `server/Dockerfile`; `AGENTS.md` §6; `docs/tech/server-security.md`.
- **Page:** version, plugins, port, address, direct party rooms, AI tools installed; "Pair a browser" (`POST /api/pair/code`; link to copy, with a field for the address under which that browser reaches the host, preset to `localhost`); "Lock".
- **Tests:** `server/test/host_ui.test.js` _(new)_ over real HTTP: bound to loopback only; wrong `Host`, proxy header, foreign `Origin`, no or expired session → refused; code single use and rate-limited; session not valid on the main port and master token not returned; no CORS header; CSP present; port taken leaves the server running. The packaged binary and the Docker image serve the page (`scripts/pipeline/smoke-desktop-app.sh` self-test extended).
- **Must not change:** start-up when `HOST_UI=off`; supervisors keep working without any change.

### 2. The apps open it

- **Files:** `desktop/internal/panel/` (button, `static/`, `../locales/`), `desktop/internal/app/app.go`, `desktop/internal/host/client.go`, `desktop/internal/tray/tray.go`; `linux/ludus/window.py`, `linux/ludus/server/client.py`, `linux/po/`.
- **Behaviour:** "Host settings": fetch a code with the master token, open the browser; hidden when the server has no `hostUi`.
- **Tests:** `panel_test.go`, `linux/tests/`.
- **Must not change:** what "Open game" does; supervision.

### 3. Devices with access

- **Files:** `server/hostui/`.
- **Page:** API keys list, create, rename, permissions, revoke, connection link and code (`/api/config/apikeys*`). A QR code only if it needs no new dependency.
- **Tests:** page logic with `node --test`; one test per route through the control listener.
- **Must not change:** `ServerAdminPanel` in the web app.

### 4. Folders

- **Files:** `server/hostui/`; `server/src/core/configSources.ts` (`DEFAULT_MUSIC_DIR` _(new)_, used only while no folder is configured); `desktop/internal/host/command.go`, `desktop/internal/app/`, `desktop/internal/panel/`; `linux/ludus/server/command.py`, `linux/ludus/window.py`.
- **Page:** song folders, folder browser, download folder, tabletop folders, mount warnings, rescan (`POST /api/songs/refresh`).
- **Tests:** `config_env_overrides.test.js`, `browse.test.js`, Go and Python command tests; migration: a folder chosen before is still there after the update.
- **Must not change:** `MUSIC_DIR` for Docker and manual installs; no file is moved or deleted.

### 5. Preferences, USDB account, AI tools

- **Files:** `server/hostui/`.
- **Page:** `/api/config/preferences`, `/api/config/usdb-credentials` (the password is never read back), AI tools status and install (`/api/separator/status`, `/install`).
- **Tests:** page logic; routes through the control listener.
- **Must not change:** how the account is stored and checked.

### 6. Jobs

- **Files:** `server/hostui/`.
- **Page:** downloads and separations, cancel and clear.
- **Tests:** page logic; cancel through the session.
- **Must not change:** job ownership rules ([server-security §3](../tech/server-security.md#3-master-security-token)); Melodiq's job views.

### 7. Server log

- **Files:** `server/src/core/hostUi/` (ring buffer of the last 500 lines, new route on the control listener only), `server/src/core/logSecrets.ts` (also hide the first-start token line), `server/hostui/`.
- **Tests:** redaction of token, `code=`, `token=`, `apiKey=`; route refused without a session and absent on the main port.
- **Must not change:** what goes to stdout; the apps' own logs.

### 8. My devices and remembered hosts

- **Files:** `server/hostui/`.
- **Page:** grants with check code, "may separate here", revoke; remembered hosts with check code, show songs, forget, connect.
- **Tests:** page logic; the check code defaults to "does not match", as today.
- **Must not change:** pairing steps and scopes ([server-security §3b](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7)).

### 9. Copying between hosts and automatic separation

- **Files:** `server/hostui/`.
- **Page:** open and close a share, connect by code, pick and copy, separated versions, the queue with pause, remove, retry. The note about the user's responsibility before the first share or copy. Split into two pull requests (share, queue) if it grows large.
- **Tests:** page logic ported with the web's cases (`libraryShareLogic.ts`).
- **Must not change:** `server/src/plugins/share/`.

### 10. Ludus links to the rest

- **Files:** `linux/ludus/window.py`, `linux/ludus/separation.py` (the "Allow it there" text points to the page), `linux/po/`, `docs/tech/linux-host-app.md`.
- **Tests:** `linux/tests/`.
- **Must not change:** its native pages. Slice 2 already opens the page; this makes the row say what is found there.

### 11. Web app: "Manage this host"

- **Files:** `src/lib/companion/` (read `hostUi` from `/api/info`), `src/features/settings/components/ServerSettingsCategory.tsx`, `public/locales/{de,en}/translation.json`.
- **Behaviour:** for a host with a page: a link; if the host is on this device, it opens with a code. Else the text says where to open it. All cards stay.
- **Tests:** component tests for a host with and without `hostUi`, local and remote.
- **Must not change:** any existing card.

### 12. Desktop panel becomes the launcher

- **Files:** `desktop/internal/panel/static/`, `panel.go`, `desktop/internal/locales/`, `docs/tech/desktop-host-app.md`, [ADR-0018](../adr/0018-desktop-host-app.md).
- **Behaviour:** state, start, port, start at login, log of a failed start, quit, "Open game", "Host settings". The folder card goes.
- **Tests:** `panel_test.go`.
- **Must not change:** panel security, supervision, tray actions.

### 13. Remove the moved screens from the web app

Needs Q57. Only after slices 3 to 9 and 11.

- **Files:** `ServerSettingsCategory.tsx`; `src/components/connection/admin/`, `ServerDirectoryManager`, `ServerDirectoryBrowser`, `ServerPreferences`, `ServerUsdbConfig`; `src/features/settings/components/server/` (companion sections, share, devices, queue); `src/lib/companion/` wrappers without a caller; translations; `usdbNavigation.ts`, `LibraryEmptyState.tsx`, `PartyLibraryOfferNotice.tsx`.
- **Behaviour:** as ADR-0019 §3 and §7: hidden for a host with a page, kept for older hosts until Q57 says they may go.
- **Tests:** deep links `highlight=usdb`, `library-share`, `companion`; in-game flows (search, download, separate, songs of other hosts, party offer) unchanged.
- **Must not change:** connect and setup screens, in-game actions, stored keys. Deleting code lowers the knip and colour baselines.

### 14. Access from another device

Needs Q55. Scope follows the answer (publish for Docker, opt-in LAN, or a `manage` scope over the host link). Each needs its own security review before merge. Until then a headless Docker host uses the web screens.

## Not in scope

- Building a native app UI on Windows or macOS; the Android app (it has no server program).
- Merging the two supervisors.
