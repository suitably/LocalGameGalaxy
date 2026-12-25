## 2026-12-25 — Tabletop deltas mark removed fields (agent)

- `tech/tabletop-engine.md` §2: a removed top-level field travels as `null` in a `GameDelta` (#1728). Code in `src/games/tabletop/logic/stateDelta.ts` changed.
