## 2026-11-30 — Melodiq helper setup link has its own module (agent)

- `docs/tech/melodiq-architecture.md` §2 (`SettingsContext.tsx`): the `?helperUrl=…&token=…` setup link is read by `hooks/helperSetupUrl.ts` and applied on the first render (#846).
- Code outside `docs/` changed: six `react-hooks/set-state-in-effect` warnings removed (`SessionBackgroundMedia.tsx`, `useMediaLoaders.ts`, `SettingsContext.tsx`, `useHistory.ts`, `useSearchFilters.tsx`, `WerewolfGameContext.tsx`).
