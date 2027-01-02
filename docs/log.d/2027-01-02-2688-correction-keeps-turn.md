## 2027-01-02 — Kniffel: a correction keeps the turn, #2688 (Claude Code)

- [game-catalog](../tech/game-catalog.md): with the dice hidden on one device, correcting a filled box no longer moves the turn on. Code outside `docs/` changed.
- Decision: the turn after a correction is derived from the last real entry in `moveHistory`, not simply kept. Tapping a name to correct an entry just made gives the turn back to the next player, as before, and no stored field is needed.
