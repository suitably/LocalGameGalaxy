## 2026-12-24 — GuessArt: a finished round reaches every phone's history (agent)

- `tech/data-models.md` "Sync envelope": `GameSnapshot.previousRound`, the finished round before the current one, without its drawing (#1388).
- Decision: sent also while the next word is being guessed, not only while it is selected and drawn as the issue proposed. The broker keeps one state, and a drawer who opens the app after the friend's next drawing sees only that one.
