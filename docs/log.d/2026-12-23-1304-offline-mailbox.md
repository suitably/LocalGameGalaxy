## 2026-12-23 — what the mailbox keeps while no broker is connected (agent)

- `tech/sync-protocol.md` §2: only the newest states wait for the connection, other messages for 10 s; `newestOf`, `onMissed` (#1304).
- `tech/tabletop-engine.md`: the free table sends or asks for a snapshot when its messages were dropped.
