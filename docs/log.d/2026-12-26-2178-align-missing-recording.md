## 2026-12-26 — A recording missing on the companion server is reported as such (agent)

- `tech/i18n-strategy.md` §5: song files are read with `fetchCompanionFile` or `fetchFileAt`, which check the status (#2178). Code outside `docs/` changed (`games/melodiq-notes/stage`, `lib/companion/songScoresApi.ts`).
