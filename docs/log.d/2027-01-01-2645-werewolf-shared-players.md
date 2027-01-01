## 2027-01-01 — Werewolf uses the player list of the other games, #2645 (Claude Code)

- [werewolf-architecture](../tech/werewolf-architecture.md) §2, [persistence](../tech/persistence.md), [game-catalog](../tech/game-catalog.md): on one device Werewolf shows and edits `LOCAL_ROSTER`; `WEREWOLF_SETUP_PLAYERS` is a migration source only. Code outside `docs/` changed.
- Decision: the old list is taken over under the same rule as for the other games, only while no shared list is stored. Merging it into an existing shared list would put names into every game that nobody entered there.
