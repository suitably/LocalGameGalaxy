## 2027-01-02 — TuneTrace: jump back and forward, #2641 (Claude Code)

- [game-catalog](../tech/game-catalog.md): jumps in the row of `tunetrace`. Code outside `docs/` changed.
- Decision: buttons for 10 seconds instead of a seek bar. They work with one tap on a phone, and the song's length and position stay out of the guessing.
- Decision: with a short play time the jumps stay within the clip, as otherwise the setting could be bypassed with one tap.
- After YouTube stopped a song (#2640), jumps count from the place it was opened again at, and only the seconds that played decide whether opening it again helped (`logic/stoppedSong.ts`).
