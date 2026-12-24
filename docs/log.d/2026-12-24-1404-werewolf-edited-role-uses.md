## 2026-12-24 — Werewolf: edited roles keep their uses per game on one device (agent)

- `tech/werewolf-architecture.md` §5: how `usesPerGame` is counted and enforced for custom and edited roles (#1404).
- Decision: a role with no use left is still called and shows its abilities as used, like the unedited witch without potions, so the table does not learn it.
- Decision: changing an ability's type in the role editor drops the old type's limit, because the editor does not show it (#1416); roles saved with a changed type before this keep the old limit until the type is chosen again or the role is reset.
