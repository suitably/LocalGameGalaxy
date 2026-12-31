---
type: Reference
title: 'Companion server security model'
description: 'Transport (no TLS in the server; tunnel or proxy), master token and API keys, the library share for one LAN device, which routes requireAuth / requireMasterToken protect, CORS and Private Network Access behaviour, and the known gaps in the tabletop and relay plugins.'
tags: [security, auth, cors, pna, server, tokens]
status: stable
generated:
  at: 2026-10-18T15:00:00+02:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-31T00:00:00Z
  method: '§3b remembered devices and §3c (TLS port for paired hosts) written with the code and its tests on 2026-12-31; keys in exported game files (#2294) written with the code and its tests on 2026-12-29; keys in stored Game Table games (#2291) written with the code and its tests on 2026-12-28; who may cancel a job (#2236) written with the code and its tests on 2026-12-27; downloads of phones (#2233) written with the code and its tests on 2026-12-27; rights for AI jobs (#2232) written with the code and its tests on 2026-12-27; rights of downloads (#2227) written with the code and its tests on 2026-12-27; rights for moving and renaming songs (#2196) written with the code and its tests on 2026-12-27; secrets in the log (#2195) written with the code and its tests on 2026-12-27; video addresses of downloads (#2192) written with the code and its tests on 2026-12-27; media keys (#2159) written with the code and its tests on 2026-12-26; job folders and lyrics type (#1281) written with the code and its tests on 2026-12-24; #1175 (relay tokens, allowSongEditing, SVG policy) checked against the code on 2026-12-22; §3b (library share) written with the code and its tests on 2026-12-21; the rest as of 2026-11-15: read server/src/config.ts, server/src/core/app.ts, server/src/plugins/melodiq/{index.ts,middleware/auth.ts,routes/songFiles.ts,routes/notesMigration.ts}, server/src/plugins/tabletop/routes/*.ts, server/src/plugins/notes/index.ts, server/src/plugins/relay/index.ts, server/src/utils/helpers.ts, server/src/core/pairing.ts'
sources:
  - 'server/src/plugins/melodiq/middleware/auth.ts'
  - 'server/src/core/app.ts'
  - 'server/src/core/pairing.ts'
  - 'server/src/plugins/share/index.ts'
  - 'server/src/plugins/share/pullManager.ts'
  - 'server/src/plugins/share/grants.ts'
  - 'server/src/plugins/share/grantRoutes.ts'
  - 'merged from: previous version of 2026-09-27'
---

# Server Security Model & Authentication

> [!CAUTION]
> This document contains descriptions of security-sensitive flows. Never commit real tokens, private keys, or certificates to the repository. See [secrets-management.md](secrets-management.md) for configuration setup.

---

## 1. Overview

The Melodiq Helper Server implements a multi-layer security model designed for trusted local-network use. It is **not** designed for public internet exposure without additional hardening.

```
┌──────────────────────────────────────────────────────────┐
│  React SPA (Phone / Host / TV)                           │
│                                                          │
│  1. HTTPS / WSS ──► Encrypted transport (Tunnel/Proxy)   │
│  2. Authorization: Bearer <token> ──► Master token or    │
│                                       API key auth       │
└────────────────────────┬─────────────────────────────────┘
                         │ Local Network / Internet
                         ▼
┌──────────────────────────────────────────────────────────┐
│  Melodiq Companion Server (Node.js / Hono TypeScript)    │
│                                                          │
│  • CORS & Private Network Access (PNA) headers           │
│  • Token middleware (Bearer auth / API key capabilities) │
│  • Hono plugins: melodiq, relay (rooms), tabletop        │
└──────────────────────────────────────────────────────────┘
```

---

## 2. TLS & Reverse Proxy Architecture

The companion server runs an HTTP listener on a single port (`PORT`, default 3000) and offloads TLS termination to external reverse proxies or tunnels:

1. **Production / Remote Access**: Terminated via Reverse Proxy (Nginx, Traefik, Caddy, Pangolin) or the built-in Cloudflare Quick Tunnel (`server/src/core/tunnel.ts`).
2. **Between paired hosts**: a second port with mutual TLS, ended in the server itself (§3c).
3. **Local Browser Access & PNA**: When accessed over local IP networks from an HTTPS client, Chrome and modern browsers require **Private Network Access (PNA)** preflight headers. The Hono server automatically responds with `Access-Control-Allow-Private-Network: true`.

---

## 3. Master Security Token

Every authenticated API request from the SPA to the server must include a **Bearer token** in the `Authorization` header (or `?token=` query param):

```
Authorization: Bearer <token>
```

