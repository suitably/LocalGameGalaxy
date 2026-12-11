## 2026-12-11 — Melodiq: `ACTIVE_SESSION` is the last singers (agent)

- `docs/tech/melodiq-architecture.md` §2.1 and §3: `STORAGE_KEYS.ACTIVE_SESSION` now holds the host's last singers (`logic/lastSingers.ts`, formerly `activeSession.ts`), written by `useSongParticipants`; the open question about new entries is resolved.
- Code outside `docs/` changed (`useProfiles`, `queueItems`, `sessionRoster`, `useSessionScoringController`).
