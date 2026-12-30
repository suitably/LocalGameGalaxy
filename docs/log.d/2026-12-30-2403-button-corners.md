## 2026-12-30 — Buttons take their corners only from the theme (Claude Code)

- `DESIGN.md` §5 and `tech/coding-conventions.md` §2: a button sets no `borderRadius` at all, before only no pill; the keys of the Sudoku keypad are the named exception (#2403). Code outside `docs/` changed (`scripts/lib/button-shape.mjs`, `scripts/check-architecture.mjs`, 30 buttons in 26 files of `src/`).
