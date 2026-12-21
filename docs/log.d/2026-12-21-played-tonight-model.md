## 2026-12-21 — "played tonight" recipe model, TWO-HOSTS slice 5 (agent)

- `tech/sync-protocol.md`: the recipe model and its merge rules (`src/modules/party/logic/playedTonight.ts`, `playedTonightMerge.ts`), and which sources the server's song and tabletop metadata really have (ADR-0015 open point 2: no USDB id is stored; Workshop games carry `workshopId`).
- Q41 (store the USDB id on download so recipes are exact) was asked and answered by the maintainer on 2026-12-21: yes, as its own server PR. Recorded in `tech/sync-protocol.md`; the item is not in `open-questions.md`.
- Pure logic and tests only; nothing sends or shows the list yet (slice 6).
- `tasks/TWO-HOSTS.md`: slice 5 marked built. ADR-0015 open point 2 is corrected once the slice 7 PR (which edits the neighbouring line) is merged.
