## 2026-11-28 — Melodiq Notes: formats filter by AND, header-only .txt is no karaoke (agent)

- `docs/tech/song-pipeline.md` §4: chosen formats must all be present; `hasKaraoke` needs a note line, so a download stub `.txt` offers no karaoke vocals.
- Code outside `docs/` changed (`src/lib/companion/songScoresApi.ts` `hasKaraoke`, `src/games/melodiq-notes/stage/logic/catalogSearch.ts` `searchCatalog`, tests).
