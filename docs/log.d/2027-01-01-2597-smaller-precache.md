## 2027-01-01 — The first visit downloads 7.7 instead of 14 MB, #2597 (Claude Code)

- [deployment §2](../tech/deployment.md), [ADR-0016](../adr/0016-one-web-origin.md), [ci-cd-pipelines §2.1](../workflows/ci-cd-pipelines.md): Mermaid is replaced by `src/modules/drawing/noMermaid.ts`; Excalidraw's font subsetting and the languages the app does not have are cached on first use (`assets/on-demand/`); the job `build` runs `npm run check:precache-size`. Code outside `docs/` changed.
- Found on the way: Mermaid was reachable. On wide screens the canvas offered "Mermaid to Excalidraw" under "More tools". Decision: hidden, because no game needs diagrams and everybody paid 3.4 MB for it.
- `npm run e2e:offline-host` now also draws in GuessArt in German and English. Its Mermaid checks fail on the build before this change; drawing itself worked there, too.
