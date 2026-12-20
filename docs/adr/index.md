# Architecture Decision Records (ADR) Index

This directory contains Architecture Decision Records (ADRs) for LocalGameGalaxy. ADRs document significant technical choices, context, alternatives considered, and consequences.

## Accepted Decisions

- [ADR-0001: Dexie for IndexedDB Management](0001-dexie-for-indexeddb.md) - Decision to use Dexie.js for client-side IndexedDB database access, migrations, and reactive hooks.
- [ADR-0002: BitTorrent Tracker for WebRTC Signaling](0002-bittorrent-tracker-signaling.md) - Decision to adopt a self-hosted WebSocket BitTorrent tracker for peer discovery and WebRTC offer/answer exchange.
- [ADR-0003: Capacitor for Android Packaging](0003-capacitor-android-packaging.md) - Decision to use Capacitor to package the React SPA as a native Android application without dual codebases.
- [ADR-0004: PyTorch Demucs for Local Vocal Separation](0004-pytorch-demucs-vocal-separation.md) - Decision to run vocal separation locally via `audio-separator` instead of a cloud API. **Superseded by ADR-0006** (the code uses the UVR-MDX-NET ONNX model, not Demucs).
- [ADR-0005: Scripting model for imported tabletop games](0005-tabletop-scripting-for-imported-games.md) - Declarative routines are the only executable model; Workshop Lua runs host-only in a sandboxed `wasmoon` VM that may only emit reducer actions; no in-page JS plugin API for third-party content. Resolves Q15.
- [ADR-0006: audio-separator ONNX and whisper-timestamped](0006-audio-separator-onnx-whisper-alignment.md) - Stems via `audio-separator[cpu]` with `UVR-MDX-NET-Inst_HQ_3.onnx`, lyric alignment via `whisper-timestamped`, CPU PyTorch kept for Whisper. Supersedes ADR-0004. Resolves Q13.
- [ADR-0007: Melodiq Notes drum lanes](0007-melodiq-notes-drum-lanes.md) - Own judged lanes for toms 1–3 and floor tom, a percussion lane (display-only by default, user setting), only the lanes a song uses, colours over glyphs; pult keeps one tom pad. Resolves #571.
- [ADR-0008: Leftovers of the one-lobby epic](0008-party-lobby-leftovers.md) - Hub-started Melodiq keeps its pairing screen (same WebRTC transport), GuessArt live limits and no `part=` link stay, a running game keeps its host until the lobby, unused Gartic keys removed. Resolves #661.
- [ADR-0009: End-to-end encrypted MQTT room payloads](0009-mqtt-end-to-end-encryption.md) - AES-GCM envelope with the room key only in the invite link's `#fragment`; retain only for encrypted last-state topics; key-less rooms stay plaintext for one release; typed room codes need the link. Resolves #662.
- [ADR-0010: Melodiq song library](0010-melodiq-song-library.md) - Library UI (artists, albums, favourites, playlists) over one store interface: per API user on the companion (shared playlists read-only for others) or local when a local folder is used; album from `#ALBUM` / `song.json`; old token-leaking `/api/playlists` removed. Resolves #636.
- [ADR-0011: One game catalogue](0011-one-game-catalogue.md) - Every game declares one typed entry next to its code; hub, Spieltisch and party picker are views of `src/lib/catalog`; area, modes, listing and launch are separate fields; `PartyGameType` stays the wire contract, kept complete by a test; check:architecture rule 11 rejects hand-kept game lists.
- [ADR-0012: Linux host app (Ludus)](0012-linux-host-app.md) - A GTK app in `linux/` runs the companion server on a Phosh phone; the games stay web code because WebKitGTK has no WebRTC.

## Proposed Decisions

- [ADR-0013: Host device as default transport](0013-host-device-as-default-transport.md) - Proposed: guests stay browsers and reach the host device (Linux/Android host app) over a WebRTC star; encrypted rendezvous for the handshake, no tunnel; public brokers and trackers are the fallback. Needs maintainer acceptance (Q30).
- [ADR-0014: Party rooms without any server](0014-serverless-room-handshake.md) - Proposed: QR handshake for the WebRTC star instead of a rendezvous server; one scan with a host app, two scans with a browser host, a participant can relay; lists what cannot work without a server. Needs maintainer acceptance (Q31–Q35).
