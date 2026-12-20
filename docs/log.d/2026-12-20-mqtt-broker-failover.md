## 2026-12-20 — MQTT broker failover built (agent)

- `tech/sync-protocol.md` "Brokers and connection": one client per broker URL, publish and subscribe on each, duplicates dropped; replaces the broker rotation that never took effect.
- `tasks/UX-AUDIT-2026-12.md` (P1) and `adr/0013-host-device-as-default-transport.md` (context) point to the fix.
- Code outside `docs/` changed: `src/modules/sync/MqttMailboxService.ts`, its tests and `testing/fakeMqttBroker.ts`.
