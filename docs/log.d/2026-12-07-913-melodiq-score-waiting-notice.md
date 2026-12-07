## 2026-12-07 — Melodiq header panel: score-waiting notice (agent)

- `docs/tech/melodiq-architecture.md` §2.5 "Controls while hidden": first Next still pauses for the score board (maintainer decision on #913: option b); the panel shows a notice while the board waits (`onScoreWaitingChange` from `useMelodiqSessionCore`).
- `docs/tech/architecture.md` §3.4 background player: optional `notice` line in `BackgroundPlayerPanel`, "Paused: <title>" button label.
- Code outside `docs/` changed (`src/context/backgroundPlayerCore.ts`, `src/components/Layout/`, `src/games/melodiq/`, `public/locales/`).
