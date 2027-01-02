## 2027-01-02 — A holder with a pile puts its cards there, #2701 (Claude Code)

- [tabletop-engine](../tech/tabletop-engine.md): how the pile of a holder is found and what joins it. Code outside `docs/` changed.
- Decision: a pile drawn into its own holder keeps its cards, as a deck named as its own target does (#1727).
- Decision: the pile is also found by its place. The importer writes no `parent`, so a lookup by `parent` alone misses every imported pile, and saved tables need no migration this way.
- Decision: a hand never uses a pile, its cards have to stay visible to the player.
- Decision (review): found by place, a pile on a smaller holder belongs to that one, and of several piles none is taken; the card then stays loose as before. Otherwise a card dropped on a mat went into the draw pile lying on it.
- Phones read the pile too: the card on the table (never from a face-down pile) and the card count of a target.
