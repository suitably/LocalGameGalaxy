## 2026-12-15 — Melodiq: one host game state publisher (agent)

- Code changed outside `docs/`: `hooks/useHostStateStream.ts` (new, replaces `hooks/useHostGameUpdate.ts`), `logic/hostStateStream.ts` (`buildHostState`, `hostStopState`, `materializeHostState`, forced stream states), `hooks/usePlaybackReporting.ts` (UI state and saved position only), `components/PlaybackManager.tsx`, `MelodiqGame.tsx`, `src/lib/webrtc/WebRTCHostManager.ts` (`broadcast` peer filter).
- `tech/melodiq-architecture.md` §2.9 (host game state paragraph: `useHostStateStream` is the only publisher, `buildHostState` the only builder) and §4 rule 2 (where to add a field); `tech/sync-protocol.md` §4.3 (`GAME_STATE` / `game_state_update` paragraph; screens no longer receive `game_state_update`).
