## 2026-12-21 — party lobby on the star-aware transport (agent)

- `tech/sync-protocol.md`: the lobby goes through `partyLobbyLink.ts`; one star per room for all its transports; health check ignores the brokers while on the star.
- `tasks/SERVERLESS-ROOMS.md`: open slice 3 (lobby seam) marked done.
- Code outside `docs/` changed: `src/modules/party/logic/partyLobbyLink.ts`, `universalPartyManager.ts`, `usePartyRoomHealth.ts`, `src/modules/room-game/roomStar.ts`, `peerTransport.ts`, `src/modules/sync/useMultiChannelSync.ts`.
