## 2026-11-30 — Background player: header controls for a hidden Melodiq (agent)

- `docs/tech/architecture.md` §3.4: `BackgroundPlayerContext`, the shared slot a keep-alive game fills while it plays behind another page, and the header action that shows it (#890); records the decision for a header action on all pages instead of a bottom bar.
- `docs/tech/melodiq-architecture.md` §2.5: Melodiq's host registers its active song and controls while hidden.
- Code outside `docs/` changed (`src/context/backgroundPlayerCore.ts`, `BackgroundPlayerContext.tsx`, `src/components/Layout/BackgroundPlayerButton.tsx`, `BackgroundPlayerPanel.tsx`, `GlobalHeader.tsx`, `MainLayout.tsx`, Melodiq `PlaybackManager.tsx`, `hooks/miniPlayerToggle.ts`, `hooks/useMelodiqBackgroundPlayer.ts`, `public/locales`).
