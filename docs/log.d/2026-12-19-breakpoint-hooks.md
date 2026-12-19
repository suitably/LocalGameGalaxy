## 2026-12-19 — Shared breakpoint hooks and raw `useMediaQuery` ratchet (agent)

- `tech/architecture.md` §3.2 (hooks list), `tech/styling.md` §3, `tech/coding-conventions.md` (rule table), `AGENTS.md` §4: `useIsPhone` / `useIsDesktop` in `src/hooks/useBreakpoint.ts` replace ad-hoc `useMediaQuery` calls; `check:architecture` ratchets raw calls per file (`scripts/media-query-baselines.json`).
