## 2026-12-29 — Folder paths in the settings are readable to the end (Claude Code)

- `tech/pipeline-quality-gates.md`: the browser smoke test also checks that every path in the lists of game and song folders, and in the question before one is removed, stays in its box and beside its delete button (`scripts/e2e/gameFolders.mjs`, #2318). Code outside `docs/` changed (`src/features/settings/components/server/TabletopCompanionConfig.tsx`, `src/components/connection/ServerDirectoryManager.tsx`, `src/components/connection/DataFolderWarning.tsx`, `src/components/common/ConfirmDialog.tsx`).
