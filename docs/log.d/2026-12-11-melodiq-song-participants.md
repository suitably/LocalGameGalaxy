## 2026-12-11 — Melodiq singers: one path for the playing song and queue entries (agent)

- `docs/tech/melodiq-architecture.md` §2.13 and the §2.16 message table: the `queue.toggle_participant` / `queue.reorder_participant` and `current_participants.*` requests are replaced by `participants.toggle` / `participants.reorder` (`logic/songParticipants.ts`, optional `itemId`), with one permission rule (`canEditParticipants`), one hook (`hooks/useSongParticipants.ts`, formerly `useActiveParticipants.ts`) and one dialog mode.
- Code outside `docs/` changed (`useQueue`, `useCurrentParticipantsRoom`, `useHostQueueRoom`, `QueueParticipantDialog`, `HostQueueDrawer`, `logic/botProfile.ts`, Melodiq i18n).
