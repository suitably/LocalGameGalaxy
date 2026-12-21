## 2026-12-21 — hub and play modes: ADR-0011 amendment, catalogue docs, spec archived (agent)

- `adr/0011-one-game-catalogue.md`: item 6 (navigation) amended by maintainer decision as a bullet list: game first, party room as an ordinary tile, play-mode sheet only for tabletop-engine games, "Invite players" in local games; checked against the merged code of #1183–#1187.
- `archive/HUB-PLAY-MODES.md` (new; archived at once because its issues #1176–#1180 are closed) and `archive/index.md`: the spec is done; slice table has the merged PRs #1183–#1187; open points: tile position (maintainer, after a phone test), no real-phone test yet.
- `tech/game-catalog.md` §1: the one-paragraph description of hub, dice and card games split into bullet lists, now describing the built hub (party room tile, `directModeOf`, "Invite players"); two statements that contradicted the code removed (rule-script card games "have no hub entry", score tracker "filtered out of the hub": `catalog.test.ts` lists both on the hub).
- `tech/tabletop-engine.md`: Spieltisch (lobby) paragraph merged with the built play-mode names and direct dice-game opening.
- No code outside `docs/` changed.
