## 2027-01-02 — Sheet music: a repeat inside an ending, #2691 (Claude Code)

- [melodiq-notes-architecture](../tech/melodiq-notes-architecture.md) §4: how `playOrder` plays a repeat that starts inside an ending. Code outside `docs/` changed.
- Decision: a repeat start at an ending without number 1 always belongs to the section around it. At a first ending it opens a new section, unless the bracket began before it or has more repeat signs than repeat starts.
- Decision: when the only repeat sign of an ending closes the repeat inside it and a higher ending follows, the sign also repeats the outer section; otherwise the higher ending would never be played.
