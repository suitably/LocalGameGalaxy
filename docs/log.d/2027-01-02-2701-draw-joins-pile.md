## 2027-01-02 — A holder with a pile puts its cards there, #2701 (Claude Code)

- [tabletop-engine](../tech/tabletop-engine.md): how the pile of a holder is found and what joins it. Code outside `docs/` changed.
- Decision: a pile drawn into its own holder keeps its cards, as a deck named as its own target does (#1727).
- Decision: the pile is also found by its place. The importer writes no `parent`, so a lookup by `parent` alone misses every imported pile, and saved tables need no migration this way.
- Decision: a hand never uses a pile, its cards have to stay visible to the player.
