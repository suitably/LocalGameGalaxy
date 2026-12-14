## 2026-12-14 — Melodiq: direct volume, TV playback command and client session sync as handler registries (agent)

- `tech/melodiq-architecture.md`: the three hand-offs go through `logic/playbackActions.ts` registries (`callDirectVolume`, `callTvPlaybackCommand`, `callClientSessionSync`), no longer window events; only `TV_GAME_STATE_EVENT` and `LOCAL_PITCH_EVENT` remain.
