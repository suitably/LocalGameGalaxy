## 2027-01-02 — A drop goes to the target on top, #2708 (Claude Code)

- [tabletop-engine](../tech/tabletop-engine.md): how the drop target is chosen when several overlap. Code outside `docs/` changed.
- Decision: a deck counts at least as high as the holders it lies in. An imported empty pile can have a lower `zIndex` than its holder.
- Decision: with equal `zIndex` and equal frames the later widget wins, because it is drawn above the earlier one.
- Decision: a deck or pile as the drop target gets a ring. Before, only holders were lit, and the pile now takes the drop instead of the holder under it.
- Decision: for the player locks, a drop on a deck also counts as using the holder it lies in; imported piles name no `parent`, so the lock of their holder would have been passed by.
