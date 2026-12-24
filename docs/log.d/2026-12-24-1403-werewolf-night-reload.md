## 2026-12-24 — Werewolf: a reload at night goes on with the role whose turn it was (agent)

- `tech/werewolf-architecture.md` §3.1, §3.3: `GameState.nightTurn` keeps the role called last, whether it is done and the used abilities of a custom role (#1403).
- Decision: a turn that was not confirmed before the reload starts over. Games saved before the change open at the first role of the night, as they did until now.
