## 2026-12-24 — Werewolf: every role is called once per night on one device (agent)

- `tech/werewolf-architecture.md` §3.3: the calling order goes by the role called last (`getNextNightRole`), not by a position in a list that actions change; `loverIds` stays with the person when the thief steals (#1383).
