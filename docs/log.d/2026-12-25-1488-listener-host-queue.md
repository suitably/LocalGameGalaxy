## 2026-12-25 — Room listener: queue for the host page (agent)

- `tasks/ROOM-LISTENER.md` §3: frames to the host page go through a queue of 256, what happens when it is full, and the 5 s write deadline (#1488, #1773). The hello limit is 2,000 bytes on both sides (#1804). Code changed in `listener/` and `src/lib/webrtc/directLink/directClientLink.ts`.
