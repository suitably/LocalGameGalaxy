## 2026-12-29 — Melodiq's reorder handles have a size, a name and the app's language (Claude Code)

- `tech/melodiq-architecture.md`: the queue and the singer dialog share one list for reordering, `ReorderList` with `ReorderHandle` (#2213). Code outside `docs/` changed (`src/games/melodiq/components/`: `ReorderList.tsx`, `ReorderHandle.tsx`, `HostQueueDrawer.tsx`, `QueueDrawerItem.tsx`, `QueueParticipantDialog.tsx`, `QueueParticipantRows.tsx`; `melodiq.reorder` in both locale files).
