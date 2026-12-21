## 2026-12-21 — "played tonight" recipe model, TWO-HOSTS slice 5 (agent)

- `tech/sync-protocol.md`: the recipe model and its merge rules (`src/modules/party/logic/playedTonight.ts`, `playedTonightMerge.ts`), and which sources the server's song and tabletop metadata really have (ADR-0015 open point 2: no USDB id is stored; Workshop games carry `workshopId`).
- `open-questions.md`: Q41 added (store the USDB id on download so recipes are exact).
- Pure logic and tests only; nothing sends or shows the list yet (slice 6).
