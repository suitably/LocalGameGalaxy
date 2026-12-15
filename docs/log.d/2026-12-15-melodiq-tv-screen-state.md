## 2026-12-15 — Melodiq: the TV page takes its session and queue from the host, not from storage (agent)

- Code changed outside `docs/`: `useTVReceiver`, `ScoreBoardQrCode`, `TvQueueProvider`, `logic/tvScreen.ts` (`tvScreenSessionFromUrl`, `mergeHostSessionInfo`), `hooks/tvScreenSessionContext.ts`, `hooks/queueContext.ts` (`readOnlyQueueValue`).
- `tech/melodiq-architecture.md` §2.3 (`HOST_SESSION_INFO` row) and §2.13 (`TvQueueProvider` is read-only); `tech/sync-protocol.md` §4.3 (`HOST_SESSION_INFO` paragraph; verified that `game_state_update` broadcasts also reach screen peers); `tech/persistence.md` (`MELODIQ_HOST_BASE_URL` lost its writer).
