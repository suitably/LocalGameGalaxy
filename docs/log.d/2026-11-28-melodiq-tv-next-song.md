## 2026-11-28 — Melodiq host mirrors its queue to the TV (agent)

- `docs/tech/sync-protocol.md` §4.3: new host → TV message `QUEUE_UPDATE` (`logic/tvQueue.ts`).
- Code outside `docs/` changed (`hooks/useTVMode.ts`, `hooks/useTvQueueMirror.ts`, `hooks/useTVReceiver.ts`, `hooks/useQueue.ts`, `MelodiqTV.tsx`, `MelodiqGame.tsx`).
