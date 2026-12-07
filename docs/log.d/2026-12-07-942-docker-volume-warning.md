## 2026-12-07 — Warning for data folders off a Docker volume (agent)

- `tech/deployment.md` §4b: new paragraph "Data folders off a volume (#942)": the mountinfo check in `server/src/core/dataFolders.ts`, the folders it covers, the start-up and on-change log warnings, `GET /api/config/data-folders` and where the app shows it.
- Code outside `docs/` changed: server (`core/dataFolders.ts`, `config.ts`, config routes, `index.ts`), app (`DataFolderWarning`, server settings, Melodiq online search), locales.
- Review: the check also covers the draw pot folder (`drawPotDir()`, moved to `server/src/config.ts`); `DRAWPOT_DIR` outside the config folder was missed.
