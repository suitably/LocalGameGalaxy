## 2026-11-30 — Melodiq Notes keeps practice results with their speed (claude-code)

- Code changed outside `docs/` (#899): `stage/logic/songResults.ts` (`SongResult.speed`/`mode`, `isPracticeRun`, `isPractice`, `practiceBests`, `practiceKey`; `leaderboard` is rated-only), `stage/useSongResults.ts`, new `stage/components/PracticeBests.tsx`, two locale keys.
- `tech/melodiq-notes-architecture.md` §4 describes practice results and records the three decisions taken for #899 (one best per speed, learn mode not stored, pult leaderboard rated-only).
- `owner-checks.md` gains the check on a real device.
