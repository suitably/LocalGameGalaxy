---
type: Howto
title: 'Companion server runbook'
description: 'Start, stop and update the companion server (Docker Compose or Node), where its files live, how to rotate the master token and API keys, how to restrict CORS, and how to publish it over HTTPS.'
tags: [operations, server, docker, token, cors, runbook]
status: stable
generated:
  at: 2026-10-18T15:00:00+02:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-10-24T00:00:00Z
  method: 'read server/docker-compose*.yml, server/src/config.ts, server/src/core/app.ts, server/src/plugins/melodiq/routes/config.ts; commands not executed'
sources:
  - 'server/docker-compose.yml'
  - 'server/docker-entrypoint.sh'
  - 'server/src/config.ts'
  - 'merged from: previous version of 2026-09-27'
---

# Companion server runbook

Read [server-security §6](../tech/server-security.md#6-known-gaps) before exposing the server beyond a trusted LAN.

## 1. Files and ports

| What          | Where                                                                                                                                                                                                                                                                                                                        |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config        | `config.json` (lookup: `CONFIG_PATH`, `/app/config`, cwd, executable dir — [secrets-management §2](../tech/secrets-management.md#2-server-configjson))                                                                                                                                                                       |
| Song library  | `melodiq-library.json` (favourites, playlists per API user) next to the config; `/app/config/` in Docker                                                                                                                                                                                                                     |
| Songs         | configured `directories` / `MUSIC_DIR`; downloads into `downloadDir`                                                                                                                                                                                                                                                         |
| Models        | `MODELS_DIR` or `<cwd>/models`                                                                                                                                                                                                                                                                                               |
| Ports         | server 3000, signaling tracker 8000; TCP 47801 for paired hosts, UDP 47800 for direct party rooms, UDP 5353 to find hosts on the network; if 47801 is taken set `HOST_LINK_PORT` and publish the same number                                                                                                                 |
| Host identity | `host-link-identity.json` (private key) and `host-link-trust.json` next to the config; deleting the first ends every pairing ([server-security §3c](../tech/server-security.md#3c-host-link-the-tls-port-for-paired-hosts-adr-0015-amendment))                                                                               |
| Discovery     | Hosts on the same network find each other ([server-security §3d](../tech/server-security.md#3d-finding-hosts-on-the-local-network-adr-0015-amendment)). Not with a Docker bridge network (use `network_mode: host` or type the address), guest Wi-Fi that blocks multicast, or over a VPN. `HOST_DISCOVERY=off` turns it off |
| Health        | `GET http://<host>:3000/health`, `GET http://<host>:8000/health`                                                                                                                                                                                                                                                             |

## 2. Start, stop, update

```bash
cd server
docker compose up -d                       # signaling + server (+ optional cloudflared)
docker compose logs -f nexumia-server
docker compose down
docker compose pull && docker compose up -d   # update to the latest published image
docker compose -f docker-compose.dev.yml up -d --build   # local build, see workflows/dev-compose-workflow.md
```

Without Docker: `cd server && npm ci && npm run build && npm start` (or `npm run host` from the repo root).

Restarts drop WebRTC/WebSocket clients for a moment; phones reconnect automatically (see [webrtc-signaling §4](../tech/webrtc-signaling.md#4-reconnection-and-resiliency)).

### User and file ownership in Docker

The server and the programs it starts do not run as root (#1473). The container starts as root for a moment (`server/docker-entrypoint.sh`), then:

1. It picks the user to run as: the owner of `config.json` or, if that belongs to root or is missing, of its folder; then the owner of the first other data folder that does not belong to root (`MUSIC_DIR`, `DIRECTORIES`, `TABLETOP_DIR` and the other folder variables, then `/app/music`, `/app/tabletop`, `/app/notes`, `/app/models`); otherwise `node` (1000). The config comes first because only its owner can read `config.json`: a library that moves to another user later does not change who the server is.
2. It gives that user every file of **root** in these folders, so an update needs no step by hand. Files of other users keep their owner.
3. It drops root for good and starts the server.

| Case                                         | What to do                                                                                                                                                                    |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A certain user                               | `user: '1001:1001'` in the compose file. The container then changes no ownership: create the folders and `chown -R 1001:1001 config music models tabletop notes` first        |
| Log: `cannot write to <folder>`              | The folder belongs to a third user, was added only in the app's settings, or lies on a share that refuses the change: give the user named in the log write access on the host |
| `cap_drop: [ALL]`, log: `setresuid failed`   | Dropping root needs `CAP_SETUID`, `CAP_SETGID` and `CAP_CHOWN`: set `user:`                                                                                                   |
| `network_mode: host` and a `PORT` below 1024 | Only root may open such a port on the host: use another one, or lower `net.ipv4.ip_unprivileged_port_start` on the host                                                       |
| Rootless Docker or Podman                    | Nothing changes: root in the container is the user who started it and has only their rights                                                                                   |

Which user it is: `docker top nexumia-server -eo pid,uid,args`. `docker compose exec` opens a root shell; add `--user` with that uid to write files there.

## 3. Rotating the master token

1. Generate: `openssl rand -hex 16`.
2. Set it — either `token` in `config.json`, or `SECURITY_TOKEN=<new>` in the compose file / environment (env wins).
3. Restart: `docker compose restart nexumia-server` (or restart the Node process).
4. Verify: `curl -H "Authorization: Bearer <new>" http://localhost:3000/api/auth/me` → `200`; the old token → `401`.
5. Re-pair clients (QR code / settings); until then they get `401`.

To force a fresh random token, clear `token` in `config.json` and unset `SECURITY_TOKEN`; the server generates and saves a new one at start.

Env values (`SECURITY_TOKEN`, `PORT`, `MUSIC_DIR`, …) are never written to `config.json`. After removing the env var the server falls back to the file value. Servers before #409 did persist them: on the first start with the fix, file values identical to the current env value are removed and logged (`[Config] Removed values … that duplicate environment overrides`). If you already removed the env var, check `config.json` for an old token and clear it.

### Keys in old logs

Servers before #2195 wrote the master token (at every start) and the keys in media addresses into their log. Do not paste such a log anywhere. If one was shared, rotate the master token as above, delete the API keys and pair the devices again.

### API keys

`GET/POST /api/config/apikeys`, `PUT/DELETE /api/config/apikeys/:id` (master token or key with `allowManagement`). Revoke a key by deleting it; no restart needed.

## 4. Restricting CORS

Set `ALLOWED_ORIGINS` (comma-separated) in the environment, e.g. `ALLOWED_ORIGINS=https://nexumia.de`. Unset/empty/`*` reflects any origin. localhost and private-network origins are always allowed. Behaviour: [server-security §5](../tech/server-security.md#5-cors-and-private-network-access).

## 5. HTTPS

The server has no TLS. Options: Cloudflare Quick Tunnel (`ENABLE_TUNNEL=true`, or the `cloudflared` service in `docker-compose.yml`), or a reverse proxy with a certificate in front of ports 3000 and 8000 (tracker example: [webrtc-tracker §4](webrtc-tracker.md#4-security--mixed-content-restrictions)).
