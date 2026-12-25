## 2026-12-25 — tests of games over days wait for the app, not for a time (agent)

- No doc changed. Tests only: `fakeBroker.idle()` / `isSubscribed()`, `until` and `untilAllSent` in `src/modules/sync/testing/` replace fixed waits in three test files (#1617).
