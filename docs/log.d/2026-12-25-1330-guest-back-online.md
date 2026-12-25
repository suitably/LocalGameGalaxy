## 2026-12-25 — catching up after an outage (agent)

- `tech/sync-protocol.md` §2: `onBack` replaces `onMissed`; sealed games, the free table and its backup copy catch up as soon as a broker is back (#1330).
- `tech/tabletop-engine.md` §5: a device asks for a snapshot after every outage, not only when its own messages were dropped.
