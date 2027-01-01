---
type: ADR
title: 'ADR-0019: Every host serves its own control page; the web app keeps the games'
description: 'Proposed: host settings and actions move out of the web app into one page the server program serves on a loopback-only port, opened by the desktop app and Ludus and reachable on a headless host by its owner; the web app keeps choosing a host and using it while playing.'
resource: server/src/
tags: [adr, host, companion-server, security, desktop, linux, web]
status: draft
generated:
  at: 2027-01-01T00:00:00Z
  by: claude-code
verified:
  by: claude-code
  at: 2027-01-01T00:00:00Z
  method: 'Read the files in sources and the inventory report. Design only: nothing was built or run.'
sources:
  - '../reports/2027-01-01-host-settings-inventory.md'
  - 'server/src/core/app.ts'
  - 'server/src/core/auth.ts'
  - 'server/src/core/pairing.ts'
  - 'server/src/plugins/share/lan.ts'
  - 'server/src/index.ts'
  - 'desktop/internal/panel/panel.go'
---

# ADR-0019: Host control page

## Status

**Proposed** (2027-01-01). The direction is the maintainer's (2026-12-31); the choices below are the agent's. Open decisions: [open questions](../open-questions.md), Q54 to Q57. Nothing is built. Slices: [HOST-CONTROL-PAGE](../tasks/HOST-CONTROL-PAGE.md).