The token is stored in `config.json` and loaded at server startup via `server/src/config.ts`. The server creates it itself (`crypto.randomBytes`) when neither the file nor the environment has one; the quick installers write a token only when `TOKEN` is set (#1739). A new `config.json` has mode 0600, an existing one keeps its mode (#1738); on Windows it gets the folder's permissions. The SPA gets a token from the one-time pairing link (§3a), the setup wizard's pre-configured `config.json`, or manual input and keeps it in `localStorage` (`STORAGE_KEYS.HELPER_TOKEN`) until changed.

**Token validation middleware** (`server/src/core/auth.ts`, re-exported by `server/src/plugins/melodiq/middleware/auth.ts`):

- Reads `Authorization: Bearer <token>` or the `?token=` query parameter.
- Applied by the core, whatever plugins run (`server/src/core/adminRoutes.ts`, #1512): `/api/auth/me` (rights of the caller), `/api/config/apikeys*` (additionally `requireMasterToken`), `/api/feedback`. A failure of GitHub is a `502` with `upstreamStatus` and a missing GitHub token a `503` with `code: "feedback_not_configured"`, never a 401 or 403, which always speak of the caller's own token (#1753).
- Applied by the `melodiq` plugin to: `/api/songs*`, `/api/status`, `/media`, `/api/usdb/*`, `/api/youtube/*`, `/api/separator/*`, `/api/config/*`, `/api/melodiq/library/*` (song library per API user, #636), `/api/browse`, `/api/notes/*` (`server/src/plugins/melodiq/index.ts`). Public: `/health`, `/api/info`.
- Request bodies are limited before a route reads them (`core/bodyLimits.ts`, 413, #1532): 256 KiB on the routes without a token (`/api/pair`, `/api/share/redeem`, `/api/relay/*`, `/api/drawpot*`), 5 MiB on all others, 100 MiB on `/api/tabletop/*` after the token check (a stored game may have 50 MiB). Song uploads (`/api/songs/:id/files`, `/video`) have no limit here: they stream to disk after the token check, with their own limits (#1533).
- Changing settings under `/api/config/*` (library directories, download directory, preferences, USDB credentials) needs the master token or a key with management rights; a guest key gets 403 (reading stays allowed). Video uploads accept video extensions only and never overwrite a song's other files. `resolveSecurePath` also compares real paths, so a symlink inside a library that points outside is not served.
- Installing programs on the host needs `requireMasterToken` (#1736): `POST /api/separator/install`, and yt-dlp, which the server installs when it is missing. For a key without management rights `GET /api/youtube/search` and `POST /api/usdb/download` answer 503 then, and a job queued by such a key ends with an error (`mayInstallTools` on the job). `POST /api/separator/job` only starts separations and AI syncs.
- AI jobs that change a song need `allowSongEditing` (`services/aiJobRights.ts`, #2232): an AI sync always, a separation when the song has stems already or plays another mix than its original. Without it `POST /api/separator/job` answers 403 (beside jobs that are allowed: an entry in `refused`). A first separation stays open to every key, because it only adds to the song and the original recording stays. For such a key the server takes folder and files from the song of the `songId` and ignores those in the request, which could name another song's. The job is marked `onlyFirstSeparation` and looks at the song again when it starts, so stems that came while it waited stay. The automatic separation after a download is the server's own job and has no such limit; neither has a job saved by a server from before #2232.
- Separator and download jobs (`POST /api/separator/job`, `POST /api/usdb/download`) take any valid token, but a download that would change a song that is already there needs `allowSongEditing` (`services/existingSong.ts`, #2227, [song pipeline §1](song-pipeline.md#1-download-job-servicesdownloadts)), as do the AI jobs above. A download with `newSongsOnly: true` is treated as if the key lacked that right, also with the master token (#2233): a Melodiq host sends its phones' requests with its own key and sets this mark on every download of a phone without `manage_songs` (`newSongsBody` in `src/games/melodiq/logic/phoneApiPolicy.ts`; a phone's own mark is refused). A server older than the mark ignores it, so there such a phone can still replace a recording by artist and title; update the server. The folder and file names in the request are checked before a job is queued (`services/jobFolders.ts`, #1281): only the library directories and the download folder, also through symlinks; a download's `safeName` must be a plain file name. Other entries are skipped, and a request without a valid one gets 400. Jobs restored from `melodiq-jobs.json` get the same check; one outside ends with an error and nothing in its folder is touched. A path the file system cannot read (too long, broken mount) counts as outside, so one bad job neither stops the server start nor the other jobs of a request. The download folder counts for separations too, because it need not be a library directory and its songs are separated automatically. `PUT /api/songs/:id/txt` answers 400 when `txtContent` is not a string.
- Cancelling a job (`DELETE /api/usdb/jobs/:jobId`, `DELETE /api/separator/jobs/:jobId`) is for the key that queued it and for management rights, else 403 (`services/jobOwner.ts`, #2236); the job lists show every key all jobs. A job keeps the id of its key in `requestedBy`, also in `melodiq-jobs.json`; the automatic separation after a download has that of the download. The installation of the AI tools, and jobs saved by a server from before #2236, have none, so only management rights cancel them. Any key may take finished jobs off the list, one by one or all (`DELETE` without an id).
- Applied by the `tabletop` plugin to `/api/tabletop/*`, `/tabletop/media`, `/tabletop/stored-asset` and `/tabletop/proxy-image`; `/api/tabletop/config/*` additionally needs `requireMasterToken`. Saving games needs any valid token; only games under `saved/` can be overwritten, and deleting one needs `allowTabletopGameDeletion` (or the master token; a key without the flag read from an older config gets the value of its `allowSongDeletion`, see §API keys). Named table states (`/api/tabletop/saves`) can be listed and loaded with any token; storing one needs `allowTabletopSaves`, and only the key that stored it may overwrite it, file it under another game (`PUT /api/tabletop/saves/:id/game-id`) or delete it (the master token may also delete). `PUT/DELETE /api/tabletop/games/:id/template` needs `allowTabletopTemplates`. Checks use `hasPermission` from `server/src/core/auth.ts`.
- The folder picker `GET /api/browse` needs management rights too and lists every folder the server process can read, not only the home directory and the libraries: a caller with these rights may add any folder as a library anyway (#1526).
- Song-folder files (#568, `routes/songFiles.ts`) are addressed by song id and a file name the scan found, never by path, and the song folder must lie in a library directory. Creating songs, uploading scores or recordings, labels, part settings and marks need any valid token; deleting a file or a song, and moving a song into another one (`POST /api/songs/:id/merge`, which removes it, #2196), needs `allowSongDeletion` (or the master token); a new title or artist (`PUT /api/songs/:id/meta`) needs `allowSongEditing`. The old Notes library migration (`/api/notes/migration`) can be read with any token; running it or removing the originals (`run`, `confirm`) needs `requireMasterToken`. `/api/notes/pieces*` and `/notes/media/*` no longer exist.
- Compares in constant time (`safeEqual` in `core/auth.ts`, #1737) with the master `config.token` (which grants full permissions) or a valid API key in `config.apiKeys`.
- Returns `401 Unauthorized` if missing or mismatched.
- **Media keys (#2159):** `POST /api/media-key` (any valid token) → `{ key, expiresAt }`, a random key that opens only `GET /media` (`requireMediaAuth` in `plugins/melodiq/middleware/mediaAuth.ts`); every other route, also `/tabletop/media` and `/api/media-key` itself, answers it with 401. It opens every file `/media` serves, i.e. the library directories, for 4 hours, and ends sooner with the API key it was made with or a restart (`services/mediaKeys.ts`, in memory only). Melodiq puts it into the media URLs of an invited TV instead of the host's key.
- The `youtubeUrl` of a download must name a YouTube video (`youTubeVideoUrl` in `services/videoUrl.ts`, #2192), whoever asks: `youtube.com`, `youtube-nocookie.com` or `youtu.be` or a subdomain, with a video id. yt-dlp opens any web address and follows redirects, so another one could make the server read itself or devices in the owner's network. yt-dlp never gets the address of the request but `https://www.youtube.com/watch?v=<id>`, built anew from the id; YouTube pages without an id (`/redirect?q=…`, playlists) are refused too. The check looks at the host's name only, because yt-dlp does its own lookup. Saved jobs and the result of the server's own search go through the same check. The management rights change nothing here: the host's app also sends requests of phones and addresses from "played tonight" recipes with its own key. yt-dlp gets every address after `--`, so it reads none as an option (#1434).
- Management routes in the melodiq plugin's `routes/config.ts` additionally use `requireMasterToken` (master token or API key with `allowManagement: true`; else `403`). Song deletion checks `allowSongDeletion`.
- Images of an imported Workshop game (`POST /api/tabletop/workshop/:id/import`, any valid token) are downloaded from public hosts only (`tabletop/services/publicImageFetch.ts`, #1535): the lookup of the connection itself refuses a host name if one of its addresses is loopback, private, link-local or otherwise not public, also after a redirect. A file without a useful type is stored only if it starts like an image.

**Audit log (#1755):** `audit()` in `server/src/core/audit.ts` prints one line on stdout, `[Audit] <event> by "<key name>" (<key id>) from <address> <details>` (`master token` or `unknown` instead of a key), for: pairing redeemed, refused, rate-limited; API key created, changed, deleted; library share opened, redeemed, refused, rate-limited, closed; a device remembered, connected, revoked; song, tabletop game or table state deleted; song moved into another one (`song.merged`); library folder added or removed (`auditFolders`); a rejected token (path only, ten a minute). Values are quoted and stripped of control characters; tokens and codes never appear. The address is the socket's, so behind a tunnel or proxy it is that of the proxy. A new route that deletes data or grants rights calls `audit()` too.

**Secrets in the log (#2195):** the request log prints addresses with `[hidden]` instead of the values of `token`, `code`, `apiKey` and `participant` (`redactQuery` in `server/src/core/logSecrets.ts`; also with an escaped name and in an address inside a parameter). A new query parameter that opens something goes into its `SECRET_PARAMS`. The start banner shows the master token only on the start that made it; later it says where the token is (`config.json` or the environment). The one-time pairing link is printed on every start.

### 3a. One-time pairing (#148)

So the user never copies a token, the server pairs the app with a one-time code (`server/src/core/pairing.ts`, `PairingStore`):

- On every start `server/src/index.ts` issues a code and prints `<APP_URL>/settings?tab=server&pair=http://localhost:<port>&code=<code>` (`APP_URL` env, default `https://games.nexumia.de`). On the first start (`serverConfig.isFirstRun`: the token was just generated) it also opens that URL in the default browser, unless `NO_BROWSER=true`, `CI` is set or `/.dockerenv` exists.
- `POST /api/pair` (public) takes `{ code, name? }`. A valid code creates an API key named `Paired: <device>` with `allowManagement`, `allowTabletopSaves`, `allowTabletopTemplates` and `allowTabletopGameDeletion` (the owner's own app; revoke it like any key) and returns `{ token, keyId, name }` with `Cache-Control: no-store`. Wrong, used or expired codes get `401`.
- Codes: 24 hex chars, in memory only, single use, TTL 10 minutes, at most one live code (a new one replaces the old). Failed redemptions are limited to 5 per minute per remote address (`429`, also for the right code while limited).
- `POST /api/pair/code` (`requireMasterToken`) issues a fresh code, e.g. to pair another device.
- Client: `src/lib/companion/serverPairing.ts` parses the link, redeems the code and stores URL and key via `companionSettings`; `planPairing` decides what a link does: `already_paired` (the stored key for that server still answers `GET /api/status`) goes to the hub without redeeming the code; `auto` (the server URL is loopback: the code only works on the user's own server) pairs at once and then goes to the hub too; `confirm` (any other server) makes `ServerPairingCard` in Settings → Server ask first, showing the server URL, since a foreign link could point at someone else's server. `pair`/`code` are removed from the URL afterwards. `applyPairing` fires `server_connection_updated`; the server card on the same page (`useServerStatus`, `useServerConnectForm`) re-reads URL and token on that event. Until 2026-12-11 the hook passed the link's values on under the wrong names, so the card never appeared and no link paired (`pairingRequestFromLocation` and its test guard this). The setup wizard's local scan (`useServerAutoDetect`) reports `unpaired` instead of offering "Connect" when the server rejects this browser's token; before, it stored a token the server did not know and every request failed with 401 "Invalid Token". If the server cannot be reached it shows the mixed-content hint (https page → http LAN server) or suggests opening the server URL once in a new tab (certificate warning of a self-signed proxy).
- The setup wizard's token is a draft (`SETUP_TOKEN_DRAFT`): opening the wizard or generating a new one changes no connection. It becomes `HELPER_TOKEN` when the scan's server is connected, with the downloaded `config.json`, or with the compose generator's "use on this device"; the last two ask first when they would replace a stored server that answers.
- Connecting by hand (Settings → Connectivity, `useServerConnectForm`): the address field takes an address, a connection link with token or a pasted pairing link (`parseServerInput`). Address and token are stored only once `probeServer` got a good answer, so a failed attempt keeps the connection that works; an answer that arrives after the form was closed or another server was connected is dropped. `probeServer` asks `/api/status`, `/api/tabletop/status` and `/api/room-listener` in turn, so the token is also checked on a server without Melodiq and Tabletop (403 on the last one: valid key without management); `/health`, which needs no token, only counts for servers without these routes. A failure is reported only for a server somebody stored (`hasStoredServer`), never for the default `http://localhost:3000`.

### 3a-1. Connection links (#1389, #1586, #1742)

"Copy link" and the QR code of an API key connect another device without the pairing code. `src/lib/companion/setupLink.ts` is the only place that builds and reads them:

- The values stay in the fragment (`https://<app>/#serverUrl=…&token=…`), so the key reaches neither the web host nor its logs. Old links with `serverUrl` / `helperUrl` and `token` / `apiKey` in the query still work; `?server=` is a parameter of the draw pot pages and never changes this device's server.
- Anyone can make such a link. `useServerSetupLink` (mounted once for all pages by `ServerSetupPrompt`, also for scanned codes, which open their link in the app) removes the values from the address bar and stores nothing until the user agrees, except for the server already in use and one on this very device. Only http(s) addresses count (`normalizeServerUrl`).
- A token belongs to its server: `setHelperServer` clears the stored one when the origin changes and no new one comes along. A Melodiq phone with a key of its own keeps its server when a host sends its address (`helper_config`).

### 3b. Library share for one other device (ADR-0015, TWO-HOSTS slice 7)

A second companion server on the same network can copy chosen items from this server's library. The owner opens the share on purpose; nothing is shared by default and the other side can only read (`server/src/plugins/share/`, registered by `core/app.ts` when `melodiq` or `tabletop` is active).

- **Owner routes** (`requireMasterToken`: master token or a key with `allowManagement`): `POST /api/share/open` `{ remember? }` → `{ code, codeExpiresAt, expiresAt }` and replaces any earlier share; `GET /api/share/status` → `{ active, expiresAt, codePending, remember, peer: { name, address, since } | null }`; `POST /api/share/close`.
- **Token scope (ADR-0015 open point 3, decided here):** a separate share token, not an API key. API keys have no read-only scope: any valid key may create songs and upload files (§3), so a key from `/api/pair` would grant far more than reading, and it would be written to `config.json` and stay valid. The share token lives in memory only (`ShareStore`), is unknown to `requireAuth` (every other route answers 401), and API keys and the master token are not accepted on the share's read routes.
- **One device:** `POST /api/share/redeem` `{ code, name? }` → `{ token, expiresAt }`. The code is a pairing-style one-time code (`PairingStore`: 24 hex chars, single use, 10 minutes, 5 failed attempts per minute per address → `429`). The token (64 hex chars) is bound to the socket address that redeemed the code; from any other address it gets `401`. A second device needs a new share, which ends the first.
- **Time limit:** the share ends 2 hours after it was opened (`SHARE_TTL_MS`), on `close`, on a new `open`, and with the server process. Maintainer decision 2026-12-21 (Q40): 2 hours.
- **LAN only:** `redeem` and the read routes answer `403` unless the socket address is loopback, RFC 1918, link-local (`169.254/16`, `fe80::/10`) or IPv6 unique-local (`fc00::/7`), and `403` for any request with a proxy header (`Forwarded`, `X-Forwarded-For`, `X-Forwarded-Host`, `X-Real-IP`, `CF-Connecting-IP`, `CF-Ray`), so the Cloudflare tunnel and reverse proxies cannot reach a share (`lan.ts`). Consequence: the pulling server must call the sharing server's own HTTP port directly.
- **Read routes** (share token in `Authorization: Bearer` only, never `?token=`; `Cache-Control: no-store`):
  - `GET /api/share/manifest` → `{ expiresAt, items: [{ kind: 'song' | 'tabletop', id, title, creator, folder, files, bytes }] }`. No absolute paths.
  - `GET /api/share/items/:kind/:id` → the item plus `hash` and `files: [{ name, size, mtimeMs, sha256 }]`. Hashes are SHA-256, computed when an item is asked for (one item at a time) and cached per path, size and modification time; `hash` is the SHA-256 over the sorted `name`/`sha256` pairs, so two copies with the same content have the same item hash. The manifest itself carries sizes only: hashing a whole library for a list would read every media file.
  - `GET /api/share/items/:kind/:id/file?name=` → the file, with `Range` support (`utils/fileStream.ts`; `206`, `416`). `name` must equal a name the item lists; it is never used as a path, so `..`, absolute paths and unlisted files get `404`.
- **What is shared:** every song folder with all regular files below it (as `GET /api/songs/:id/archive`: no hidden files, no symbolic links); for a loose song in a library root only the files its `.txt` names. Tabletop games with their definition file and `assets/` folder; a key that an older app stored in the definition file is left out of what is sent (#2291, `shareableDefinition` in `manifest.ts`), with size and hash to match and always as a whole (`200`, no range). **Not shared:** tabletop games marked `private` (TTS Workshop imports and `companionPrivate` copies stay on their companion, [TTS plan D4](../reports/2026-11-08-tts-compatibility-plan.md); confirmed by the maintainer on 2026-12-21, Q40), named table states, the Workshop image store `.assets/`, song library lists per API user, draw pots.
- There is no route that writes through a share. `open` and `status` also return `address` (`<LAN address>:<port>`, chosen by `server/src/utils/lanInterface.ts`), what the other device enters.
- **Pulling side (slice 8)**, on the server that copies (`pullRoutes.ts`, `pullManager.ts`, `pullClient.ts`, `pullPlan.ts`). All routes need `requireMasterToken`; state is in memory (one connection, one copy job).
  - `POST /api/share/pull/connect` `{ address, code }`: the address must resolve only to local addresses (`resolveShareUrl`, same ranges as above), then this server redeems the code on the other one and keeps the share token (it never reaches the browser). `GET /api/share/pull/manifest` → the other server's items plus `folderExists`; `POST /api/share/pull/start` `{ items: [{ kind, id }] }`; `GET /api/share/pull/status` → `{ connected, source, running, items: [{ kind, id, title, status, bytesDone, bytesTotal, error, differs }] }` with `status` `pending | running | done | present | differs | error | cancelled` (`differs`: names of the files left out, see _Per file_); `POST /api/share/pull/cancel`; `POST /api/share/pull/disconnect`.
  - The other server is not trusted: manifest and item answers are validated (`parseManifest`, `parseItemDetail`), every file name must be a relative name of plain segments (no `..`, no hidden names, no reserved characters, no two names that differ only in case), hashes must be 64 hex chars, at most 5000 files per item, redirects are refused.
  - Targets: songs go to `songCreationRoot()` (download folder if it is a library, else the first library directory), tabletop games to `saved/` (so they can be deleted like other saved games), each in a folder named like on the sharing server (`targetFolderName`). A song this server already has, found by its exact id (`songIds.ts`; a former id does not count, songs can share one), is completed in its own folder instead.
  - Per file (`pullMerge.ts`): a file with the same size and SHA-256 is kept; a file with other content is **never overwritten**, it is named in `differs` and skipped; a missing file is added. An item ends `done` when something was added, `differs` when nothing was added and a file differs, else `present`. Every missing file is first downloaded to a hidden `.<name>.part` file (an earlier partial file continues with `Range`; after a size or hash mismatch it starts once more from zero, then fails) and renamed only when all of them are complete, so a failed or cancelled pull leaves the song as it was. A copied item is indexed at once (`refreshSongFolder`, `parseGameFile`).
  - Stems for a song that is already here: its `.txt` stays, except that it gets the stem headers of the other side's `.txt` of the same name (`#VOCALS`, `#INSTRUMENTAL`; where the other side plays the instrumental as `#MP3`, also `#MP3` and `#ORIGINAL`, as a separation writes them). A stem header that names an existing file is not changed. Notes, `#GAP` and AI-synced timings of the other side are not taken over (the `.txt` is reported in `differs`). If a `.txt` in the folder names a recording file that the other side does not have, missing stem files (`vocals`/`instrumental` in the name) are left out and reported in `differs`, and no stem header is written; for a loose song in a library folder only the `.txt` files both sides have count. `song.json` is not rewritten, and a missing one is left out (`differs`) when it would give the song here another id (favourites, playlists and scores refer to it). A missing `.txt` is left out too when it names an audio file that is left out. A `.txt` that is not UTF-8 is never rewritten; the scanner then finds the stems by their names.
  - A tabletop game whose definition file differs gets no files from the other side.
  - App: Settings → Connectivity, card `LibraryShareCard` (`src/features/settings/components/server/`, API `src/lib/companion/libraryShareApi.ts`, logic `libraryShareLogic.ts`). It starts afresh on `onServerConnectionChanged`, so code, list and selection never outlive their server. The copyright note (`useCopyrightNote`) is shown once per device before the first share or copy and remembered in `STORAGE_KEYS.LIBRARY_SHARE_NOTE_SEEN`.
- **Remembered devices** (ADR-0015 decision 4, amendment of 2026-12-31; `grants.ts`, `hosts.ts`, `grantRoutes.ts`):
  - A remembered device is a paired host: fingerprints and check code (§3c). Everything it may do afterwards goes over the TLS port; there is no bearer secret and no plain-port route for it.
  - `POST /api/share/open` `{ remember: true }`, then a `redeem` whose body carries the puller's `deviceId` and `fingerprint` → the answer also has `grant: { id, serverId, name, scopes, link: { fingerprint, nonce, port } }`. Only when both hosts have the TLS port open; otherwise the one-time share works and nothing is remembered. One grant per `deviceId`: a new one replaces the old and keeps the scopes the owner had set (a new device: `pull`).
  - **Granting side:** `share-grants.json` in the state folder (next to `melodiq-jobs.json`, [persistence §3](persistence.md#3-companion-server-files)): name, scopes, dates. A secret hash of an older version is removed when the file is read. Owner routes: `GET /api/share/grants` → `{ grants: [{ id, name, scopes, createdAt, lastUsedAt, link? }] }`, `DELETE /api/share/grants/:id` (revoke: removes the fingerprint and ends the share it joined by code).
  - **Pulling side:** `share-hosts.json` (name, `linkPort`, up to 6 `addresses` of the TLS port, scopes, dates; no secret), the pinned fingerprint in the trust store (§3c). `GET /api/share/pull/hosts` (each with `url`, `addresses`, `away`, `link`), `DELETE /api/share/pull/hosts/:id` (forget), `POST /api/share/pull/connect` `{ hostId, address? }` (answers with `away: true` when no address answers; that is not an error).
  - **Addresses** (`pairedShare.ts`): a typed one first, then the stored ones, the last working one first. The pinned fingerprint decides who answers, not the address. A new address the host has not been told about is not discovered.
  - **Older entries** (remembered before pairing had fingerprints, or with a secret): pull, streaming and separation answer "pair again". Connect once more with a code from a share with "remember"; nothing has to be removed first, and the scopes stay. An entry written by an older version keeps its host and assumes TLS port `47801`; its URL and secret are dropped.
  - Both files are written with mode `0600`; a damaged one is renamed to `.damaged` and nobody is remembered. Where the pulling side cannot write its file, connecting with a code still works, only nothing is remembered.
  - Tests: `server/test/library_share_grants.test.js`, `host_link_clients.test.js`.
- **Songs of a remembered device** (scope `pull`; `server/src/plugins/share/remote/`, only with `melodiq`). Reading only: nothing is written on the listing server.
  - **What the other side gives:** a song of its manifest also carries `song: { txt, media, year, genre, language, album, edition, bpm, gap, duration, hasSeparation, hasNotes, videoUrl }`, files named relative to the song folder. The manifest waits for the first library scan. `GET /api/share/ping` (TLS port) answers whether it may still be read. A server without these is listed with no songs.
  - **Lists:** in memory (`library.ts`). Nothing is asked while nobody looks: a request for the song list or the state asks what is due (ping after 10 s, whole list after 5 min; a refused connection again after 10 min, as each try counts against the other side's limit).
  - **Routes:** `GET /api/songs?remote=1` adds the songs this server does not have (by song id or former id), each with `origin: { hostId, name }`; `GET /api/songs/:id` answers such a song with its `.txt` (at most 2 MiB). `GET /media?remote=<hostId>&song=<id>&path=<name>` (media key or token, as `/media`) passes one of the files the other server named for that song through, `Range` included, `Cache-Control: no-store`; `404` while the device is away or switched off, `502` when it does not answer. A stream without a byte for 15 s is cut.
  - `GET /api/share/remote` (any valid key) → `{ revision, devices: [{ hostId, name, state, reason }], download }`; `revision` grows when the list may have changed, `state` is `unknown | online | away`, `reason` `unreachable | revoked | not_paired`.
  - `POST /api/share/remote/download` `{ songId }` (owner): the pull of that one item, over a connection of its own. A copied song whose folder lies elsewhere here gets its id written into `song.json` (`keepSongId.ts`, also for copies of the pull page), so favourites, playlists and scores still mean it.
  - `PUT /api/share/pull/hosts/:id` `{ showSongs }` (owner): the switch per remembered device, on by default, kept in `share-hosts.json`.
  - Tests: `server/test/remote_library.test.js` (two servers: list, ranges, lost mid-stream, revoked, download), `remote_library_view.test.js`.
- **Separation for a remembered device** (scope `process`, ADR-0015 decision 4; `server/src/plugins/share/process/`). The only share routes that write to the library.
  - **Permission:** `PUT /api/share/grants/:id` `{ process: boolean }` (owner). Off for every new grant. Turning it off and revoking the grant cancel that device's open requests and their jobs.
  - **Processing side** (TLS port, the paired host's fingerprint; no address check, a one-time share code is not enough): `GET /api/share/process` → `{ available, reason: null | 'not_allowed' | 'not_installed' | 'no_library', types, maxBytes }`; `POST /api/share/process/requests` `{ type: 'separate', title, artist, folder, txtFile, recording, files: [{ name, size, sha256 }] }` → `{ id, state, progress, error, missing, songId, stems }` with `state` `upload | queued | running | done | failed | cancelled`; `PUT …/requests/:id/files?name=` (raw body); `POST …/requests/:id/start`; `GET …/requests/:id`; `DELETE …/requests/:id`. All but the first need the scope (`403`). A device sees only its own requests.
  - **What an upload may hold:** the `.txt`, the recording it names (an audio or video file), `song.json` and pictures, plain names only. Each file is kept only when size and SHA-256 match; it is read only after the permission check. Files go to a hidden `.process-<id>/` folder in the song folder, which one rename turns into the song's folder.
  - **Limits:** 400 MiB per request (`413`), 3 open requests over all devices (`429`); an upload without progress for 30 minutes is deleted. A single request may take up to 60 minutes to arrive (`requestTimeout` in `server/src/core/hostLink/listener.ts`; Node's default of 5 minutes cut large recordings off on a slow Wi-Fi).
  - **Jobs** are the ordinary separation jobs (`requestedBy` `share:<grant id>`, so only management rights cancel them in the job list). State: `share-process.json`.
  - **Asking side** (owner routes): `GET /api/share/pull/process/hosts` (which remembered server takes requests, and why not), `GET /api/share/pull/process`, `POST /api/share/pull/process` `{ songId, hostId }`, `DELETE /api/share/pull/process/:songId`. One follow-up per song in `share-tasks.json`: it survives a restart and a lost connection (asked again every 30 s). The stems are fetched with the pull merge (`fetchStems.ts`): nothing is replaced, the `.txt` gets the stem headers, a failure leaves the song as it was.
  - Cancelled while the other server cannot be reached: the request stays `cancelling` and is sent when it answers.
  - Tests: `server/test/library_share_process.test.js`, `library_share_process_pull.test.js` (stand-in `audio-separator`). **Unverified:** a run with the real ML stack, and two machines of a real LAN.
- **Automatic separation** (asking side, `server/src/plugins/share/auto/`). Off by default. The server that asks keeps the queue and sends one song at a time through the follow-up above; nothing on the processing side is new.
  - **Owner routes:** `GET /api/share/pull/auto` (setting, queue, why nothing is sent), `PUT /api/share/pull/auto` `{ enabled?, paused?, hostId? }`, `GET …/auto/backlog` `{ count }`, `PUT …/auto/priority` `{ songIds }` (the play queue, sent by the host page), `DELETE …/auto/items/:songId`, `POST …/auto/items/:songId/retry`. State: `share-auto.json`.
  - **What is queued:** a finished download (not one that opted out of separation), and the whole library when the setting is turned on; only songs with a `.txt`, a recording and no stems. A song added in another way (upload, copy from a host) waits for the next turning on.
  - **Order:** songs of the play queue, then "Try again", then new downloads, then the backlog.
  - **Device:** the chosen one, else the only remembered one that can separate.
  - **Waiting:** a device that is away, full (`429`), or does not permit it costs a song no try. It is asked again every 60 s, only while songs wait, and at once when this server's addresses change or a download ends. A device that moved to a new address is not found (no discovery).
  - **Failures:** 3 tries, 1 and 10 minutes apart, then the song stays listed with its reason until "Try again".
  - **Pause** sends nothing new. **Off** also cancels an upload under way; a job the other server already has ends and its stems are fetched.
  - Cancelling a request in the song menu takes the song out of the queue.
  - Tests: `server/test/library_share_auto.test.js`, `library_share_auto_logic.test.js`.
- Not tested: two servers on two machines of a real LAN (IPv6 link-local, NAT, firewalls). Tests: `server/test/library_share.test.js` (socket addresses injected) and `server/test/library_share_pull.test.js` (a second server process on loopback: copy, skip, resume, damaged partial file, conflict, stems added to a song that is already there, stems of another recording, ids, a game with another definition, ended share).

For clients and guests that should not have unrestricted master access, the server supports granular API keys:

Each API key contains:

- `id`: Unique identifier
- `name`: Display label (e.g., "Living Room TV")
- `token`: Bearer authentication token
- `allowManagement`: Boolean indicating whether the key can manage server settings and keys
- `allowSongDeletion`: Boolean indicating whether the key can delete songs, or move one into another song (#2196)
- `allowTabletopSaves`: Boolean, store named tabletop table states on the server (missing = false)
- `allowTabletopTemplates`: Boolean, replace a tabletop game's default template (missing = false)
- `allowTabletopGameDeletion`: Boolean, delete saved tabletop games (#687, Q22). Missing in a config written before the flag: loading copies the key's `allowSongDeletion`, so existing keys keep their behaviour; the value is saved with the next config write
- `allowSongEditing`: Boolean, replace a song's lyrics (`PUT /api/songs/:id/txt`) or upload its video (`POST /api/songs/:id/video`), #1175, or change its title and artist (`PUT /api/songs/:id/meta`), #2196, or download another recording or video for it (`POST /api/usdb/download`), #2227, or start an AI sync or a new separation of a song with stems (`POST /api/separator/job`), #2232. Missing in an older config: loading copies `allowSongDeletion`
- `createdAt`: ISO timestamp

API keys are passed via the standard `Authorization: Bearer <token>` header and validated in `requireAuth` and `requireMasterToken`. The master token and keys with `allowManagement` hold every capability (`hasPermission`). `GET /api/tabletop/status` and `GET /api/tabletop/saves` report the caller's tabletop rights as `permissions: { saveStates, saveTemplates }`.

---

## 3c. Host link: the TLS port for paired hosts (ADR-0015, amendment)

Code: `server/src/core/hostLink/` and `server/src/plugins/share/pairing.ts`, tests: `server/test/host_link.test.js`, `host_pairing.test.js`, `host_link_clients.test.js`, `host_link_interop.test.js` and `listener/hostcert_test.go` (OpenSSL and Go read the certificates). [TWO-HOSTS §D](../tasks/TWO-HOSTS.md#d-mutual-tls-between-paired-hosts). Everything a paired host does with this one (copy, stream, separation) runs here.

- **Port:** TCP `47801` on all interfaces (`HOST_LINK_PORT`; `HOST_LINK=off` opens none and creates no identity). TLS 1.3 only. If it cannot be opened, the server logs why and runs without it.
- **Identity:** `host-link-identity.json` in the state folder (next to `CONFIG_PATH`): an EC P-256 key and a self-signed certificate, mode 0600, never logged, not `config.json`. Created at the first start. The certificate lasts 825 days and is renewed with the same key at a start with less than 365 days left, or when it is unreadable or not yet valid. A damaged file or key is not replaced (that would end every pairing): the port stays closed until the owner deletes the file.
- **Fingerprint:** SHA-256 over the public key (SPKI), 64 hex characters.
- **Who gets in:** the port asks every caller for a certificate and no authority checks it (`rejectUnauthorized: false`); TLS still proves that the caller holds its key. The app then decides by fingerprint: no certificate → `401`; a pairing that still waits → `403` with code `not_confirmed`; unknown → `403` with code `not_paired`; known → the entry is attached to the request. Address, proxy headers, names and dates of the certificate play no part, so the port works over a VPN, a forwarded port or a pass-through proxy. A proxy that ends TLS cannot be used.
- **The calling side** (`client.ts`) presents its own certificate and checks the other host's fingerprint on `secureConnect`, before any request byte is sent. No certificate authority and no host name check.
- **Trust store:** `host-link-trust.json` (fingerprint, name, scopes, created, last used, `role`, `ref`, `pending`), written in one step, mode 0600, read on every request: revoking acts at the next request, also on an open or resumed TLS session. `role: caller` is a host that may call this one (`ref`: the grant's id); `role: host` is a host this one calls and only pins (`ref`: its server id), which gets `403` here.
- **One device:** a caller entry counts only while its grant exists, with the grant's name and scopes. Changing a scope updates both; revoking removes the fingerprint first, then the grant. A new grant for the same device removes the old fingerprint.
- **Pairing** (with "Remember this device", §3b): the puller sends its `fingerprint` in `redeem` on the plain port; the grant in the answer has `link: { fingerprint, nonce, port }`. Only when both hosts have the TLS port open; otherwise nothing is remembered. Each host computes the **check code** itself from the two fingerprints and the nonce (PBKDF2-SHA-256, 300 000 iterations, 12 letters, as `deviceCode.ts`): a fingerprint swapped on the plain connection gives two different codes. The nonce is new for each pairing, so equal codes cannot be searched for ahead of time.
- **Confirmation:** `GET /api/share/grants` lists each device with `link: { state: 'confirmed' | 'pending' | 'none', check? }` (no `link` while this host has no port). `POST /api/share/grants/:id/confirm` `{ check }` (owner; `409` when that code no longer waits). "Does not match" is `DELETE /api/share/grants/:id`. Unconfirmed, the fingerprint counts as gone after 10 minutes. A device remembered before fingerprints has `none` and must be paired again (§3b).
- **Pulling side:** `GET /api/share/pull/hosts` carries the same `link`. While it is pending the puller asks `GET /api/host-link/whoami`: `ok` confirms its pin, `not_confirmed` keeps waiting, `not_paired` (refused or lapsed) removes it.
- **Limit:** pairing uses the plain port, and the first connection after it still uses the one-time share token there. Somebody in the middle during pairing is caught by the check codes; "does not match" revokes.
- **Routes** (`app.ts`, `plugins/share/linkRoutes.ts`): `GET /api/host-link/whoami` (the caller's name and scopes; this host's version and whether it has the AI tools for separation). With `melodiq` or `tabletop` and scope `pull`: `GET /api/share/ping`, `manifest`, `items/:kind/:id`, `items/:kind/:id/file` (ranges) and `GET /api/share/process`. `process/requests*` also needs scope `process`. A request may take 60 minutes to arrive.
- **Public:** `GET /api/info` on the plain port names `hostLink: { port, fingerprint }` while the port is open.
- **Exposure:** anybody who reaches the port can complete a handshake and gets `401`/`403`; there is no rate limit.

### Reaching a host from outside

A paired host is recognised by its key, not by its address, so any way that carries the **raw TCP connection** to port `47801` works. Type that address at "Remembered devices"; it is kept and tried with the others.

- **VPN** (a Tailscale-style network or your router's VPN): use the host's VPN address.
- **Forwarded port:** forward a port of your router to the host's `47801`, and type `name-or-address:port`.
- **Pass-through (TCP) proxy:** a proxy that forwards the connection unchanged, for example a raw TCP resource in Pangolin. Not tried with Pangolin or any other proxy.
- **Not supported:** proxies that end TLS (ordinary HTTPS reverse proxies, the Cloudflare tunnel). They cannot show the other host's certificate, so the connection is refused.

If port `47801` is taken, set `HOST_LINK_PORT` (with Docker also publish the same number, `"47802:47802"`). The other host learns the port when you pair; afterwards type `host:port`. Only the TLS port belongs outside the home network: the plain port must not be published to the internet, and one-time shares stay LAN only.

One-time shares between different people do not use any of this.

---

## 5. CORS and Private Network Access

`server/src/core/app.ts`:

- Every response carries `Access-Control-Allow-Private-Network: true` (Chrome PNA preflights from public origins to LAN IPs).
- `allowedOrigins` comes from env `ALLOWED_ORIGINS` (comma list). If it is unset, empty or contains `*`, the request origin is **reflected** (any origin allowed).
- Otherwise listed origins are allowed **plus always** `http(s)://localhost|127.0.0.1[:port]` and RFC 1918 addresses (`192.168.*`, `10.*`, `172.16–31.*`).
- Methods `GET POST PUT DELETE OPTIONS`; headers `Content-Type, Authorization, X-Requested-With`; `maxAge` 86400.

SVG and other XML files are served with `Content-Security-Policy: default-src 'none'; …; sandbox` and `nosniff` (`scriptGuard` in `server/src/utils/fileStream.ts`; `/tabletop/proxy-image` always), so a script inside one never runs on the server's origin; `<img>` still shows them (#1175).

Streamed bodies (`streamFile`, the song folder ZIP) go through `streamBody` in `server/src/utils/streamBody.ts`, never a Node stream cast to `ReadableStream`: that cast let a client that hung up during a download end the server process (#1272). `HEAD` opens no file. `server/test/media_real_http.test.js` covers this with real HTTP requests; `app.request()` does not run the Node adapter and passes with the bug.

CORS only restricts browsers. It is not access control — tokens are.

## 6. Known gaps

- The in-memory room relay (`/api/relay/rooms/*`) has no API-key auth; no frontend code calls it. Whether it should ask for a token is an open maintainer decision ([architecture audit](../tasks/ARCHITECTURE-AUDIT-2026-12.md), AS-2); the former reason, a token-less Workers entry, is gone (#1517). It has its own room secrets (#1175): creating a room returns `hostToken` once, joining returns `playerToken`; writing the state needs the host token, re-joining or leaving under a taken id that player's or the host token (`X-Room-Token` header or body `token`), else 403. Reading and joining need only the room id. It keeps at most 500 rooms (then 503), 64 players per room (409) and 64 KiB of state per room (413), see `RELAY_LIMITS` in `plugins/relay/index.ts` (#1534).
- Any valid key may start a library refresh (it only re-reads the disk), add songs and scores, and store score labels, part settings and bar marks. With any key a download can still add a recording and a `.txt` to a song that has none, and a first separation sets the audio headers of a song that has no stems.
- A second signaling connection with the same peer id takes over the first one's place (`core/signaling.ts`): intended, a phone that reconnects needs it. Ids are random 20-character strings and only offers and answers pass.
- Tokens travel in query strings (`?token=`) for media URLs, so they end up in browser history and in the logs of a proxy in front of the server; the server's own log hides them (§3, #2195). Since PR #394 these URLs carry the **caller's** token (`getRequestToken`), never the master token; a Melodiq TV gets them with a media key instead (#2159).
- Stored Game Table games hold no key (#2291, `plugins/tabletop/services/mediaAddresses.ts`). Older apps stored `/tabletop/media?path=…&token=<key>` when they used another address than the server's own. Games, table states and default templates are stored without such keys, and `GET /api/tabletop/games/:id/raw` and `GET /api/tabletop/saves/:id` replace every such address, whatever host it names, by the server's current address with the **caller's** key. Files written before that keep the old key on the server's disk until they are saved again: do not pass the files on by hand (the library share leaves the key out, §3b). A key that others may have received stays valid until it is deleted. Files exported from the game manager hold no key either (#2294, [tabletop engine](tabletop-engine.md)); one exported before that from a game in a server folder does.
- The server is meant for trusted LANs. Exposing it through the tunnel publishes every route to the internet.

History: until PR #394 (2026-10-18) the tabletop plugin had no auth, `/tabletop/media` accepted token-less requests and `/raw` and `/api/songs` embedded the master token in URLs.
