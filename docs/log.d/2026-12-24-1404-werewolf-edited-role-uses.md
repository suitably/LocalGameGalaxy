## 2026-12-24 — Werewolf: edited roles keep their uses per game on one device (agent)

- `tech/werewolf-architecture.md` §5: how `usesPerGame` is counted and enforced for custom and edited roles (#1404).
- Decision: a role with no use left is still called and shows its abilities as used, like the unedited witch without potions, so the table does not learn it.
