## 2026-12-07 — shared async loader `useAsyncResource` (agent)

- `docs/tech/architecture.md` §3.2 reuse catalog: new row "Async data" for `src/hooks/useAsyncResource.ts` (`data` / `loading` / `error` / `reload`, `loading` derived instead of set in an effect; #846).
- Code outside `docs/` changed (`src/hooks/`, `src/components/connection/`, `src/features/settings/`, `src/games/{guessart,storyteller,tabletop,melodiq}/`).
