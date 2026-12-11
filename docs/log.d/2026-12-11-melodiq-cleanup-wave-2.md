## 2026-12-11 — Melodiq cleanup wave 2 documented (agent)

- `tech/melodiq-architecture.md`: §2.1 (`useQueue` is the selector over the per-role queue providers, `queueItems.ts`; `ACTIVE_SESSION` stays and is read through `readActiveSession()`), §2.2 (typed handler registry `logic/playbackActions.ts` instead of window events, `liveScore` is the total over all parts), §2.7 (host calibration like a phone), §3 (`ACTIVE_SESSION` investigation result replaces the "vestigial" point).
- `tech/architecture.md` §3.2 lists `createLocalBeepSampler`; `tech/sync-protocol.md` describes the `ACTIVE_SESSION` row correctly.
- `open-questions.md`: Q27 moved under "Resolved 2026-12-11" (it was resolved today, not on 2026-11-22).
- Code outside `docs/` changed too: `readActiveSession()` helper, duplicate and unused Melodiq i18n keys removed (25 keys).
