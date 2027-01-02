## 2027-01-02 — Melodiq Notes: tempo after repeats and jumps, #2606 (Claude Code)

- [melodiq-notes-architecture](../tech/melodiq-notes-architecture.md): `playedTempoMap` in `src/modules/music-score/playedTempo.ts`, shared by `musicXml.ts` and `guitarPro.ts`.
- Decision: a bar played again takes the tempo of its first time, not the last mark written before it. Otherwise a `rit.` in a first ending would slow the second ending and everything after it, as a slow middle part would the coda.
- Code outside `docs/` changed.
