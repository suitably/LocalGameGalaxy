## 2026-12-21 — room listener over IPv6 (agent)

- `tasks/ROOM-LISTENER.md` §2 and §4: IPv6 addresses in the join data (brackets, no link-local), two sockets, which addresses the server reports.
- `tech/architecture.md` §3.6: `core/lanAddresses.ts`.
- Code outside `docs/` changed: `listener/`, `server/src/core/`, `src/lib/webrtc/logic/directJoin.ts`, `.github/workflows/listener.yml`.
