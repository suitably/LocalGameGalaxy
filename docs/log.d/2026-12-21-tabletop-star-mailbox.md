## 2026-12-21 — tabletop on the star-aware mailbox (agent)

- `tech/sync-protocol.md`: tabletop's mailbox goes through `createStarAwareMailbox`; GuessArt and Storyteller mailboxes are async-only and stay on the brokers.
- `tasks/SERVERLESS-ROOMS.md`: finding "other mailboxes in a party room" updated.
- Code outside `docs/` changed: `src/modules/room-game/starAwareMailbox.ts`, `src/modules/party/logic/partyLobbyLink.ts`, `src/games/tabletop/hooks/useTabletopSync.ts`, `logic/syncProtocol.ts`.
