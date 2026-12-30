## 2026-12-30 — Buttons in games use the app's font (Claude Code)

- `tech/styling.md` §6: a bare `ButtonBase` inherits the font through the theme, and the suits on playing cards come from Arial (#2367). `tech/pipeline-quality-gates.md`: the smoke test checks the fonts (`gameFonts.mjs`). Code outside `docs/` changed (`src/lib/theme.ts`, `src/games/tabletop/scripted/components/PlayingCard.tsx`, `scripts/e2e/`).
