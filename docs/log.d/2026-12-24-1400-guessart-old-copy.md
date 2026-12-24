## 2026-12-24 — GuessArt: sharing, handing over and renaming never publish an old copy (agent)

- `tech/sync-protocol.md` §3 "Games over days": these go through `guessArtPublisher.request` too; the share dialog watches its game, `LastStatePublisher.watch` counts its screens, and `src/games/guessart/logic/unsentNames.ts` keeps a typed name when a newer state arrives (#1400).
- Known gap written down there: Storyteller's names, and a name typed just before the app closes.
