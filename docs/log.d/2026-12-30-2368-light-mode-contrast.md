## 2026-12-30 — Readable avatars, chips and titles in light mode (Claude Code)

- `tech/styling.md` §1: text and icons in an `Avatar` are ink through the theme, the X of an outlined chip takes `primary.text`, and component tests measure light-mode contrast with `src/lib/testing/lightContrast.tsx` (#2368). Code outside `docs/` changed (`src/lib/theme.ts`, `QwixxSheetCard.tsx`, `SchwimmenDialogs.tsx`, `HistorySessionItem.tsx`).
