# Melodiq

Karaoke game of Nexumia: the host plays songs and scores singers, phones join over WebRTC as microphones and controllers, and an optional TV screen mirrors the session.

## Entry files

- `MelodiqGame.tsx`: host view (library, queue, session).
- `MelodiqTV.tsx`: TV screen.
- `PhoneClientEngine.tsx`: phone client.
- `MelodiqConnection.tsx`: "Connect phones": opens the party room and shows its invite (parts in `components/connect/`).
- `definition.tsx`, `index.ts`: game registration and exports.
- `db.ts`, `types.ts`: local database and shared types.

## Folders

- `api/`: fetch helper for the companion server.
- `audio/`: microphone capture and WebRTC audio transport.
- `components/`: UI pieces (queue, mini player, settings sections, dialogs).
- `gameplay/`: the running song (session, lyrics, pitch visualizer, scoreboard).
- `hooks/`: state, providers and playback/queue logic.
- `i18n/`: English and German strings of the game.
- `logic/`: pure functions with Vitest tests.
- `settings/`: settings page sections.
- `utils/`: helpers (e.g. USDB navigation).

Naming (track, singer, guest, player): see `docs/tech/melodiq-architecture.md` §2.13.

Architecture, message flow and data model: [docs/tech/melodiq-architecture.md](../../../docs/tech/melodiq-architecture.md).
