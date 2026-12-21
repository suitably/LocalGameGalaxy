## 2026-12-21 — hub and play modes: plan and ADR-0011 amendment (agent)

- `adr/0011-one-game-catalogue.md`: item 6 (navigation) amended by maintainer decision: game first, party room as an ordinary tile, play-mode sheet only for tabletop-engine games, "Invite players" in local games.
- `tasks/HUB-PLAY-MODES.md` (new) and `tasks/index.md`: five slices, issues #1176–#1180.
- `tech/game-catalog.md` §1: the one-paragraph description of hub, dice and card games split into bullet lists; two statements that contradicted the code removed (rule-script card games "have no hub entry", score tracker "filtered out of the hub": `catalog.test.ts` lists both on the hub).
- `tech/tabletop-engine.md`: removed the outdated sentence that dice games are one-device only.
- No code outside `docs/` changed.
