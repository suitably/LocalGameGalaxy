## 2027-01-01 — TuneTrace: a song YouTube stops in the middle goes on, #2640 (Claude Code)

- [architecture](../tech/architecture.md): `logic/stoppedSong.ts` and `hooks/useSongPlayer.ts`.
- Likely cause (**Unverified:** in the reporter's browser): since 2026-12-02 YouTube's official embed stops in some browser profiles after 45 to 50 s. The player waits for data, then reports error 5 ([reproduction](https://github.com/mirainc/youtube-attestation-repro), Chrome on Linux). The nocookie host and cleared cookies made no difference there.
- A new player at the same place did not help in that reproduction, but did in [another report](https://github.com/Facepunch/sbox-public/issues/13012). So TuneTrace tries it, and when the song gets less than 20 s further it waits at its start, because the first minute plays everywhere.
- Decision: no other video for a song that already played. It would be stopped as well, and another recording in the middle of a turn confuses.
- Decision: the time limit of a turn goes on while the song is opened again.
- Found in review: a song the player had paused stays paused in the new player; without a network the old player is kept, because a new one cannot load; and a new player that never loads leads to the notice, where Play opens another.
- YouTube is blocked in the cloud environment: the tests use a fake player, nobody has seen the fix with a real stop yet. Code outside `docs/` changed.