**Terms** (maintainer's wording): every install of the server program (`server/`) is a **host**; "AI tools" is a capability some hosts have. The web app (`src/`) is a pure frontend. A host gives it storage and the network access a browser lacks.

## Context

- The maintainer wants the web app to hold the games and their UI only. What belongs to a host belongs to the host's own UI.
- Today that UI exists three times: screens in the web app (Settings → Connectivity and the setup screen), Ludus (`linux/`, GTK) and the desktop app's control page (`desktop/internal/panel/`). None of the three is complete ([inventory](../reports/2027-01-01-host-settings-inventory.md)): API keys, folders and the USDB account exist only in the web app, and a headless host (Docker, a box in a cupboard) has no UI of its own at all.
- Two supervisors of the server process exist (`linux/ludus/server/`, `desktop/internal/host/`).
- The management routes already exist and are all `mgmt` or `any` ([server-security §3](../tech/server-security.md#3-master-security-token)). What is missing is a page and a safe way to open it.
- The server listens on one port for the LAN, without TLS, reflects every CORS origin by default, and also serves user content (media, tabletop assets) from it. A tunnel or reverse proxy reaches it from loopback.

## Decision

### 1. One page, served by the host, on its own loopback port

The server program serves the control page on a **second listener**: `127.0.0.1` and `::1`, TCP `47810` (`HOST_UI_PORT`; `HOST_UI=off` opens none). It is a separate origin from the API and media port, so:

- the LAN cannot reach it, and a tunnel or proxy pointed at `PORT` cannot expose it;
- nothing a library or another host contributed is ever served from it;
- the CORS and Private Network Access headers of the main port do not apply to it.

It serves its own static files and, behind a session, the management routes the server already has. No second implementation of a route. If the port is taken on either address, the server logs it, runs without the page and does not announce `hostUi`, so no app sends a code to another program.

### 2. Who may open it

| Caller                                   | Way in                                                                                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop app, Ludus                       | ask `POST /api/host-ui/code` with the run's master token and open the link in the browser                                                                             |
| Web app on the same machine              | a link to the page; with a management key it may ask for a code the same way                                                                                          |
| Owner of a headless host, at the machine | the one-time link the server prints at start, or the code route with the master token                                                                                 |
| Owner from another device                | **default: not possible over the network.** An SSH port forward works (`ssh -L 47810:127.0.0.1:47810 host`). Docker, LAN access and access through a paired host: Q55 |

- `POST /api/host-ui/code` (on the main port, `requireAuth` + `requireMasterToken`) returns a one-time code: single use, 10 minutes, failed tries limited (`PairingStore` in `pairing.ts`, a second instance). The code is only redeemable on the control listener.
- Redeeming it gives a **session token**: random, in memory only, ends with the server or after 12 hours without a request, revocable by "Lock" on the page. The control listener treats it like the master token. It is not valid on the main port.
- **The master token never reaches the browser.** Nor does the page take it as a login.
- **The pairing code stays what it is:** it connects a web app to a host and yields an API key. It does not open the control page.
- **The encrypted host link** (TCP `47801`, [server-security §3c](../tech/server-security.md#3c-host-link-the-tls-port-for-paired-hosts-adr-0015-amendment)) does not serve the page: the browser is not part of it, and no paired host may manage another. A later `manage` scope could let an owner's host show the page of their headless host over that link (Q55, option C).

### 3. What stays in the web app, what moves

**The web app keeps what the game needs while playing, and what happens before a host exists:**

- Choosing a host: connect, pairing link, connection link, connection state, disconnect (`ServerConnectForm`, `ServerPairingCard`, `ServerSetupPrompt`, `SetupScanBanner`).
- Getting a host: download links and setup help, including the compose generator.
- In the game: search, download and its progress, separate vocals (here or on another host), songs of other hosts and copying one, delete and edit songs, Workshop import, saves, rescan.
- In the party room: sending a share's address and code to a guest.
- Browser settings: tracker, STUN, TURN, invite address, GitHub token, push.
- A link "Manage this host" wherever a setting used to be.

**Moves to the control page:** devices with access (API keys), song, download and tabletop folders, preferences, USDB account, AI tools, jobs list, one-time shares and copying between hosts, my devices and remembered hosts, automatic separation, server log.

Two of these have a cost when the phone that plays is not the host's machine: a USDB login error in the game, and picking songs after a party offer. Q57 decides whether they move before such a phone has a way to the page.

**Older hosts.** The hosted web app updates at once, hosts do not. A host with a control page says so in `GET /api/info` (`hostUi: { port }`). The web app hides a screen only for such a host; removing screens altogether is the last step and needs Q57.

### 4. The apps keep what a page cannot do

A page served by the server cannot start it, and cannot say why it did not start. So the **supervisors stay** where they are: start, stop, restart, start at login, quit, port, and the log of a failed start.

- **Desktop app:** `desktop/internal/panel` shrinks to that launcher page, plus "Open game" and "Host settings" (the control page). Its security model stays. The folder picker stays until the control page owns the folders.
- **Ludus:** keeps its native GTK pages, which call the same routes, and gets one row "More settings" that opens the control page in the browser. No WebKitGTK view. Reasons: a native window is the deliberate choice of [ADR-0012](0012-linux-host-app.md) (its WebRTC argument does not apply to a settings page); the pages exist, are translated and fit a 360 px phone; a web view would add a second design language and a WebKit dependency. Cost: a feature Ludus should offer natively is written twice; new host features start on the control page, and Ludus adds a native one only when it is used on the phone (Q56).
- **Song folder.** Today both apps force one folder with `MUSIC_DIR`, which the API cannot remove. To let the page own the folders, the server gets a default folder that applies only while none is configured, and the apps hand over their stored choice once. Until that slice, the page shows such a folder as "set in the app".

### 5. Security model of the page

| Threat                                                | Measure                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Another website sends requests (CSRF)                 | The session is a bearer token in `sessionStorage`, sent in `Authorization`; there is no cookie to ride on. State-changing requests also need an `Origin` that is the page's own. No CORS header is ever sent.                                                                 |
| DNS rebinding                                         | Every request needs a `Host` of `127.0.0.1:<port>`, `localhost:<port>` or `[::1]:<port>` (plus names the owner configures, Q55); else 403.                                                                                                                                    |
| Tunnel or reverse proxy                               | Requests with a proxy header are refused (`isForwarded` in `lan.ts`), and the socket address must be loopback.                                                                                                                                                                |
| Another device on the network                         | The listener binds loopback only.                                                                                                                                                                                                                                             |
| A web page on another local port                      | Cookies ignore ports, `sessionStorage` does not: such a page cannot read or send the token.                                                                                                                                                                                   |
| Script injection by a song title, device or host name | Text is written with `textContent` only. `Content-Security-Policy: default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`. No inline script or style. |
| A code in a log, a history entry or a referrer        | The code travels in the URL fragment, is removed from the address bar, is single use and short-lived. The request log and the apps' logs hide `code=`; only the link printed at start shows one, as the pairing link does.                                                    |
| Guessing                                              | Failed redemptions are limited; codes are 96 bits.                                                                                                                                                                                                                            |
| Another user of the same computer                     | Can reach loopback, but has no code unless they can read the host's files or log, which already gives them the token.                                                                                                                                                         |
| What was done                                         | Redemptions and refusals go to the audit log; changes keep their audit lines with the actor "control page".                                                                                                                                                                   |

A browser on **another device** gets no answer by default. If Q55 opens LAN access, it is off by default, says on the host that the session and what is typed travel unencrypted (the server has no TLS), and does not apply to tunnels or proxies.

### 6. How the page is built

Plain HTML, CSS and TypeScript in `server/hostui/`, compiled by the `tsc` the server already uses, no framework and no bundler, German and English from its own two files. The Flatpak, the Docker image and the packaged binaries need no web build ([ADR-0016](0016-one-web-origin.md) keeps the web app on its hosted origin; this page is not the web app). Colours and shapes copy the [DESIGN.md](../../DESIGN.md) tokens. **Unverified:** how the static files get into the `pkg` binaries; the first slice has to prove it (Q54).

### 7. Existing links and stored settings

- The connection keys (`HELPER_URL`, `HELPER_TOKEN`, `HELPER_ACTIVE`), pairing links and `#serverUrl=&token=` links keep working unchanged. Nobody pairs again.
- `?highlight=usdb`, `library-share` and `companion` stay parsed; for a host with a control page they show a notice with the link instead of the moved card. `highlight=setup` and `signaling` stay as they are.
- `LIBRARY_SHARE_NOTE_SEEN` stays for the party offer; the page keeps its own. `SETUP_TOKEN_DRAFT`, `COMPOSE_GENERATOR` stay. `SHARE_WEBAPP_URL` loses its only reader with the key screen; the page builds links from the host's `APP_URL`.
- Desktop `settings.json` and Ludus `settings.ini` keep their folder until the folder slice hands it over.

## Alternatives considered

- **Keep the screens in the web app.** No work, but a pure frontend is the goal, and three UIs stay.
- **Serve the page on the main port under `/host`.** One port less to know, but it shares the origin with user content, is reachable from the LAN and through every tunnel, and needs the loopback check on a socket that proxies also use.
- **Session cookie (as the desktop panel has).** Cookies are not separated by port, so other local servers receive them, and CSRF needs its own defence. A bearer token needs neither.
- **Log in with the master token or a management key.** Makes the long-lived secret something people type and paste; keys of web apps would open the page.
- **Build the page in React from the web app's components.** Reuses about twenty screens, but every server package then needs the web build, which [ADR-0016](0016-one-web-origin.md) avoided for the Flatpak, and the host UI stays tied to the game code. Open if the plain page proves too costly (Q54).
- **Ludus shows the page in WebKitGTK.** One UI less, against the reasons in decision 4.
- **Delete the desktop panel.** A failed start (port taken, program missing) would have nowhere to be shown.
- **HTTPS on the LAN address for the page.** Self-signed certificates warn on every device; no project domain or service ([ADR-0016](0016-one-web-origin.md)).

## Consequences

- One place gets new host settings; a headless host has a UI for the first time.
- A second listener and port in the server; `HOST_UI*` joins the supervisor contract of [ADR-0018](0018-desktop-host-app.md).
- The web's share, device and queue screens are rewritten for the page, and the web versions are removed only after that.
- The page's texts are a third translation set beside `public/locales` and `desktop/internal/locales`; `AGENTS.md` §6 has to name it when the first slice lands.
- Owners who manage a host from their phone lose that unless Q55 or Q57 says otherwise.
