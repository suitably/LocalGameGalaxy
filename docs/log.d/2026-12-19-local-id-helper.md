## 2026-12-19 — `localId()` helper in the reuse catalog (agent)

- `architecture.md` §3.2 row "Random ids and codes": added `localId(prefix?, length)` from `src/lib/secureRandom.ts`; ten inline `Math.random().toString(36)` id builders migrated (tabletop, imposter, storyteller, guessart, melodiq, MQTT mailbox).
