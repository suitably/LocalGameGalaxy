---
type: Howto
title: 'Secrets and local configuration'
description: 'Where secrets live (server config.json, env vars, browser storage, CI secrets), how the server token is created and rotated, and how to get HTTPS for phones now that the server has no built-in TLS.'
tags: [secrets, config, token, https, tunnel]
status: stable
generated:
  at: 2026-10-18T15:00:00+02:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-10-18T00:00:00Z
  method: 'read server/src/config.ts, server/config.example.json, server/src/core/tunnel.ts, src/lib/storage.ts, src/lib/github.ts'
sources:
  - 'server/src/config.ts'
  - 'server/src/core/configFile.ts'
  - 'server/config.example.json'
---

# Secrets and local configuration

## 1. Inventory

| Secret                                                          | Where it lives                                                                                      | Never commit                                                                           |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Server master token                                             | `config.json` → `token`, or env `SECURITY_TOKEN` / `TOKEN`                                          | `config.json` is git-ignored                                                           |
| Server API keys                                                 | `config.json` → `apiKeys[]` (created via `POST /api/config/apikeys`)                                | same                                                                                   |
| USDB login                                                      | `config.json` → `usdbUsername`, `usdbPassword`                                                      | same                                                                                   |
| GitHub token for server-side publishing                         | `config.json` → `githubToken`                                                                       | same                                                                                   |
| Browser-side helper token                                       | `STORAGE_KEYS.HELPER_TOKEN` (localStorage)                                                          | —                                                                                      |
| GitHub PAT (feedback, GuessArt PRs, TuneTrace song corrections) | `STORAGE_KEYS.GITHUB_TOKEN` (localStorage; see the security note in `src/lib/github.ts`)            | —                                                                                      |
| Android keystore, Cloudflare, Docker Hub                        | GitHub Actions secrets ([ci-cd §4](../workflows/ci-cd-pipelines.md#4-repository-secrets-reference)) | `*.jks`, `*.keystore`, `*.p12`, `keystore.properties` are blocked by the hygiene check |

In the Android app the two browser-side tokens are in the WebView storage: not in Android's cloud backup, but copied by a direct transfer to a new phone ([deployment §3](deployment.md#3-android-capacitor), #1478).

`scripts/check-repo-hygiene.mjs` also scans tracked text files (outside `docs/` and `*.example.*`) for secret patterns.

## 2. Server `config.json`

Lookup order (`server/src/config.ts`): `CONFIG_PATH` (if the file exists) → `/app/config` → current working directory → directory of the executable → its parent. A stale `config.json` next to a binary therefore wins over the working directory. If none exists the server starts with defaults and writes the file when settings change.

Start from the example:

```bash
cd server && cp config.example.json config.json
```

```json
{ "directories": ["/path/to/music/folder"], "port": 3000, "token": "YOUR_SECURE_TOKEN_HERE" }
```

Other keys the server understands (defaults in `defaultConfig`): `tabletopDirectories`, `downloadDir`, `usdbUsername`, `usdbPassword`, `apiKeys`, `defaultDownloadMode` (`stream`), `autoVocalSeparation` (`false`), `githubOwner` (`suitably`), `githubRepo` (`LocalGameGalaxy`), `githubToken`.

**A file the server cannot use** (#1292, #1308, `server/src/core/configFile.ts`): on invalid JSON, a read error, JSON that is no settings object, or a wrong type in `directories`, `tabletopDirectories` (lists of texts) or `apiKeys` (list of objects), the server stops with exit code 1. Its last output line names the file and the line and column or the setting, and the kind of mistake, never a value from the file. `null` in one of these lists' place means "not set"; the types of the other settings are not checked. The file stays as it is; correct it and start again. An empty file counts as a first start, a byte order mark is accepted. Saves go through `config.json.tmp` and a rename, keeping mode, owner and a symbolic link; where the file cannot be replaced (`config.json` alone mounted into a container, folder not writable) it is written in place, so only there a crash during a save can leave half a file. A `config.json` made read-only is not written; changes then last until the restart.

## 3. Token

- Empty or missing token → the server generates `crypto.randomBytes(16).toString('hex')` at start-up and persists it.
- Generate one yourself: `openssl rand -hex 16`.
- Env (`SECURITY_TOKEN`, then `TOKEN`) overrides `config.json` at runtime; surrounding quotes are stripped. Env values are never written to `config.json` (`server/src/core/configSources.ts`); a file token identical to the env token is removed from the file at start (left over from servers before #409).
- Rotation: [operations/server-runbook §3](../operations/server-runbook.md#3-rotating-the-master-token).

## 4. HTTPS for phones

Microphone, WebRTC and service workers need a secure context; `http://localhost` counts as secure, a LAN IP does not. The server only speaks plain HTTP, so use one of:

1. **Cloudflare Quick Tunnel** — `ENABLE_TUNNEL=true` or `npm start -- --tunnel` in `server/` (needs `cloudflared`), or the `cloudflared` service in `server/docker-compose.yml`. Prints a temporary `https://*.trycloudflare.com` URL.
2. **Reverse proxy** with a real certificate (Caddy, Traefik, Nginx) in front of port 3000 and the tracker on 8000.
3. **Hosted SPA** (`https://nexumia.de`) talking to the local server: the server sends `Access-Control-Allow-Private-Network: true`, but browsers still block `http://` fetches from an `https://` page (mixed content) — a tunnel or proxy is required for the server URL as well.

Self-signed certificates for the Vite dev server are not configured (`vite.config.ts` has no `https` option).
