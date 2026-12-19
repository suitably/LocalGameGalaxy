## 2026-12-15 — Melodiq: idempotent phone play/pause and phone covers (agent)

- `tech/melodiq-architecture.md` §2.13: covers on phones (`logic/phoneCover.ts`, `hostQueueActionForPhones`, thumbnails for the now-playing song); §2.15: phone `play` / `pause` are idempotent (`logic/hostPlaybackCommand.ts`), blocked autoplay keeps the session paused (#1025).
