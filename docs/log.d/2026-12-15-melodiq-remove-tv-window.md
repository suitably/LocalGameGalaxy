## 2026-12-15 — Melodiq: popup TV window and `melodiq_tv_control` channel removed (agent)

- Code changed outside `docs/`: `useTVMode`, `useTVReceiver`, `SettingsContext` (new `SETTINGS_SYNC`), `useSessionEnd` (`callTvSongEnded`), `logic/playbackActions.ts` (`registerTvSongEnded`), `logic/syncChannels.ts`, `logic/tvScreen.ts`, `TVModeButton`.
- `tech/melodiq-architecture.md` §1 TV mode, §2.3 (`fanOut`, `PING`/`PONG` row), §2.15, §2.16; `tech/sync-protocol.md` §1 table, §3 users, §4.3 (WebRTC is the only transport; offline risk: a screen on the host's own device needs a signaling tracker); `tech/game-catalog.md` Melodiq rows; `open-questions.md` Q4 note.
