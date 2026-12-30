## 2026-12-30 — Pages inside a game lead back to the game (Claude Code)

- `tech/game-catalog.md`: `/games/melodiq/queue` only redirects to Melodiq, its page is removed (#2364); the note on Melodiq's further routes corrected (the queue was a nested route, not a standalone one).
- `tech/architecture.md`: a nested route sets the header arrow to its game; `src/components/Layout/nestedRoutes.test.tsx` checks every one. `replacePage()` of `src/lib/webBack.ts` for replacing navigations from such a page.
