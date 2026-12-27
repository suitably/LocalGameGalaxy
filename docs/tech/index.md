# Technical architecture

How the code works **right now**. One topic, one file. Start with the architecture SSoT, then the doc for your area.

## Core

- [System architecture (SSoT)](architecture.md) — stack, folder layout, boundaries, shared modules, layout contexts, companion server, tracker.
- [Game catalog](game-catalog.md) — every game: route, folder, size, storage, sync, i18n source, shared imports, tests.
- [Coding conventions](coding-conventions.md) — 250-line budget + ratchet, decomposition pattern, anti-pattern matrix with what enforces each rule.
- [Data models](data-models.md) — where the real TypeScript types live, with excerpts.
- [Persistence](persistence.md) — `storage.ts`, `STORAGE_KEYS`, the six IndexedDB databases, server files.
- [Sync protocol](sync-protocol.md) — MQTT mailbox, `useMultiChannelSync`, Melodiq WebRTC/TV messages, Web Push / ntfy relay.
- [Tabletop engine](tabletop-engine.md) — reducer groups, editor operations, undo/redo deltas, host-authoritative sync, autosave.
- [Tabletop: scripted card games](tabletop-scripted-games.md) — Schwimmen, Durak, Arschloch, Skat with enforced rules: script contract, session reducer, TV table and phone views, house rules.
- [WebRTC signaling](webrtc-signaling.md) — tracker handshake, info-hash, candidate race, reconnects, tracker precedence.
- [C4 diagrams](c4-diagrams.md) — system context and containers.

## Game internals

- [Melodiq](melodiq-architecture.md) — host / TV / phone roles, hooks, playback modes, technical debt.
- [Melodiq Notes](melodiq-notes-architecture.md) — band stage engine, latency model, pult protocol, song sources.
- [Song pipeline](song-pipeline.md) — USDB + yt-dlp download jobs, audio-separator, whisper alignment, endpoints.
- [Werewolf](werewolf-architecture.md) — roles, night order, state machine, TTS.
- [Qwixx sheet rules](qwixx-sheet-rules.md) — variants and scoring.

## Cross-cutting

- [i18n strategy](i18n-strategy.md) — `public/locales` as the one place for strings, namespaces, parity gate.
- [Styling](styling.md) — MUI theme, safe areas, Capacitor touch CSS.
- [Testing guide](testing-guide.md) — Vitest, `node --test`, environment, mocks.
- [Pipeline quality gates](pipeline-quality-gates.md) — rationale for the deterministic tools.

## Server, security, deployment

- [Server security](server-security.md) — token, API keys, protected routes, CORS/PNA, **known gaps**.
- [Secrets & configuration](secrets-management.md) — `config.json`, env vars, HTTPS for phones.
- [Deployment](deployment.md) — Cloudflare hosting, Android, Docker, server binaries, tracker.
- [Linux host app](linux-host-app.md) — Ludus ("Party Games") in `linux/`: runs the companion server on a Phosh phone, pairing, files, tests.
- [Desktop host app](desktop-host-app.md) — Nexumia Host in `desktop/`: runs the companion server on Windows, macOS and Linux computers; control page, tray, packages, signing gaps.
- [Licensing & dependency licences](dependencies.md) — REUSE annotations, third-party files, licence allow-list, release notices.
- [Privacy notice](privacy-notice.md) — the public privacy pages, the data flows they describe, the update rule.
- [Onboarding FAQ](onboarding-faq.md) — common local-setup problems.
