<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/brand/nexumia-lockup.svg" />
    <img src="design/brand/nexumia-lockup-ink.svg" alt="Nexumia" width="360" />
  </picture>
</p>

# LocalGameGalaxy

Brand: Nexumia, the couch mark. Colours, type and components are described in [DESIGN.md](DESIGN.md).

LocalGameGalaxy is an offline-first web application suite that works as a hub for local group games (like Werewolf, Imposter, and Melodiq). Players can use their smartphones as controller screens while looking at a main television screen (TV/Host mode), synchronized over WebRTC. The games run in the browser; a host ([glossary](docs/tech/i18n-strategy.md#8-glossary-hosts)) and other services are optional.

## Use it

- **Play in the browser** (installable as an app): <https://games.nexumia.de>
- **Downloads** (host apps for computers, the host without a window and, when published, the Android APK): [GitHub releases](https://github.com/suitably/LocalGameGalaxy/releases)
- **Privacy notice**: [`public/privacy.html`](public/privacy.html), served at <https://games.nexumia.de/privacy.html>

---

## 1. Project Architecture Overview

| Unit                                                   | What it is                                                                                                                                                                     | Documentation                                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Web app (repository root)                              | React, TypeScript and Vite single-page application and PWA with all games                                                                                                      | [Architecture](docs/tech/architecture.md)                     |
| Android app (`android/`)                               | The web app packaged with Capacitor, with the room listener built in                                                                                                           | [Android release runbook](docs/operations/android-release.md) |
| Cloudflare Worker (`cloudflare/`, `wrangler.jsonc`)    | Serves the hosted app and its API routes: Steam Workshop proxy, TURN credentials, Web Push sender, draw pots (stored in a Durable Object)                                      | [Deployment](docs/tech/deployment.md)                         |
| Host program (`server/`, optional)                     | Node/Hono plugin server for the Melodiq song library (media streaming, USDB/yt-dlp downloads, stem separation, lyric alignment), tabletop asset folders and an HTTP room relay | [Architecture](docs/tech/architecture.md)                     |
| Push relay (`server/cloudflare-push-relay/`, optional) | Standalone Cloudflare Worker for Web Push that you can deploy yourself                                                                                                         | [README](server/cloudflare-push-relay/README.md)              |
| Signaling tracker (`signaling/`, optional)             | BitTorrent WebSocket tracker (port 8000) for WebRTC discovery without public trackers                                                                                          | [WebRTC signaling](docs/tech/webrtc-signaling.md)             |
| Room listener (`listener/`)                            | Go helper that lets a guest's browser reach a room from one QR code ([ADR-0014](docs/adr/0014-serverless-room-handshake.md))                                                   | [README](listener/README.md)                                  |
| Linux host app (`linux/`)                              | Ludus, a Python/GTK app that hosts the games and karaoke from a Phosh phone                                                                                                    | [README](linux/README.md)                                     |

---

## 2. Prerequisites

To set up the development environment, ensure you have:

- **Node.js**: Version 24 (see `.nvmrc`; `engines.node` is `>=24`).
- **Python 3 + pip** (only for the companion server's vocal separation and lyric alignment; the server can install its Python packages itself, or use the Docker `full` image).
- **Android SDK / Android Studio**: Required if building and running the mobile client as a native Android app via Capacitor.
- **FFmpeg**: Required on the system path for song processing and audio separation tasks.
- **Go** (version in [`listener/go.mod`](listener/go.mod)): only for the room listener, including the Android build (`listener/build-android.sh`).

---

## 3. Local Development Setup

Follow these steps to set up the repository locally:

### Step 1: Install Dependencies

Install dependencies at the root workspace:

```bash
npm install
```

Install dependencies for the companion server:

```bash
cd server
npm install
cd ..
```

### Step 2: Configure the companion server (optional)

The server creates `config.json` (with a random token) on first start. To pre-configure song directories:

```bash
cp server/config.example.json server/config.json
```

`npm run host` starts the server inside `server/`, which is where it looks for `config.json` (otherwise `CONFIG_PATH`, `/app/config` or next to the executable). With a typo in the file, or a folder without the list brackets `[ ]`, the server does not start; it names the line or the setting and leaves the file as it is.

Tokens, environment variables and HTTPS for phones: [Secrets & Local Configuration Guide](docs/tech/secrets-management.md).

---

## 4. Running the Applications

Only the frontend (step 3) is required. The tracker and the host (`server/`) are optional and only needed for self-hosted signaling, Melodiq song libraries and tabletop asset folders:

### 1. Start the local WebRTC signaling tracker

```bash
npm run tracker
```

This starts the BitTorrent-based tracker on the port configured for peer discovery.

### 2. Start a local host

```bash
(cd server && npm run build)
npm run host
```

This runs the host program (internally the server) from `server/` on port 3000 (song library, downloads, separation, tabletop assets).

### 3. Start the React frontend application

```bash
npm run dev
```

By default, this launches Vite on `http://localhost:5173`. Open this URL to access the main game hub.

---

## 5. Building and Testing

- **Linting**: Enforce code style and TypeScript rules:
  ```bash
  npm run lint
  ```
- **Building**: Compile and bundle the web application:
  ```bash
  npm run build
  ```
- **Testing**: `npm test` (Vitest); server: `cd server && npm run build && npm test`. Details in the [Testing Guide](docs/tech/testing-guide.md).
- **Room listener**: `cd listener && go test ./...`; the Linux host app has its own tests, see [`linux/README.md`](linux/README.md).
- **All local gates**: `npm run quality-gates`.

---

## 6. Documentation Resources (OKF v0.2 Knowledge Bundle)

For deeper technical information, please consult the `docs/` Open Knowledge Bundle:

- [Knowledge Bundle Root](docs/index.md) (OKF v0.2 Index)
- [Game Catalog](docs/tech/game-catalog.md)
- [Open Questions](docs/open-questions.md) — known bugs and pending decisions
- [System Architecture (SSoT)](docs/tech/architecture.md)
- [Cross-Device Synchronization Protocol](docs/tech/sync-protocol.md)
- [Data Persistence Layer](docs/tech/persistence.md)
- [Coding Conventions & Anti-God-Component Architecture](docs/tech/coding-conventions.md)
- [Security Policy](SECURITY.md) — how to report a vulnerability privately
- [Secrets & Local Configuration](docs/tech/secrets-management.md)
- [Melodiq Game Architecture](docs/tech/melodiq-architecture.md)
- [Data Models Specification](docs/tech/data-models.md)

---

## 7. Working with AI agents

Agents (Claude Code, Copilot) follow [AGENTS.md](AGENTS.md); Claude Code loads it via [CLAUDE.md](CLAUDE.md). Both point into the `docs/` bundle and describe how to keep it in sync with the code.

---

## 8. Licence

LocalGameGalaxy (web app, Android app, Workers, companion server, signaling tracker, room listener and Linux host app) is free software under the [GNU Affero General Public License v3.0 or later](LICENSE) (`AGPL-3.0-or-later`). You may use, change and share it; if you distribute a changed version or run it as a service for others, you must publish your source code under the same licence. Copyright for the project's own files: LocalGameGalaxy contributors. Contributions are accepted under the same licence ([CONTRIBUTING §6](CONTRIBUTING.md#6-licence-of-contributions)).

Exceptions: dependencies and a few third-party files in this repository keep their own licences. Every file's licence is recorded in [`REUSE.toml`](REUSE.toml) and [`LICENSES/`](LICENSES/); details in [docs/tech/dependencies.md](docs/tech/dependencies.md). The licence does not grant the right to use the name Nexumia or its logo for other projects.

If you want to support development, you can do so on [Liberapay](https://liberapay.com/suitably).
